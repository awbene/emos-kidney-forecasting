"""
Shared EMOS code for 09_emos_pilot.py and 10_emos_transfer.py: verification pairs, CRPS, EMOS fitting, quantiles.

Model scales: creatinine log(y) ~ Normal (log-normal); urine sqrt(y) ~ Normal left-censored at 0 (point mass = anuria).
  mu    = a0 + a1*m + a2*lead + a3*lead*m (+ a4*p)    m = t0 median, p = persistence (model scale), lead = h/120
  sigma = exp(b0 + b1*log(w) + b2*lead)               w = t0 q90 - q10 (model scale)
"""
from pathlib import Path

import numpy as np
import pandas as pd
import polars as pl
from scipy import optimize
from scipy.stats import norm

HERE = Path(__file__).resolve().parent
QL = np.array([0.05, 0.1, 0.25, 0.5, 0.75, 0.9, 0.95])
Z = norm.ppf(QL)
S = 3600.0
ID, T = "Global ICU Stay ID", "Time Relative to Admission (seconds)"
BLOCKS = [(1, 6), (7, 12), (13, 24), (25, 48), (49, 72), (73, 120)]


def load_pairs(suffix, reprodicu_dir, landmark=48):
    """Long table of every observed creatinine / hourly urine value after the landmark with the t0 quantiles and the
    persistence value. Cached in data/emos_pairs{suffix}.parquet (patient-level; local only)."""
    c = pd.read_parquet(HERE / "data" / f"cohort{suffix}.parquet")
    Q = np.load(HERE / "data" / f"t0_quantiles{suffix}.npy").astype(np.float32)       # (N, 2, H, 7)
    X = np.load(HERE / "data" / f"series{suffix}.npz")["X"][c.series_idx.to_numpy().astype(int)]
    H = Q.shape[2]
    cache = HERE / "data" / f"emos_pairs{suffix}.parquet"
    if cache.exists():
        pairs = pd.read_parquet(cache)
    else:
        src = (HERE / "01_build_cohort.py").read_text()
        ns = {"np": np, "pl": pl, "S": S}
        exec(src[src.index("def hourly_urine"):src.index("def uo_stage")], ns)
        hourly_urine = ns["hourly_urine"]
        P = Path(reprodicu_dir)
        ids = pl.Series(c.sid.tolist()).implode()
        labs = (pl.scan_parquet(P / "timeseries_labs.parquet").filter(pl.col(ID).is_in(ids))
                .select(ID, pl.col(T).alias("t"), pl.col("Creatinine").struct.field("value").alias("cr"))
                .filter(pl.col("cr").is_not_null() & (pl.col("cr") > 0.1) & (pl.col("cr") < 25)).collect())
        io = (pl.scan_parquet(P / "timeseries_intakeoutput_balanced.parquet").filter(pl.col(ID).is_in(ids))
              .select(ID, pl.col(T).alias("t"), pl.col("Urine output").alias("uo")).collect())
        labs_d = {k[0]: g for k, g in labs.partition_by(ID, as_dict=True).items()}
        io_d = {k[0]: g for k, g in io.partition_by(ID, as_dict=True).items()}
        rows = []
        for i, r in enumerate(c.itertuples()):
            L = int(r.t0) + landmark
            E = min(int(np.floor(r.E)), L + H)
            cr_ctx = X[i, 1][~np.isnan(X[i, 1])]
            p_cr = cr_ctx[-1] if len(cr_ctx) else np.nan
            u6 = X[i, 0, -6:]
            p_uo = np.nanmean(u6) if (~np.isnan(u6)).any() else np.nan
            g = labs_d.get(r.sid)
            if g is not None:
                for t, v in g.filter((pl.col("t") > L * S) & (pl.col("t") <= E * S)).select("t", "cr").iter_rows():
                    h = min(int(np.ceil(t / S)) - 1 - L, H - 1)
                    rows.append((i, "cr", h, v, p_cr))
            gi = io_d.get(r.sid)
            if gi is not None and E > L:
                u = hourly_urine(gi, L, E, r.weight)
                for h in np.flatnonzero(~np.isnan(u)):
                    rows.append((i, "uo", int(h), float(u[h]), p_uo))
        pairs = pd.DataFrame(rows, columns=["i", "target", "h", "y", "pers"])
        pairs.to_parquet(cache)
    pairs["split"] = c.split.to_numpy()[pairs.i]
    pairs["site"] = c.care_site.astype(str).to_numpy()[pairs.i]
    qs = np.sort(Q[pairs.i.to_numpy(), np.where(pairs.target == "cr", 1, 0), pairs.h.to_numpy()], axis=1)
    for k, lv in enumerate(QL):
        pairs[f"t0_{lv}"] = qs[:, k]
    pairs["lead"] = pairs.h + 1
    n_all = pairs.groupby("target").size()
    pairs = pairs[pairs.pers.notna()].reset_index(drop=True)
    info = {t: (int(n_all.get(t, 0)), int((pairs.target == t).sum())) for t in ("cr", "uo")}
    return pairs, info


def fwd(t, x):
    return np.log(np.maximum(x, 0.05)) if t == "cr" else np.sqrt(np.maximum(x, 0))


def inv(t, z):
    return np.exp(z) if t == "cr" else np.maximum(z, 0) ** 2


def crps_norm(y, mu, sd):
    z = (y - mu) / sd
    return sd * (z * (2 * norm.cdf(z) - 1) + 2 * norm.pdf(z) - 1 / np.sqrt(np.pi))


def crps_cnorm0(y, mu, sd):
    """CRPS of max(0, N(mu, sd)) for y >= 0: normal CRPS minus the part of the integral below 0,
    using int_{-inf}^{c} Phi(t)^2 dt = c Phi(c)^2 + 2 Phi(c) phi(c) - Phi(c sqrt2)/sqrt(pi)."""
    cc = -mu / sd
    low = cc * norm.cdf(cc) ** 2 + 2 * norm.cdf(cc) * norm.pdf(cc) - norm.cdf(cc * np.sqrt(2)) / np.sqrt(np.pi)
    return crps_norm(y, mu, sd) - sd * low


def check_crps():
    x = np.linspace(0, 40, 400001)
    for y, m, s in ((0.0, 0.5, 1.0), (1.3, -0.2, 0.7), (2.0, 1.5, 0.4)):
        num = np.trapezoid((np.where(x >= 0, norm.cdf((x - m) / s), 0) - (x >= y)) ** 2, x)
        assert abs(num - crps_cnorm0(y, m, s)) < 1e-4, (num, crps_cnorm0(y, m, s))


def design(t, d, with_pers):
    m = fwd(t, d["t0_0.5"].to_numpy())
    w = np.maximum(fwd(t, d["t0_0.9"].to_numpy()) - fwd(t, d["t0_0.1"].to_numpy()), 1e-2)
    ld = d.lead.to_numpy() / 120
    cols = [np.ones_like(m), m, ld, ld * m] + ([fwd(t, d.pers.to_numpy())] if with_pers else [])
    return np.column_stack(cols), np.column_stack([np.ones_like(m), np.log(w), ld])


def emos_params(theta, A, B):
    k = A.shape[1]
    return A @ theta[:k], np.exp(np.clip(B @ theta[k:], -8, 5))


def _crps_fun(t):
    return crps_norm if t == "cr" else crps_cnorm0


def fit_emos(t, d, with_pers):
    """Full EMOS fit by minimum mean CRPS (model scale). Start: location = t0 median, unit log-spread."""
    A, B = design(t, d, with_pers)
    y = fwd(t, d.y.to_numpy())
    crps = _crps_fun(t)
    k = A.shape[1]
    x0 = np.zeros(k + B.shape[1])
    x0[1] = 1.0
    res = optimize.minimize(lambda th: np.mean(crps(y, *emos_params(th, A, B))), x0, method="L-BFGS-B")
    return res.x, res.fun


def fit_shift(t, d, theta0, with_pers):
    """Local 2-parameter update: only the location and log-spread intercepts move; all other coefficients are kept
    from theta0 (the transferred model). Analogue of recalibration-in-the-large plus a spread correction."""
    A, B = design(t, d, with_pers)
    y = fwd(t, d.y.to_numpy())
    crps = _crps_fun(t)
    k = A.shape[1]

    def th(s):
        x = theta0.copy()
        x[0] += s[0]
        x[k] += s[1]
        return x
    res = optimize.minimize(lambda s: np.mean(crps(y, *emos_params(th(s), A, B))), np.zeros(2), method="L-BFGS-B")
    return th(res.x)


def emos_quantiles(t, d, theta, with_pers):
    mu, sd = emos_params(theta, *design(t, d, with_pers))
    return inv(t, mu[:, None] + sd[:, None] * Z[None, :])


def pers_quantiles(t, ref, d):
    """Persistence plus reference-set empirical error quantiles per lead block (model scale)."""
    out = np.empty((len(d), len(QL)))
    for lo, hi in BLOCKS:
        e = ref[(ref.lead >= lo) & (ref.lead <= hi)]
        err = np.quantile(fwd(t, e.y.to_numpy()) - fwd(t, e.pers.to_numpy()), QL)
        sel = ((d.lead >= lo) & (d.lead <= hi)).to_numpy()
        out[sel] = inv(t, fwd(t, d.pers.to_numpy()[sel])[:, None] + err[None, :])
    return out


def t0_quantiles(d):
    return np.maximum(d[[f"t0_{lv}" for lv in QL]].to_numpy(), 0)


def pinball(y, q):
    """Mean pinball loss over the 7 levels per observation (QS; x2 ~ CRPS)."""
    u = y[:, None] - q
    return np.mean(np.maximum(QL * u, (QL - 1) * u), axis=1)
