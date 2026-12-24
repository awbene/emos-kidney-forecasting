// Build the supplement (emos_kidney_forecasting_supplement.docx): supplementary figures/tables and the complete
// analysis code. Run: NODE_PATH=./node_modules node build_supplement.js   (after python collect_numbers.py)
const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, PageNumber, Footer, Table, TableRow,
  TableCell, WidthType, ShadingType, BorderStyle, ImageRun, PageBreak,
} = require("docx");

const HERE = __dirname, ROOT = path.join(HERE, ".."), FIG = path.join(ROOT, "figures");
const N = JSON.parse(fs.readFileSync(path.join(HERE, "numbers.json"), "utf8"));
const FONT = "Arial";
const NPJ = process.env.VARIANT === "npj";
const TITLE = NPJ ? "Weather-forecasting post-processing calibrates foundation-model forecasts of kidney function across 124 hospitals: a retrospective cohort study"
  : "Calibrated Probabilistic Forecasts of Kidney Function after Acute Kidney Injury Using Weather-Forecasting Post-Processing";
const f = (x, d = 3) => (x === null || x === undefined ? "NA" : Number(x).toFixed(d));
const pct = (x, d = 1) => (100 * x).toFixed(d) + "%";
const n0 = (x) => Number(x).toLocaleString("en-US");
const get = (arr, cond) => arr.find((o) => Object.entries(cond).every(([k, v]) => o[k] === v));

const P = (t, o = {}) => new Paragraph({ children: [new TextRun({ text: t, font: FONT, size: 22, ...o })], spacing: { after: 120, line: 300 } });
const H1 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text: t, font: FONT })], spacing: { before: 360, after: 160 } });
const H2 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun({ text: t, font: FONT })], spacing: { before: 240, after: 120 } });
const border = { style: BorderStyle.SINGLE, size: 4, color: "CCCCCC" };
const borders = { top: border, bottom: border, left: border, right: border };
function table(header, rows, widths, fs = 16) {
  const total = widths.reduce((a, b) => a + b, 0);
  const cell = (txt, w, head, first) => new TableCell({
    width: { size: w, type: WidthType.DXA }, borders,
    shading: head ? { fill: "D5E8F0", type: ShadingType.CLEAR, color: "auto" } : undefined,
    margins: { top: 40, bottom: 40, left: 80, right: 80 },
    children: [new Paragraph({ alignment: first ? AlignmentType.LEFT : AlignmentType.CENTER,
      children: [new TextRun({ text: String(txt), font: FONT, size: fs, bold: head })] })],
  });
  return new Table({ width: { size: total, type: WidthType.DXA }, columnWidths: widths,
    rows: [new TableRow({ tableHeader: true, children: header.map((h, i) => cell(h, widths[i], true, i === 0)) }),
      ...rows.map((r) => new TableRow({ children: r.map((c, i) => cell(c, widths[i], false, i === 0)) }))] });
}
const note = (t) => new Paragraph({ children: [new TextRun({ text: t, font: FONT, size: 16 })], spacing: { before: 60, after: 240 } });
function image(file, widthIn = 6.5) {
  const buf = fs.readFileSync(path.join(FIG, file));
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
  const W = Math.round(widthIn * 96);
  return new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ type: "png", data: buf,
    transformation: { width: W, height: Math.round(W * h / w) } })] });
}
function code(file) {
  const src = fs.readFileSync(path.join(ROOT, file), "utf8").replace(/\t/g, "    ").split("\n");
  return src.map((line) => new Paragraph({ spacing: { after: 0, line: 240 },
    children: [new TextRun({ text: line.length ? line : " ", font: "Courier New", size: 20 })] }));
}

const today = new Date().toISOString().slice(0, 10);
const ch = [];
ch.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 160 },
  children: [new TextRun({ text: "Supplementary File: Statistical Analysis Code", bold: true, size: 32, font: FONT })] }));
ch.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 360 },
  children: [new TextRun({ text: `${TITLE} — ${today}`, italics: true, size: 22, font: FONT })] }));
ch.push(H1("Contents"));
for (const t of ["Supplementary Figure S1. Histograms of continuous variables (distribution assessment)",
  "Supplementary Table S1. Part 1: quantile score by lead time (MIMIC-IV temporal test)",
  "Supplementary Table S2. Part 1: fitted EMOS coefficients",
  "Supplementary Table S3. Part 1: quantile calibration (MIMIC-IV temporal test)",
  "Supplementary Table S4. Part 2: all forecasters and both recovery thresholds, with calibration",
  "Supplementary Figure S2. Decision curves and relative economic value for recovery at the 2.0× threshold",
  "Supplementary Table S5. Net benefit at prespecified threshold probabilities",
  "Supplementary Figure S3. Performance by sex, age group and ethnicity",
  "Supplementary Table S6. Recovery at day 7 by sex, age group and ethnicity",
  "Supplementary Table S7. Hourly forecasts by sex, age group and ethnicity",
  "Code S1–S6. Complete, commented analysis code, in the order of the Results"]) ch.push(P("• " + t));

// ---- Figure S1 ----
ch.push(new Paragraph({ children: [new PageBreak()] }));
ch.push(H1("Supplementary Figure S1"));
ch.push(image("emos_histograms.png", 6.3));
ch.push(P("Supplementary Figure S1. Histograms of the continuous variables in Table 1 for the MIMIC-IV development, MIMIC-IV test and eICU cohorts (n in panel titles; top 0.5% truncated for display). Distributions were assessed visually; no normality tests were used. Age (left-skewed), body weight, creatinine values and urine output (right-skewed) were summarised as median (IQR), baseline eGFR (broad, approximately symmetric) as mean (SD); vasopressor hours (point masses at 0 and 48 hours) were summarised as any use, n (%).", { size: 20 }));

// ---- Table S1 ----
ch.push(H1("Supplementary Table S1"));
const blocks = ["1-6 h", "7-12 h", "13-24 h", "25-48 h", "49-72 h", "73-120 h"];
const rowsS1 = [];
for (const [t, lab] of [["uo", "Urine output"], ["cr", "Creatinine"]]) for (const b of blocks) {
  const r = (m) => get(N.p1_mimic_lead, { target: t, lead_block: b, method: m });
  rowsS1.push([`${lab}, ${b}`, n0(r("T0").n_obs), ...["PERS", "T0", "EMOS1", "EMOS2"].map((m) => `${f(r(m).QS)} (${pct(r(m).cov80, 0)})`)]);
}
ch.push(P("Supplementary Table S1. Quantile score (80% interval coverage) by lead time after the 48-hour landmark, MIMIC-IV temporal test", { bold: true, size: 20 }));
ch.push(table(["Variable, lead time", "Observations", "Persistence", "Raw t0-alpha", "EMOS1 (t0-alpha)", "EMOS2 (t0-alpha + persistence)"], rowsS1, [2200, 1100, 1500, 1500, 1500, 1560]));
ch.push(note("Quantile score: mean pinball loss over seven quantile levels (ml/kg/h for urine output, mg/dl for creatinine); lower is better. Coverage: share of observations within the 10th–90th forecast percentile (ideal 80%)."));

// ---- Table S2 ----
ch.push(H1("Supplementary Table S2"));
const nm = ["Location: intercept", "Location: t0-alpha median", "Location: lead time", "Location: lead time × median", "Location: persistence", "log spread: intercept", "log spread: log t0-alpha interval width", "log spread: lead time"];
const rowsS2 = [];
for (const [t, lab] of [["uo", "Urine output (square-root scale, censored at 0)"], ["cr", "Creatinine (log scale)"]]) {
  const e1 = N.p1_coefs[t].EMOS1, e2 = N.p1_coefs[t].EMOS2;
  const e1full = [e1[0], e1[1], e1[2], e1[3], null, e1[4], e1[5], e1[6]];
  nm.forEach((n, i) => rowsS2.push([`${lab}: ${n}`, e1full[i] === null ? "—" : f(e1full[i], 3), f(e2[i], 3)]));
}
const mw = N.p2_coefs_mimic.EMOS_MULTI.theta, ew = N.p2_coefs_eicu.EMOS_MULTI.theta;
["intercept", "persistence", "t0-alpha", "linear regression", "TabPFN"].forEach((n, i) =>
  rowsS2.push([`Part 2 multi-model EMOS, location: ${n}`, f(mw[i], 3), f(ew[i], 3)]));
ch.push(P("Supplementary Table S2. Fitted EMOS coefficients (Part 1: EMOS1 and EMOS2 fitted on MIMIC-IV development years; Part 2: multi-model weights fitted on development years [column 2] and on all MIMIC-IV patients for eICU [column 3])", { bold: true, size: 20 }));
ch.push(table(["Parameter", "EMOS1 / Part 2 internal", "EMOS2 / Part 2 for eICU"], rowsS2, [5560, 1900, 1900]));
ch.push(note("Lead time scaled as hours/120. In Part 2, the location is a weighted sum of the four forecasters' medians of log(day-7 creatinine/baseline)."));

// ---- Table S3 ----
ch.push(H1("Supplementary Table S3"));
const lv = [0.05, 0.1, 0.25, 0.5, 0.75, 0.9, 0.95];
const rowsS3 = [];
for (const [t, lab] of [["uo", "Urine output"], ["cr", "Creatinine"]]) for (const m of ["PERS", "T0", "EMOS1", "EMOS2"])
  rowsS3.push([`${lab}: ${({ PERS: "persistence", T0: "raw t0-alpha", EMOS1: "EMOS1", EMOS2: "EMOS2" })[m]}`,
    ...lv.map((l) => f(get(N.p1_mimic_calib, { target: t, method: m, level: l }).observed_below, 3))]);
ch.push(P("Supplementary Table S3. Observed share of values below each forecast quantile (ideal = quantile level), MIMIC-IV temporal test", { bold: true, size: 20 }));
ch.push(table(["Variable: method", ...lv.map(String)], rowsS3, [2860, 900, 900, 900, 900, 900, 900, 1000]));

// ---- Table S4 ----
ch.push(H1("Supplementary Table S4"));
const lab4 = { direct_LR_M1: "Direct logistic regression (M1)", direct_TabPFN_M6: "Direct TabPFN (M6)", forecast_EMOS_PERS: "Forecast: persistence", forecast_EMOS_T0: "Forecast: t0-alpha", forecast_EMOS_OLS: "Forecast: linear regression", forecast_EMOS_TPFN: "Forecast: TabPFN", forecast_EMOS_MULTI: "Forecast: multi-model EMOS" };
const rowsS4 = [];
for (const [c, cl] of [["mimic", "MIMIC-IV"], ["eicu", "eICU"]]) for (const thr of [1.5, 2.0]) for (const k of Object.keys(lab4)) {
  const r = get(N[`p2_bin_${c}`], { threshold: thr, model: k });
  rowsS4.push([`${cl}, <${thr.toFixed(1)}×: ${lab4[k]}`, `${n0(r.n)} (${n0(r.events)})`, `${f(r.AUROC)} (${f(r.AUROC_lo)}–${f(r.AUROC_hi)})`,
    k === "direct_TabPFN_M6" ? "reference" : `${f(r.dAUROC_vs_TabPFN)} (${f(r.d_lo)} to ${f(r.d_hi)})`, f(r.Brier), f(r.cal_intercept, 2), f(r.cal_slope, 2)]);
}
ch.push(P("Supplementary Table S4. Part 2: recovery at day 7 at two creatinine thresholds (1.5× and 2.0× baseline). For 2.0×, the direct classifiers were refitted on that endpoint; the forecast route reused the same distribution.", { bold: true, size: 20 }));
ch.push(table(["Cohort, threshold: model", "n (recovered)", "AUROC (95% CI)", "ΔAUROC vs direct TabPFN (95% CI)", "Brier", "Calibration intercept", "Calibration slope"], rowsS4, [3000, 1100, 1500, 1700, 700, 800, 800], 15));
ch.push(note("Calibration intercept (calibration-in-the-large) and slope from logistic recalibration of the predicted probabilities. Bootstrap CIs from 2,000 samples; differences paired."));

// ---- Figure S2 and Table S5 (decision curves) ----
ch.push(new Paragraph({ children: [new PageBreak()] }));
ch.push(H1("Supplementary Figure S2"));
ch.push(image("emos_figureS2_dca_2.0.png", 6.3));
ch.push(P("Supplementary Figure S2. Decision curves (A, B) and relative economic value (C, D) for non-recovery at the 2.0× threshold (death, KRT or day-7 creatinine ≥2.0× baseline, i.e. still KDIGO stage ≥2). The forecast routes reused the distributions fitted for the main analysis; the direct classifiers were refitted on this endpoint. Panels as in Figure 6 of the main text.", { size: 20 }));
ch.push(H1("Supplementary Table S5"));
const rowsS5 = N.dca.map((r) => [`${r.cohort === "eICU external" ? "eICU" : "MIMIC-IV"}, ${r.threshold.toFixed(1)}×, pt ${r.pt.toFixed(1)}`,
  `${n0(r.n)} (${(100 * r.event_rate).toFixed(1)}%)`, f(r.nb_forecast), f(r.nb_direct), f(r.nb_lr), f(r.nb_all),
  `${f(r.d_fc_direct)} (${f(r.d_lo)} to ${f(r.d_hi)})`, `${f(r.d_fc_default)} (${f(r.dd_lo)} to ${f(r.dd_hi)})`, f(r.v_forecast, 2)]);
ch.push(P("Supplementary Table S5. Net benefit for flagging patients at risk of non-recovery by day 7 at prespecified threshold probabilities (pt).", { bold: true, size: 20 }));
ch.push(table(["Cohort, threshold, pt", "n (non-recovery)", "NB forecast route", "NB direct TabPFN", "NB direct LR", "NB flag all", "ΔNB forecast − direct (95% CI)", "ΔNB forecast − best default (95% CI)", "Relative value"], rowsS5, [1900, 1100, 900, 900, 800, 800, 1400, 1400, 800], 15));
ch.push(note("Net benefit (NB) = true positives/n − false positives/n × pt/(1 − pt); event = non-recovery (death, KRT or creatinine at or above the threshold multiple of baseline). Best default = the better of flagging all and flagging none. Relative economic value = (NB − best default)/(event rate − best default), the cost–loss value with cost–loss ratio pt. CIs from 2,000 patient bootstrap samples; differences paired."));

// ---- Figure S3, Tables S6-S7 (subgroups) ----
ch.push(new Paragraph({ children: [new PageBreak()] }));
ch.push(H1("Supplementary Figure S3"));
ch.push(image("emos_figureS3_subgroups.png", 6.5));
ch.push(P("Supplementary Figure S3. Performance by sex, age group and ethnicity in the MIMIC-IV temporal test set (A–C) and in eICU (D–F). (A, D) AUROC with 95% bootstrap CI for recovery at day 7 (creatinine <1.5× baseline). (B, E) Calibration intercept (calibration-in-the-large; 0 = ideal; negative values indicate overestimated recovery). (C, F) Coverage of the central 80% interval of hourly forecasts for raw t0-alpha (open symbols) and EMOS (filled symbols); dashed line = nominal 80%. Patient numbers refer to Part 2; Part 1 numbers are given in Supplementary Table S7.", { size: 20 }));
const sgLab = (r) => r.variable === "All" ? "All" : `${r.variable}: ${r.group}`;
ch.push(H1("Supplementary Table S6"));
const rowsS6 = N.sub2.map((r) => [`${r.cohort === "eICU" ? "eICU" : "MIMIC-IV"}, ${sgLab(r)}: ${r.model}`, `${n0(r.n)} (${n0(r.recovered)})`,
  `${f(r.AUROC)} (${f(r.AUROC_lo)}–${f(r.AUROC_hi)})`, r.model === "Direct TabPFN" ? "reference" : `${f(r.dAUROC)} (${f(r.d_lo)} to ${f(r.d_hi)})`,
  f(r.Brier), f(r.cal_intercept, 2), f(r.cal_slope, 2), `${(100 * r.mean_pred).toFixed(1)} / ${(100 * r.observed).toFixed(1)}`]);
ch.push(P("Supplementary Table S6. Recovery at day 7 (creatinine <1.5× baseline) by sex, age group and ethnicity: forecast route (multi-model EMOS), direct TabPFN classifier and direct logistic regression (LR).", { bold: true, size: 20 }));
ch.push(table(["Cohort, subgroup: model", "n (recovered)", "AUROC (95% CI)", "ΔAUROC vs direct TabPFN (95% CI)", "Brier", "Calibration intercept", "Calibration slope", "Predicted / observed recovery (%)"], rowsS6, [3000, 1000, 1300, 1500, 650, 850, 800, 1000], 14));
ch.push(note("Descriptive analysis without subgroup hypothesis tests. Ethnicity groups other than White and Black (Hispanic or Latino, Asian, American Indian or Alaska Native, Native Hawaiian or Other Pacific Islander, other) were combined with unknown because of small numbers. Bootstrap CIs from 1,000 samples; differences paired."));
ch.push(H1("Supplementary Table S7"));
const rowsS7 = N.sub1.map((r) => [`${r.cohort === "eICU" ? "eICU" : "MIMIC-IV"}, ${r.target === "uo" ? "urine output" : "creatinine"}, ${sgLab(r)}`,
  `${n0(r.n_patients)} (${n0(r.n_obs)})`, f(r.QS_T0), f(r.QS_PERS), f(r.QS_EMOS2), `${(100 * r.skill_EMOS2_vs_PERS).toFixed(1)}%`,
  `${(100 * r.cov80_T0).toFixed(1)}%`, `${(100 * r.cov80_EMOS2).toFixed(1)}%`]);
ch.push(P("Supplementary Table S7. Hourly forecasts of urine output (ml/kg/h) and creatinine (mg/dl) by sex, age group and ethnicity: quantile score (QS) and coverage of the 80% interval.", { bold: true, size: 20 }));
ch.push(table(["Cohort, variable, subgroup", "Patients (observations)", "QS raw t0-alpha", "QS persistence", "QS EMOS", "EMOS skill vs persistence", "80% coverage raw", "80% coverage EMOS"], rowsS7, [3200, 1300, 900, 900, 900, 1000, 900, 900], 14));
ch.push(note("EMOS = EMOS2 (t0-alpha and persistence), fitted on MIMIC-IV development years for the MIMIC-IV test set and on all MIMIC-IV patients for eICU, as in the main analysis. Lower QS is better; ideal coverage 80%."));

// ---- Code ----
const CODE = [
  ["Code S1. Study population (Results: Study population; Table 1; Supplementary Figure S1)",
    "00_build_reprodicu.py builds the harmonised reprodICU tables; 01_build_cohort.py defines AKI onset, baseline creatinine, the 48-hour landmark cohort, the hourly context series and the cr7 endpoint (run once with DATA_TAG=_all for MIMIC-IV and with REPRODICU_DATASETS=eICU, DATA_TAG=_all_eicu, PREADM_BASELINE=0, SPLIT_YEAR=9999 for eICU); 12_emos_descriptives.py produces Table 1 and the histograms. Outputs: data/cohort_*.parquet, data/series_*.npz (local only), results/flow_*.json, results/emos_table1.csv, figures/emos_histograms.png.",
    ["00_build_reprodicu.py", "01_build_cohort.py", "12_emos_descriptives.py"]],
  ["Code S2. Raw forecasts (Methods: Raw forecasts)",
    "02_t0_forecast.py runs t0-alpha zero-shot on every patient (GPU) and stores seven quantiles for 120 forecast hours. Output: data/t0_quantiles_*.npy, data/t0_features_*.parquet (local only).",
    ["02_t0_forecast.py"]],
  ["Code S3. Part 1: EMOS post-processing, MIMIC-IV temporal test (Results: Part 1, Figure 2, Table 2, Supplementary Tables S1–S3)",
    "emos_core.py contains the shared functions (verification pairs, closed-form CRPS for the normal and the zero-censored normal distribution with a numerical check, minimum-CRPS EMOS fitting, quantile scores). 09_emos_pilot.py fits EMOS on the development years and evaluates the test years. Outputs: results/emos_pilot_*_all.*, figures/emos_pilot_all.png.",
    ["emos_core.py", "09_emos_pilot.py"]],
  ["Code S4. Part 1: transfer to eICU and small-site refitting (Results: Part 1 transfer; Figure 3; Table 3)",
    "10_emos_transfer.py fits EMOS on all MIMIC-IV patients, applies it to eICU, summarises per hospital and runs the small-site experiment (parallel, 20 draws per hospital and sample size). 13_emos_figures.py draws Figure 1 and Figure 3 from the saved aggregates and runs the Wilcoxon signed-rank tests. Outputs: results/emos_transfer_*eicu.*, results/emos_smallsite_*eicu.csv, figures/emos_figure1_design.png, figures/emos_figure3_transfer.png.",
    ["10_emos_transfer.py", "13_emos_figures.py"]],
  ["Code S5. Part 2: multi-model forecast of day-7 creatinine and decision curves (Results: Part 2, Clinical usefulness; Figures 4–6; Table 4; Supplementary Tables S4–S7, Figures S2–S3)",
    "11_cr7_forecast.py recomputes the day-7 creatinine, builds out-of-fold member forecasts (persistence, t0-alpha, linear regression, TabPFN regressor), fits single-member and multi-model EMOS, derives recovery probabilities with the hurdle decomposition, and compares them with the direct classifiers. Run without EXTERNAL_TAG for the MIMIC-IV temporal test and with EXTERNAL_TAG=_eicu for external validation. Outputs: results/cr7_forecast_*.csv/json, figures/cr7_forecast_all*.png; per-patient test probabilities (local only) for 14_decision_curves.py, which computes decision curves, relative economic value and bootstrap differences in net benefit (Figure 6, Supplementary Figure S2, Supplementary Table S5; outputs results/dca_*.csv, figures/emos_figure6_dca.png, figures/emos_figureS2_dca_2.0.png). 15_subgroups.py reports performance by sex, age group and ethnicity (Supplementary Figure S3, Supplementary Tables S6–S7).",
    ["11_cr7_forecast.py", "14_decision_curves.py", "15_subgroups.py"]],
  ["Code S6. Manuscript numbers",
    "collect_numbers.py gathers all aggregate results into numbers.json, from which the manuscript text and tables are generated.",
    ["emos_paper/collect_numbers.py"]],
];
for (const [title, desc, files] of CODE) {
  ch.push(new Paragraph({ children: [new PageBreak()] }));
  ch.push(H1(title));
  ch.push(P(desc));
  ch.push(P("Python 3.11; key libraries: pandas, numpy, polars, scipy, statsmodels, scikit-learn, matplotlib, seaborn, tabpfn, torch, t0 (t0-alpha), joblib. Only aggregate results leave the analysis computer; patient-level files are kept locally in line with the PhysioNet data use agreement.", { italics: true, size: 20 }));
  for (const fl of files) { ch.push(H2(fl)); ch.push(...code(fl)); }
}

const doc = new Document({
  title: "Supplementary File: Statistical Analysis Code",
  styles: { default: { document: { run: { font: FONT, size: 22 } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true, run: { size: 32, bold: true, font: FONT } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true, run: { size: 28, bold: true, font: FONT } }] },
  sections: [{ properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 } } },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 20 })] })] }) },
    children: ch }],
});
Packer.toBuffer(doc).then((b) => { fs.writeFileSync(path.join(HERE, NPJ ? "emos_kidney_forecasting_npj_supplement.docx" : "emos_kidney_forecasting_supplement.docx"), b); console.log("written supplement"); });
