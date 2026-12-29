"""
Step 16 (revision, exploratory): ablations and calibration diagnostics for Part 1 (hourly forecasts).

Added after peer review; all analyses are post hoc and exploratory.
Methods compared (all give the same 7 quantiles and are scored identically, as in 09/10)
  PERS     persistence + development-set empirical error quantiles per lead block (as in 09)
  T0       raw t0-alpha quantiles
  EMOS1    EMOS on t0-alpha only (as in 09)
  EMOS2    EMOS on t0-alpha + persistence (main model, as in 09)
  EMOS_P   EMOS on persistence only: location [1, p, lead, lead*p], log-spread [1, lead]   (isolates the gain of the
           fitted regression from that of t0-alpha; review comment 3.2)
  REG      simple distributional regression without t0-alpha. Urine: 6-h and 24-h mean urine output before the
           landmark (sqrt scale) with lead-time interactions; creatinine: last value and the last value measured
           >= 24 h before the landmark (log scale) with lead-time interactions; log-spread [1, lead]
  EMOS2_QR EMOS2 followed by quantile recalibration per lead block: requested level tau is replaced by the empirical
           tau-quantile of the development-set PIT values in that block (isotonic / quantile recalibration)
Diagnostics
  - PIT histograms (randomised at zero for urine) for the EMOS-type models; quantile-bin (rank) histograms for all
  - calibration (80% coverage, share below the median) by lead block, MIMIC-IV test and eICU
  - per-hospital 80% coverage and share below the median in eICU (hospitals with >= 20 patients)
  - eICU confidence intervals by hospital-cluster bootstrap (hospitals resampled), in addition to patients
  - KRT censoring: verification pairs at or after the first KRT start after the landmark removed, models refitted
  - creatinine specimen check: specimen system of every creatinine value used for verification
  - raw t0-alpha creatinine diagnostics: bias and interval width at 1-6 h, by context sparsity
Outputs (aggregates only): results/rev1_*.csv / .json, figures/emos_figureS_pit.png, figures/emos_figureS_leadcal.png
"""
import json
import os
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import polars as pl
import seaborn as sns
from scipy import optimize
from scipy.stats import norm

import emos_core as ec

HERE = Path(__file__).resolve().parent
HOME = Path.home() / "reprodICU_output"
N_BOOT = int(os.environ.get("N_BOOT", 1000))
RNG = np.random.default_rng(2026)
QL, Z, BLOCKS = ec.QL, ec.Z, ec.BLOCKS
ID, T, S = ec.ID, ec.T, ec.S
METHODS = ["PERS", "T0", "EMOS1", "EMOS2", "EMOS_P", "REG", "EMOS2_QR"]
R = HERE / "results"
ec.check_crps()


# ---- extra persistence predictors from the context series ------------------------------------------------------------
def add_context(pairs, tag):
    c = pd.read_parquet(HERE / "data" / f"cohort{tag}.parquet")
    X = np.load(HERE / "data" / f"series{tag}.npz")["X"][c.series_idx.to_numpy().astype(int)]
    with np.errstate(all="ignore"):
        u24 = np.nanmean(X[:, 0, -24:], axis=1)
    cr = X[:, 1]
    prev = np.full(len(c), np.nan)
    for i in range(len(c)):
        v = cr[i, :-24][~np.isnan(cr[i, :-24])]
        if len(v):
            prev[i] = v[-1]
    pairs["p24"] = u24[pairs.i]
    pairs["pprev"] = prev[pairs.i]
    pairs["p24"] = pairs.p24.fillna(pairs.pers)
    pairs["pprev"] = pairs.pprev.fillna(pairs.pers)
    n_cr_ctx = (~np.isnan(cr)).sum(1)
    pairs["n_cr_ctx"] = n_cr_ctx[pairs.i]
    return pairs, c


# ---- generic minimum-CRPS distributional regression -----------------------------------------------------------------
def design_x(t, d, kind):
    ld = d.lead.to_numpy() / 120
    one = np.ones(len(d))
    if kind in ("EMOS1", "EMOS2"):
        return ec.design(t, d, kind == "EMOS2")
    p = ec.fwd(t, d.pers.to_numpy())
    if kind == "EMOS_P":
        return np.column_stack([one, p, ld, ld * p]), np.column_stack([one, ld])
    q = ec.fwd(t, (d.p24 if t == "uo" else d.pprev).to_numpy())
    return np.column_stack([one, p, q, ld, ld * p, ld * q]), np.column_stack([one, ld])


def fit_x(t, d, kind):
    if kind in ("EMOS1", "EMOS2"):
        return ec.fit_emos(t, d, kind == "EMOS2")[0]
    A, B = design_x(t, d, kind)
    y = ec.fwd(t, d.y.to_numpy())
    crps = ec.crps_norm if t == "cr" else ec.crps_cnorm0
    x0 = np.zeros(A.shape[1] + B.shape[1])
    x0[1] = 1.0
    x0[A.shape[1]] = np.log(np.std(y))
    res = optimize.minimize(lambda th: np.mean(crps(y, *ec.emos_params(th, A, B))), x0, method="L-BFGS-B")
    return res.x


def musd(t, d, kind, th):
    return ec.emos_params(th, *design_x(t, d, kind))


def pit(t, y, mu, sd, rng):
    zy = ec.fwd(t, y)
    F = norm.cdf((zy - mu) / sd)
    if t == "uo":
        z0 = y <= 0
        F[z0] = rng.uniform(0, 1, z0.sum()) * norm.cdf(-mu[z0] / sd[z0])
    return F


def quant(t, mu, sd, levels):
    return ec.inv(t, mu[:, None] + sd[:, None] * norm.ppf(levels))


def qr_levels(dev, pit_dev):
    """Recalibrated levels per lead block (rows: blocks, cols: QL)."""
    out = {}
    for lo, hi in BLOCKS:
        s = ((dev.lead >= lo) & (dev.lead <= hi)).to_numpy()
        out[(lo, hi)] = np.clip(np.quantile(pit_dev[s], QL), 1e-4, 1 - 1e-4)
    return out


def qr_quantiles(t, d, mu, sd, lv):
    q = np.empty((len(d), len(QL)))
    for (lo, hi), lev in lv.items():
        s = ((d.lead >= lo) & (d.lead <= hi)).to_numpy()
        q[s] = quant(t, mu[s], sd[s], lev)
    return q


def all_forecasts(t, ref, te, rng):
    """Fit every method on ref, return quantiles on te, PIT values on te (EMOS-type) and coefficients."""
    qf, pits, th = {}, {}, {}
    qf["PERS"] = ec.pers_quantiles(t, ref, te)
    qf["T0"] = ec.t0_quantiles(te)
    for k in ("EMOS1", "EMOS2", "EMOS_P", "REG"):
        th[k] = fit_x(t, ref, k)
        mu, sd = musd(t, te, k, th[k])
        qf[k] = quant(t, mu, sd, QL)
        pits[k] = pit(t, te.y.to_numpy(), mu, sd, rng)
    mu_r, sd_r = musd(t, ref, "EMOS2", th["EMOS2"])
    lv = qr_levels(ref, pit(t, ref.y.to_numpy(), mu_r, sd_r, rng))
    mu, sd = musd(t, te, "EMOS2", th["EMOS2"])
    qf["EMOS2_QR"] = qr_quantiles(t, te, mu, sd, lv)
    return qf, pits, th, lv


def cluster_boot(loss, cl, n_boot, rng):
    u, idx = np.unique(cl, return_inverse=True)
    sums = {m: np.bincount(idx, l) for m, l in loss.items()}
    cnt = np.bincount(idx)
    out = {m: np.empty(n_boot) for m in loss}
    for b in range(n_boot):
        w = np.bincount(rng.integers(0, len(u), len(u)), minlength=len(u))
        for m in loss:
            out[m][b] = (w * sums[m]).sum() / (w * cnt).sum()
    return out


def score_rows(cohort, t, te, qf, boots):
    y = te.y.to_numpy()
    loss = {m: ec.pinball(y, q) for m, q in qf.items()}
    rows = []
    for m, q in qf.items():
        r = dict(cohort=cohort, target=t, method=m, n_obs=len(y), n_patients=te.i.nunique(), QS=loss[m].mean(),
                 skill_vs_PERS=1 - loss[m].mean() / loss["PERS"].mean(), MAE_median=np.mean(np.abs(y - q[:, 3])),
                 cov80=np.mean((q[:, 1] <= y) & (y <= q[:, 5])), cov90=np.mean((q[:, 0] <= y) & (y <= q[:, 6])),
                 below_median=np.mean(y <= q[:, 3]), above_q95=np.mean(y > q[:, 6]), below_q05=np.mean(y < q[:, 0]))
        for bn, bs in boots.items():
            r[f"QS_lo_{bn}"], r[f"QS_hi_{bn}"] = np.percentile(bs[m], [2.5, 97.5])
            for refm in ("PERS", "T0", "EMOS2", "EMOS_P", "REG"):
                if m != refm:
                    dd = bs[m] - bs[refm]
                    r[f"d_vs_{refm}"] = loss[m].mean() - loss[refm].mean()
                    r[f"d_vs_{refm}_lo_{bn}"], r[f"d_vs_{refm}_hi_{bn}"] = np.percentile(dd, [2.5, 97.5])
        rows.append(r)
    return rows, loss


def lead_rows(cohort, t, te, qf):
    y = te.y.to_numpy()
    rows = []
    for m, q in qf.items():
        for lo, hi in BLOCKS:
            s = ((te.lead >= lo) & (te.lead <= hi)).to_numpy()
            rows.append(dict(cohort=cohort, target=t, method=m, lead_block=f"{lo}-{hi} h", n_obs=int(s.sum()),
                             QS=ec.pinball(y[s], q[s]).mean(), cov80=np.mean((q[s, 1] <= y[s]) & (y[s] <= q[s, 5])),
                             below_median=np.mean(y[s] <= q[s, 3])))
    return rows


def rank_hist(y, q):
    k = (y[:, None] > q).sum(1)
    return np.bincount(k, minlength=len(QL) + 1) / len(y)


# ---- KRT start times after the landmark -------------------------------------------------------------------------------
def krt_start(c, reprodicu_dir, eicu):
    P = Path(reprodicu_dir)
    rrt_desc = r"^continuous renal replacement therapy$|^hemodialysis$|^peritoneal dialysis$|ultrafiltration"
    if eicu:
        rrt_desc += (r"|^renal - dialysis - (hemodialysis|c v v h|c a v h|sled|peritoneal dialysis)"
                     r"|treatment of hyper(kalemia|phosphatemia) - dialysis|drug removal measures - hemodialysis")
    ids = pl.Series(c.sid.tolist()).implode()
    pr = (pl.scan_parquet(P / "procedures.parquet").filter(pl.col(ID).is_in(ids))
          .with_columns(pl.col("Procedure Description").str.to_lowercase().fill_null("").alias("desc"))
          .filter(pl.col("desc").str.contains(rrt_desc)
                  & pl.col("Procedure Start Relative to Admission (seconds)").is_not_null())
          .select(ID, pl.col("Procedure Start Relative to Admission (seconds)").alias("ts")).collect())
    parts = [pr]
    if (P / "timeseries_extracorporeal.parquet").exists():
        ecf = pl.scan_parquet(P / "timeseries_extracorporeal.parquet")
        rc = [x for x in ecf.collect_schema().names() if "enal replacement" in x]
        if rc:
            parts.append(ecf.filter(pl.col(ID).is_in(ids)).filter(pl.any_horizontal([pl.col(x).is_not_null() for x in rc]))
                         .select(ID, pl.col(T).cast(pl.Float64).alias("ts")).collect())
    r = pl.concat([p.with_columns(pl.col("ts").cast(pl.Float64)) for p in parts]).to_pandas()
    r.columns = ["sid", "ts"]
    r = r.merge(c[["sid", "t0"]].assign(L=c.t0 + 48), on="sid")
    r = r[r.ts / S > r.L]
    first = r.groupby("sid").ts.min() / S
    return c.sid.map(first).to_numpy()          # hours since ICU admission, NaN = no KRT after L


def specimen_check(c, reprodicu_dir):
    ids = pl.Series(c.sid.tolist()).implode()
    lab = (pl.scan_parquet(Path(reprodicu_dir) / "timeseries_labs.parquet").filter(pl.col(ID).is_in(ids))
           .select(ID, pl.col(T).alias("t"), pl.col("Creatinine").struct.field("value").alias("cr"),
                   pl.col("Creatinine").struct.field("system").alias("system"))
           .filter(pl.col("cr").is_not_null() & (pl.col("cr") > 0.1) & (pl.col("cr") < 25)).collect().to_pandas())
    lab.columns = ["sid", "t", "cr", "system"]
    lab = lab.merge(c[["sid", "t0", "E"]], on="sid")
    lab = lab[(lab.t > (lab.t0 + 48) * S) & (lab.t <= np.minimum(lab.E, lab.t0 + 168) * S)]
    blood = lab.system.isna() | lab.system.str.contains("Serum|Plasma|Blood|^Bld|Arterial|Venous", na=False)
    return dict(n_values=int(len(lab)), n_non_blood=int((~blood).sum()),
                systems={str(k): int(v) for k, v in lab.system.fillna("missing").value_counts().items()})


# ======================================================================================================================
out_scores, out_lead, out_rank, out_pit, out_extra = [], [], [], [], {}
mimic, _ = ec.load_pairs("_all", HOME / "reprodICU_mimic4")
eicu, _ = ec.load_pairs("_all_eicu", HOME / "reprodICU_eicu")
mimic, cm = add_context(mimic, "_all")
eicu, ce = add_context(eicu, "_all_eicu")
krt_m = krt_start(cm, HOME / "reprodICU_mimic4", False)
krt_e = krt_start(ce, HOME / "reprodICU_eicu", True)
for d, cc, k in ((mimic, cm, krt_m), (eicu, ce, krt_e)):
    L = (cc.t0.to_numpy() + 48)[d.i]
    d["after_krt"] = (L + d.h.to_numpy() + 1) > np.nan_to_num(k[d.i], nan=np.inf)
out_extra["krt"] = {nm: dict(patients_with_krt_after_L=int(np.isfinite(k).sum()),
                             pairs_after_krt={t: int(d[(d.target == t)].after_krt.sum()) for t in ("cr", "uo")})
                    for nm, d, k in (("mimic", mimic, krt_m), ("eicu", eicu, krt_e))}
out_extra["specimen"] = dict(mimic=specimen_check(cm, HOME / "reprodICU_mimic4"),
                             eicu=specimen_check(ce, HOME / "reprodICU_eicu"))
print(json.dumps(out_extra, indent=1))

coefs, fits = {}, {}
for t in ("uo", "cr"):
    # ---- MIMIC-IV temporal test ----
    dev = mimic[(mimic.target == t) & (mimic.split == "development")].reset_index(drop=True)
    te = mimic[(mimic.target == t) & (mimic.split == "test")].reset_index(drop=True)
    qf, pits, th, lv = all_forecasts(t, dev, te, RNG)
    coefs[f"mimic_{t}"] = {k: np.round(v, 4).tolist() for k, v in th.items()}
    coefs[f"mimic_{t}_QR_levels"] = {f"{a}-{b} h": np.round(v, 3).tolist() for (a, b), v in lv.items()}
    loss = {m: ec.pinball(te.y.to_numpy(), q) for m, q in qf.items()}
    bs = cluster_boot(loss, te.i.to_numpy(), N_BOOT, RNG)
    rows, _ = score_rows("MIMIC-IV test", t, te, qf, {"patient": bs})
    out_scores += rows
    out_lead += lead_rows("MIMIC-IV test", t, te, qf)
    y = te.y.to_numpy()
    for m, q in qf.items():
        out_rank += [dict(cohort="MIMIC-IV test", target=t, method=m, bin=b, share=v,
                          expected=np.diff(np.r_[0, QL, 1])[b]) for b, v in enumerate(rank_hist(y, q))]
    for m, p in pits.items():
        h_, _ = np.histogram(p, bins=10, range=(0, 1))
        out_pit += [dict(cohort="MIMIC-IV test", target=t, method=m, bin=b, share=v / len(p)) for b, v in enumerate(h_)]
    # raw t0-alpha creatinine diagnostics at 1-6 h (aggregate)
    if t == "cr":
        s = (te.lead <= 6).to_numpy()
        med, w = te["t0_0.5"].to_numpy()[s], te["t0_0.9"].to_numpy()[s] - te["t0_0.1"].to_numpy()[s]
        tert = pd.qcut(te.n_cr_ctx, 3, labels=False, duplicates="drop").to_numpy()
        out_extra["t0_cr_diag"] = dict(
            ratio_median_to_last=float(np.median(med / te.pers.to_numpy()[s])),
            rel_width80_median=float(np.median(w / med)), share_width_lt5pct=float(np.mean(w / med < 0.05)),
            obs_above_median=float(np.mean(y[s] > med)), MAE_t0=float(np.mean(np.abs(y[s] - med))),
            MAE_pers=float(np.mean(np.abs(y[s] - te.pers.to_numpy()[s]))),
            n_cr_context_median=float(np.median(te.groupby("i").n_cr_ctx.first())),
            n_cr_context_iqr=[float(x) for x in np.percentile(te.groupby("i").n_cr_ctx.first(), [25, 75])],
            share_context_missing=float(1 - np.median(te.groupby("i").n_cr_ctx.first()) / 72),
            QS_by_context_tertile={str(k): dict(T0=float(loss["T0"][tert == k].mean()),
                                                PERS=float(loss["PERS"][tert == k].mean()),
                                                n_ctx_range=[int(te.n_cr_ctx[tert == k].min()),
                                                             int(te.n_cr_ctx[tert == k].max())])
                                   for k in np.unique(tert)})
    # KRT-censored sensitivity (MIMIC): refit on censored development pairs, evaluate on censored test pairs
    dev_c, te_c = dev[~dev.after_krt].reset_index(drop=True), te[~te.after_krt].reset_index(drop=True)
    qfc, _, _, _ = all_forecasts(t, dev_c, te_c, RNG)
    out_scores += [dict(r, cohort="MIMIC-IV test, KRT-censored") for r in
                   score_rows("x", t, te_c, {m: qfc[m] for m in ("PERS", "T0", "EMOS2")}, {})[0]]

    # ---- eICU transfer (fit on all MIMIC-IV) ----
    ref = mimic[mimic.target == t].reset_index(drop=True)
    te = eicu[eicu.target == t].reset_index(drop=True)
    qf, pits, th, lv = all_forecasts(t, ref, te, RNG)
    coefs[f"all_mimic_{t}"] = {k: np.round(v, 4).tolist() for k, v in th.items()}
    y = te.y.to_numpy()
    loss = {m: ec.pinball(y, q) for m, q in qf.items()}
    bsp = cluster_boot(loss, te.i.to_numpy(), N_BOOT, RNG)
    bsh = cluster_boot(loss, te.site.to_numpy(), N_BOOT, RNG)
    rows, _ = score_rows("eICU", t, te, qf, {"patient": bsp, "hospital": bsh})
    out_scores += rows
    out_lead += lead_rows("eICU", t, te, qf)
    for m, q in qf.items():
        out_rank += [dict(cohort="eICU", target=t, method=m, bin=b, share=v, expected=np.diff(np.r_[0, QL, 1])[b])
                     for b, v in enumerate(rank_hist(y, q))]
    for m, p in pits.items():
        h_, _ = np.histogram(p, bins=10, range=(0, 1))
        out_pit += [dict(cohort="eICU", target=t, method=m, bin=b, share=v / len(p)) for b, v in enumerate(h_)]
    # per hospital (>= 20 patients): coverage, share below median, skill vs persistence
    hrows = []
    for s_, g in te.groupby("site"):
        if g.i.nunique() < 20:
            continue
        sel = g.index.to_numpy()
        r = dict(target=t, site=s_, n_patients=g.i.nunique())
        for m in ("T0", "PERS", "EMOS2", "EMOS_P", "REG", "EMOS2_QR"):
            q = qf[m][sel]
            r[f"cov80_{m}"] = np.mean((q[:, 1] <= y[sel]) & (y[sel] <= q[:, 5]))
            r[f"below_med_{m}"] = np.mean(y[sel] <= q[:, 3])
            r[f"rel_{m}_vs_PERS"] = loss[m][sel].mean() / loss["PERS"][sel].mean() - 1
        hrows.append(r)
    fits[t] = pd.DataFrame(hrows)
    # KRT-censored eICU
    ref_c, te_c = ref[~ref.after_krt].reset_index(drop=True), te[~te.after_krt].reset_index(drop=True)
    qfc, _, _, _ = all_forecasts(t, ref_c, te_c, RNG)
    out_scores += [dict(r, cohort="eICU, KRT-censored") for r in
                   score_rows("x", t, te_c, {m: qfc[m] for m in ("PERS", "T0", "EMOS2")}, {})[0]]
    print(f"{t} done", flush=True)

sc = pd.DataFrame(out_scores)
sc.to_csv(R / "rev1_scores.csv", index=False)
pd.DataFrame(out_lead).to_csv(R / "rev1_by_lead.csv", index=False)
pd.DataFrame(out_rank).to_csv(R / "rev1_rank_hist.csv", index=False)
pd.DataFrame(out_pit).to_csv(R / "rev1_pit_hist.csv", index=False)
hs = pd.concat(fits.values(), ignore_index=True)
hs.to_csv(R / "rev1_hospitals.csv", index=False)
summ = {}
for t, g in hs.groupby("target"):
    summ[t] = dict(n_hospitals=int(len(g)), n_patients=int(g.n_patients.sum()))
    for m in ("T0", "PERS", "EMOS2", "EMOS_P", "REG", "EMOS2_QR"):
        summ[t][m] = dict(cov80_med=float(g[f"cov80_{m}"].median()),
                          cov80_iqr=[float(g[f"cov80_{m}"].quantile(.25)), float(g[f"cov80_{m}"].quantile(.75))],
                          cov80_range=[float(g[f"cov80_{m}"].min()), float(g[f"cov80_{m}"].max())],
                          below_med_med=float(g[f"below_med_{m}"].median()),
                          rel_vs_PERS_med=float(g[f"rel_{m}_vs_PERS"].median()),
                          rel_vs_PERS_p10_p90=[float(g[f"rel_{m}_vs_PERS"].quantile(.1)),
                                               float(g[f"rel_{m}_vs_PERS"].quantile(.9))],
                          better_than_PERS=float(np.mean(g[f"rel_{m}_vs_PERS"] < 0)))
out_extra["hospitals"] = summ
out_extra["coefs"] = coefs
(R / "rev1_extra.json").write_text(json.dumps(out_extra, indent=1))
pd.set_option("display.width", 250)
print(sc[["cohort", "target", "method", "QS", "skill_vs_PERS", "MAE_median", "cov80", "below_median", "above_q95",
          "below_q05"]].round(4).to_string(index=False))
cols = [c for c in sc.columns if c.startswith("d_vs_EMOS_P") or c.startswith("d_vs_PERS") or c.startswith("d_vs_REG")]
print(sc[sc.method == "EMOS2"][["cohort", "target"] + cols].round(4).to_string(index=False))
print(json.dumps(summ, indent=1))

# ---- figures ----------------------------------------------------------------------------------------------------------
pal = sns.color_palette("colorblind")
plt.rcParams.update({"font.size": 12})
pt = pd.DataFrame(out_pit)
fig, axes = plt.subplots(2, 4, figsize=(16, 7.5), sharey=True)
lab_t = {"uo": "Urine output", "cr": "Creatinine"}
lab_m = {"EMOS1": "EMOS, t0-alpha only", "EMOS2": "EMOS, t0-alpha + persistence", "EMOS_P": "EMOS, persistence only",
         "REG": "Regression, 6-h/24-h means" }
for r_, t in enumerate(("uo", "cr")):
    for c_, m in enumerate(("EMOS2", "EMOS1", "EMOS_P", "REG")):
        ax = axes[r_, c_]
        for k, coh in enumerate(("MIMIC-IV test", "eICU")):
            v = pt[(pt.target == t) & (pt.method == m) & (pt.cohort == coh)]
            ax.step(np.r_[v.bin.to_numpy(), 10] / 10, np.r_[v.share.to_numpy(), v.share.iloc[-1]] * 10, where="post",
                    color=pal[k], lw=2, label=coh)
        ax.axhline(1, color="grey", ls="--", lw=1)
        ax.set_title(f"{'abcdefgh'[r_ * 4 + c_]}  {lab_t[t]}: {lab_m[m]}" if m != "REG" or t == "uo" else
                     f"{'abcdefgh'[r_ * 4 + c_]}  {lab_t[t]}: regression, last/prior value", loc="left", fontsize=10)
        ax.set_xlabel("PIT value")
        if c_ == 0:
            ax.set_ylabel("Density (1 = calibrated)")
axes[0, 0].legend(frameon=False, fontsize=10)
sns.despine()
plt.tight_layout()
plt.savefig(HERE / "figures" / "emos_figureS_pit.png", dpi=300, bbox_inches="tight")

ld = pd.DataFrame(out_lead)
fig, axes = plt.subplots(2, 2, figsize=(13, 9))
mm = ["PERS", "T0", "EMOS2", "EMOS_P", "REG", "EMOS2_QR"]
names = {"PERS": "Persistence", "T0": "Raw t0-alpha", "EMOS2": "EMOS (t0-alpha + persistence)",
         "EMOS_P": "EMOS (persistence only)", "REG": "Simple regression", "EMOS2_QR": "EMOS + quantile recalibration"}
for r_, t in enumerate(("uo", "cr")):
    for c_, coh in enumerate(("MIMIC-IV test", "eICU")):
        ax = axes[r_, c_]
        for k, m in enumerate(mm):
            v = ld[(ld.target == t) & (ld.cohort == coh) & (ld.method == m)]
            ax.plot(range(len(v)), v.cov80 * 100, marker="o", lw=2, color=pal[k], label=names[m])
        n_ = ld[(ld.target == t) & (ld.cohort == coh) & (ld.method == "T0")].n_obs.to_numpy()
        ax.set_xticks(range(len(BLOCKS)), [f"{a}-{b}\n(n={n:,})" for (a, b), n in zip(BLOCKS, n_)], fontsize=9)
        ax.axhline(80, color="grey", ls="--", lw=1)
        ax.set_ylim(30, 100)
        ax.set_xlabel("Lead time after the landmark (h)")
        ax.set_ylabel("Coverage of the 80% interval (%)")
        ax.set_title(f"{'abcd'[r_ * 2 + c_]}  {lab_t[t]}, {coh}", loc="left", fontsize=12)
axes[0, 0].legend(frameon=False, fontsize=9, loc="lower left")
sns.despine()
plt.tight_layout()
plt.savefig(HERE / "figures" / "emos_figureS_leadcal.png", dpi=300, bbox_inches="tight")
print("done")
