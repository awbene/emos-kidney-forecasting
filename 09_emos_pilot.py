"""
Step 9 (pilot): weather-style statistical post-processing (EMOS) of the t0-alpha zero-shot forecasts.

Idea: in meteorology, raw ensemble forecasts are biased and under-dispersive; Ensemble Model Output Statistics (EMOS,
Gneiting et al. 2005, non-homogeneous regression) fits a parametric predictive distribution whose location and spread
are linear functions of the raw forecast, by minimum-CRPS estimation on past forecast-observation pairs.
Here the "raw ensemble" is the 7-quantile t0-alpha forecast (data/t0_quantiles*.npy, 02_t0_forecast.py) of hourly urine
output and serum creatinine for the 120 h after the 48-h landmark.

Verification data: every observed creatinine value and every observed hourly urine bin in (L, E] (as in
04_forecast_accuracy.py). Fit on the development years, evaluate on the temporal test years (split from 01).

Methods (each delivers the same 7 quantiles 0.05..0.95, so all are scored identically)
  PERS   persistence + climatological error: last value before L, plus development-set empirical error quantiles per
         lead-time block (creatinine on the log scale, urine on the square-root scale)
  T0     raw t0-alpha quantiles (urine clipped at 0)
  EMOS1  EMOS on t0 only
  EMOS2  EMOS on t0 + persistence
  EMOS distributions: creatinine  log(y) ~ Normal(mu, sigma)                       (log-normal)
                      urine       sqrt(y) ~ Normal(mu, sigma) left-censored at 0   (point mass = anuria; as for
                                                                                   precipitation post-processing)
  mu    = a0 + a1*m + a2*p + a3*lead + a4*lead*m          m = t0 median, p = persistence, both on the model scale
  sigma = exp(b0 + b1*log(w) + b2*lead)                   w = t0 q90 - q10 on the model scale; lead = h/120
Scores: quantile score QS = mean pinball loss over the 7 levels (x2 approximates the CRPS; the forecast-hub standard),
        coverage of the 80% (q10-q90) and 90% (q05-q95) intervals, quantile calibration (share of observations below
        each quantile; ideal = the level). Patient-cluster bootstrap CIs for QS differences.
Outputs (aggregates only): results/emos_pilot_scores{SUFFIX}.csv, emos_pilot_by_lead{SUFFIX}.csv,
        emos_pilot_calibration{SUFFIX}.csv, emos_pilot_coefs{SUFFIX}.json, figures/emos_pilot{SUFFIX}.png
Verification pairs are cached locally in data/emos_pairs{SUFFIX}.parquet (patient-level data; never shared).
"""
import json
import os
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns

HERE = Path(__file__).resolve().parent
LM = int(os.environ.get("LANDMARK_H", 48))
SUFFIX = ("" if LM == 48 else f"_L{LM}") + os.environ.get("DATA_TAG", "_all")
P = Path(os.environ.get("REPRODICU_DIR", Path.home() / "reprodICU_output" / "reprodICU_mimic4"))
N_BOOT = int(os.environ.get("N_BOOT", 1000))
RNG = np.random.default_rng(2026)
METHODS = ["PERS", "T0", "EMOS1", "EMOS2"]

# ---- 1-2. verification pairs and EMOS functions (shared module emos_core.py) ----------------------------------------
from emos_core import (QL, BLOCKS, fwd, inv, crps_norm, crps_cnorm0, check_crps, design, emos_params, fit_emos,
                       emos_quantiles, pers_quantiles, pinball, load_pairs)

check_crps()
pairs, info = load_pairs(SUFFIX, P, LM)
print("verification pairs (all / with persistence):", info)


# ---- 3. fit on development years, evaluate on test years ----------------------------------------------------------
scores, by_lead, calib, coefs, boot = [], [], [], {}, []
fig, axes = plt.subplots(2, 2, figsize=(12, 9))
pal = dict(zip(METHODS, sns.color_palette("colorblind", len(METHODS))))
labels = {"cr": "Serum creatinine (mg/dl)", "uo": "Urine output (ml/kg/h)"}
for row, t in enumerate(("cr", "uo")):
    dev = pairs[(pairs.target == t) & (pairs.split == "development")].reset_index(drop=True)
    te = pairs[(pairs.target == t) & (pairs.split == "test")].reset_index(drop=True)
    y = te.y.to_numpy()
    th1, f1 = fit_emos(t, dev, False)
    th2, f2 = fit_emos(t, dev, True)
    coefs[t] = dict(EMOS1=th1.round(4).tolist(), EMOS2=th2.round(4).tolist(),
                    dev_crps_model_scale=dict(EMOS1=round(f1, 5), EMOS2=round(f2, 5)),
                    note="location: [const, t0 median, lead, lead*median, (persistence)]; log-sd: [const, log width, lead]")
    qf = {"PERS": pers_quantiles(t, dev, te),
          "T0": np.maximum(te[[f"t0_{lv}" for lv in QL]].to_numpy(), 0),
          "EMOS1": emos_quantiles(t, te, th1, False),
          "EMOS2": emos_quantiles(t, te, th2, True)}
    loss = {m: pinball(y, q) for m, q in qf.items()}
    # patient-cluster bootstrap of QS and of differences vs T0 and PERS
    pid = te.i.to_numpy()
    upid, inv_idx = np.unique(pid, return_inverse=True)
    sums = {m: np.bincount(inv_idx, l) for m, l in loss.items()}
    cnt = np.bincount(inv_idx)
    bs = {m: [] for m in METHODS}
    for _ in range(N_BOOT):
        b = np.bincount(RNG.integers(0, len(upid), len(upid)), minlength=len(upid))
        for m in METHODS:
            bs[m].append((b * sums[m]).sum() / (b * cnt).sum())
    bs = {m: np.array(v) for m, v in bs.items()}
    for m, q in qf.items():
        r = dict(target=t, method=m, n_obs=len(y), n_patients=len(upid), QS=loss[m].mean(),
                 QS_lo=np.percentile(bs[m], 2.5), QS_hi=np.percentile(bs[m], 97.5),
                 skill_vs_PERS=1 - loss[m].mean() / loss["PERS"].mean(),
                 MAE_median=np.mean(np.abs(y - q[:, 3])),
                 cov80=np.mean((q[:, 1] <= y) & (y <= q[:, 5])), cov90=np.mean((q[:, 0] <= y) & (y <= q[:, 6])))
        for ref in ("T0", "PERS"):
            if m != ref:
                dlt = bs[m] - bs[ref]
                r[f"dQS_vs_{ref}"] = loss[m].mean() - loss[ref].mean()
                r[f"dQS_vs_{ref}_lo"], r[f"dQS_vs_{ref}_hi"] = np.percentile(dlt, [2.5, 97.5])
        scores.append(r)
        for lv, k in zip(QL, range(len(QL))):
            calib.append(dict(target=t, method=m, level=lv, observed_below=np.mean(y <= q[:, k])))
        for lo, hi in BLOCKS:
            s = ((te.lead >= lo) & (te.lead <= hi)).to_numpy()
            by_lead.append(dict(target=t, method=m, lead_block=f"{lo}-{hi} h", n_obs=int(s.sum()),
                                QS=loss[m][s].mean(), cov80=np.mean((q[s, 1] <= y[s]) & (y[s] <= q[s, 5]))))
    # figure: QS by lead block (left), quantile calibration (right)
    bl = pd.DataFrame([b for b in by_lead if b["target"] == t])
    xs = np.arange(len(BLOCKS))
    for m in METHODS:
        v = bl[bl.method == m]
        axes[row, 0].plot(xs, v.QS, marker="o", color=pal[m], label=m, lw=2)
    nb = bl[bl.method == "T0"].n_obs.to_numpy()
    axes[row, 0].set_xticks(xs, [f"{lo}-{hi}\n(n={n:,})" for (lo, hi), n in zip(BLOCKS, nb)], fontsize=10)
    axes[row, 0].set_xlabel("Lead time after the 48-h landmark (h)", fontsize=12)
    axes[row, 0].set_ylabel(f"Quantile score, {labels[t].split(' (')[1][:-1]}\n(lower = better)", fontsize=12)
    axes[row, 0].set_title(f"{'ac'[row]}  {labels[t]}: forecast error by lead time", loc="left", fontsize=12)
    cb = pd.DataFrame([x for x in calib if x["target"] == t])
    axes[row, 1].plot([0, 1], [0, 1], color="grey", ls="--", lw=1)
    for m in METHODS:
        v = cb[cb.method == m]
        axes[row, 1].plot(v.level, v.observed_below, marker="o", color=pal[m], label=m, lw=2)
    axes[row, 1].set_xlabel("Nominal quantile level", fontsize=12)
    axes[row, 1].set_ylabel("Observed share below the quantile", fontsize=12)
    axes[row, 1].set_title(f"{'bd'[row]}  {labels[t]}: quantile calibration (test, n={len(y):,} obs, "
                           f"{len(upid):,} patients)", loc="left", fontsize=11)
axes[0, 0].legend(frameon=False, fontsize=11)
sns.despine()
plt.tight_layout()
(HERE / "figures").mkdir(exist_ok=True)
plt.savefig(HERE / "figures" / f"emos_pilot{SUFFIX}.png", dpi=300, bbox_inches="tight")

res = pd.DataFrame(scores)
res.to_csv(HERE / "results" / f"emos_pilot_scores{SUFFIX}.csv", index=False)
pd.DataFrame(by_lead).to_csv(HERE / "results" / f"emos_pilot_by_lead{SUFFIX}.csv", index=False)
pd.DataFrame(calib).to_csv(HERE / "results" / f"emos_pilot_calibration{SUFFIX}.csv", index=False)
(HERE / "results" / f"emos_pilot_coefs{SUFFIX}.json").write_text(json.dumps(coefs, indent=1))
pd.set_option("display.width", 200)
print(res[["target", "method", "n_obs", "n_patients", "QS", "QS_lo", "QS_hi", "skill_vs_PERS", "MAE_median",
           "cov80", "cov90", "dQS_vs_T0", "dQS_vs_T0_lo", "dQS_vs_T0_hi"]].round(4).to_string(index=False))
print(pd.DataFrame(by_lead).pivot_table(index=["target", "lead_block"], columns="method", values="QS",
                                        sort=False).round(4))
print(json.dumps(coefs, indent=1))
