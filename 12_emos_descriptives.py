"""
Step 12: descriptive statistics for the EMOS manuscript (aggregates only).

Cohorts: MIMIC-IV development years, MIMIC-IV test years, eICU (all-ICU AKI cohorts at risk at the 48-h landmark,
data/cohort_all*.parquet from 01_build_cohort.py).
1. Histograms of all continuous variables per cohort (visual distribution assessment; no normality tests).
   Decision rule (CLAUDE.md): n >= 100 and roughly symmetric -> mean (SD); skewed / floor effects -> median (IQR).
2. Table 1 (no hypothesis tests: the cohorts are described, not compared).
3. Verification data volume per patient (observed urine hours and creatinine values after the landmark).
Outputs: results/emos_table1.csv, figures/emos_histograms.png
"""
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
m = pd.read_parquet(HERE / "data" / "cohort_all.parquet")
e = pd.read_parquet(HERE / "data" / "cohort_all_eicu.parquet")
COH = {"MIMIC-IV development": m[m.split == "development"].copy(), "MIMIC-IV test": m[m.split == "test"].copy(),
       "eICU": e.copy()}
for d in COH.values():
    d["uo_24_48"] = d["uo_mean_24_48"]
    d["cr_L_ratio_"] = d["cr_L_ratio"]

# continuous variables: (column, label, summary) ; summary decided from the histograms (see Methods)
CONT = [("age", "Age, years", "median"),
        ("weight", "Body weight, kg", "median"),
        ("baseline_cr", "Baseline creatinine, mg/dl", "median"),
        ("baseline_egfr", "Baseline eGFR, ml/min/1.73 m²", "mean"),
        ("cr_L", "Creatinine at the landmark, mg/dl", "median"),
        ("cr_L_ratio_", "Creatinine at the landmark / baseline", "median"),
        ("uo_24_48", "Urine output 24-48 h after AKI onset, ml/kg/h", "median"),
        ("vasopressor_hours", "Vasopressor infusion before the landmark, h", "categorical")]   # 0 or ~48 h: n (%)

# ---- 1. histograms ------------------------------------------------------------------------------------------------
# two files of four variables each, so that each part fits on one page of the supplement
for part in (1, 2):
    sub = CONT[4 * (part - 1):4 * part]
    fig, axes = plt.subplots(len(sub), 3, figsize=(13, 2.6 * len(sub)))
    for r, (col, lab, _) in enumerate(sub):
        for k, (name, d) in enumerate(COH.items()):
            v = d[col].dropna()
            hi = v.quantile(0.995)
            axes[r, k].hist(v.clip(upper=hi), bins=40, color="steelblue", edgecolor="black", linewidth=0.3)
            axes[r, k].set_title(f"{name} (n={len(v):,})", fontsize=10)
            axes[r, k].set_xlabel(lab + (" (top 0.5% truncated)" if v.max() > hi else ""), fontsize=9)
            axes[r, k].set_ylabel("Patients", fontsize=9)
            axes[r, k].spines[["top", "right"]].set_visible(False)
    plt.tight_layout()
    plt.savefig(HERE / "figures" / f"emos_histograms_{part}.png", dpi=300, bbox_inches="tight")
    plt.close(fig)


# ---- 2. Table 1 ---------------------------------------------------------------------------------------------------
def fmt_cont(v, how):
    v = v.dropna()
    if how == "mean":
        return f"{v.mean():.1f} ({v.std():.1f})"
    return f"{v.median():.2f} ({v.quantile(.25):.2f}–{v.quantile(.75):.2f})" if v.median() < 10 else \
        f"{v.median():.0f} ({v.quantile(.25):.0f}–{v.quantile(.75):.0f})"


def fmt_cat(mask):
    return f"{int(mask.sum()):,} ({100 * mask.mean():.1f})"


rows = [("Patients, n", {n: f"{len(d):,}" for n, d in COH.items()}),
        ("Hospitals, n", {n: f"{d.care_site.nunique():,}" for n, d in COH.items()}),
        ("Admission years", {"MIMIC-IV development": "before 2017 (anchor year group)",
                             "MIMIC-IV test": "2017 or later (anchor year group)", "eICU": "2014–2015"})]
for col, lab, how in CONT[:2]:
    rows.append((lab + (", mean (SD)" if how == "mean" else ", median (IQR)"),
                 {n: fmt_cont(d[col], how) for n, d in COH.items()}))
rows.append(("Female sex, n (%)", {n: fmt_cat(d.female.astype(bool)) for n, d in COH.items()}))
rows.append(("Pre-admission baseline creatinine available, n (%)",
             {n: fmt_cat(d.baseline_pre_admission.astype(bool)) for n, d in COH.items()}))
for col, lab, how in CONT[2:-1]:
    rows.append((lab + (", mean (SD)" if how == "mean" else ", median (IQR)"),
                 {n: fmt_cont(d[col], how) for n, d in COH.items()}))
rows.append(("Any vasopressor infusion before the landmark, n (%)",
             {n: fmt_cat(d.vasopressor_hours > 0) for n, d in COH.items()}))
rows.append(("AKI criterion at onset, n (%)", {n: "" for n in COH}))
for k, lab in (("creatinine", "  Creatinine only"), ("urine", "  Urine output only"), ("both", "  Both")):
    rows.append((lab, {n: fmt_cat(d.aki_type == k) for n, d in COH.items()}))
rows.append(("KDIGO stage at the landmark, n (%)", {n: "" for n in COH}))
for s in (1, 2, 3):
    rows.append((f"  Stage {s}", {n: fmt_cat(d.stage_L == s) for n, d in COH.items()}))
rows.append(("Day-7 outcome (cr7 endpoint), n (%)", {n: "" for n in COH}))
for k, lab in (("recovered", "  Recovered (creatinine <1.5× baseline)"), ("creatinine", "  Creatinine ≥1.5× baseline"),
               ("death", "  Death by day 7"), ("rrt", "  Kidney replacement therapy by day 7"),
               ("no_creatinine_after_L", "  Not assessable (no creatinine after the landmark)")):
    rows.append((lab, {n: fmt_cat(d.outcome7_detail == k) for n, d in COH.items()}))
t1 = pd.DataFrame([{"Characteristic": r, **v} for r, v in rows])
t1.to_csv(HERE / "results" / "emos_table1.csv", index=False)
print(t1.to_string(index=False))

# ---- 3. verification data per patient -----------------------------------------------------------------------------
for tag, name in (("_all", "MIMIC-IV"), ("_all_eicu", "eICU")):
    p = pd.read_parquet(HERE / "data" / f"emos_pairs{tag}.parquet")
    for t in ("uo", "cr"):
        g = p[p.target == t].groupby("i").size()
        print(f"{name} {t}: patients {len(g):,}, per patient median {g.median():.0f} (IQR {g.quantile(.25):.0f}-"
              f"{g.quantile(.75):.0f})")
