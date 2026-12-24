"""
Step 2: zero-shot forecasts with the time-series foundation model t0-alpha (The Forecasting Company, ~102 M parameters,
Apache-2.0; arXiv:2609.24559). No training on study data.

Context  hourly grid t0-24 h .. landmark L. Targets (jointly modelled variates): urine output (ml/kg/h) and serum
         creatinine (mg/dl; sparse, unmeasured hours = NaN). Past covariates: furosemide-equivalent dose, vasopressor
         and inotrope infusion, net fluid balance, MAP; their future part is NaN (unknown at L, no leakage).
Horizon  L .. day 7 after t0 (H = 168 h - landmark).
Derived features (per patient)
  t0_uo_fc_mean     mean forecast median urine over the horizon
  t0_uo_last24      mean forecast median urine in the last 24 h of the horizon
  t0_p_uo_gt05      mean probability (from the forecast quantiles) that hourly urine >0.5 ml/kg/h, last 24 h
  t0_uo_piw         mean width of the 80% forecast interval of urine, last 24 h
  t0_cr_end         forecast median creatinine at the end of the horizon; t0_cr_end_ratio = / baseline
  t0_p_cr_lt15      probability that creatinine at the end of the horizon is <1.5 x baseline
  t0_zero_shot      t0_p_cr_lt15 x t0_p_uo_gt05: a recovery score without any fitted parameter
Output: data/t0_features.parquet
"""
import os
from pathlib import Path

import numpy as np
import pandas as pd
import torch
from t0 import T0Forecaster

HERE = Path(__file__).resolve().parent
LM = int(os.environ.get("LANDMARK_H", 48))
SUFFIX = ("" if LM == 48 else f"_L{LM}") + os.environ.get("DATA_TAG", "")   # e.g. "_eicu"
MODEL = os.environ.get("T0_MODEL", "theforecastingcompany/t0-alpha")
QL = [0.05, 0.1, 0.25, 0.5, 0.75, 0.9, 0.95]
BATCH = 64
torch.manual_seed(1)

z = np.load(HERE / "data" / f"series{SUFFIX}.npz")
X, H = z["X"], int(z["horizon"])
coh = pd.read_parquet(HERE / "data" / f"cohort{SUFFIX}.parquet")
X = X[coh.series_idx.to_numpy().astype(int)]
N, C, T = X.shape
dev = "cuda" if torch.cuda.is_available() else "cpu"
model = T0Forecaster.from_pretrained(MODEL).eval().to(dev)

target = X[:, :2]                                         # urine, creatinine
cov = np.concatenate([X[:, 2:], np.full((N, C - 2, H), np.nan, np.float32)], axis=2)
qs = []
with torch.no_grad():
    for i in range(0, N, BATCH):
        out = model.predict(torch.tensor(target[i:i + BATCH], device=dev), horizon=H, quantile_levels=QL,
                            future_covariates=torch.tensor(cov[i:i + BATCH], device=dev), clip_nonnegative=True)
        qs.append(out.quantiles.float().cpu().numpy())
Q = np.concatenate(qs)                                     # (N, 2, H, len(QL))
Q = np.sort(Q, axis=-1)


def p_greater(q, thr):
    """P(X > thr) from quantiles by linear interpolation of the quantile function (flat tails beyond 5/95%)."""
    lv = np.array(QL)
    out = np.empty(q.shape[:-1])
    for idx in np.ndindex(q.shape[:-1]):
        qq = q[idx]
        if thr <= qq[0]:
            F = lv[0] * thr / qq[0] if qq[0] > 0 else lv[0]
        elif thr >= qq[-1]:
            F = 1 - (1 - lv[-1]) * (0.5 if qq[-1] > 0 else 0)
            F = min(max(F, lv[-1]), 1.0)
        else:
            F = np.interp(thr, qq, lv)
        out[idx] = 1 - F
    return out


uo, cr = Q[:, 0], Q[:, 1]
mid = QL.index(0.5)
base = coh.baseline_cr.to_numpy()
f = pd.DataFrame({"sid": coh.sid.to_numpy()})
f["t0_uo_fc_mean"] = uo[:, :, mid].mean(1)
f["t0_uo_last24"] = uo[:, -24:, mid].mean(1)
f["t0_p_uo_gt05"] = p_greater(uo[:, -24:], 0.5).mean(1)
f["t0_uo_piw"] = (uo[:, -24:, QL.index(0.9)] - uo[:, -24:, QL.index(0.1)]).mean(1)
f["t0_cr_end"] = cr[:, -1, mid]
f["t0_cr_end_ratio"] = f.t0_cr_end / base
f["t0_p_cr_lt15"] = 1 - p_greater(cr[:, -1] / base[:, None], 1.5)
f["t0_zero_shot"] = f.t0_p_cr_lt15 * f.t0_p_uo_gt05
f.to_parquet(HERE / "data" / f"t0_features{SUFFIX}.parquet")
np.save(HERE / "data" / f"t0_quantiles{SUFFIX}.npy", Q.astype(np.float16))
print(f"t0-alpha forecasts: {N} patients, horizon {H} h, device {dev}")
print(f.drop(columns="sid").describe().T[["mean", "50%"]].round(3))
