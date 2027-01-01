"""
Step 20 (revision, exploratory): timing of the last creatinine and capture of events in Part 2, from the per-patient
test predictions of 11_cr7_forecast.py (results/cr7_forecast_probs*.npz; local only). Aggregates only are written.
  a) AUROC, Brier score, calibration and net benefit for recovery at day 7 (creatinine < 1.5 x baseline) in
       all              all test patients (main analysis)
       d67              last creatinine on days 6-7 (<= 48 h before day 7); death / KRT kept
       d67_ipw          the same, weighted by 1 / P(value on days 6-7 | reference + urine predictors), logistic model
                        among patients alive without KRT (as in 17_part2_revision.py)
     Patient bootstrap; the weighting model is refitted in every bootstrap sample, so the CIs include the uncertainty of
     the weights.
  b) events by day 7 that eICU-type records miss (death after hospital discharge, KRT after ICU discharge), counted in
     MIMIC-IV, with the AUROC if all of them had been counted as recovered; eICU patients discharged alive from
     hospital before day 7 (later status unknown)
Outputs: results/rev3_timing.csv, results/rev3_capture.json
"""
import os
for _v in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ.setdefault(_v, "1")
import json
from pathlib import Path

import numpy as np
import pandas as pd
from joblib import Parallel, delayed
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

HERE = Path(__file__).resolve().parent
N_BOOT, SEED = 2000, 2026
N_JOBS = min(12, max(1, (os.cpu_count() or 2) // 2))
FC, TP, PE = "forecast_EMOS_MULTI", "direct_TabPFN_M6", "forecast_EMOS_PERS"
MODELS = [FC, TP, PE, "direct_PLR_full", "direct_LR_M1"]
COH = {"_all": "MIMIC-IV test", "_all_eicu": "eICU"}
PT = (0.2, 0.3, 0.4, 0.5)


def ipw(X, r):
    pm = make_pipeline(SimpleImputer(strategy="median"), StandardScaler(), LogisticRegression(max_iter=2000))
    return 1 / np.clip(pm.fit(X, r).predict_proba(X)[:, 1], 0.05, 1)


def newton(X, y, w, off):
    """Weighted logistic regression (maximum likelihood) with offset."""
    b = np.zeros(X.shape[1])
    for _ in range(50):
        m = 1 / (1 + np.exp(-(X @ b + off)))
        step = np.linalg.solve((X * (w * m * (1 - m))[:, None]).T @ X, X.T @ (w * (y - m)))
        b += step
        if np.abs(step).max() < 1e-9:
            return b
    raise RuntimeError("calibration model did not converge")


def metrics(y, p, w):
    q = np.clip(p, 1e-6, 1 - 1e-6)
    lp, one = np.log(q / (1 - q)), np.ones((len(y), 1))
    out = dict(AUROC=roc_auc_score(y, p, sample_weight=w), Brier=np.average((y - p) ** 2, weights=w),
               cal_intercept=newton(one, y, w, lp)[0],
               cal_slope=newton(np.c_[one, lp], y, w, np.zeros(len(y)))[1])
    for pt in PT:                                                    # event = non-recovery
        fl = (1 - p) >= pt
        out[f"nb_{pt}"] = (np.sum(w * fl * (1 - y)) - np.sum(w * fl * y) * pt / (1 - pt)) / w.sum()
    return out


def evaluate(y, P, late, alive, X):
    """All metrics for the three analyses; returns {(analysis, model): metrics} incl. paired differences."""
    w = np.ones(len(y))
    a = np.flatnonzero(alive)
    w[a] = ipw(X[a], late[a].astype(int))
    keep = ~alive | late
    res = {}
    for an, s, ww in (("all", np.ones(len(y), bool), np.ones(len(y))), ("d67", keep, np.ones(len(y))),
                      ("d67_ipw", keep, w)):
        for m in MODELS:
            res[an, m] = metrics(y[s], P[m][s], ww[s])
        for m in MODELS:
            for ref, nm in ((TP, "TP"), (PE, "PE")):
                for k in ("AUROC", "nb_0.3"):
                    res[an, m][f"d_{k}_vs_{nm}"] = res[an, m][k] - res[an, ref][k]
    return res


def boot(seed, y, P, late, alive, X):
    i = np.random.default_rng([SEED, seed]).integers(0, len(y), len(y))
    return evaluate(y[i], {m: p[i] for m, p in P.items()}, late[i], alive[i], X[i])


rows, cap = [], {}
for tag, cname in COH.items():
    z = np.load(HERE / "results" / f"cr7_forecast_probs{tag}.npz", allow_pickle=True)
    y = z["1.5__y"].astype(int)
    P = {m: z[f"1.5__{m}"].astype(float) for m in MODELS}
    alive, late, X = z["meta__D"].astype(int) == 0, z["meta__last_h"] <= 48, z["meta__X_ipw"]
    pt_est = evaluate(y, P, late, alive, X)
    bs = Parallel(n_jobs=N_JOBS)(delayed(boot)(b, y, P, late, alive, X) for b in range(N_BOOT))
    for (an, m), v in pt_est.items():
        s = np.ones(len(y), bool) if an == "all" else ~alive | late
        r = dict(cohort=cname, analysis=an, model=m, n=int(s.sum()), recovered=int(y[s].sum()))
        for k, x in v.items():
            r[k] = x
            r[k + "_lo"], r[k + "_hi"] = np.percentile([b[an, m][k] for b in bs], [2.5, 97.5])
        w = np.ones(len(y))
        if an == "d67_ipw":
            a = np.flatnonzero(alive)
            w[a] = ipw(X[a], late[a].astype(int))
        ev = np.average(1 - y[s], weights=w[s])
        r["event_rate"] = ev
        for pt in PT:
            r[f"nball_{pt}"] = ev - (1 - ev) * pt / (1 - pt)
        rows.append(r)
    # b) capture of deaths and KRT
    c = pd.read_parquet(HERE / "data" / f"cohort{tag}.parquet")
    c = c[c.y_cr7.notna()]
    if tag == "_all":
        c = c[c.split == "test"]
    assert np.array_equal(c.y_cr7.to_numpy(int), y)
    o = dict(n=len(c), alive_hosp_discharge_before_day7=int(c.hosp_discharge_before_day7_alive.sum()),
             alive_noKRT=int(alive.sum()), last_value_days67=int((alive & late).sum()))
    if tag == "_all":
        in_hosp = c.icu_death.fillna(False).astype(bool) | c.hosp_death.fillna(False).astype(bool)
        d_post = ((c.outcome7_detail == "death") & ~in_hosp).to_numpy()
        # KRT by day 7 that the ICU-stay outcome does not contain = KRT after ICU discharge (ward procedure codes)
        k_ward = ((c.outcome7_detail == "rrt") & (c.outcome_detail != "rrt")).to_numpy()
        y2 = np.where(d_post | k_ward, 1, y)
        o.update(post_hospital_deaths=int(d_post.sum()), ward_krt=int(k_ward.sum()),
                 missed=int((d_post | k_ward).sum()), missed_share=float((d_post | k_ward).mean()),
                 auroc={m: [float(roc_auc_score(y, P[m])), float(roc_auc_score(y2, P[m]))] for m in MODELS})
    cap[cname] = o
res = pd.DataFrame(rows)
res.to_csv(HERE / "results" / "rev3_timing.csv", index=False)
(HERE / "results" / "rev3_capture.json").write_text(json.dumps(cap, indent=1))
pd.set_option("display.width", 250, "display.max_columns", 60)
print(res[["cohort", "analysis", "model", "n", "recovered", "AUROC", "AUROC_lo", "AUROC_hi", "Brier", "cal_intercept",
           "cal_slope", "nb_0.3", "nball_0.3", "d_AUROC_vs_TP_lo", "d_AUROC_vs_TP_hi", "d_AUROC_vs_PE_lo",
           "d_AUROC_vs_PE_hi", "d_nb_0.3_vs_TP_lo", "d_nb_0.3_vs_TP_hi", "d_nb_0.3_vs_PE_lo",
           "d_nb_0.3_vs_PE_hi"]].round(3).to_string(index=False))
print(json.dumps(cap, indent=1))
