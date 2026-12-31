"""
TRIPOD+AI checklist and TRIPOD+AI for Abstracts checklist (Collins et al., BMJ 2024;385:e078378) for the npj Digital
Medicine version of the EMOS manuscript. Every item is filled (the template came from an earlier project, so no old
text may remain). Page numbers are looked up in the LibreOffice rendering of emos_kidney_forecasting_npj.docx and must
be rechecked after the final Word layout.
Run after: NODE_PATH=./node_modules VARIANT=npj node build_manuscript.js
Output: checklists/TRIPODAI_checklist_npj.docx, checklists/TRIPODAI_abstracts_checklist_npj.docx
"""
import copy
import os
import re
import subprocess
import tempfile
from pathlib import Path

import docx
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Pt, Twips

HERE = Path(__file__).resolve().parent
SRC = HERE / "checklists" / "TRIPODAI_template.docx"
VAR = os.environ.get("VARIANT", "npj")          # npj or bmc (BMC Medical Research Methodology)
BMC = VAR == "bmc"
MS = HERE / f"emos_kidney_forecasting_{VAR}.docx"
OUT1 = HERE / "checklists" / f"TRIPODAI_checklist_{VAR}.docx"
OUT2 = HERE / "checklists" / f"TRIPODAI_abstracts_checklist_{VAR}.docx"

# ---- page lookup -----------------------------------------------------------------------------------------------
tmp = Path(tempfile.mkdtemp())
subprocess.run(["soffice", "--headless", "--convert-to", "pdf", "--outdir", str(tmp), str(MS)], check=True,
               capture_output=True)
PDF = tmp / MS.with_suffix(".pdf").name
npages = int(re.search(r"Pages:\s+(\d+)", subprocess.run(["pdfinfo", str(PDF)], capture_output=True,
                                                          text=True).stdout).group(1))
norm = lambda t: re.sub(r"-\s+", "-", re.sub(r"\s+", " ", t.replace("\xa0", " ").replace("\u2009", " "))).strip()
unnum = lambda t: re.sub(r"(?m)^\s*\d+\s*$", "", t)   # drop line numbers (BMC layout)
PAGES = [norm(unnum(subprocess.run(["pdftotext", "-f", str(i), "-l", str(i), str(PDF), "-"], capture_output=True,
                             text=True).stdout)) for i in range(1, npages + 1)]


MISSING = []


def pg(snippet):
    s = norm(snippet)
    hits = [i + 1 for i, t in enumerate(PAGES) if s in t]
    if not hits:
        MISSING.append(snippet)
        return 0
    return hits[0]


def P(*snips):
    ps = sorted({pg(s) for s in snips})
    return ("pp. " if len(ps) > 1 else "p. ") + ", ".join(map(str, ps))


# ---- items -------------------------------------------------------------------------------------------------------
S = {
    "1": f"{P('Weather-style post-processing of zero-shot forecasts')} (Title: post-processing of forecasts of kidney function, "
         "retrospective cohort study). The target population (critically ill adults with persisting AKI) and the "
         "development and external evaluation design are given in the Abstract.",
    "2": f"{P('Prognosis after acute kidney injury (AKI) is usually reduced' if BMC else 'Weather forecasting turns raw model output into calibrated')} (Abstract); see the TRIPOD+AI for Abstracts "
         "checklist",
    "3a": f"{P('affects more than half of critically ill adults', 'Most prognostic models for AKI reduce')} "
          "(Introduction, paragraphs 1–3: prognostic context, limitations of single-endpoint models, rationale for "
          "post-processing foundation-model forecasts)",
    "3b": f"{P('Whether kidney function recovers in the first days', 'act at its own threshold')} (Introduction, "
          "paragraph 1: critically ill adults with persisting AKI, decisions on fluids, drugs, KRT and nephrology "
          "follow-up; Discussion: intended users are intensivists and nephrologists). The study is a methodological "
          "evaluation; the place in the care pathway is not specified further.",
    "3c": f"Not described in the Introduction. Performance by sex, age group and ethnicity is reported "
          f"({P('In every subgroup of sex, age group and ethnicity')}; Supplementary Figure S3, Tables S6–S7) "
          f"and its limits are discussed ({P('subgroup analyses were descriptive')}).",
    "4": f"{P('We asked three questions')} (Introduction, last paragraph: value of raw foundation-model forecasts, "
         "post-processing against simple benchmarks and transfer, and a forecast route against direct classification)",
    "5a": f"{P('We used MIMIC-IV version 3.1', 'MIMIC-IV patients admitted before 2017 formed the development set')} "
          "(Methods: Data sources; development and temporal test data from MIMIC-IV, external evaluation data from "
          "eICU-CRD; routinely collected ICU data)",
    "5b": f"{P('MIMIC-IV patients admitted before 2017 formed the development set', '208 US hospitals, 2014–2015')} "
          "(MIMIC-IV development: anchor year groups before 2017; test: 2017 or later; eICU: 2014–2015). Follow-up "
          "ended 120 hours after the landmark (Part 1) or at day 7 (Part 2).",
    "6a": f"{P('one academic centre, Boston', 'Applied unchanged to')} (Methods: one academic centre in Boston, USA "
          "[MIMIC-IV]; eICU-CRD from US hospitals, 123 of which contributed patients; intensive care units)",
    "6b": f"{P('were included at their first ICU stay with AKI', 'Patients were eligible if they were alive')} "
          "(Methods: inclusion and exclusion criteria, landmark eligibility)",
    "6c": f"{P('with diuretic dose, vasopressor and inotrope infusion', 'Death and KRT counted as non-recovery')} "
          "(treatments before the landmark used as covariates or predictors; KRT after the landmark part of the "
          "outcome; treatments after the landmark not modelled)",
    "7": f"{P('both harmonised with reprodICU', 'Forecasts were verified only against observed values')} "
         "(harmonisation with reprodICU; verification on observed values only); public code, script S1 (plausibility "
         "filters, identical processing for all patients). Quality checks by sociodemographic group were not done.",
    "8a": f"{P('Part 1 targeted every observed hourly urine output', 'Part 2 targeted recovery at day 7: alive at day 7')} "
          "(Methods: Forecast targets; time horizons 1–120 hours and day 7; KDIGO-based thresholds; rationale in "
          "the Introduction)",
    "8b": "Not applicable: outcomes were derived algorithmically from recorded laboratory values, urine output, "
          "death and KRT; no subjective assessment.",
    "8c": "Not applicable: algorithmic outcome assessment (no assessors to blind).",
    "9a": f"{P('linear regression on the predictors of the companion study', 'full tabular feature set of 49 features')} "
          "(Methods: predictors taken from the companion study's models; all routinely recorded variables for "
          "TabPFN; t0-alpha uses the hourly time series)",
    "9b": f"{P('full tabular feature set of 49 features', 'forecast hourly urine output and creatinine jointly from a 72-hour context')} "
          "(predictors and time of measurement: up to the 48-hour landmark); public code, scripts S1 and S5 (exact "
          "definitions)",
    "9c": "Not applicable (objective measurements)",
    "10": f"{P('No formal sample size calculation was performed')} (Methods: Missing data, sample size and reporting; "
          "all eligible patients; number of verification pairs and development patients)",
    "11": f"{P('Forecasts were verified only against observed values')} (Methods: Missing data, sample size and "
          "reporting: no imputation of outcomes, excluded verification pairs, native handling by TabPFN and t0-alpha, "
          "median imputation in regression models, patients without assessable day-7 endpoint)",
    "12a": f"{P('MIMIC-IV patients admitted before 2017 formed the development set', 'For transfer, all models were refitted on all MIMIC-IV patients', 'Development-set forecasts of the regression models were out-of-fold')} "
           "(temporal split; external validation; out-of-fold development forecasts; small-site experiment)",
    "12b": f"{P('Creatinine was modelled as log-normal', 'where r is the logarithm of the day-7 creatinine')} "
           "(log and square-root transformations; standardisation in regression models: public code, script S5)",
    "12c": f"{P('EMOS fits a parametric predictive distribution', 'A multi-model EMOS combined four forecasters')} "
           "(Methods Part 1 and Part 2: EMOS by minimum CRPS, members, TabPFN version 2.5 with default settings and "
           "no hyperparameter tuning, 5-fold cross-validation for out-of-fold forecasts)",
    "12d": f"{P('Part 1 CIs also resampled hospitals', 'To mimic a small hospital')} "
           "(heterogeneity across eICU hospitals quantified per hospital; small-site refitting)",
    "12e": f"{P('Forecast distributions were scored with proper scores', 'Clinical usefulness was assessed by decision-curve analysis')} "
           "(quantile score, CRPS, interval coverage, quantile calibration, AUROC, Brier score, calibration intercept "
           "and slope, decile calibration plots, decision curves and relative economic value, with rationale)",
    "12f": f"{P('To mimic a small hospital')} (model updating: two locally refitted intercepts or local-only EMOS)",
    "12g": f"{P('The complete analysis code, from cohort construction')} (Code availability); EMOS formulas in the Methods and Supplementary Methods; "
           "fitted coefficients in Supplementary Table S2",
    "13": "Not applicable: no class imbalance methods were used.",
    "14": f"No fairness-specific methods were applied. Calibration and discrimination were described by sex, age group and "
          f"ethnicity ({P('Performance was described by sex, age group')}); the forecast route remained calibrated by "
          f"sex, unlike the logistic reference ({P('the logistic reference, which does not include sex')}).",
    "15": f"{P('its probability was decomposed', 'differences were estimated at pt')} (output: "
          "predictive distributions and probabilities of recovery; no fixed classification threshold; decision "
          "curves across threshold probabilities)",
    "16": f"{P('(MIMIC-IV only) and otherwise the lowest value', '(60% from the ward) and 21 hours')} "
          "(differences in baseline definition, creatinine sources, setting and case mix); Table 1",
    "17": f"{P('the original projects were approved by the institutional review boards')} (Methods: approval of the "
          "original projects, waiver of informed consent, credentialed access)",
    "18a": f"{P('This work received no funding')} (Acknowledgements: none; no funding)",
    "18b": f"{P('they have no competing interests' if BMC else 'The authors declare no competing interests')} (Competing interests: none)",
    "18c": f"{P('No study protocol was written and the study was not registered')} (no protocol)",
    "18d": f"{P('the study was not registered')} (not registered)",
    "18e": f"{P('to credentialed users who complete the required training')} (Data availability)",
    "18f": f"{P('The complete analysis code, from cohort construction')} (Code availability; GitHub/Zenodo repository, scripts S1–S7)",
    "19": f"{P('Patients and the public were not involved')} (no patient or public involvement)",
    "20a": f"{P('still had AKI in the ICU at the landmark')} (Results: Study population; numbers with and without "
           "recovery); Figure 1",
    "20b": f"{P('Characteristics of the study cohorts at the 48-hour landmark')} (Table 1, separately for MIMIC-IV "
           "development, MIMIC-IV test and eICU; key dates in the Methods)",
    "20c": f"{P('Characteristics of the study cohorts at the 48-hour landmark')} (Table 1: development and both "
           "evaluation cohorts side by side); Supplementary Figure S1",
    "21": f"{P('of eICU patients had recovered')} (Results); Tables 2–5 and their footnotes (numbers of patients, "
          "observations and recovered patients per analysis)",
    "22": "Supplementary Table S2 (fitted EMOS coefficients); public code, scripts S3–S5 (complete code to refit all "
          "models). TabPFN and t0-alpha are publicly released models used without modification.",
    "23a": f"Tables 2–5; Figures 2–6; Supplementary Tables S1, S3–S5, S8–S10 (all with 95% CIs); subgroups by sex, age group and "
           f"ethnicity: {P('In every subgroup of sex, age group and ethnicity')} (Results), Supplementary "
           f"Figure S3 and Supplementary Tables S6–S7 (AUROC with 95% CI, calibration, coverage).",
    "23b": f"{P('Applied unchanged to 5,030 eICU patients in 123 hospitals', 'hospitals with at least 30 patients')} (per-hospital "
           "results in eICU); Figure 3",
    "24": f"{P('local refitting did not improve on the transferred model')} (Results); Table 3; Figure 3",
    "25": f"{P('In this exploratory study of')} (Discussion: principal findings, including that simple regression on recent observations matched post-processed foundation-model forecasts).",
    "26": f"{P('This study has limitations.')} (Discussion: limitations)",
    "27a": f"Partly: {P('Forecasts were verified only against observed values')} (handling of missing inputs during "
           "development). Handling of poor-quality or unavailable inputs at implementation is not described.",
    "27b": f"Partly: {P('act at its own threshold')} (users act at their own threshold). The level of user "
           "interaction and expertise required for implementation is not specified (methodological study).",
    "27c": f"{P('Future work should test these findings')} (Discussion, last paragraph)",
}

if BMC:   # BMC section names and Additional file 1 instead of the npj headings
    for k, v in S.items():
        v = v.replace("(Introduction", "(Background").replace("in the Introduction", "in the Background")
        v = v.replace("Introduction, paragraph", "Background, paragraph").replace("Supplementary Methods", "Additional file 1").replace("Supplementary ", "Additional file 1: ")
        v = v.replace("(Code availability", "(Availability of data and materials").replace("(Data availability)", "(Availability of data and materials)")
        v = v.replace("(Acknowledgements: none; no funding)", "(Declarations: Funding; Acknowledgements)")
        S[k] = v


def set_cell(cell, text):
    p0 = cell.paragraphs[0]
    for p in cell.paragraphs[1:]:
        p._p.getparent().remove(p._p)
    rpr = p0.runs[0]._r.find(qn("w:rPr")) if p0.runs else None
    for r in list(p0.runs):
        r._r.getparent().remove(r._r)
    run = p0.add_run(text)
    if rpr is not None:
        run._r.insert(0, copy.deepcopy(rpr))
    run.font.highlight_color = None
    for e in cell._tc.iter(qn("w:shd")):
        if (e.get(qn("w:fill")) or "").upper() in ("FFFF00", "FFFF99", "FFF2CC"):
            e.set(qn("w:fill"), "auto")


d = docx.Document(SRC)
t = d.tables[0]
done = set()
items = [row.cells[1].text.strip() for row in t.rows if re.fullmatch(r"\d+[a-g]?", row.cells[1].text.strip())]
for row in t.rows:
    it = row.cells[1].text.strip()
    if it in S:
        set_cell(row.cells[4], S[it]); done.add(it)
assert not MISSING, MISSING
assert done == set(S) == set(items), (set(items) - set(S), set(S) - set(items))
d.paragraphs[0].insert_paragraph_before(
    "TRIPOD+AI checklist — Weather-style post-processing of zero-shot forecasts of kidney function after acute "
    "kidney injury: a retrospective multicentre cohort study. Page numbers refer to the submitted manuscript.")
d.save(OUT1)

# ---- TRIPOD+AI for Abstracts ---------------------------------------------------------------------------------------
abs_words = None
md = docx.Document(MS)
paras = [p.text for p in md.paragraphs]
abs_words = sum(len(paras[paras.index("Abstract") + i].split()) for i in range(1, 5 if BMC else 2))
ABS = [
    ("Title", "1", "Identify the study as developing or evaluating the performance of a multivariable prediction "
     "model, the target population, and the outcome to be predicted",
     "Forecasts of kidney function after AKI and the design (retrospective multicentre cohort) are named; the target "
     "population (critically ill adults with persisting AKI) is given in the abstract"),
    ("Background", "2", "Provide a brief explanation of the healthcare context and rationale for developing or "
     "evaluating the performance of all models",
     "Yes (post-processing in weather forecasting; foundation models used zero-shot without checking calibration)"),
    ("Objectives", "3", "Specify the study objectives, including whether the study describes model development, "
     "evaluation, or both", "Yes (evaluation of raw and EMOS post-processed forecasts against simple benchmarks; development and external "
     "evaluation)"),
    ("Methods", "4", "Describe the sources of data", "Yes (MIMIC-IV and 123 eICU hospitals)"),
    ("Methods", "5", "Describe the eligibility criteria and setting where the data were collected",
     "Setting and population given (critically ill adults with persisting AKI); detailed eligibility criteria in the "
     "main text only (150-word limit)"),
    ("Methods", "6", "Specify the outcome to be predicted by the model, including time horizon of predictions in case "
     "of prognostic models", "Yes (hourly urine output and creatinine; recovery at day 7)"),
    ("Methods", "7", "Specify the type of model, a summary of the model-building steps, and the method for internal "
     "validation", "Model type given (foundation-model forecasts post-processed by EMOS; directly trained classifier); "
     "temporal split and out-of-fold fitting in the main text only"),
    ("Methods", "8", "Specify the measures used to assess model performance (eg, discrimination, calibration, clinical "
     "utility)", "Yes (interval coverage, AUROC)"),
    ("Results", "9", "Report the number of participants and outcome events",
     "Number of participants given (12,297); numbers of events in the main text only"),
    ("Results", "10", "Summarise the predictors in the final model",
     "Not reported in the abstract (word limit); see Methods"),
    ("Results", "11", "Report model performance estimates (with confidence intervals)",
     "Estimates given (coverage, AUROC); confidence intervals in the main text only (word limit)"),
    ("Discussion", "12", "Give an overall interpretation of the main results",
     "Yes (post-processing calibrates forecasts, but most of the gain comes from recent observations; one forecast for several recovery thresholds)"),
    ("Registration", "13", "Give the registration number and name of the registry or repository",
     "Not applicable: study not registered (stated in the Methods)"),
]
if BMC:
    ABSB = {"5": "Yes (adults with AKI persisting 48 hours after onset in the ICU; MIMIC-IV and 123 eICU hospitals); "
                "detailed exclusion criteria in the main text",
           "7": "Yes (zero-shot foundation-model forecasts post-processed by EMOS, simple regression benchmarks, direct "
                "classifiers; temporal split in MIMIC-IV and external evaluation in eICU)",
           "8": "Yes (quantile score, interval coverage, AUROC)",
           "11": "Estimates given (quantile score difference, coverage, AUROC); confidence intervals in the main text"}
    ABS = [(a1, a2, a3, ABSB.get(a2, a4)) for a1, a2, a3, a4 in ABS]
a = docx.Document()
sec = a.sections[0]
sec.page_width, sec.page_height = Twips(12240), Twips(15840)
for side in ("left_margin", "right_margin", "top_margin", "bottom_margin"):
    setattr(sec, side, Twips(1000))
st = a.styles["Normal"]
st.font.name, st.font.size = "Arial", Pt(9)
r = a.add_paragraph().add_run("TRIPOD+AI for Abstracts checklist")
r.bold, r.font.size = True, Pt(13)
a.add_paragraph("From: Collins GS, Moons KGM, Dhiman P, et al. BMJ 2024;385:e078378 (table 3). "
                f"doi:10.1136/bmj-2023-078378. Abstract on page {pg('Prognosis after acute kidney injury (AKI) is usually reduced' if BMC else 'Weather forecasting turns raw model output into calibrated')} "
                f"of the manuscript ({abs_words} words; " + ("journal limit 350, structured: Background, Methods, Results, Conclusions)." if BMC else "journal limit 150, unstructured)."))
tb = a.add_table(rows=1, cols=4)
tb.style = "Table Grid"
for c, txt in zip(tb.rows[0].cells, ["Section", "Item", "Checklist item", "Reported in abstract"]):
    c.text = ""
    c.paragraphs[0].add_run(txt).bold = True
for row in ABS:
    for c, v in zip(tb.add_row().cells, row):
        c.text = v
tb.autofit = False
lay = tb._tbl.tblPr.find(qn("w:tblLayout"))
if lay is None:
    lay = OxmlElement("w:tblLayout")
    tb._tbl.tblPr.append(lay)
lay.set(qn("w:type"), "fixed")
for row in tb.rows:
    for c, w in zip(row.cells, [1300, 600, 4700, 3600]):
        c.width = Twips(w)
a.save(OUT2)
print("saved", OUT1.name, OUT2.name, f"(manuscript PDF {npages} pages; abstract {abs_words} words)")
