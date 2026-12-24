"""
Step 10: transfer of the EMOS post-processing from MIMIC-IV to eICU, and local refitting with small site samples.

A. Transfer. All post-processors are fitted on ALL MIMIC-IV patients (development + test years) and applied unchanged
   to every eICU patient: PERS_M (persistence + MIMIC error quantiles), T0 (raw), EMOS1_M (t0 only), EMOS2_M
   (t0 + persistence). Patient-cluster bootstrap CIs; per-hospital skill of EMOS2_M vs T0 and vs PERS_M.
B. Small-site refit. eICU hospitals with >= MIN_SITE patients that have urine (or creatinine) pairs. For each hospital,
   n_fit patients are drawn at random (n_fit in 10, 25, 50, 100; 100 only if >= n_fit + 50 patients remain), the rest
   of that hospital is the local test set. Compared on the same local test patients:
     EMOS2_M       transferred MIMIC model, no local data
     SHIFT         MIMIC model + 2 local parameters (location and log-spread intercepts)
     LOCAL         full EMOS2 refit on the local sample only (8 parameters)
     T0            raw forecast
   R repetitions per hospital and n_fit. Summary: median (IQR) across hospitals of the per-hospital mean relative QS
   change vs EMOS2_M, share of hospitals improved, coverage of the 80% interval.
Outputs (aggregates only): results/emos_transfer_eicu.csv, emos_transfer_sites_eicu.csv, emos_smallsite_eicu.csv,
   emos_smallsite_summary_eicu.csv, figures/emos_transfer_eicu.png
"""
import os
import zlib
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns
from joblib import Parallel, delayed

import emos_core as ec

HERE = Path(__file__).resolve().parent
HOME = Path.home() / "reprodICU_output"
N_BOOT = int(os.environ.get("N_BOOT", 1000))
R = int(os.environ.get("N_REP", 20))
MIN_SITE = int(os.environ.get("MIN_SITE", 100))
N_FITS = [10, 25, 50, 100]
MIN_TEST = 50
RNG = np.random.default_rng(2026)
TARGETS = {"uo": "Urine output (ml/kg/h)", "cr": "Serum creatinine (mg/dl)"}

ec.check_crps()
mimic, info_m = ec.load_pairs("_all", HOME / "reprodICU_mimic4")
eicu, info_e = ec.load_pairs("_all_eicu", HOME / "reprodICU_eicu")
print("pairs (all / with persistence) MIMIC:", info_m, " eICU:", info_e)
print("eICU patients with pairs:", eicu.groupby("target").i.nunique().to_dict(),
      " hospitals:", eicu.groupby("target").site.nunique().to_dict())


def boot_mean(loss, pid, n_boot):
    upid, idx = np.unique(pid, return_inverse=True)
    sums = {m: np.bincount(idx, l) for m, l in loss.items()}
    cnt = np.bincount(idx)
    out = {m: np.empty(n_boot) for m in loss}
    for b in range(n_boot):
        w = np.bincount(RNG.integers(0, len(upid), len(upid)), minlength=len(upid))
        for m in loss:
            out[m][b] = (w * sums[m]).sum() / (w * cnt).sum()
    return out, len(upid)


# ---- A. transfer --------------------------------------------------------------------------------------------------
rows, site_rows, theta_M = [], [], {}
for t in TARGETS:
    ref = mimic[mimic.target == t].reset_index(drop=True)
    te = eicu[eicu.target == t].reset_index(drop=True)
    th1, _ = ec.fit_emos(t, ref, False)
    th2, _ = ec.fit_emos(t, ref, True)
    theta_M[t] = th2
    y = te.y.to_numpy()
    qf = {"PERS_M": ec.pers_quantiles(t, ref, te), "T0": ec.t0_quantiles(te),
          "EMOS1_M": ec.emos_quantiles(t, te, th1, False), "EMOS2_M": ec.emos_quantiles(t, te, th2, True)}
    loss = {m: ec.pinball(y, q) for m, q in qf.items()}
    bs, n_pat = boot_mean(loss, te.i.to_numpy(), N_BOOT)
    for m, q in qf.items():
        r = dict(target=t, method=m, n_obs=len(y), n_patients=n_pat, n_hospitals=te.site.nunique(),
                 QS=loss[m].mean(), QS_lo=np.percentile(bs[m], 2.5), QS_hi=np.percentile(bs[m], 97.5),
                 skill_vs_PERS=1 - loss[m].mean() / loss["PERS_M"].mean(),
                 cov80=np.mean((q[:, 1] <= y) & (y <= q[:, 5])), cov90=np.mean((q[:, 0] <= y) & (y <= q[:, 6])))
        for refm in ("T0", "PERS_M"):
            if m != refm:
                d = bs[m] - bs[refm]
                r[f"dQS_vs_{refm}"] = loss[m].mean() - loss[refm].mean()
                r[f"dQS_vs_{refm}_lo"], r[f"dQS_vs_{refm}_hi"] = np.percentile(d, [2.5, 97.5])
        rows.append(r)
    # per hospital: relative QS change of EMOS2_M vs T0 and vs PERS_M
    for s, g in te.groupby("site"):
        sel = g.index.to_numpy()
        if g.i.nunique() < 20:
            continue
        qs_ = {m: loss[m][sel].mean() for m in loss}
        site_rows.append(dict(target=t, site=s, n_patients=g.i.nunique(), n_obs=len(g),
                              rel_vs_T0=qs_["EMOS2_M"] / qs_["T0"] - 1, rel_vs_PERS=qs_["EMOS2_M"] / qs_["PERS_M"] - 1,
                              cov80_EMOS2_M=np.mean((qf["EMOS2_M"][sel, 1] <= y[sel]) & (y[sel] <= qf["EMOS2_M"][sel, 5])),
                              cov80_T0=np.mean((qf["T0"][sel, 1] <= y[sel]) & (y[sel] <= qf["T0"][sel, 5]))))
tr = pd.DataFrame(rows)
sites = pd.DataFrame(site_rows)
tr.to_csv(HERE / "results" / "emos_transfer_eicu.csv", index=False)
sites.to_csv(HERE / "results" / "emos_transfer_sites_eicu.csv", index=False)
pd.set_option("display.width", 250)
print("\n=== A. MIMIC-IV -> eICU transfer ===")
print(tr[["target", "method", "n_obs", "n_patients", "n_hospitals", "QS", "QS_lo", "QS_hi", "skill_vs_PERS", "cov80",
          "cov90", "dQS_vs_T0_lo", "dQS_vs_T0_hi", "dQS_vs_PERS_M_lo", "dQS_vs_PERS_M_hi"]].round(4).to_string(index=False))
print("\nper hospital (>=20 patients): EMOS2_M better than T0 / PERS_M in")
for t, g in sites.groupby("target"):
    print(f"  {t}: {len(g)} hospitals; vs T0 {np.mean(g.rel_vs_T0 < 0):.0%} (median {g.rel_vs_T0.median():+.1%}); "
          f"vs PERS {np.mean(g.rel_vs_PERS < 0):.0%} (median {g.rel_vs_PERS.median():+.1%}); "
          f"cov80 median EMOS2_M {g.cov80_EMOS2_M.median():.2f} vs T0 {g.cov80_T0.median():.2f}")


# ---- B. small-site refit ------------------------------------------------------------------------------------------
def one_rep(t, s, n_fit, rep, g, th_M):
    rng = np.random.default_rng(zlib.crc32(f"{t}|{s}|{n_fit}|{rep}".encode()))
    pats = g.i.unique()
    fit_p = rng.choice(pats, n_fit, replace=False)
    fit = g[g.i.isin(fit_p)].reset_index(drop=True)
    te = g[~g.i.isin(fit_p)].reset_index(drop=True)
    y = te.y.to_numpy()
    qf = {"EMOS2_M": ec.emos_quantiles(t, te, th_M, True), "T0": ec.t0_quantiles(te)}
    try:
        qf["SHIFT"] = ec.emos_quantiles(t, te, ec.fit_shift(t, fit, th_M, True), True)
    except Exception:
        qf["SHIFT"] = None
    try:
        qf["LOCAL"] = ec.emos_quantiles(t, te, ec.fit_emos(t, fit, True)[0], True)
    except Exception:
        qf["LOCAL"] = None
    out = []
    for m, q in qf.items():
        if q is None or not np.isfinite(q).all():
            continue
        out.append(dict(target=t, site=s, n_fit=n_fit, rep=rep, method=m, n_test_patients=len(pats) - n_fit,
                        QS=ec.pinball(y, q).mean(), cov80=np.mean((q[:, 1] <= y) & (y <= q[:, 5]))))
    return out


jobs = []
for t in TARGETS:
    e = eicu[eicu.target == t]
    for s, g in e.groupby("site"):
        npat = g.i.nunique()
        if npat < MIN_SITE:
            continue
        for n_fit in N_FITS:
            if npat - n_fit < MIN_TEST:
                continue
            for rep in range(R):
                jobs.append((t, s, n_fit, rep, g.reset_index(drop=True)))
print(f"\n=== B. small-site refit: {len(jobs)} fits ===")
res = Parallel(n_jobs=min(24, os.cpu_count()))(delayed(one_rep)(t, s, n, r, g, theta_M[t]) for t, s, n, r, g in jobs)
ss = pd.DataFrame([x for o in res for x in o])
ss.to_csv(HERE / "results" / "emos_smallsite_eicu.csv", index=False)

# per hospital mean over repetitions, relative to the transferred model on the same test patients
w = ss.pivot_table(index=["target", "site", "n_fit", "rep"], columns="method", values="QS").reset_index()
for m in ("SHIFT", "LOCAL", "T0"):
    w[f"rel_{m}"] = w[m] / w["EMOS2_M"] - 1
hs = w.groupby(["target", "site", "n_fit"])[[c for c in w.columns if c.startswith("rel_")]].mean().reset_index()
cv = ss.groupby(["target", "site", "n_fit", "method"]).cov80.mean().reset_index()
summ = []
for (t, n), g in hs.groupby(["target", "n_fit"]):
    for m in ("SHIFT", "LOCAL", "T0"):
        v = g[f"rel_{m}"].dropna()
        cm = cv[(cv.target == t) & (cv.n_fit == n) & (cv.method == m)].cov80
        summ.append(dict(target=t, n_fit=n, method=m, n_hospitals=len(v), median_rel_QS=v.median(),
                         q25=v.quantile(.25), q75=v.quantile(.75), share_better_than_transfer=np.mean(v < 0),
                         median_cov80=cm.median()))
    cm = cv[(cv.target == t) & (cv.n_fit == n) & (cv.method == "EMOS2_M")].cov80
    summ.append(dict(target=t, n_fit=n, method="EMOS2_M", n_hospitals=len(cm), median_rel_QS=0.0, q25=0.0, q75=0.0,
                     share_better_than_transfer=np.nan, median_cov80=cm.median()))
summ = pd.DataFrame(summ)
summ.to_csv(HERE / "results" / "emos_smallsite_summary_eicu.csv", index=False)
print(summ.round(3).to_string(index=False))

# ---- figure -------------------------------------------------------------------------------------------------------
pal = sns.color_palette("colorblind")
fig, axes = plt.subplots(2, 2, figsize=(12, 9))
for row, t in enumerate(TARGETS):
    g = sites[sites.target == t]
    ax = axes[row, 0]
    long = pd.concat([pd.DataFrame({"comparison": f"vs raw t0", "rel": g.rel_vs_T0 * 100}),
                      pd.DataFrame({"comparison": f"vs persistence", "rel": g.rel_vs_PERS * 100})])
    order = ["vs raw t0", "vs persistence"]
    lab = {o: f"EMOS (MIMIC)\n{o}\n(n={len(g)} hospitals)" for o in order}
    long["lab"] = long.comparison.map(lab)
    sns.violinplot(data=long, x="lab", y="rel", order=[lab[o] for o in order], inner=None, ax=ax,
                   palette=pal[:2], hue="lab", legend=False, cut=0, linewidth=1.2)
    sns.stripplot(data=long, x="lab", y="rel", order=[lab[o] for o in order], color="black", alpha=.5, size=4, ax=ax)
    for k, o in enumerate(order):
        ax.hlines(long[long.comparison == o].rel.median(), k - .3, k + .3, color="black", lw=2)
    ax.axhline(0, color="grey", ls="--", lw=1)
    ax.set_xlabel("")
    ax.set_ylabel("Change in quantile score per hospital (%)\n(below 0 = transferred EMOS better)", fontsize=11)
    ax.set_title(f"{'ac'[row]}  {TARGETS[t]}: MIMIC-IV EMOS applied to eICU", loc="left", fontsize=12)
    ax = axes[row, 1]
    g = summ[(summ.target == t) & (summ.method != "EMOS2_M")]
    for k, m in enumerate(("SHIFT", "LOCAL", "T0")):
        v = g[g.method == m].sort_values("n_fit")
        ax.plot(v.n_fit, v.median_rel_QS * 100, marker="o", color=pal[k + 2], lw=2,
                label={"SHIFT": "MIMIC EMOS + 2 local parameters", "LOCAL": "EMOS fitted locally only",
                       "T0": "raw t0"}[m])
        ax.fill_between(v.n_fit, v.q25 * 100, v.q75 * 100, color=pal[k + 2], alpha=.15)
    ax.axhline(0, color="grey", ls="--", lw=1)
    nh = g.groupby("n_fit").n_hospitals.max()
    ax.set_xscale("log")
    ax.set_xticks(nh.index, [f"{n}\n({h} hosp.)" for n, h in nh.items()])
    ax.set_xlabel("Local patients used for fitting", fontsize=12)
    ax.set_ylabel("Change in quantile score vs\ntransferred MIMIC EMOS (%, median, IQR)", fontsize=11)
    ax.set_title(f"{'bd'[row]}  {TARGETS[t]}: small-site refit", loc="left", fontsize=12)
    if row == 0:
        ax.legend(frameon=False, fontsize=10)
sns.despine()
plt.tight_layout()
plt.savefig(HERE / "figures" / "emos_transfer_eicu.png", dpi=300, bbox_inches="tight")
print("done")
