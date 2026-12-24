"""
Step 15: performance by sex, age group and ethnicity (TRIPOD+AI items 14 and 23a).

Part 2 (recovery at day 7, creatinine < 1.5 x baseline): forecast route (multi-model EMOS), direct TabPFN classifier and
direct logistic regression, per subgroup in the MIMIC-IV temporal test set and in eICU: AUROC (bootstrap 95% CI), paired
AUROC difference forecast route - direct TabPFN, Brier score, calibration intercept (calibration-in-the-large) and slope.
The per-patient probabilities come from results/cr7_forecast_probs*.npz (11_cr7_forecast.py); patient order is
reconstructed exactly as in 11 (cohort order, endpoint assessable, test split) and checked against the stored outcome.

Part 1 (hourly forecasts): EMOS2 refitted exactly as in 09 (MIMIC-IV development years -> test years) and 10 (all
MIMIC-IV -> eICU); per subgroup the quantile score of raw t0-alpha, persistence and EMOS2 and the coverage of the 80%
interval (the calibration measure most relevant for fairness).

Subgroups: sex (female, male); age (<65, 65-79, >=80 years); ethnicity (White, Black or African American, other or
unknown; smaller groups are too small to report separately). Descriptive only; no subgroup hypothesis tests.
Outputs: results/subgroups_part2.csv, results/subgroups_part1.csv, figures/emos_figureS3_subgroups.png
"""
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns
import statsmodels.api as sm
from sklearn.metrics import brier_score_loss, roc_auc_score

import emos_core as ec

HERE = Path(__file__).resolve().parent
HOME = Path.home() / "reprodICU_output"
RNG = np.random.default_rng(2026)
N_BOOT = 1000
MODELS = {"forecast_EMOS_MULTI": "Forecast route", "direct_TabPFN_M6": "Direct TabPFN", "direct_LR_M1": "Direct LR"}


def groups(c):
    """Subgroup labels per patient (cohort rows)."""
    age = pd.cut(c.age, [0, 65, 80, 200], right=False, labels=["<65 years", "65–79 years", "≥80 years"]).astype(str)
    eth = np.where(c.ethnicity == "White", "White",
                   np.where(c.ethnicity == "Black or African American", "Black", "Other or unknown"))
    return pd.DataFrame({"Sex": np.where(c.female.astype(bool), "Female", "Male"), "Age": age, "Ethnicity": eth})


ORDER = [("All", "All"), ("Sex", "Female"), ("Sex", "Male"), ("Age", "<65 years"), ("Age", "65–79 years"),
         ("Age", "≥80 years"), ("Ethnicity", "White"), ("Ethnicity", "Black"), ("Ethnicity", "Other or unknown")]


def cal(y, p):
    p = np.clip(p, 1e-6, 1 - 1e-6)
    lp = np.log(p / (1 - p))
    slope = sm.GLM(y, sm.add_constant(lp), family=sm.families.Binomial()).fit().params[1]
    citl = sm.GLM(y, np.ones_like(lp), family=sm.families.Binomial(), offset=lp).fit().params[0]
    return citl, slope


# ---- Part 2 --------------------------------------------------------------------------------------------------------
def test_patients(tag, split_test):
    """Cohort rows of the test patients in the order used by 11_cr7_forecast.py."""
    c = pd.read_parquet(HERE / "data" / f"cohort{tag}.parquet").merge(
        pd.read_parquet(HERE / "data" / f"t0_features{tag}.parquet"), on="sid")
    c = c[c.y_cr7.notna()].reset_index(drop=True)
    if split_test:
        c = c[c.split == "test"].reset_index(drop=True)
    return c


rows2 = []
for tag, cname, coh_tag, split_test in (("_all", "MIMIC-IV test", "_all", True),
                                         ("_all_eicu", "eICU", "_all_eicu", False)):
    z = np.load(HERE / "results" / f"cr7_forecast_probs{tag}.npz")
    y = z["1.5__y"].astype(int)
    c = test_patients(coh_tag, split_test)
    assert len(c) == len(y), (len(c), len(y))
    agree = np.mean(c.y_cr7.astype(int).to_numpy() == y)
    assert agree > 0.99, agree                     # same patients in the same order as in 11
    print(f"{cname}: n={len(y)}, patient order verified (agreement with stored endpoint {agree:.4f})")
    g = groups(c)
    for var, lev in ORDER:
        idx = np.arange(len(y)) if var == "All" else np.flatnonzero(g[var].to_numpy() == lev)
        yy = y[idx]
        boots = [b for b in (RNG.integers(0, len(idx), len(idx)) for _ in range(N_BOOT)) if 0 < yy[b].sum() < len(b)]
        ref = z["1.5__direct_TabPFN_M6"][idx]
        ref_b = np.array([roc_auc_score(yy[b], ref[b]) for b in boots])
        for m, mname in MODELS.items():
            p = z[f"1.5__{m}"][idx]
            ab = np.array([roc_auc_score(yy[b], p[b]) for b in boots])
            citl, slope = cal(yy, p)
            rows2.append(dict(cohort=cname, variable=var, group=lev, model=mname, n=len(idx), recovered=int(yy.sum()),
                              AUROC=roc_auc_score(yy, p), AUROC_lo=np.percentile(ab, 2.5),
                              AUROC_hi=np.percentile(ab, 97.5),
                              dAUROC=roc_auc_score(yy, p) - roc_auc_score(yy, ref),
                              d_lo=np.percentile(ab - ref_b, 2.5), d_hi=np.percentile(ab - ref_b, 97.5),
                              Brier=brier_score_loss(yy, p), cal_intercept=citl, cal_slope=slope,
                              mean_pred=p.mean(), observed=yy.mean()))
p2 = pd.DataFrame(rows2)
p2.to_csv(HERE / "results" / "subgroups_part2.csv", index=False)
pd.set_option("display.width", 250)
print(p2[p2.model == "Forecast route"].round(3).to_string(index=False))

# ---- Part 1 --------------------------------------------------------------------------------------------------------
mimic, _ = ec.load_pairs("_all", HOME / "reprodICU_mimic4")
eicu, _ = ec.load_pairs("_all_eicu", HOME / "reprodICU_eicu")
gm = groups(pd.read_parquet(HERE / "data" / "cohort_all.parquet"))
ge = groups(pd.read_parquet(HERE / "data" / "cohort_all_eicu.parquet"))
rows1 = []
for cname, fit_on, te_all, g in (("MIMIC-IV test", mimic[mimic.split == "development"], mimic[mimic.split == "test"], gm),
                                  ("eICU", mimic, eicu, ge)):
    for t in ("uo", "cr"):
        fit = fit_on[fit_on.target == t].reset_index(drop=True)
        te = te_all[te_all.target == t].reset_index(drop=True)
        th, _ = ec.fit_emos(t, fit, True)
        qf = {"EMOS2": ec.emos_quantiles(t, te, th, True), "T0": ec.t0_quantiles(te),
              "PERS": ec.pers_quantiles(t, fit, te)}
        y = te.y.to_numpy()
        gi = g.iloc[te.i.to_numpy()].reset_index(drop=True)
        for var, lev in ORDER:
            m = np.ones(len(te), bool) if var == "All" else (gi[var].to_numpy() == lev)
            r = dict(cohort=cname, target=t, variable=var, group=lev, n_obs=int(m.sum()),
                     n_patients=int(te.i[m].nunique()))
            for k, q in qf.items():
                r[f"QS_{k}"] = ec.pinball(y[m], q[m]).mean()
                r[f"cov80_{k}"] = np.mean((q[m, 1] <= y[m]) & (y[m] <= q[m, 5]))
            r["skill_EMOS2_vs_PERS"] = 1 - r["QS_EMOS2"] / r["QS_PERS"]
            rows1.append(r)
p1 = pd.DataFrame(rows1)
p1.to_csv(HERE / "results" / "subgroups_part1.csv", index=False)
print(p1[["cohort", "target", "variable", "group", "n_patients", "QS_T0", "QS_PERS", "QS_EMOS2", "cov80_T0",
          "cov80_EMOS2"]].round(3).to_string(index=False))

# ---- figure: AUROC and calibration intercept by subgroup (Part 2) and 80% coverage (Part 1) ------------------------
plt.rcParams.update({"font.size": 12})
pal = sns.color_palette("colorblind")
col = {"Forecast route": pal[0], "Direct TabPFN": pal[1], "Direct LR": pal[2]}
fig, axes = plt.subplots(2, 3, figsize=(17, 12))
ylab = [f"{lev}" if var == "All" else f"{var}: {lev}" for var, lev in ORDER]
for r_, cname in enumerate(("MIMIC-IV test", "eICU")):
    d = p2[p2.cohort == cname]
    for j, (metric, lo, hi, xl, ref_x) in enumerate((("AUROC", "AUROC_lo", "AUROC_hi", "AUROC (95% CI)", None),
                                                      ("cal_intercept", None, None, "Calibration intercept", 0.0))):
        ax = axes[r_, j]
        for k, (mname, off) in enumerate(zip(MODELS.values(), (-0.22, 0, 0.22))):
            dm = d[d.model == mname].set_index(["variable", "group"]).loc[ORDER]
            ypos = np.arange(len(ORDER)) + off
            ax.scatter(dm[metric], ypos, color=col[mname], s=36, zorder=3, label=mname)
            if lo:
                ax.hlines(ypos, dm[lo], dm[hi], color=col[mname], lw=1.5)
        if ref_x is not None:
            ax.axvline(ref_x, color="black", lw=1, ls="--")
        ax.set_xlabel(xl)
        n_lab = d[d.model == "Forecast route"].set_index(["variable", "group"]).loc[ORDER]
        ax.set_yticks(np.arange(len(ORDER)))
        ax.set_yticklabels([f"{l} (n={n:,})" for l, n in zip(ylab, n_lab.n)] if j == 0 else [])
        ax.set_title(f"{cname}: recovery at day 7")
    ax = axes[r_, 2]
    d1 = p1[p1.cohort == cname]
    for t, mk, name in (("uo", "o", "Urine output"), ("cr", "s", "Creatinine")):
        dd = d1[d1.target == t].set_index(["variable", "group"]).loc[ORDER]
        ypos = np.arange(len(ORDER)) + (-0.15 if t == "uo" else 0.15)
        ax.scatter(dd.cov80_T0, ypos, marker=mk, facecolors="none", edgecolors="grey", s=40,
                   label=f"{name}: raw t0-alpha")
        ax.scatter(dd.cov80_EMOS2, ypos, marker=mk, color=pal[0], s=40, label=f"{name}: EMOS")
    ax.axvline(0.8, color="black", lw=1, ls="--")
    ax.set_yticks(np.arange(len(ORDER)))
    ax.set_yticklabels([])
    ax.set_xlabel("Coverage of the 80% interval")
    ax.set_title(f"{cname}: hourly forecasts")
    for a, lab in zip(axes[r_], "ABC" if r_ == 0 else "DEF"):
        a.text(-0.02 if a is not axes[r_, 0] else -0.55, 1.03, lab, transform=a.transAxes, fontsize=15,
               fontweight="bold")
for a in axes.flat:
    a.set_ylim(len(ORDER) - 0.5, -0.5)
axes[1, 0].legend(frameon=False, fontsize=11, loc="upper center", bbox_to_anchor=(0.5, -0.12), ncol=3)
axes[1, 2].legend(frameon=False, fontsize=10, loc="upper center", bbox_to_anchor=(0.5, -0.12), ncol=2)
sns.despine()
plt.tight_layout()
plt.savefig(HERE / "figures" / "emos_figureS3_subgroups.png", dpi=300, bbox_inches="tight")
print("saved figures/emos_figureS3_subgroups.png")
