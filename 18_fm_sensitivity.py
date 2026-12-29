"""
Step 18 (revision, exploratory): is the poor raw creatinine forecast an input-format problem or specific to t0-alpha?

Zero-shot forecasts for the MIMIC-IV all-AKI cohort (same context, covariates and horizon as 02_t0_forecast.py):
  T0       stored t0-alpha forecasts (02): creatinine as a sparse hourly series (unmeasured hours missing)
  T0_LOCF  t0-alpha with creatinine carried forward hourly from each measurement (missing only before the first value)
  CHR2     Chronos-2 (amazon/chronos-2; multivariate, past covariates), creatinine sparse as in T0
  CHR2_LOCF Chronos-2 with creatinine carried forward
Each forecaster is scored raw and after EMOS2 (refitted on the development years, evaluated on the test years),
exactly as in 09_emos_part1.py. Package versions: tfc-t0 0.6.1 (quantiles outside the native 0.1-0.9 levels by
exponential tail extrapolation through the two outermost native levels), chronos-forecasting 3.0.0.
Run with the chronos virtual environment (system site packages of the t0 environment + chronos-forecasting).
Outputs: data/fm_quantiles_<name>_all.npy (local), results/rev1_fm_sensitivity.csv
"""
import os
from pathlib import Path

import numpy as np
import pandas as pd
import torch

import emos_core as ec

HERE = Path(__file__).resolve().parent
QL = list(ec.QL)
TAG = "_all"
torch.manual_seed(1)
z = np.load(HERE / "data" / f"series{TAG}.npz")
X, H = z["X"], int(z["horizon"])
coh = pd.read_parquet(HERE / "data" / f"cohort{TAG}.parquet")
X = X[coh.series_idx.to_numpy().astype(int)].astype(np.float32)
N, C, Tn = X.shape


def locf(x):
    out = x.copy()
    for i in range(len(out)):
        last = np.nan
        for t in range(out.shape[1]):
            if np.isnan(out[i, t]):
                out[i, t] = last
            else:
                last = out[i, t]
    return out


X_locf = X.copy()
X_locf[:, 1] = locf(X[:, 1])


def run_t0(Xin):
    from t0 import T0Forecaster
    m = T0Forecaster.from_pretrained("theforecastingcompany/t0-alpha").eval().to("cuda")
    cov = np.concatenate([Xin[:, 2:], np.full((N, C - 2, H), np.nan, np.float32)], axis=2)
    qs = []
    with torch.no_grad():
        for i in range(0, N, 64):
            o = m.predict(torch.tensor(Xin[i:i + 64, :2], device="cuda"), horizon=H, quantile_levels=QL,
                          future_covariates=torch.tensor(cov[i:i + 64], device="cuda"), clip_nonnegative=True)
            qs.append(o.quantiles.float().cpu().numpy())
    del m
    torch.cuda.empty_cache()
    return np.sort(np.concatenate(qs), axis=-1)


def run_chronos2(Xin):
    from chronos import BaseChronosPipeline
    pipe = BaseChronosPipeline.from_pretrained("amazon/chronos-2", device_map="cuda", torch_dtype=torch.float32)
    names = ["diuretic", "vasopressor", "inotrope", "balance", "map"]
    out = []
    for i in range(0, N, 128):
        inp = [{"target": Xin[j, :2], "past_covariates": {k: Xin[j, 2 + q] for q, k in enumerate(names)}}
               for j in range(i, min(i + 128, N))]
        q, _ = pipe.predict_quantiles(inp, prediction_length=H, quantile_levels=QL, batch_size=128)
        out += [x.float().cpu().numpy() for x in q]
    del pipe
    torch.cuda.empty_cache()
    Q = np.stack(out)                         # (N, 2, H, 7)
    Q[:, :] = np.maximum(Q, 0)
    return np.sort(Q, axis=-1)


variants = {"T0": None, "T0_LOCF": (run_t0, X_locf), "CHR2": (run_chronos2, X), "CHR2_LOCF": (run_chronos2, X_locf)}
Qs = {"T0": np.load(HERE / "data" / f"t0_quantiles{TAG}.npy").astype(np.float32)}
for k, v in variants.items():
    if v is None:
        continue
    f = HERE / "data" / f"fm_quantiles_{k}{TAG}.npy"
    if f.exists():
        Qs[k] = np.load(f).astype(np.float32)
    else:
        Qs[k] = v[0](v[1])
        np.save(f, Qs[k].astype(np.float32))
    print(k, "forecasts", Qs[k].shape, flush=True)

pairs, _ = ec.load_pairs(TAG, Path.home() / "reprodICU_output" / "reprodICU_mimic4")
rows = []
for k, Q in Qs.items():
    d = pairs.copy()
    q = np.sort(Q[d.i.to_numpy(), np.where(d.target == "cr", 1, 0), d.h.to_numpy()], axis=1)
    for j, lv in enumerate(QL):
        d[f"t0_{lv}"] = q[:, j]
    for t in ("uo", "cr"):
        dev = d[(d.target == t) & (d.split == "development")].reset_index(drop=True)
        te = d[(d.target == t) & (d.split == "test")].reset_index(drop=True)
        y = te.y.to_numpy()
        th, _ = ec.fit_emos(t, dev, True)
        th1, _ = ec.fit_emos(t, dev, False)
        for name, qq in (("raw", ec.t0_quantiles(te)), ("EMOS1", ec.emos_quantiles(t, te, th1, False)),
                         ("EMOS2", ec.emos_quantiles(t, te, th, True)), ("PERS", ec.pers_quantiles(t, dev, te))):
            s6 = (te.lead <= 6).to_numpy()
            rows.append(dict(forecaster=k, target=t, version=name, n_obs=len(y), QS=ec.pinball(y, qq).mean(),
                             QS_1_6h=ec.pinball(y[s6], qq[s6]).mean(), MAE_median=np.mean(np.abs(y - qq[:, 3])),
                             cov80=np.mean((qq[:, 1] <= y) & (y <= qq[:, 5])), below_q05=np.mean(y < qq[:, 0]),
                             below_median=np.mean(y <= qq[:, 3]),
                             w_t0_median=th[1] if name == "EMOS2" else np.nan,
                             w_pers=th[4] if name == "EMOS2" else np.nan))
res = pd.DataFrame(rows)
res.to_csv(HERE / "results" / "rev1_fm_sensitivity.csv", index=False)
pd.set_option("display.width", 220)
print(res.round(4).to_string(index=False))
