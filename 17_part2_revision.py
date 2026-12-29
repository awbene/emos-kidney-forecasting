"""
Step 17 (revision, exploratory): additional Part 2 analyses from the per-patient test predictions of 11_cr7_forecast.py
(results/cr7_forecast_probs*.npz; local only). Aggregates only are written.
  a) status at the landmark: share of patients whose creatinine ratio is already below 1.25 / 1.5 / 2.0 / 3.0
  b) patients still at or above 1.5x baseline at the landmark (endpoint not already met): AUROC of all models
  c) timing of the day-7 creatinine: hours between the last value and day 7, share from the ward
     sensitivity restricted to values measured on days 6-7 (last value <= 48 h before day 7; death / KRT kept),
     unweighted and inverse-probability weighted (P(value on days 6-7 | reference + urine predictors), logistic,
     among patients alive without KRT)
  d) by source of baseline creatinine (MIMIC-IV: pre-admission vs in-hospital minimum)
  e) net benefit: forecast route (multi-model EMOS) vs persistence route, paired bootstrap at pt 0.2-0.5;
     net reduction in unnecessary flags per 100 patients vs flagging all for every model at pt 0.3
Outputs: results/rev2_part2.json, results/rev2_part2_auroc.csv
"""
import json
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

HERE = Path(__file__).resolve().parent
RNG = np.random.default_rng(2026)
N_BOOT = 2000
MODELS = ["forecast_EMOS_MULTI", "direct_TabPFN_M6", "direct_PLR_full", "direct_LR_M1", "forecast_EMOS_PERS",
          "forecast_PERS_LRhurdle"]
COH = {"_all": "MIMIC-IV test", "_all_eicu": "eICU"}


def auc_block(y, P, w=None, label=""):
    rows = []
    idx = [RNG.integers(0, len(y), len(y)) for _ in range(N_BOOT)]
    idx = [b for b in idx if 0 < y[b].sum() < len(b)]
    ab = {m: np.array([roc_auc_score(y[b], P[m][b], sample_weight=None if w is None else w[b]) for b in idx])
          for m in MODELS}
    for m in MODELS:
        a = roc_auc_score(y, P[m], sample_weight=w)
        r = dict(analysis=label, model=m, n=len(y), events=int(y.sum()), AUROC=a,
                 lo=np.percentile(ab[m], 2.5), hi=np.percentile(ab[m], 97.5))
        for ref in ("direct_TabPFN_M6", "forecast_EMOS_PERS"):
            d = ab[m] - ab[ref]
            r[f"d_vs_{ref}"] = a - roc_auc_score(y, P[ref], sample_weight=w)
            r[f"d_vs_{ref}_lo"], r[f"d_vs_{ref}_hi"] = np.percentile(d, [2.5, 97.5])
        rows.append(r)
    return rows


def nb(ev, risk, pt):
    n = len(ev)
    f = risk >= pt
    return (f & (ev == 1)).sum() / n - (f & (ev == 0)).sum() / n * pt / (1 - pt)


out, arows = {}, []
for tag, cname in COH.items():
    z = np.load(HERE / "results" / f"cr7_forecast_probs{tag}.npz", allow_pickle=True)
    y = z["1.5__y"].astype(int)
    P = {m: z[f"1.5__{m}"] for m in MODELS}
    ratio, last_h, D = z["meta__ratioL"], z["meta__last_h"], z["meta__D"].astype(int)
    o = {}
    # a) status at the landmark
    meas = ~np.isnan(ratio)
    o["landmark"] = dict(n=int(len(y)), measured=int(meas.sum()), median_ratio=float(np.nanmedian(ratio)),
                         iqr=[float(np.nanpercentile(ratio, 25)), float(np.nanpercentile(ratio, 75))],
                         **{f"below_{t}": float(np.mean(ratio[meas] < t)) for t in (1.25, 1.5, 2.0, 3.0)},
                         recovered_if_below15=float(y[meas & (ratio < 1.5)].mean()),
                         recovered_if_ge15=float(y[meas & (ratio >= 1.5)].mean()))
    # AKI criterion at inclusion among patients already below 1.5x (cohort rows in the order of 11_cr7_forecast.py)
    coh = pd.read_parquet(HERE / "data" / f"cohort{tag}.parquet")
    coh = coh[coh.y_cr7.notna()]
    if tag == "_all":
        coh = coh[coh.split == "test"]
    assert np.allclose(coh.cr_L_ratio.to_numpy(float), ratio, equal_nan=True)
    below = meas & (ratio < 1.5)
    o["landmark"]["urine_only_if_below15"] = float(np.mean(coh.aki_type.to_numpy()[below] == "urine"))
    # b) still >= 1.5x at the landmark
    s = meas & (ratio >= 1.5)
    arows += auc_block(y[s], {m: P[m][s] for m in MODELS}, label=f"{cname}|ratio>=1.5 at landmark")
    arows += auc_block(y, P, label=f"{cname}|all")
    # c) timing of the day-7 value
    alive = D == 0
    lh = last_h[alive]
    o["timing"] = dict(n_alive_noKRT=int(alive.sum()), median_h_before_day7=float(np.nanmedian(lh)),
                       iqr=[float(np.nanpercentile(lh, 25)), float(np.nanpercentile(lh, 75))],
                       within_24h=float(np.mean(lh <= 24)), within_48h=float(np.mean(lh <= 48)),
                       from_ward=float(np.nanmean(z["meta__from_ward"][alive])))
    d67 = (D == 1) | (last_h <= 48)
    arows += auc_block(y[d67], {m: P[m][d67] for m in MODELS}, label=f"{cname}|value on days 6-7")
    Xi = z["meta__X_ipw"][alive]
    r = (last_h[alive] <= 48).astype(int)
    pm = make_pipeline(SimpleImputer(strategy="median"), StandardScaler(), LogisticRegression(max_iter=2000))
    ps = np.clip(pm.fit(Xi, r).predict_proba(Xi)[:, 1], 0.05, 1)
    w = np.ones(len(y))
    w[np.flatnonzero(alive)] = 1 / ps
    keep = d67
    arows += auc_block(y[keep], {m: P[m][keep] for m in MODELS}, w=w[keep], label=f"{cname}|value on days 6-7, IPW")
    o["timing"]["ipw_auc_selection_model"] = float(roc_auc_score(r, ps))
    # d) baseline source (MIMIC-IV only)
    bp = z["meta__base_pre"].astype(bool)
    if bp.any() and (~bp).any():
        for g, sel in (("pre-admission baseline", bp), ("in-hospital baseline", ~bp)):
            arows += auc_block(y[sel], {m: P[m][sel] for m in MODELS}, label=f"{cname}|{g}")
        o["baseline_pre_share"] = float(bp.mean())
    # e) net benefit, event = non-recovery
    ev = 1 - y
    o["nb"] = {}
    bidx = [RNG.integers(0, len(y), len(y)) for _ in range(N_BOOT)]
    for pt in (0.2, 0.3, 0.4, 0.5):
        a = nb(ev, 1 - P["forecast_EMOS_MULTI"], pt)
        b = nb(ev, 1 - P["forecast_EMOS_PERS"], pt)
        c = nb(ev, 1 - P["forecast_PERS_LRhurdle"], pt)
        d = np.array([nb(ev[i], 1 - P["forecast_EMOS_MULTI"][i], pt) - nb(ev[i], 1 - P["forecast_EMOS_PERS"][i], pt)
                      for i in bidx])
        sr = ev.mean()
        nb_all = sr - (1 - sr) * pt / (1 - pt)
        o["nb"][str(pt)] = dict(multi=a, pers=b, pers_lr=c, d=a - b, lo=float(np.percentile(d, 2.5)),
                                hi=float(np.percentile(d, 97.5)), nb_all=nb_all,
                                fewer_flags100={m: float(100 * (nb(ev, 1 - P[m], pt) - nb_all) / (pt / (1 - pt)))
                                                for m in MODELS})
    out[cname] = o
res = pd.DataFrame(arows)
res.to_csv(HERE / "results" / "rev2_part2_auroc.csv", index=False)
(HERE / "results" / "rev2_part2.json").write_text(json.dumps(out, indent=1, default=float))
pd.set_option("display.width", 250)
print(res.round(3).to_string(index=False))
print(json.dumps(out, indent=1, default=float))
