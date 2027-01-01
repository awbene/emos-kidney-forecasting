// Build the supplement (emos_kidney_forecasting_supplement.docx): supplementary methods, figures and tables, and a
// code availability section (the code itself is in the public repository). Run: NODE_PATH=./node_modules node build_supplement.js   (after python collect_numbers.py)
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
const BMC = process.env.VARIANT === "bmc";
const TITLE = (NPJ || BMC) ? "Weather-style post-processing of zero-shot forecasts of kidney function after acute kidney injury: a retrospective multicentre cohort study"
  : "Weather-Style Post-Processing of Kidney Function Forecasts after Acute Kidney Injury: A Retrospective Multicenter Cohort Study";
const f = (x, d = 3) => (x === null || x === undefined ? "NA" : Number(x).toFixed(d));
const pct = (x, d = 1) => (100 * x).toFixed(d) + "%";
const n0 = (x) => Number(x).toLocaleString("en-US");
const get = (arr, cond) => arr.find((o) => Object.entries(cond).every(([k, v]) => o[k] === v));

const P = (t, o = {}, align = AlignmentType.JUSTIFIED) => new Paragraph({ children: [new TextRun({ text: t, font: FONT, size: 22, ...o })], spacing: { after: 120, line: 300 }, alignment: align, keepNext: !!o.bold });
const H1 = (t) => new Paragraph({ keepNext: true, heading: HeadingLevel.HEADING_1, children: [new TextRun({ text: t, font: FONT })], spacing: { before: 360, after: 160 } });
const H2 = (t) => new Paragraph({ keepNext: true, heading: HeadingLevel.HEADING_2, children: [new TextRun({ text: t, font: FONT })], spacing: { before: 240, after: 120 } });
const border = { style: BorderStyle.SINGLE, size: 4, color: "CCCCCC" };
const borders = { top: border, bottom: border, left: border, right: border };
// table never wider than the text area (9360 DXA) and no column narrower than its longest word
function fitWidths(header, rows, widths, fs) {
  const total = Math.min(9360, widths.reduce((a, b) => a + b, 0));
  const longest = (s, k) => Math.max(...String(s).replace(/\*\*/g, "").split(/[\s–-]+/).map((w) => w.length * fs * k));
  const min = widths.map((_, i) => 130 + Math.max(longest(header[i], 6.1), ...rows.map((r) => longest(r[i] ?? "", 5.6))));
  const fixed = new Set();
  let out = widths;
  for (let it = 0; it < widths.length; it++) {
    const rest = total - [...fixed].reduce((a, i) => a + min[i], 0);
    const free = widths.reduce((a, w, i) => a + (fixed.has(i) ? 0 : w), 0);
    out = widths.map((w, i) => Math.floor(fixed.has(i) ? min[i] : w * rest / free));
    const low = out.findIndex((w, i) => !fixed.has(i) && w < min[i]);
    if (low < 0) break;
    fixed.add(low);
  }
  return out;
}
function table(header, rows, widths, fs = 16) {
  widths = fitWidths(header, rows, widths, fs);
  const total = widths.reduce((a, b) => a + b, 0);
  const cell = (txt, w, head, first) => new TableCell({
    width: { size: w, type: WidthType.DXA }, borders,
    shading: head ? { fill: "D5E8F0", type: ShadingType.CLEAR, color: "auto" } : undefined,
    margins: { top: 40, bottom: 40, left: 35, right: 35 },
    children: [new Paragraph({ alignment: first ? AlignmentType.LEFT : AlignmentType.CENTER,
      children: [new TextRun({ text: String(txt), font: FONT, size: fs, bold: head })] })],
  });
  return new Table({ width: { size: total, type: WidthType.DXA }, columnWidths: widths,
    rows: [new TableRow({ tableHeader: true, children: header.map((h, i) => cell(h, widths[i], true, i === 0)) }),
      ...rows.map((r) => new TableRow({ cantSplit: true, children: r.map((c, i) => cell(c, widths[i], false, i === 0)) }))] });
}
const note = (t) => new Paragraph({ children: [new TextRun({ text: t, font: FONT, size: 16 })], spacing: { before: 60, after: 240 } });
function image(file, widthIn = 6.5) {
  const buf = fs.readFileSync(path.join(FIG, file));
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
  const W = Math.round(widthIn * 96);
  return new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ type: "png", data: buf,
    transformation: { width: W, height: Math.round(W * h / w) } })] });
}

const today = new Date().toISOString().slice(0, 10);
const ch = [];
ch.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 160 },
  children: [new TextRun({ text: BMC ? "Additional file 1: Supplementary methods, figures and tables" : "Supplementary Information", bold: true, size: 32, font: FONT })] }));
ch.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 360 },
  children: [new TextRun({ text: `${TITLE} — ${today}`, italics: true, size: 22, font: FONT })] }));
ch.push(H1("Contents"));
for (const t of ["Supplementary Methods. Details of cohort definitions, models, evaluation and software",
  "Supplementary Figure S1. Histograms of continuous variables (distribution assessment)",
  "Supplementary Table S1. Part 1: quantile score by lead time (MIMIC-IV temporal test)",
  "Supplementary Table S2. Part 1: fitted EMOS coefficients",
  "Supplementary Table S3. Part 1: quantile calibration (MIMIC-IV temporal test)",
  "Supplementary Table S4. Part 2: all forecasters and both recovery thresholds, with calibration",
  "Supplementary Figure S2. Decision curves and relative economic value for recovery at the 2.0× threshold",
  "Supplementary Table S5. Net benefit at prespecified threshold probabilities",
  "Supplementary Figure S3. Performance by sex, age group and ethnicity",
  "Supplementary Table S6. Recovery at day 7 by sex, age group and ethnicity",
  "Supplementary Table S7. Hourly forecasts by sex, age group and ethnicity",
  "Supplementary Figure S4. Flow diagram of both cohorts",
  "Supplementary Figure S5. PIT histograms of the EMOS-type models",
  "Supplementary Figure S6. Coverage of the 80% interval by lead time",
  "Supplementary Table S8. Part 1: ablations without the foundation model, quantile recalibration and calibration of the tails",
  "Supplementary Table S9. Part 1: calibration and skill across eICU hospitals",
  "Supplementary Table S10. Part 1: alternative creatinine input and a second foundation model (Chronos-2)",
  "Supplementary Table S11. Part 2: timing of the last available creatinine, with calibration, net benefit and event capture",
  "Code availability. Public code repository and the scripts behind each result (Code S1–S7)"]) ch.push(P("• " + t));

// ---- Supplementary Methods (detail moved from the main text) ----
ch.push(new Paragraph({ children: [new PageBreak()] }));
ch.push(H1("Supplementary Methods"));
for (const [h, t] of [
  ["Cohort and baseline", "Body weight was needed to express urine output in ml/kg/h; patients with missing weight or weight <30 or >300 kg were excluded. Baseline creatinine was the lowest value 7–365 days before hospital admission (MIMIC-IV only), otherwise the lowest value from hospital admission to AKI onset; if no value preceded onset, the first available value was used (in eICU, the first ICU value). Urine-output coverage was the share of hours from AKI onset to the landmark with a charted urine value. The development/test split in MIMIC-IV used the anchor year groups (before 2017 vs 2017 or later). The day-7 creatinine was the last available value after the landmark and up to day 7. It may precede day 7, above all in eICU, where no values after ICU discharge are available; its timing is reported in the Results and in Supplementary Table S11. Deaths after hospital discharge and KRT after ICU discharge were recorded in MIMIC-IV only."],
  ["Foundation-model forecasts", "t0-alpha (package tfc-t0 version 0.6.1, patch size 32) natively emits the 10th, 25th, 50th, 75th and 90th percentiles; the package extrapolated the 5th and 95th percentiles with exponential tails pinned through the two outermost native levels. Creatinine entered as an hourly series in which unmeasured hours were missing. In the sensitivity analysis, creatinine was carried forward hourly from each measurement (missing only before the first value). Chronos-2 (chronos-forecasting 3.0.0, model amazon/chronos-2) was run multivariately with the same past covariates, context and horizon."],
  ["EMOS specifications", "EMOS1: location = a + b·(t0-alpha median) + c·lead + d·(median × lead); log-spread = e + f·log(t0-alpha 80% interval width) + g·lead. EMOS2 adds the persistence value to the location. Persistence-only EMOS: location from persistence, lead time and their interaction; log-spread from lead time. Simple regression: urine output on the 6-hour and 24-hour means before the landmark, creatinine on the last value and the last value measured at least 24 hours before the landmark, each with lead-time interactions, with the same distributional families. Quantile recalibration: within each lead-time block (1–6, 7–12, 13–24, 25–48, 49–72 and 73–120 hours), each requested quantile level was replaced by the corresponding empirical quantile of the development-set PIT values (randomised at zero for urine output)."],
  ["Small-site experiment and KRT censoring", "Samples of 100 local patients were drawn only where at least 50 patients remained for testing. The three options were the transferred model, the transferred model with locally refitted location and spread intercepts, and EMOS fitted on the local sample only. For KRT censoring, verification values at or after the first KRT start after the landmark (reprodICU procedure and extracorporeal tables) were removed and all models refitted."],
  ["Part 2 predictors and models", "The linear regression forecaster used the predictors of the companion study's logistic model with urine features: KDIGO stage, creatinine at the landmark and its slope, baseline eGFR, age, urine output and oliguric hours 24–48 hours after onset, and the urine-output slope. The full tabular feature set (49 features) comprised urine-output blocks and oliguria counts, diuretic dose and response, fluid balance, vasopressor and inotrope hours, mean arterial pressure and laboratory values at the landmark. The multi-model EMOS log-spread was a linear function of the TabPFN and t0-alpha interval widths and the standard deviation of the four forecast medians. Penalised logistic regression used an L2 penalty with the penalty strength chosen by cross-validation."],
  ["Evaluation details", "Bootstrap CIs used 1,000 samples for forecast scores and 2,000 for AUROC and net benefit; paired differences used the same samples. Inverse-probability weights for having a last creatinine on days 6–7 came from a logistic model on the reference and urine predictors and were re-estimated in each bootstrap sample. Net-benefit differences were estimated at threshold probabilities of 0.2, 0.3, 0.4 and 0.5. Verification data comprised a median of 61 (IQR 23–116) observed urine hours and 5 (2–8) creatinine values per MIMIC-IV patient; all creatinine values used for verification were serum, plasma or blood specimens."],
  ["Software", "Python 3.11 with numpy 2.4, pandas 2.3, scipy 1.17, statsmodels 0.15, scikit-learn 1.7, tabpfn 6.2 (TabPFN 2.5 weights), tfc-t0 0.6.1 and chronos-forecasting 3.0.0; Word documents were generated with Node.js (docx 9.5). The complete code is in the public repository (see Code availability)."],
]) { ch.push(H2(h)); ch.push(P(t)); }

// ---- Figure S1 ----
ch.push(new Paragraph({ children: [new PageBreak()] }));
ch.push(H1("Supplementary Figure S1"));
ch.push(image("emos_histograms_1.png", 6.3));
ch.push(image("emos_histograms_2.png", 6.3));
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
const lab4 = { direct_LR_M1: "Direct LR (M1)", direct_PLR_full: "Direct penalised LR, all features", direct_TabPFN_M6: "Direct TabPFN (M6)", forecast_PERS_LRhurdle: "Forecast: persistence + logistic hurdle", forecast_EMOS_PERS: "Forecast: persistence", forecast_EMOS_T0: "Forecast: t0-alpha", forecast_EMOS_OLS: "Forecast: linear regression", forecast_rawTPFN: "Forecast: TabPFN raw (no EMOS)", forecast_EMOS_TPFN: "Forecast: TabPFN", forecast_EMOS_MULTI: "Forecast: multi-model EMOS" };
const rowsS4 = [];
for (const [c, cl] of [["mimic", "MIMIC-IV"], ["eicu", "eICU"]]) for (const thr of ["1.25", "1.5", "2.0", "3.0", "composite"]) for (const k of Object.keys(lab4)) {
  const r = get(N[`p2_bin_${c}`], { threshold: thr, model: k });
  if (!r) continue;
  rowsS4.push([`${cl}, ${thr === "composite" ? "composite" : "<" + thr + "×"}: ${lab4[k]}`, `${n0(r.n)} (${n0(r.events)})`, `${f(r.AUROC)} (${f(r.AUROC_lo)}–${f(r.AUROC_hi)})`,
    k === "direct_TabPFN_M6" ? "reference" : `${f(r.dAUROC_vs_TabPFN)} (${f(r.d_lo)} to ${f(r.d_hi)})`, f(r.Brier), f(r.cal_intercept, 2), f(r.cal_slope, 2)]);
}
ch.push(P("Supplementary Table S4. Part 2: recovery at day 7 at four creatinine thresholds (1.25×, 1.5×, 2.0× and 3.0× baseline) and for the composite endpoint of the companion study (creatinine and urine output). The direct classifiers were refitted on each endpoint; the forecast routes reused the same distribution.", { bold: true, size: 20 }));
ch.push(table(["Cohort, endpoint: model", "n (recovered)", "AUROC (95% CI)", "ΔAUROC vs direct TabPFN (95% CI)", "Brier", "Calibration intercept", "Calibration slope"], rowsS4, [3000, 1100, 1500, 1700, 700, 800, 800], 14));
ch.push(note("Calibration intercept (calibration-in-the-large) and slope from logistic recalibration of the predicted probabilities. Hurdle model: TabPFN classifier, except for the persistence + logistic hurdle route (logistic regression on the five reference predictors). TabPFN raw: the TabPFN regressor's median and 10th–90th percentile width used as a normal distribution without EMOS. Composite endpoint: alive, no KRT, last creatinine <1.5× baseline and no urine output <0.5 ml/kg/h over 6 hours in the 24 hours before day 7 or ICU discharge. LR, logistic regression. Bootstrap CIs from 2,000 samples; differences paired."));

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
// ---- revision: Figures S4-S6, Tables S8-S10 ----
const R1 = (coh, t, m) => get(N.rev1, { cohort: coh, target: t, method: m });
ch.push(new Paragraph({ children: [new PageBreak()] }));
ch.push(H1("Supplementary Figure S4"));
ch.push(image("emos_figureS4_flow.png", 6.5));
ch.push(P("Supplementary Figure S4. Flow diagram of the MIMIC-IV and eICU cohorts. The urine-coverage criterion (at least 80% of hours with charted urine output from AKI onset to the landmark) was required for the hourly urine-output context of the foundation model.", { size: 20 }));
ch.push(H1("Supplementary Figure S5"));
ch.push(image("emos_figureS_pit.png", 6.5));
ch.push(P("Supplementary Figure S5. Probability integral transform (PIT) histograms of the EMOS-type models for urine output (a–d; randomised at zero) and creatinine (e–h), MIMIC-IV temporal test (blue) and eICU (orange). A calibrated forecast has a flat histogram at 1; a U shape indicates overconfidence, a slope indicates bias. The excess at PIT >0.9 for urine output shows that the upper tail is too light; the excess between 0.2 and 0.5 shows that the median is slightly too high.", { size: 20 }));
ch.push(H1("Supplementary Figure S6"));
ch.push(image("emos_figureS_leadcal.png", 6.5));
ch.push(P("Supplementary Figure S6. Coverage of the central 80% forecast interval by lead time for urine output (a, b) and creatinine (c, d) in the MIMIC-IV temporal test set and in eICU. The dashed line marks nominal coverage. The number of observations per lead-time block is shown on the x-axis.", { size: 20 }));
ch.push(H1("Supplementary Table S8"));
const mS8 = { PERS: "Persistence + empirical errors", T0: "Raw t0-alpha", EMOS1: "EMOS, t0-alpha only", EMOS2: "EMOS2, t0-alpha + persistence", EMOS_P: "EMOS, persistence only", REG: "Simple regression", EMOS2_QR: "EMOS2 + quantile recalibration" };
const rowsS8 = [];
for (const coh of ["MIMIC-IV test", "eICU"]) for (const [t, tl] of [["uo", "urine output"], ["cr", "creatinine"]]) for (const m of Object.keys(mS8)) {
  const r = R1(coh, t, m), bn = coh === "eICU" ? "hospital" : "patient";
  rowsS8.push([`${coh === "eICU" ? "eICU" : "MIMIC-IV"}, ${tl}: ${mS8[m]}`, f(r.QS, 4), m === "EMOS2" ? "reference" : `${f(r.d_vs_EMOS2, 4)}` + (r[`d_vs_EMOS2_lo_${bn}`] !== undefined && r[`d_vs_EMOS2_lo_${bn}`] !== null ? ` (${f(r[`d_vs_EMOS2_lo_${bn}`], 4)} to ${f(r[`d_vs_EMOS2_hi_${bn}`], 4)})` : ""),
    f(r.MAE_median, 3), pct(r.cov80, 1), pct(r.cov90, 1), pct(r.below_q05, 1), pct(r.below_median, 1), pct(r.above_q95, 1)]);
}
ch.push(P("Supplementary Table S8. Part 1: models without the foundation model, quantile recalibration and calibration of the tails (MIMIC-IV temporal test; eICU with all models fitted on MIMIC-IV)", { bold: true, size: 20 }));
ch.push(table(["Cohort, variable: method", "QS", "Δ QS vs EMOS2 (95% CI)", "MAE", "80% cov.", "90% cov.", "Below q05 (5%)", "Below median (50%)", "Above q95 (5%)"], rowsS8, [2900, 700, 1700, 650, 700, 700, 800, 800, 800], 14));
ch.push(note("QS, quantile score (ml/kg/h or mg/dl); MAE, mean absolute error of the forecast median. Ideal values in parentheses. Simple regression: 6-hour and 24-hour mean urine output before the landmark, or last creatinine and last creatinine measured ≥24 hours before the landmark, with lead-time interactions and lead-dependent spread. Quantile recalibration: requested levels replaced by development-set PIT quantiles per lead block. CIs for differences from 1,000 bootstrap samples resampled by patient (MIMIC-IV) or by hospital (eICU). KRT-censored results: " + ["MIMIC-IV test, KRT-censored", "eICU, KRT-censored"].map((c) => ["uo", "cr"].map((t) => `${c.split(",")[0]} ${t === "uo" ? "urine" : "creatinine"} QS persistence ${f(R1(c, t, "PERS").QS)}, raw ${f(R1(c, t, "T0").QS)}, EMOS2 ${f(R1(c, t, "EMOS2").QS)}`).join("; ")).join("; ") + "."));
ch.push(H1("Supplementary Table S9"));
const HXs = N.rev1_extra.hospitals;
const rowsS9 = [];
for (const [t, tl] of [["uo", "Urine output"], ["cr", "Creatinine"]]) for (const m of ["T0", "PERS", "EMOS2", "EMOS_P", "REG", "EMOS2_QR"]) {
  const x = HXs[t][m];
  rowsS9.push([`${tl} (${HXs[t].n_hospitals} hospitals, ${n0(HXs[t].n_patients)} patients): ${mS8[m]}`, `${pct(x.cov80_med, 0)} (${pct(x.cov80_iqr[0], 0)}–${pct(x.cov80_iqr[1], 0)})`, `${pct(x.cov80_range[0], 0)}–${pct(x.cov80_range[1], 0)}`, pct(x.below_med_med, 0),
    m === "PERS" ? "reference" : `${(100 * x.rel_vs_PERS_med).toFixed(1)}% (${(100 * x.rel_vs_PERS_p10_p90[0]).toFixed(1)}% to ${(100 * x.rel_vs_PERS_p10_p90[1]).toFixed(1)}%)`, m === "PERS" ? "—" : pct(x.better_than_PERS, 0)]);
}
ch.push(P("Supplementary Table S9. Part 1: calibration and skill across eICU hospitals with at least 20 patients (models fitted on MIMIC-IV and applied unchanged)", { bold: true, size: 20 }));
ch.push(table(["Variable: method", "80% coverage, median (IQR)", "80% coverage, range", "Below median, median", "QS change vs persistence, median (10th–90th percentile)", "Hospitals better than persistence"], rowsS9, [3300, 1300, 1100, 900, 1900, 1000], 14));
ch.push(H1("Supplementary Table S10"));
const fmN = { T0: "t0-alpha, sparse creatinine (main analysis)", T0_LOCF: "t0-alpha, creatinine carried forward", CHR2: "Chronos-2, sparse creatinine", CHR2_LOCF: "Chronos-2, creatinine carried forward" };
const rowsS10 = [];
for (const [t, tl] of [["uo", "Urine output"], ["cr", "Creatinine"]]) {
  const pe = get(N.rev1_fm, { forecaster: "T0", target: t, version: "PERS" });
  rowsS10.push([`${tl}: persistence + empirical errors`, f(pe.QS), f(pe.QS_1_6h), f(pe.MAE_median), pct(pe.cov80, 1), pct(pe.below_q05, 1), "—", "—", "—"]);
  for (const k of Object.keys(fmN)) {
    const r = get(N.rev1_fm, { forecaster: k, target: t, version: "raw" }), e = get(N.rev1_fm, { forecaster: k, target: t, version: "EMOS2" });
    rowsS10.push([`${tl}: ${fmN[k]}`, f(r.QS), f(r.QS_1_6h), f(r.MAE_median), pct(r.cov80, 1), pct(r.below_q05, 1), f(e.QS), pct(e.cov80, 1), f(e.w_t0_median, 2)]);
  }
}
ch.push(P("Supplementary Table S10. Part 1: raw and post-processed forecasts with an alternative creatinine input and a second foundation model (MIMIC-IV temporal test)", { bold: true, size: 20 }));
ch.push(table(["Variable: forecaster", "Raw QS", "Raw QS 1–6 h", "Raw MAE", "Raw 80% cov.", "Raw below q05", "EMOS2 QS", "EMOS2 80% cov.", "EMOS2 weight of model median"], rowsS10, [3300, 750, 800, 750, 800, 800, 800, 850, 1000], 14));
ch.push(note("Same context, covariates, horizon, verification pairs and EMOS2 specification as the main analysis. Carried forward: each creatinine value repeated hourly until the next measurement (missing only before the first value). Chronos-2: amazon/chronos-2 (chronos-forecasting 3.0.0), multivariate with the same past covariates. t0-alpha: tfc-t0 0.6.1, whose 5th and 95th percentiles are extrapolated with exponential tails. QS, quantile score; MAE, mean absolute error of the median."));

ch.push(H1("Supplementary Table S11"));
const mS11 = { forecast_EMOS_MULTI: "forecast route (multi-model EMOS)", direct_TabPFN_M6: "direct TabPFN", forecast_EMOS_PERS: "persistence route", direct_PLR_full: "penalised LR", direct_LR_M1: "LR (M1)" };
const aS11 = { all: "all patients", d67: "days 6–7", d67_ipw: "days 6–7, IPW" };
const fz = (x, d) => f(x, d).replace(/^-(0\.0+)$/, "$1").replace("-", "−");   // no "-0.00", true minus sign
const rowsS11 = [], c2 = (r, k, d) => `${fz(r[k], d)} (${fz(r[k + "_lo"], d)} to ${fz(r[k + "_hi"], d)})`;
for (const [c, cl] of [["MIMIC-IV test", "MIMIC-IV"], ["eICU", "eICU"]]) for (const a of Object.keys(aS11)) {
  for (const m of Object.keys(mS11)) {
    const r = get(N.rev3, { cohort: c, analysis: a, model: m });
    rowsS11.push([`${cl}, ${aS11[a]}: ${mS11[m]}`, `${n0(r.n)} (${n0(r.recovered)})`, c2(r, "AUROC", 3), f(r.Brier, 3), c2(r, "cal_intercept", 2), c2(r, "cal_slope", 2), f(r["nb_0.2"], 3), c2(r, "nb_0.3", 3), f(r["nb_0.4"], 3), f(r["nb_0.5"], 3)]);
  }
  const r = get(N.rev3, { cohort: c, analysis: a, model: "forecast_EMOS_MULTI" });
  rowsS11.push([`${cl}, ${aS11[a]}: flag all`, `${n0(r.n)} (${n0(r.recovered)})`, "—", "—", "—", "—", ...["0.2", "0.3", "0.4", "0.5"].map((t) => fz(r[`nball_${t}`], 3))]);
}
ch.push(P("Supplementary Table S11. Part 2: recovery at day 7 (creatinine <1.5× baseline) by timing of the last available creatinine: discrimination, calibration and net benefit", { bold: true, size: 20 }));
ch.push(table(["Cohort, analysis: model", "n (recovered)", "AUROC (95% CI)", "Brier", "Calibration intercept (95% CI)", "Calibration slope (95% CI)", "NB pt 0.2", "NB pt 0.3 (95% CI)", "NB pt 0.4", "NB pt 0.5"], rowsS11, [1780, 970, 1120, 560, 1150, 1100, 560, 1130, 650, 650], 13));
const C3 = N.rev3_capture, cM3 = C3["MIMIC-IV test"], cE3 = C3["eICU"];
ch.push(note(`Models fitted as in the main analysis. Days 6–7: patients who died or received KRT plus patients whose last available creatinine was measured within 48 hours before day 7 (${n0(cM3.last_value_days67)} of ${n0(cM3.alive_noKRT)} MIMIC-IV and ${n0(cE3.last_value_days67)} of ${n0(cE3.alive_noKRT)} eICU patients alive without KRT). IPW: weighted by the inverse probability of having such a value (logistic model on the reference and urine predictors among patients alive without KRT; death and KRT have weight 1). 95% CIs from 2,000 bootstrap samples of patients, with the weights re-estimated in each sample. Net benefit (NB) for flagging patients at risk of non-recovery; it depends on the event rate and should be compared within an analysis, not between analyses with different event rates. LR, logistic regression; pt, threshold probability. Event capture: of ${n0(cM3.n)} MIMIC-IV test patients, ${cM3.post_hospital_deaths} died after hospital discharge and ${cM3.ward_krt} received KRT after ICU discharge by day 7, events that eICU does not record. If all had been counted as recovered, the AUROC would have been ${f(cM3.auroc.forecast_EMOS_MULTI[1], 3)} instead of ${f(cM3.auroc.forecast_EMOS_MULTI[0], 3)} (forecast route) and ${f(cM3.auroc.direct_TabPFN_M6[1], 3)} instead of ${f(cM3.auroc.direct_TabPFN_M6[0], 3)} (direct TabPFN). In eICU, ${n0(cE3.alive_hosp_discharge_before_day7)} of ${n0(cE3.n)} patients left hospital alive before day 7; their later status is unknown.`));

const CODE = [
  ["Code S1. Study population (Results: Study population; Table 1; Supplementary Figure S1)",
    "00_build_reprodicu.py builds the harmonised reprodICU tables; 01_build_cohort.py defines AKI onset, baseline creatinine, the 48-hour landmark cohort, the hourly context series and the cr7 endpoint (run once with DATA_TAG=_all for MIMIC-IV and with REPRODICU_DATASETS=eICU, DATA_TAG=_all_eicu, PREADM_BASELINE=0, SPLIT_YEAR=9999 for eICU); 12_emos_descriptives.py produces Table 1 and the histograms. Outputs: data/cohort_*.parquet, data/series_*.npz (local only), results/flow_*.json, results/emos_table1.csv, figures/emos_histograms_1.png and _2.png.",
    ["00_build_reprodicu.py", "01_build_cohort.py", "12_emos_descriptives.py"]],
  ["Code S2. Raw forecasts (Methods: Raw forecasts)",
    "02_t0_forecast.py runs t0-alpha zero-shot on every patient (GPU) and stores seven quantiles for 120 forecast hours. Output: data/t0_quantiles_*.npy, data/t0_features_*.parquet (local only).",
    ["02_t0_forecast.py"]],
  ["Code S3. Part 1: EMOS post-processing, MIMIC-IV temporal test (Results: Part 1, Figure 2, Table 2, Supplementary Tables S1–S3)",
    "emos_core.py contains the shared functions (verification pairs, closed-form CRPS for the normal and the zero-censored normal distribution with a numerical check, minimum-CRPS EMOS fitting, quantile scores). 09_emos_part1.py fits EMOS on the development years and evaluates the test years. Outputs: results/emos_part1_*_all.*, figures/emos_part1_all.png.",
    ["emos_core.py", "09_emos_part1.py"]],
  ["Code S4. Part 1: transfer to eICU and small-site refitting (Results: Part 1 transfer; Figure 3; Table 3)",
    "10_emos_transfer.py fits EMOS on all MIMIC-IV patients, applies it to eICU, summarises per hospital and runs the small-site experiment (parallel, 20 draws per hospital and sample size). 13_emos_figures.py draws Figure 1 and Figure 3 from the saved aggregates and runs the Wilcoxon signed-rank tests. Outputs: results/emos_transfer_*eicu.*, results/emos_smallsite_*eicu.csv, figures/emos_figure1_design.png, figures/emos_figure3_transfer.png.",
    ["10_emos_transfer.py", "13_emos_figures.py"]],
  ["Code S5. Part 2: multi-model forecast of day-7 creatinine and decision curves (Results: Part 2, Clinical usefulness; Figures 4–6; Table 4; Supplementary Tables S4–S7, Figures S2–S3)",
    "11_cr7_forecast.py recomputes the day-7 creatinine, builds out-of-fold member forecasts (persistence, t0-alpha, linear regression, TabPFN regressor), fits single-member and multi-model EMOS, derives recovery probabilities with the hurdle decomposition, and compares them with the direct classifiers. Run without EXTERNAL_TAG for the MIMIC-IV temporal test and with EXTERNAL_TAG=_eicu for external validation. Outputs: results/cr7_forecast_*.csv/json, figures/cr7_forecast_all*.png; per-patient test probabilities (local only) for 14_decision_curves.py, which computes decision curves, relative economic value and bootstrap differences in net benefit (Figure 6, Supplementary Figure S2, Supplementary Table S5; outputs results/dca_*.csv, figures/emos_figure6_dca.png, figures/emos_figureS2_dca_2.0.png). 15_subgroups.py reports performance by sex, age group and ethnicity (Supplementary Figure S3, Supplementary Tables S6–S7). In the revision, 11_cr7_forecast.py additionally fits thresholds of 1.25× and 3.0×, penalised logistic regression on all features, the fully simple persistence route with a logistic hurdle, the raw TabPFN distribution without EMOS and the composite endpoint.",
    ["11_cr7_forecast.py", "14_decision_curves.py", "15_subgroups.py"]],
  ["Code S6. Manuscript numbers",
    "collect_numbers.py gathers all aggregate results into numbers.json, from which the manuscript text and tables are generated.",
    ["emos_paper/collect_numbers.py"]],
  ["Code S7. Revision analyses (Supplementary Figures S4–S6, Supplementary Tables S4 and S8–S11, Table 5)",
    "16_part1_revision.py fits the models without the foundation model, quantile recalibration, PIT and rank histograms, calibration by lead time and hospital, hospital-clustered bootstrap CIs, KRT censoring and the specimen check. 18_fm_sensitivity.py reruns t0-alpha with carried-forward creatinine and Chronos-2 (GPU) and scores them raw and after EMOS. 17_part2_revision.py reports status at the landmark, the subgroup at or above 1.5× baseline, timing of the day-7 creatinine with inverse-probability weighting, baseline source and net benefit versus the persistence route. 20_timing_sensitivity.py extends the timing analysis to calibration, Brier score and net benefit, re-estimates the weights in each bootstrap sample and counts events that eICU does not record. 19_flow_figure.py draws the flow diagram. Outputs: results/rev1_*, results/rev2_*, results/rev3_*, figures/emos_figureS*.png.",
    ["16_part1_revision.py", "17_part2_revision.py", "18_fm_sensitivity.py", "19_flow_figure.py", "20_timing_sensitivity.py"]],
];
// The code itself is in the public repository; the supplement lists which script produces which result.
ch.push(new Paragraph({ children: [new PageBreak()] }));
ch.push(H1("Code availability"));
ch.push(P("The complete, commented analysis code is available at https://github.com/awbene/emos-kidney-forecasting (archived on Zenodo, doi:10.5281/zenodo.25836188). Python 3.11; key libraries: pandas, numpy, polars, scipy, statsmodels, scikit-learn, matplotlib, seaborn, tabpfn, torch, t0 (t0-alpha), joblib. Only aggregate results leave the analysis computer. The scripts, in the order of the Results:", {}, AlignmentType.LEFT));
for (const [title, desc, files] of CODE) {
  ch.push(H2(title));
  ch.push(P(`${desc} Files: ${files.join(", ")}.`, {}, AlignmentType.LEFT));   // file names: no justified gaps
}

const doc = new Document({
  title: "Supplementary Information",
  styles: { default: { document: { run: { font: FONT, size: 22 } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true, run: { size: 32, bold: true, font: FONT } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true, run: { size: 28, bold: true, font: FONT } }] },
  sections: [{ properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 } } },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 20 })] })] }) },
    children: ch }],
});
Packer.toBuffer(doc).then((b) => { fs.writeFileSync(path.join(HERE, NPJ ? "emos_kidney_forecasting_npj_supplement.docx" : BMC ? "emos_kidney_forecasting_bmc_additional_file1.docx" : "emos_kidney_forecasting_supplement.docx"), b); console.log("written supplement"); });
