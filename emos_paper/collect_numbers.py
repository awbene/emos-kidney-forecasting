"""
Collect all aggregate results used in the EMOS manuscript into numbers.json (read by build_manuscript.js).
No patient-level data are read here: only files in ../results written by 09-13.
"""
import json
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
R = HERE.parent / "results"
out = {}


def recs(df):
    return json.loads(df.replace({np.nan: None}).to_json(orient="records"))


# cohort flow and Table 1
for tag, name in (("_all", "mimic"), ("_all_eicu", "eicu")):
    out[f"flow_{name}"] = {x["step"]: x["n"] for x in json.load(open(R / f"flow{tag}.json"))["flow"]}
out["table1"] = recs(pd.read_csv(R / "emos_table1.csv"))
# Part 1: MIMIC-IV temporal test
out["p1_mimic"] = recs(pd.read_csv(R / "emos_part1_scores_all.csv"))
out["p1_mimic_lead"] = recs(pd.read_csv(R / "emos_part1_by_lead_all.csv"))
out["p1_mimic_calib"] = recs(pd.read_csv(R / "emos_part1_calibration_all.csv"))
out["p1_coefs"] = json.load(open(R / "emos_part1_coefs_all.json"))
# Part 1: eICU transfer, per hospital, small sites
out["p1_eicu"] = recs(pd.read_csv(R / "emos_transfer_eicu.csv"))
s = pd.read_csv(R / "emos_transfer_sites_eicu.csv")
out["p1_sites"] = {t: dict(n=int(len(g)), better_T0=float(np.mean(g.rel_vs_T0 < 0)),
                           better_PERS=float(np.mean(g.rel_vs_PERS < 0)), med_T0=float(g.rel_vs_T0.median()),
                           med_PERS=float(g.rel_vs_PERS.median()), cov80_emos=float(g.cov80_EMOS2_M.median()),
                           cov80_t0=float(g.cov80_T0.median()), n_patients=int(g.n_patients.sum()))
                   for t, g in s.groupby("target")}
out["p1_site_tests"] = json.load(open(R / "emos_transfer_site_tests_eicu.json"))
out["p1_small"] = recs(pd.read_csv(R / "emos_smallsite_summary_eicu.csv"))
ss = pd.read_csv(R / "emos_smallsite_eicu.csv")
out["p1_small_n"] = dict(fits=int(len(ss.groupby(["target", "site", "n_fit", "rep"]))),
                         hospitals={t: int(g.site.nunique()) for t, g in ss.groupby("target")})
# Part 2
for tag, name in (("_all", "mimic"), ("_all_eicu", "eicu")):
    out[f"p2_cont_{name}"] = recs(pd.read_csv(R / f"cr7_forecast_continuous{tag}.csv"))
    out[f"p2_bin_{name}"] = recs(pd.read_csv(R / f"cr7_forecast_binary{tag}.csv"))
    out[f"p2_coefs_{name}"] = json.load(open(R / f"cr7_forecast_emos_coefs{tag}.json"))
h = pd.read_csv(R / "cr7_forecast_hospitals_all_eicu.csv")
d = h.auc_forecast - h.auc_direct
out["p2_hosp"] = dict(n=int(len(h)), patients=int(h.n.sum()), med_direct=float(h.auc_direct.median()),
                      med_forecast=float(h.auc_forecast.median()), med_lr=float(h.auc_lr.median()),
                      med_diff=float(d.median()), q25=float(d.quantile(.25)), q75=float(d.quantile(.75)),
                      better=float(np.mean(d > 0)))
# hurdle-model AUROC from the logs
for tag, name in (("_all", "mimic"), ("_all_eicu", "eicu")):
    for line in open(HERE.parent / "logs" / f"cr7_forecast{tag}.log"):
        if line.startswith("hurdle model P(death or KRT by day 7), TabPFN"):
            out[f"p2_hurdle_{name}"] = float(line.strip().split()[-1])
# decision curves (14_decision_curves.py)
out["dca"] = recs(pd.read_csv(R / "dca_differences.csv"))
nb = pd.read_csv(R / "dca_netbenefit.csv")
rng = {}
for (c, t), g in nb.groupby(["cohort", "threshold"]):
    fc = g[g.model == "forecast_EMOS_MULTI"].set_index("pt")
    dr = g[g.model == "direct_TabPFN_M6"].set_index("pt")
    lr_ = g[g.model == "direct_LR_M1"].set_index("pt")
    use = fc[(fc.net_benefit > 0) & (fc.net_benefit > fc.nb_all)].index
    w = (fc.pt if "pt" in fc else fc.index)
    rng[f"{c}|{t}"] = dict(use_lo=float(use.min()), use_hi=float(use.max()),
                           max_abs_diff=float((fc.net_benefit - dr.net_benefit).abs().max()),
                           peak_v=float(fc.rel_value.max()), peak_pt=float(fc.rel_value.idxmax()),
                           lr_below=float(((lr_.net_benefit < dr.net_benefit)).mean()))
out["dca_range"] = rng
# verification pairs with / without a persistence value (logged by 10_emos_transfer.py)
import ast
for line in open(HERE.parent / "logs" / "emos_transfer_eicu.log"):
    if line.startswith("pairs (all / with persistence)"):
        m_, e_ = line.split("MIMIC:")[1].split("eICU:")
        out["pairs_kept"] = dict(mimic=ast.literal_eval(m_.strip()), eicu=ast.literal_eval(e_.strip()))
# subgroups (15_subgroups.py)
out["sub2"] = recs(pd.read_csv(R / "subgroups_part2.csv"))
out["sub1"] = recs(pd.read_csv(R / "subgroups_part1.csv"))
# revision analyses (16-18)
out["rev1"] = recs(pd.read_csv(R / "rev1_scores.csv"))
out["rev1_lead"] = recs(pd.read_csv(R / "rev1_by_lead.csv"))
out["rev1_extra"] = json.load(open(R / "rev1_extra.json"))
out["rev1_fm"] = recs(pd.read_csv(R / "rev1_fm_sensitivity.csv"))
out["rev2"] = json.load(open(R / "rev2_part2.json"))
out["rev2_auc"] = recs(pd.read_csv(R / "rev2_part2_auroc.csv"))
# timing of the last creatinine and event capture (20); its IPW intervals include the uncertainty of the weights and
# replace the fixed-weight intervals of step 17 in Table 5
t3 = pd.read_csv(R / "rev3_timing.csv")
out["rev3"] = recs(t3)
out["rev3_capture"] = json.load(open(R / "rev3_capture.json"))
for r_ in out["rev2_auc"]:
    c_, a_ = r_["analysis"].split("|")
    q_ = t3[(t3.cohort == c_) & (t3.analysis == "d67_ipw") & (t3.model == r_["model"])]
    if a_ == "value on days 6-7, IPW" and len(q_):
        q_ = q_.iloc[0]
        assert abs(q_.AUROC - r_["AUROC"]) < 1e-6
        for e_ in ("lo", "hi"):
            r_[e_] = float(q_[f"AUROC_{e_}"])
            r_[f"d_vs_direct_TabPFN_M6_{e_}"] = float(q_[f"d_AUROC_vs_TP_{e_}"])
            r_[f"d_vs_forecast_EMOS_PERS_{e_}"] = float(q_[f"d_AUROC_vs_PE_{e_}"])
hh = h.assign(dc=h.citl_forecast, dd=h.citl_direct)
out["p2_hosp"].update(citl_fc_med=float(hh.dc.median()), citl_fc_iqr=[float(hh.dc.quantile(.25)), float(hh.dc.quantile(.75))],
                      citl_dir_med=float(hh.dd.median()), citl_dir_iqr=[float(hh.dd.quantile(.25)), float(hh.dd.quantile(.75))])
for line in open(HERE.parent / "logs" / "cr7_forecast_all.log"):
    if line.startswith("hurdle model logistic"):
        out["p2_hurdle_lr_mimic"] = float(line.strip().split()[-1])
for line in open(HERE.parent / "logs" / "cr7_forecast_all_eicu.log"):
    if line.startswith("hurdle model logistic"):
        out["p2_hurdle_lr_eicu"] = float(line.strip().split()[-1])
(HERE / "numbers.json").write_text(json.dumps(out, indent=1, ensure_ascii=False))
print("numbers.json written:", len(out), "blocks")
