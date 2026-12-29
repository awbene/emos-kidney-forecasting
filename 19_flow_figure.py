"""
Step 19 (revision): flow diagram of both cohorts (Supplementary Figure S4) from results/flow_all.json and
results/flow_all_eicu.json (aggregate counts written by 01_build_cohort.py).
Output: figures/emos_figureS4_flow.png
"""
import json
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

HERE = Path(__file__).resolve().parent


def flow(tag):
    return {x["step"]: x["n"] for x in json.load(open(HERE / "results" / f"flow{tag}.json"))["flow"]}


M, E = flow("_all"), flow("_all_eicu")
K = {
    "stays": "ICU stays (all diagnoses)",
    "adults": "adults (>=18 years)",
    "w": "after excluding missing ICU length of stay",
    "first": "first ICU stay with AKI in the ICU (patients)",
    "risk": "at risk at the 48-h landmark (AKI persists, alive, no RRT, in ICU)",
    "irr": "after excluding bladder irrigation / nephrostomy output in the predictor window",
    "cov": "after excluding <80% hourly urine coverage from t0 to landmark",
    "ep": "day-7 creatinine endpoint assessable (creatinine after the landmark, death or KRT)",
}


def main_boxes(F, extra):
    return [
        (f"ICU stays\nn={F[K['stays']]:,}", f"Excluded: <18 years, kidney failure / chronic dialysis /\ntransplant, nephrostomy or bladder irrigation,\nmissing or implausible weight or length of stay\nn={F[K['stays']] - F[K['w']]:,}"),
        (f"Eligible ICU stays\nn={F[K['w']]:,}", f"Excluded: no creatinine or urine data n={F['excluded: no creatinine or urine data']:,};\nno AKI in the ICU n={F['excluded: no AKI in the ICU']:,};\nnot the first ICU stay with AKI n={F['excluded: not the first ICU stay with AKI of the patient']:,}"),
        (f"Patients with ICU AKI\nn={F[K['first']]:,}", f"Not at risk at the 48-h landmark: recovered n={F['not at risk at landmark: recovered_before_L']:,};\nleft ICU n={F['not at risk at landmark: left_icu_before_L']:,}; died n={F['not at risk at landmark: died_before_L']:,};\nKRT n={F['not at risk at landmark: rrt_before_L']:,}"),
        (f"AKI persisting at 48 h\nn={F[K['risk']]:,}", f"Excluded: irrigation / nephrostomy output n={F[K['risk']] - F[K['irr']]:,};\n<80% hourly urine coverage n={F[K['irr']] - F[K['cov']]:,} ({(F[K['irr']] - F[K['cov']]) / F[K['irr']]:.0%})"),
        (f"Study cohort (Part 1)\nn={F[K['cov']]:,}{extra}", f"Day-7 endpoint not assessable\nn={F[K['cov']] - F[K['ep']]:,}"),
        (f"Part 2 (recovery at day 7)\nn={F[K['ep']]:,}", None),
    ]


fig, axes = plt.subplots(1, 2, figsize=(16, 11))
for ax, (F, title, extra) in zip(axes, ((M, "MIMIC-IV (development and temporal test)",
                                         f"\ndevelopment {M['development set (all at risk)']:,}, test {M['test set (all at risk)']:,}"),
                                        (E, "eICU (external validation, 123 hospitals)", ""))):
    ax.set_xlim(0, 10)
    ax.set_ylim(0, 12)
    ax.axis("off")
    ax.set_title(title, fontsize=14, loc="left")
    for k, (main, side) in enumerate(main_boxes(F, extra)):
        y = 11 - k * 2
        ax.text(2.2, y, main, ha="center", va="center", fontsize=11,
                bbox=dict(boxstyle="round,pad=0.4", fc="#D5E8F0", ec="black"))
        if side:
            ax.text(4.4, y - 1, side, ha="left", va="center", fontsize=9,
                    bbox=dict(boxstyle="round,pad=0.3", fc="white", ec="grey"))
            ax.annotate("", xy=(2.2, y - 1.55), xytext=(2.2, y - 0.5), arrowprops=dict(arrowstyle="->", lw=1.2))
            ax.plot([2.2, 4.3], [y - 1, y - 1], color="grey", lw=1)
plt.tight_layout()
plt.savefig(HERE / "figures" / "emos_figureS4_flow.png", dpi=300, bbox_inches="tight")
print("saved figures/emos_figureS4_flow.png")
