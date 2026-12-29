"""
Step 13: manuscript figures that are rendered from saved aggregate results (no patient-level data).
  Figure 1  study design (schematic)
  Figure 3  MIMIC-IV -> eICU transfer (per-hospital change, Wilcoxon signed-rank test against 0, star notation) and
            small-site refit learning curves (from results/emos_transfer_sites_eicu.csv, emos_smallsite_summary_eicu.csv)
Figure 2 (09_emos_part1.py), Figures 4-5 (11_cr7_forecast.py) are produced by the analysis scripts.
"""
import json
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch
from scipy.stats import wilcoxon

HERE = Path(__file__).resolve().parent
FIG, RES = HERE / "figures", HERE / "results"
plt.rcParams.update({"font.size": 12})
pal = sns.color_palette("colorblind")


def stars(p):
    return "***" if p < 0.001 else "**" if p < 0.01 else "*" if p < 0.05 else "ns"


# ---- Figure 1: study design ---------------------------------------------------------------------------------------
fig, ax = plt.subplots(figsize=(14, 7.6))
ax.set_xlim(0, 14)
ax.set_ylim(0, 7.6)
ax.axis("off")


def box(x, y, w, h, text, color, fs=10.5, weight="normal"):
    ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.05,rounding_size=0.12", fc=(*color, 0.18),
                                ec=color, lw=1.6))
    ax.text(x + w / 2, y + h / 2, text, ha="center", va="center", fontsize=fs, weight=weight, wrap=True)


def arrow(x1, y1, x2, y2):
    ax.add_patch(FancyArrowPatch((x1, y1), (x2, y2), arrowstyle="-|>", mutation_scale=16, lw=1.5, color="0.3"))


# timeline
ax.plot([0.6, 13.4], [6.55, 6.55], color="0.3", lw=2)
for x, lab in ((0.9, "ICU AKI onset\n(time zero, KDIGO)"), (4.3, "48-h landmark\n(forecast issued)"), (13.1, "Day 7")):
    ax.plot([x, x], [6.45, 6.65], color="0.3", lw=2)
    ax.text(x, 6.85, lab, ha="center", va="bottom", fontsize=10.5)
ax.text(2.6, 6.2, "context: hourly urine output, creatinine,\ndiuretics, vasopressors, fluid balance, MAP", ha="center",
        va="top", fontsize=9.5, color="0.25")
ax.text(8.7, 6.2, "forecast horizon 1–120 h: hourly urine output and creatinine;\nday-7 creatinine (cr7 endpoint)",
        ha="center", va="top", fontsize=9.5, color="0.25")
# data
box(0.3, 3.9, 3.3, 1.55, "reprodICU-harmonised data\nMIMIC-IV: 7,145 patients\ndevelopment <2017: 4,262\n"
    "test ≥2017: 2,883\neICU: 5,152 patients\n(123 hospitals)", pal[7], fs=9.5)
# part 1
box(4.3, 3.9, 2.6, 1.55, "Part 1 raw forecast\nt0-alpha zero-shot\n7 quantiles per hour", pal[1], fs=10)
box(7.4, 3.9, 2.8, 1.55, "EMOS post-processing\nlog-normal (creatinine)\nzero-censored (urine)\nminimum-CRPS fit", pal[2],
    fs=10)
box(10.7, 3.9, 3.0, 1.55, "Evaluation\nquantile score, coverage\ntemporal test (MIMIC-IV)\ntransfer to eICU\n"
    "small-site refit\n(10–100 local patients)", pal[0], fs=9.5)
arrow(3.65, 4.67, 4.25, 4.67)
arrow(6.95, 4.67, 7.35, 4.67)
arrow(10.25, 4.67, 10.65, 4.67)
# part 2
box(4.3, 1.0, 2.6, 2.2, "Part 2 forecasters of\nday-7 creatinine\n• persistence\n• t0-alpha\n• linear regression\n"
    "• TabPFN regressor", pal[1], fs=10)
box(7.4, 1.0, 2.8, 2.2, "Multi-model EMOS\n→ distribution of\nlog(day-7 creatinine /\nbaseline)\n× P(alive, no KRT)",
    pal[2], fs=10)
box(10.7, 1.0, 3.0, 2.2, "P(recovery) at any threshold\n(<1.5× and <2.0× baseline)\nvs direct classifiers\n"
    "(logistic regression, TabPFN)\nAUROC, Brier, calibration", pal[0], fs=9.5)
arrow(3.65, 4.2, 4.25, 2.3)
arrow(6.95, 2.1, 7.35, 2.1)
arrow(10.25, 2.1, 10.65, 2.1)
ax.text(0.3, 0.45, "EMOS, ensemble model output statistics; CRPS, continuous ranked probability score; KRT, kidney "
        "replacement therapy; MAP, mean arterial pressure.", fontsize=9, color="0.3")
plt.savefig(FIG / "emos_figure1_design.png", dpi=300, bbox_inches="tight")
plt.close()

# ---- Figure 3: transfer and small-site refit ----------------------------------------------------------------------
sites = pd.read_csv(RES / "emos_transfer_sites_eicu.csv")
summ = pd.read_csv(RES / "emos_smallsite_summary_eicu.csv")
TARGETS = {"uo": "Urine output", "cr": "Serum creatinine"}
tests = {}
fig, axes = plt.subplots(2, 2, figsize=(13, 10))
for row, t in enumerate(TARGETS):
    g = sites[sites.target == t]
    ax = axes[row, 0]
    order = ["vs raw t0-alpha", "vs persistence"]
    lab = {o: f"Transferred EMOS\n{o}\n(n={len(g)} hospitals)" for o in order}
    long = pd.concat([pd.DataFrame({"lab": lab[order[0]], "rel": g.rel_vs_T0 * 100}),
                      pd.DataFrame({"lab": lab[order[1]], "rel": g.rel_vs_PERS * 100})])
    sns.violinplot(data=long, x="lab", y="rel", order=[lab[o] for o in order], inner=None, ax=ax, cut=0,
                   palette=pal[:2], hue="lab", legend=False, linewidth=1.2)
    sns.stripplot(data=long, x="lab", y="rel", order=[lab[o] for o in order], color="black", alpha=.5, size=4,
                  jitter=True, ax=ax)
    top = long.rel.max()
    for k, (o, col) in enumerate(zip(order, ("rel_vs_T0", "rel_vs_PERS"))):
        v = g[col].to_numpy() * 100
        ax.hlines(np.median(v), k - .3, k + .3, color="black", lw=2.5)
        p = wilcoxon(v).pvalue
        tests[f"{t}_{col}"] = dict(n_hospitals=len(v), median_pct=float(np.median(v)), p=float(p))
        ax.text(k, top + 2, stars(p), ha="center", va="bottom", fontsize=14)
    ax.set_ylim(long.rel.min() - 3, top + 7)
    ax.axhline(0, color="grey", ls="--", lw=1)
    ax.set_xlabel("")
    ax.set_ylabel("Change in quantile score per hospital, %\n(below 0: transferred EMOS better)", fontsize=12)
    ax.set_title(f"{'ac'[row]}  {TARGETS[t]}: MIMIC-IV EMOS applied unchanged to eICU", loc="left", fontsize=12)
    ax = axes[row, 1]
    s = summ[(summ.target == t) & (summ.method != "EMOS2_M")]
    for k, (m, name) in enumerate((("SHIFT", "MIMIC-IV EMOS + 2 local parameters"),
                                   ("LOCAL", "EMOS fitted on local patients only"), ("T0", "Raw t0-alpha"))):
        v = s[s.method == m].sort_values("n_fit")
        ax.plot(v.n_fit, v.median_rel_QS * 100, marker="o", color=pal[k + 2], lw=2, label=name)
        ax.fill_between(v.n_fit, v.q25 * 100, v.q75 * 100, color=pal[k + 2], alpha=.15)
    ax.axhline(0, color="grey", ls="--", lw=1)
    nh = s.groupby("n_fit").n_hospitals.max()
    ax.set_xscale("log")
    ax.set_xticks(nh.index, [f"{n}\n({h} hospitals)" for n, h in nh.items()], fontsize=11)
    ax.minorticks_off()
    ax.set_xlabel("Local patients used for fitting", fontsize=12)
    ax.set_ylabel("Change in quantile score vs transferred\nMIMIC-IV EMOS, % (median, IQR)", fontsize=12)
    ax.set_title(f"{'bd'[row]}  {TARGETS[t]}: refitting at small sites", loc="left", fontsize=12)
    if row == 0:
        ax.legend(frameon=False, fontsize=10.5)
sns.despine()
plt.tight_layout()
plt.savefig(FIG / "emos_figure3_transfer.png", dpi=300, bbox_inches="tight")
(RES / "emos_transfer_site_tests_eicu.json").write_text(json.dumps(tests, indent=1))
print(json.dumps(tests, indent=1))
