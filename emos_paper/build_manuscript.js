// Build the EMOS manuscript (emos_kidney_forecasting.docx) from numbers.json and the figure PNGs.
// Run: NODE_PATH=./node_modules node build_manuscript.js   (after python collect_numbers.py)
const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, PageNumber, Footer, Table, TableRow,
  TableCell, WidthType, ShadingType, BorderStyle, ImageRun, LevelFormat, PageBreak,
} = require("docx");

const HERE = __dirname;
const FIG = path.join(HERE, "..", "figures");
const N = JSON.parse(fs.readFileSync(path.join(HERE, "numbers.json"), "utf8"));
const PM = JSON.parse(fs.readFileSync(path.join(HERE, "refs", "pubmed_refs.json"), "utf8"));

// ------------------------------------------------------------------ references (numbered by first citation) ----
const NP = " [Not indexed in PubMed; please verify]";
const REFS = {
  hoste: PM["26162677"], kellum_rev: PM["34267223"], kdigo: PM["22890468"], adqi: PM["28239173"],
  kellum_rec: PM["27635668"], kellum_uo: PM["25568178"], longterm: PM["40424522"], haredasht: PM["37161365"],
  lin: PM["39758155"], orakle: PM["40420108"], neyra: PM["35868537"], wang: PM["43131633"], tabpfn: PM["39780007"],
  bracher: PM["33577550"], cramer: PM["35394862"], janssen: PM["18083464"], moons: PM["22397946"],
  calster: PM["31842878"], hierarchy: PM["26772608"], tripod: PM["38626948"], mimic: PM["36596836"],
  eicu: PM["30204154"], ckdepi: PM["34554658"], finlayson: PM["34260843"], feedback: PM["40695651"],
  prophecy: PM["40264961"], christo: PM["30763612"],
  vickers06: PM["17099194"], vickers19: PM["31592444"], dcaguide: PM["30241973"],
  richardson: "Richardson DS. Skill and relative economic value of the ECMWF ensemble prediction system. Q J R Meteorol Soc. 2000;126(563):649-67." + NP,
  glahn: "Glahn HR, Lowry DA. The use of model output statistics (MOS) in objective weather forecasting. J Appl Meteorol. 1972;11(8):1203-11." + NP,
  gneiting05: "Gneiting T, Raftery AE, Westveld AH, Goldman T. Calibrated probabilistic forecasting using ensemble model output statistics and minimum CRPS estimation. Mon Weather Rev. 2005;133(5):1098-118." + NP,
  gneiting07: "Gneiting T, Raftery AE. Strictly proper scoring rules, prediction, and estimation. J Am Stat Assoc. 2007;102(477):359-78." + NP,
  thorarins: "Thorarinsdottir TL, Gneiting T. Probabilistic forecasts of wind speed: ensemble model output statistics by using heteroscedastic censored regression. J R Stat Soc Ser A Stat Soc. 2010;173(2):371-88." + NP,
  scheuerer: "Scheuerer M. Probabilistic quantitative precipitation forecasting using ensemble model output statistics. Q J R Meteorol Soc. 2014;140(680):1086-96." + NP,
  vannitsem: "Vannitsem S, Bremnes JB, Demaeyer J, Evans GR, Flowerdew J, Hemri S, et al. Statistical postprocessing for weather forecasts: review, challenges, and avenues in a big data world. Bull Am Meteorol Soc. 2021;102(3):E681-99." + NP,
  t0: "Meyer L, Sole C, Xiang H, et al. t0: a time-series foundation model for forecasting with context. arXiv. 2026. arXiv:2609.24559." + NP,
  reprodicu: "CUB-CORR. reprodICU: harmonisation of international intensive care databases. GitHub. Commit 1dfb0c2. Accessed December 7, 2026. https://github.com/CUB-CORR/reprodICU" + " [Software; no peer-reviewed publication identified]",
};
const order = [];
function cite(keys) {
  const nums = keys.map((k) => {
    if (!REFS[k]) throw new Error("unknown reference " + k);
    if (!order.includes(k)) order.push(k);
    return order.indexOf(k) + 1;
  }).sort((a, b) => a - b);
  // compress ranges 1,2,3 -> 1-3
  const out = [];
  for (let i = 0; i < nums.length; i++) {
    let j = i;
    while (j + 1 < nums.length && nums[j + 1] === nums[j] + 1) j++;
    out.push(j - i >= 2 ? `${nums[i]}–${nums[j]}` : j > i ? `${nums[i]},${nums[j]}` : `${nums[i]}`);
    i = j;
  }
  return out.join(",");
}

// ------------------------------------------------------------------ number helpers --------------------------------
const f = (x, d = 3) => (x === null || x === undefined ? "NA" : Number(x).toFixed(d));
const pct = (x, d = 1) => (100 * x).toFixed(d) + "%";
const spct = (x, d = 1) => (x >= 0 ? "+" : "−") + Math.abs(100 * x).toFixed(d) + "%";
const sg = (x, d = 3) => (x >= 0 ? "+" : "−") + Math.abs(x).toFixed(d);
const fm = (x, d = 2) => (x < 0 ? "−" : "") + Math.abs(x).toFixed(d);   // minus sign, no plus
const ci = (lo, hi, d = 3) => `${sg(lo, d)} to ${sg(hi, d)}`;
const ci0 = (lo, hi, d = 3) => `${f(lo, d)}–${f(hi, d)}`;
const pval = (p) => (p < 0.001 ? "p<0.001" : `p=${p.toFixed(3)}`);
const n0 = (x) => Number(x).toLocaleString("en-US");
const get = (arr, cond) => {
  const r = arr.find((o) => Object.entries(cond).every(([k, v]) => o[k] === v));
  if (!r) throw new Error("missing " + JSON.stringify(cond));
  return r;
};
const P1M = (t, m) => get(N.p1_mimic, { target: t, method: m });
const P1E = (t, m) => get(N.p1_eicu, { target: t, method: m });
const SM = (t, n, m) => get(N.p1_small, { target: t, n_fit: n, method: m });
const B = (c, thr, m) => get(N[`p2_bin_${c}`], { threshold: Number(thr), model: m });
const C = (c, m) => get(N[`p2_cont_${c}`], { method: m });
const LEAD = (t, b, m) => get(N.p1_mimic_lead, { target: t, lead_block: b, method: m });
const CAL = (t, m, lv) => get(N.p1_mimic_calib, { target: t, method: m, level: lv });
const FM = N.flow_mimic, FE = N.flow_eicu;
const atRiskM = FM["after excluding <80% hourly urine coverage from t0 to landmark"];
const atRiskE = FE["after excluding <80% hourly urine coverage from t0 to landmark"];
const evalM = FM["day-7 creatinine endpoint assessable (creatinine after the landmark, death or KRT)"];
const evalE = FE["day-7 creatinine endpoint assessable (creatinine after the landmark, death or KRT)"];
const T1 = (row, col) => get(N.table1, { Characteristic: row })[col].replace(/\(([0-9.]+)\)$/, "($1%)");

// ------------------------------------------------------------------ docx helpers ----------------------------------
const FONT = "Arial";
const NPJ = process.env.VARIANT === "npj";   // npj Digital Medicine format: unstructured abstract, Methods after Discussion
// text with inline markers: [[c:key1,key2]] superscript citation, ^x^ superscript, _x_ italic, **x** bold
function runs(text, base = {}) {
  const out = [];
  const re = /\[\[c:([^\]]+)\]\]|\^([^^]+)\^|\*\*([^*]+)\*\*|_([^_]+)_/g;
  let last = 0, m;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) out.push(new TextRun({ text: text.slice(last, m.index), font: FONT, ...base }));
    if (m[1]) out.push(new TextRun({ text: cite(m[1].split(",").map((s) => s.trim())), superScript: true, font: FONT, ...base }));
    else if (m[2]) out.push(new TextRun({ text: m[2], superScript: true, font: FONT, ...base }));
    else if (m[3]) out.push(new TextRun({ text: m[3], bold: true, font: FONT, ...base }));
    else if (m[4]) out.push(new TextRun({ text: m[4], italics: true, font: FONT, ...base }));
    last = re.lastIndex;
  }
  if (last < text.length) out.push(new TextRun({ text: text.slice(last), font: FONT, ...base }));
  return out;
}
const WORDS = { main: 0 };
let counting = false;
function P(text, opts = {}) {
  if (counting) WORDS.main += text.replace(/\[\[c:[^\]]+\]\]/g, "").split(/\s+/).filter(Boolean).length;
  return new Paragraph({ children: runs(text, opts.run || {}), spacing: { after: 160, line: 360 },
    alignment: opts.align || AlignmentType.JUSTIFIED, ...(opts.para || {}) });
}
const H1 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text: t, font: FONT })],
  spacing: { before: 360, after: 160 } });
const H2 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun({ text: t, font: FONT })],
  spacing: { before: 240, after: 120 } });
function abs(head, text) {
  return new Paragraph({ children: [new TextRun({ text: head + ": ", bold: true, font: FONT }), ...runs(text)],
    spacing: { after: 120, line: 320 }, alignment: AlignmentType.JUSTIFIED });
}
const border = { style: BorderStyle.SINGLE, size: 4, color: "CCCCCC" };
const borders = { top: border, bottom: border, left: border, right: border };
function table(header, rows, widths, fs = 16) {
  const total = widths.reduce((a, b) => a + b, 0);
  const cell = (txt, w, head, first) => new TableCell({
    width: { size: w, type: WidthType.DXA }, borders,
    shading: head ? { fill: "D5E8F0", type: ShadingType.CLEAR, color: "auto" } : undefined,
    margins: { top: 40, bottom: 40, left: 80, right: 80 },
    children: [new Paragraph({ children: runs(String(txt), { size: fs, bold: head }),
      alignment: first ? AlignmentType.LEFT : AlignmentType.CENTER })],
  });
  return new Table({
    width: { size: total, type: WidthType.DXA }, columnWidths: widths,
    rows: [new TableRow({ tableHeader: true, children: header.map((h, i) => cell(h, widths[i], true, i === 0)) }),
      ...rows.map((r) => new TableRow({ children: r.map((c, i) => cell(c, widths[i], false, i === 0)) }))],
  });
}
const caption = (t) => new Paragraph({ children: runs(t, { size: 20 }), spacing: { before: 80, after: 280, line: 280 },
  alignment: AlignmentType.JUSTIFIED });
const tnote = (t) => new Paragraph({ children: runs(t, { size: 16 }), spacing: { before: 60, after: 280 },
  alignment: AlignmentType.JUSTIFIED });
function image(file, widthIn = 6.5) {
  const buf = fs.readFileSync(path.join(FIG, file));
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
  const W = Math.round(widthIn * 96);
  return new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 200 },
    children: [new ImageRun({ type: "png", data: buf, transformation: { width: W, height: Math.round(W * h / w) } })] });
}

// ------------------------------------------------------------------ key numbers -----------------------------------
const uoM = { e: P1M("uo", "EMOS2"), e1: P1M("uo", "EMOS1"), t: P1M("uo", "T0"), p: P1M("uo", "PERS") };
const crM = { e: P1M("cr", "EMOS2"), e1: P1M("cr", "EMOS1"), t: P1M("cr", "T0"), p: P1M("cr", "PERS") };
const uoE = { e: P1E("uo", "EMOS2_M"), e1: P1E("uo", "EMOS1_M"), t: P1E("uo", "T0"), p: P1E("uo", "PERS_M") };
const crE = { e: P1E("cr", "EMOS2_M"), e1: P1E("cr", "EMOS1_M"), t: P1E("cr", "T0"), p: P1E("cr", "PERS_M") };
const S = N.p1_sites, ST = N.p1_site_tests;
const b15M = { lr: B("mimic", 1.5, "direct_LR_M1"), tp: B("mimic", 1.5, "direct_TabPFN_M6"), fc: B("mimic", 1.5, "forecast_EMOS_MULTI") };
const b15E = { lr: B("eicu", 1.5, "direct_LR_M1"), tp: B("eicu", 1.5, "direct_TabPFN_M6"), fc: B("eicu", 1.5, "forecast_EMOS_MULTI") };
const b20M = { tp: B("mimic", 2.0, "direct_TabPFN_M6"), fc: B("mimic", 2.0, "forecast_EMOS_MULTI") };
const b20E = { tp: B("eicu", 2.0, "direct_TabPFN_M6"), fc: B("eicu", 2.0, "forecast_EMOS_MULTI") };
const cM = { tp: C("mimic", "EMOS_TPFN"), mu: C("mimic", "EMOS_MULTI"), pe: C("mimic", "EMOS_PERS"), t0: C("mimic", "EMOS_T0"), ol: C("mimic", "EMOS_OLS"), rt0: C("mimic", "raw_T0") };
const cE = { tp: C("eicu", "EMOS_TPFN"), mu: C("eicu", "EMOS_MULTI"), pe: C("eicu", "EMOS_PERS"), t0: C("eicu", "EMOS_T0"), ol: C("eicu", "EMOS_OLS"), rt0: C("eicu", "raw_T0") };
const wM = N.p2_coefs_mimic.EMOS_MULTI.theta, wE = N.p2_coefs_eicu.EMOS_MULTI.theta;   // [a0, PERS, T0, OLS, TPFN, ...]
const H = N.p2_hosp;
const DC = (c, thr, pt) => get(N.dca, { cohort: c, threshold: thr, pt: pt });
const DR = (c, thr) => N.dca_range[`${c}|${thr}`];
const dM = DR("MIMIC-IV temporal test", "1.5"), dE = DR("eICU external", "1.5");
const dM2 = DR("MIMIC-IV temporal test", "2.0"), dE2 = DR("eICU external", "2.0");
const d3M = DC("MIMIC-IV temporal test", 1.5, 0.3), d3E = DC("eICU external", 1.5, 0.3);
const maxD = Math.max(dM.max_abs_diff, dE.max_abs_diff, dM2.max_abs_diff, dE2.max_abs_diff);
const dcaAll = N.dca.filter((r) => true);
const nSig = dcaAll.filter((r) => r.d_lo > 0 || r.d_hi < 0).length;
const sigRows = dcaAll.filter((r) => r.d_lo > 0 || r.d_hi < 0);
const sigTxt = sigRows.length === 0 ? "None of the 16 prespecified paired comparisons with direct TabPFN excluded zero"
  : `${sigRows.length === 1 ? "One" : sigRows.length} of the 16 prespecified paired comparisons with direct TabPFN excluded zero (${sigRows.map((r) => `${r.cohort === "eICU external" ? "eICU" : "MIMIC-IV"}, ${r.threshold.toFixed(1)}× threshold, pt ${r.pt.toFixed(1)}: ${sg(r.d_fc_direct, 4)}, 95% CI ${ci(r.d_lo, r.d_hi, 4)}, favouring the ${r.d_fc_direct > 0 ? "forecast route" : "direct classifier"}`).join("; ")})`;
const SG2 = (c, g, m) => get(N.sub2, { cohort: c, group: g, model: m });
const sub2fc = N.sub2.filter((r) => r.model === "Forecast route" && r.variable !== "All");
const sub2tp = N.sub2.filter((r) => r.model === "Direct TabPFN" && r.variable !== "All");
const maxSubD = Math.max(...sub2fc.map((r) => Math.abs(r.dAUROC)));
const sub1 = N.sub1.filter((r) => r.variable !== "All");
const covE = sub1.map((r) => r.cov80_EMOS2), covT = sub1.map((r) => r.cov80_T0);
const maxFcSexCitl = Math.max(...sub2fc.filter((r) => r.variable === "Sex").map((r) => Math.abs(r.cal_intercept)));
const uoCoef = N.p1_coefs.uo.EMOS2, crCoef = N.p1_coefs.cr.EMOS2;
const nHospSmall = N.p1_small_n.hospitals;

// ------------------------------------------------------------------ content ---------------------------------------
const TITLE = NPJ ? "Weather-forecasting post-processing calibrates foundation-model forecasts of kidney function across 124 hospitals: a retrospective cohort study"
  : "Calibrated Probabilistic Forecasts of Kidney Function after Acute Kidney Injury Using Weather-Forecasting Post-Processing: A Retrospective Multicenter Cohort Study";
const children = [];
children.push(new Paragraph({ children: [new TextRun({ text: TITLE, bold: true, size: 32, font: FONT })],
  alignment: AlignmentType.CENTER, spacing: { after: 240 } }));
children.push(P("Benedikt Marahrens^1,2^, Noa Zeiß^1^, Oliver Ritter^1,2^, Daniel Patschan^1,2^, Stefan Erfurt^1,2^ [author list and order to be confirmed]", { align: AlignmentType.CENTER }));
children.push(P("^1^ [Department/clinic, hospital, city, country — to be completed]; ^2^ Brandenburg Medical School Theodor Fontane, Neuruppin, Germany", { align: AlignmentType.CENTER, run: { size: 20 } }));
children.push(P("Corresponding author: Benedikt Marahrens [address and e-mail to be completed]", { align: AlignmentType.CENTER, run: { size: 20 } }));
if (!NPJ) children.push(P("Running title: Weather-style post-processing of kidney function forecasts", { align: AlignmentType.CENTER, run: { size: 20 } }));

// Abstract
children.push(H1("Abstract"));
if (NPJ) {
  children.push(P(`Clinical prediction models usually reduce prognosis to a single risk, and foundation models are increasingly applied zero-shot without checking calibration. Weather forecasting addresses both problems by statistically post-processing raw model output (ensemble model output statistics, EMOS). We applied EMOS to forecasts of kidney function in ${n0(atRiskM + atRiskE)} critically ill adults with persisting acute kidney injury from MIMIC-IV and 123 eICU hospitals. Zero-shot foundation-model forecasts of hourly urine output and creatinine were biased and overconfident (80% interval coverage ${pct(uoM.t.cov80, 0)} and ${pct(crM.t.cov80, 0)}). EMOS with seven or eight parameters restored calibration, transferred unchanged to eICU, where it outperformed persistence in ${pct(S.uo.better_PERS, 0)} of hospitals, and was not improved by local refitting. Deriving the probability of recovery at day 7 from a forecast distribution of creatinine matched a directly trained classifier in discrimination (external AUROC ${f(b15E.fc.AUROC)} vs ${f(b15E.tp.AUROC)}) and net benefit, and yielded other recovery thresholds without refitting.`));
} else {
  children.push(abs("Background", "Prognosis after acute kidney injury (AKI) is usually reduced to a single risk of non-recovery. Weather forecasting instead issues calibrated distributions by statistically correcting raw model output (ensemble model output statistics, EMOS). We tested this approach in intensive care."));
  children.push(abs("Methods", `Retrospective cohort study of adults with persisting AKI 48 hours after onset in MIMIC-IV (n=${n0(atRiskM)}; temporal split) and eICU (n=${n0(atRiskE)}; 123 hospitals). Part 1 post-processed zero-shot foundation-model (t0-alpha) forecasts of hourly urine output and creatinine with EMOS, transferred the fit unchanged to eICU, and refitted it with 10–100 local patients. Part 2 combined four forecasters of day-7 creatinine by EMOS, derived the probability of recovery (alive, no kidney replacement therapy, creatinine <1.5× baseline), and compared it with direct classifiers, including decision curves.`));
  children.push(abs("Results", `Raw forecasts were biased and overconfident (80% interval coverage ${pct(uoM.t.cov80, 0)} for urine, ${pct(crM.t.cov80, 0)} for creatinine). EMOS reduced the urine quantile score by ${spct(-(uoM.e.QS / uoM.t.QS - 1), 0).slice(1)} and restored coverage (${pct(uoM.e.cov80, 0)}). Transferred to eICU, EMOS outperformed persistence in ${pct(S.uo.better_PERS, 0)} of hospitals; local refitting did not improve it. The forecast route predicted day-7 recovery as well as a direct TabPFN classifier (AUROC ${f(b15M.fc.AUROC)} vs ${f(b15M.tp.AUROC)} internally; ${f(b15E.fc.AUROC)} vs ${f(b15E.tp.AUROC)} in eICU), matched a refitted classifier at a second threshold without refitting, and gave the same net benefit, exceeding default strategies at threshold probabilities of ${f(Math.max(dM.use_lo, dE.use_lo), 2)}–0.85.`));
  children.push(abs("Conclusions", "Weather-style post-processing turns biased foundation-model forecasts into calibrated, transferable forecasts of kidney function. Forecasting creatinine as a distribution is as accurate and clinically useful as direct classification and yields any recovery threshold from one model."));
  children.push(P("Keywords: acute kidney injury; kidney recovery; probabilistic forecasting; ensemble model output statistics; foundation model; calibration; intensive care", { run: { size: 20 } }));
}

counting = true;
// Introduction
children.push(H1("Introduction"));
children.push(P(`Acute kidney injury (AKI) affects more than half of critically ill adults and is associated with death, prolonged dependence on kidney replacement therapy (KRT), and chronic kidney disease.[[c:hoste,kellum_rev,longterm]] Whether kidney function recovers in the first days after AKI shapes clinical decisions on fluid and drug management, timing of KRT, and nephrology follow-up, and recovery within seven days separates transient AKI from acute kidney disease.[[c:adqi,kellum_rec]]`));
children.push(P(`Most prognostic models for AKI reduce the clinical question to a single probability of a binary event, such as non-recovery or major adverse kidney events.[[c:haredasht,lin,neyra,orakle,wang]] This framing has three practical limitations. First, each threshold or definition requires a separate model, although definitions of recovery and of kidney outcomes vary widely. Second, a single probability says nothing about the expected course of urine output or creatinine. Third, recent comparisons show that more complex learners add little discrimination over well-specified regression models and that calibration deteriorates when models are moved to new hospitals.[[c:christo,wang,calster,finlayson]]`));
children.push(P(`Weather forecasting faced the same problems decades ago and solved them with statistical post-processing. Numerical weather models are run several times to give an ensemble; their raw output is biased and under-dispersive, so a small regression model is fitted to past forecast–observation pairs to correct location and spread. This approach, model output statistics and its ensemble extension EMOS (ensemble model output statistics), produces calibrated predictive distributions and is routine in operational forecasting.[[c:glahn,gneiting05,vannitsem]] Censored variants handle variables with a point mass at zero, such as precipitation.[[c:thorarins,scheuerer]] Epidemic forecasting has adopted parts of this toolkit, including proper scoring rules and interval-based evaluation.[[c:gneiting07,bracher,cramer]] In clinical prediction, these methods have hardly been used.`));
children.push(P(`Time-series foundation models now provide zero-shot probabilistic forecasts of clinical time series without training on local data, and tabular foundation models such as TabPFN predict well in small samples.[[c:t0,tabpfn]] Such models resemble raw numerical weather output: available everywhere, but not calibrated for a given clinical setting. We therefore asked two questions. First, can EMOS post-processing turn zero-shot foundation-model forecasts of hourly urine output and creatinine into calibrated forecasts, and does the correction transfer to other hospitals or require local data? Second, does a multi-model probabilistic forecast of day-7 creatinine, from which the probability of recovery is derived, perform as well as a classifier trained directly on the recovery endpoint? We hypothesised that post-processing would improve calibration and accuracy and that the forecast route would match direct classification while offering any recovery threshold from a single model.`));

function methods() {
children.push(H1("Methods"));
children.push(H2("Data sources and study population"));
children.push(P(`We used MIMIC-IV version 3.1 (one academic centre, Boston, USA) and the eICU Collaborative Research Database (208 US hospitals, 2014–2015), both harmonised with reprodICU.[[c:mimic,eicu,reprodicu]] Both databases are de-identified and publicly available after credentialing; the original projects were approved by the institutional review boards of the Beth Israel Deaconess Medical Center and the Massachusetts Institute of Technology with a waiver of informed consent. The analysis follows TRIPOD+AI where applicable.[[c:tripod]] The cohorts are those of a companion analysis of kidney recovery (manuscript in preparation [update with the reference or preprint once available]); the present study reuses the cohorts and the stored foundation-model forecasts and adds new analyses only.`));
children.push(P(`Adults with AKI in the intensive care unit (ICU) were included at their first ICU stay with AKI. AKI was defined by KDIGO creatinine and urine-output criteria; time zero (t0) was the first criterion met in the ICU.[[c:kdigo]] Patients with kidney failure, chronic dialysis, kidney transplantation, nephrostomy or bladder irrigation were excluded. Baseline creatinine was the lowest value 7–365 days before hospital admission (MIMIC-IV only) and otherwise the lowest value from hospital admission to t0; baseline estimated glomerular filtration rate (eGFR) used the 2021 CKD-EPI creatinine equation.[[c:ckdepi]] Forecasts were issued at a landmark 48 hours after t0. Patients were eligible if they were alive, in the ICU, without KRT and still met an AKI criterion at the landmark, and had at least 80% hourly urine-output coverage from t0 to the landmark. MIMIC-IV patients admitted before 2017 formed the development set and those admitted in 2017 or later the temporal test set (anchor year groups); eICU served as external validation.`));
children.push(H2("Forecast targets"));
children.push(P(`Part 1 targeted every observed hourly urine output (ml/kg/h) and every creatinine value (mg/dl) during the 120 hours after the landmark, until ICU discharge or death. Part 2 targeted the creatinine endpoint at day 7 (cr7): recovery was defined as alive at day 7, no KRT after the landmark, and a last creatinine between the landmark and day 7 below 1.5 times baseline (ICU and ward values in MIMIC-IV; ICU values in eICU). Death and KRT counted as non-recovery. A second threshold of 2.0 times baseline (no persisting KDIGO stage 2 or higher at day 7) tested flexibility.`));
children.push(H2("Raw forecasts"));
children.push(P(`The time-series foundation model t0-alpha (about 102 million parameters, no training on study data) forecast hourly urine output and creatinine jointly from the 72-hour context (24 hours before t0 to the landmark), using diuretic dose, vasopressor and inotrope infusion, net fluid balance and mean arterial pressure as past covariates.[[c:t0]] It returned seven quantiles (5th to 95th percentile) for each of the 120 forecast hours. Persistence served as the simple reference: the mean urine output of the last 6 hours or the last creatinine before the landmark, combined with the empirical distribution of its errors in the development set for each lead-time block.`));
children.push(H2("Part 1: EMOS post-processing of hourly forecasts"));
children.push(P(`EMOS fits a parametric predictive distribution whose location and spread depend on the raw forecast.[[c:gneiting05]] Creatinine was modelled as log-normal. Urine output was modelled on the square-root scale as a normal distribution left-censored at zero, so that anuria receives a point mass, as in precipitation post-processing.[[c:thorarins,scheuerer]] The location was a linear function of the t0-alpha median, lead time and their interaction, and in the main model (EMOS2) also of the persistence value; the logarithm of the spread was a linear function of the logarithm of the t0-alpha 80% interval width and lead time. EMOS1 used t0-alpha inputs only. Parameters (seven or eight per variable) were estimated by minimising the mean continuous ranked probability score (CRPS) in closed form; the censored-normal CRPS was verified against numerical integration.[[c:gneiting07]]`));
children.push(P(`For transfer, EMOS was refitted on all MIMIC-IV patients and applied unchanged to eICU. To mimic a small hospital, we drew 10, 25, 50 or 100 patients from each eICU hospital with at least 100 eligible patients (20 random draws each; 100 only if at least 50 patients remained for testing) and evaluated three options on the remaining patients of the same hospital: the transferred model; the transferred model with two locally refitted intercepts for location and spread (analogous to recalibration-in-the-large[[c:janssen,moons]]); and EMOS fitted on local patients only.`));
children.push(H2("Part 2: multi-model forecast of day-7 creatinine"));
children.push(P(`Because cr7 is a hurdle outcome, the probability of recovery was decomposed as P(recovery) = [1 − P(death or KRT by day 7)] × P(r < log 1.5 | alive without KRT), where r is the logarithm of the day-7 creatinine divided by baseline. Four forecasters of r were combined: persistence (creatinine at the landmark relative to baseline); t0-alpha (median and 80% interval of the last forecast hour); linear regression on the predictors of the companion study's logistic model with urine features (KDIGO stage, creatinine and its slope, baseline eGFR, age, urine output and oliguric hours 24–48 hours after t0, urine slope); and a TabPFN regressor (version 2.5, default settings) on the full tabular feature set (49 features: urine output blocks and oliguria counts, diuretic dose and response, fluid balance, vasopressor and inotrope hours, mean arterial pressure and landmark laboratory values).[[c:tabpfn]] A multi-model EMOS fitted the location as a weighted sum of the four forecasts and the log-spread from the TabPFN and t0-alpha interval widths and the standard deviation of the four medians, the classic ensemble-spread term. To avoid optimistic weights, development-set forecasts of the regression models were out-of-fold (5-fold cross-validation). Single-member EMOS models were fitted for comparison. P(death or KRT by day 7) came from a TabPFN classifier on the same features.`));
children.push(P(`Comparators were the two direct classifiers of the companion study, refitted on cr7: a logistic regression with KDIGO stage, creatinine and its slope, baseline eGFR and age (M1), and a TabPFN classifier on the full feature set (M6). For the 2.0 threshold, both classifiers were refitted on that endpoint, whereas the forecast route reused the same distribution. For the external validation, all models were fitted on all MIMIC-IV patients.`));
children.push(H2("Evaluation and statistical analysis"));
const DCA_METHODS = P(`Clinical usefulness was assessed by decision-curve analysis.[[c:vickers06,vickers19,dcaguide]] We assumed that patients predicted not to recover by day 7 (death, KRT or creatinine at or above the threshold) would be flagged for an intervention, such as nephrology review, avoidance of nephrotoxic drugs or closer monitoring. The net benefit at a threshold probability pt is the proportion of true positives minus the proportion of false positives weighted by pt/(1 − pt), and was compared with flagging all and flagging none, over pt from 0.05 to 0.85. Its meteorological counterpart is the relative economic value of the cost–loss model: a user whose cost of acting is C and whose loss from an unprotected event is L acts when the forecast risk exceeds C/L, and value is expressed relative to the better default strategy (0) and a perfect forecast (1).[[c:richardson]] With C/L = pt, the relative economic value equals the net benefit minus that of the better default strategy, divided by the event rate minus that net benefit (verified numerically), so the same forecast can be read off for any cost–loss ratio. Differences in net benefit between the forecast route and the direct TabPFN classifier were estimated at prespecified thresholds of 0.2, 0.3, 0.4 and 0.5 with 2,000 paired patient bootstrap samples.`);
children.push(P(`Forecast distributions were scored with proper scores: in Part 1 the mean pinball loss over the seven quantile levels (quantile score; twice the score approximates the CRPS, the standard of forecast hubs[[c:bracher,cramer]]), and in Part 2 the closed-form CRPS. Calibration was assessed as coverage of the central 80% and 90% intervals and as the observed share of values below each forecast quantile. Skill was expressed relative to persistence. Recovery probabilities were assessed by the area under the receiver operating characteristic curve (AUROC), Brier score, calibration intercept and slope, and decile calibration plots.[[c:calster,hierarchy]] Confidence intervals (CIs) came from 1,000 (scores) or 2,000 (AUROC) bootstrap samples; scores of repeated observations were resampled by patient. Paired differences used the same bootstrap samples. In eICU, per-hospital relative changes in the quantile score were tested against zero with the Wilcoxon signed-rank test. Continuous variables were assessed for distributional symmetry by visual inspection of histograms (Supplementary Figure S1) rather than normality tests; age and the other right- or left-skewed variables were summarised as median (interquartile range, IQR) and the approximately symmetric baseline eGFR as mean (standard deviation, SD). Cohorts were described without hypothesis tests. Performance was described by sex, age group (<65, 65–79 and ≥80 years) and ethnicity (White, Black, other or unknown; smaller groups were combined) without subgroup hypothesis tests. Two-sided p<0.05 was considered significant. Analyses used Python 3.11 (numpy 2.4, pandas 2.3, scipy 1.17, statsmodels 0.15, scikit-learn 1.7, tabpfn 6.2); the complete code is provided in the supplement.`));
children.push(DCA_METHODS);
children.push(H2("Missing data, sample size and reporting"));
const PK = N.pairs_kept, lost = (o) => o.cr[0] - o.cr[1] + o.uo[0] - o.uo[1], tot = (o) => o.cr[0] + o.uo[0];
children.push(P(`Forecasts were verified only against observed values; unmeasured hours were not imputed. Verification pairs without a persistence value were excluded (${n0(lost(PK.mimic))} of ${n0(tot(PK.mimic))} pairs in MIMIC-IV and ${n0(lost(PK.eicu))} of ${n0(tot(PK.eicu))} in eICU). Missing predictor values were handled natively by TabPFN and t0-alpha and by median imputation, fitted on the training data, in the linear and logistic regression models. Patients whose day-7 endpoint could not be assessed (no creatinine after the landmark and no death or KRT) were excluded from Part 2. No formal sample size calculation was performed; all eligible patients were used. The EMOS models have at most eight parameters and were fitted on 272,742 urine-output and 19,116 creatinine verification pairs from the MIMIC-IV development years, and the Part 2 development set contained ${n0(4213)} patients. No study protocol was prepared, the study was not registered, and patients and the public were not involved in its design or conduct.`));
  if (NPJ) {
    children.push(H2("Use of artificial intelligence tools"));
    children.push(P("[To be confirmed by the authors and adapted to the journal policy:] An AI coding assistant (Claude, Anthropic) was used to write and run analysis code and to draft the manuscript text under the authors' direction. The authors checked all code, results and references and take full responsibility for the content."));
  }
}
if (!NPJ) methods();

// Results
children.push(H1("Results"));
if (NPJ) children.push(P(`Forecasts were issued 48 hours after the onset of acute kidney injury (AKI). Part 1 post-processed zero-shot forecasts of hourly urine output and creatinine over the next 120 hours; Part 2 forecast creatinine at day 7 and derived the probability of recovery from it (Figure 1; Methods).`));
children.push(H2("Study population"));
children.push(P(`Of ${n0(FM["first ICU stay with AKI in the ICU (patients)"])} MIMIC-IV and ${n0(FE["first ICU stay with AKI in the ICU (patients)"])} eICU patients with AKI in the ICU, ${n0(FM["at risk at the 48-h landmark (AKI persists, alive, no RRT, in ICU)"])} and ${n0(FE["at risk at the 48-h landmark (AKI persists, alive, no RRT, in ICU)"])} still had AKI in the ICU at the landmark, and ${n0(atRiskM)} (development ${n0(4262)}, test ${n0(2883)}) and ${n0(atRiskE)} (123 hospitals) met the urine-coverage criterion (Figure 1, Table 1). Most patients had KDIGO stage 1 or 2 at the landmark. By day 7, ${T1("  Recovered (creatinine <1.5× baseline)", "MIMIC-IV test")} of the MIMIC-IV test patients and ${T1("  Recovered (creatinine <1.5× baseline)", "eICU")} of eICU patients had recovered; the cr7 endpoint was assessable in ${n0(evalM)} and ${n0(evalE)} patients. eICU patients more often met only the urine-output criterion and had a lower creatinine ratio at the landmark, partly because no pre-admission baseline was available. Verification data comprised a median of 61 (IQR 23–116) observed urine hours and 5 (2–8) creatinine values per MIMIC-IV patient.`));

children.push(H2("Part 1: post-processing of hourly forecasts (MIMIC-IV temporal test)"));
children.push(P(`Raw t0-alpha forecasts were systematically biased and overconfident (Figure 2, Table 2). For urine output, only ${pct(CAL("uo", "T0", 0.5).observed_below)} of observations fell below the forecast median (expected 50%), indicating underestimation, and the 80% interval covered ${pct(uoM.t.cov80)} of observations. For creatinine, ${pct(CAL("cr", "T0", 0.05).observed_below)} of observations fell below the 5th percentile, and the 80% interval covered ${pct(crM.t.cov80)}. Raw creatinine forecasts were less accurate than persistence (quantile score ${f(crM.t.QS)} vs ${f(crM.p.QS)} mg/dl).`));
children.push(P(`EMOS corrected both errors. For urine output (${n0(uoM.e.n_obs)} hours, ${n0(uoM.e.n_patients)} patients), the quantile score fell from ${f(uoM.t.QS)} to ${f(uoM.e.QS)} ml/kg/h (difference ${sg(uoM.e.dQS_vs_T0)}; 95% CI ${ci(uoM.e.dQS_vs_T0_lo, uoM.e.dQS_vs_T0_hi)}), a skill of ${spct(uoM.e.skill_vs_PERS)} over persistence (95% CI of the difference ${ci(uoM.e.dQS_vs_PERS_lo, uoM.e.dQS_vs_PERS_hi)}), and 80% coverage rose to ${pct(uoM.e.cov80)}. The advantage over persistence grew with lead time, from ${f(LEAD("uo", "1-6 h", "EMOS2").QS)} vs ${f(LEAD("uo", "1-6 h", "PERS").QS)} at 1–6 hours to ${f(LEAD("uo", "73-120 h", "EMOS2").QS)} vs ${f(LEAD("uo", "73-120 h", "PERS").QS)} at 73–120 hours. EMOS1, using t0-alpha alone, achieved most of this gain (${f(uoM.e1.QS)}). For creatinine (${n0(crM.e.n_obs)} values, ${n0(crM.e.n_patients)} patients), EMOS restored calibration (80% coverage ${pct(crM.e.cov80)}) but improved only slightly on persistence (quantile score ${f(crM.e.QS)} vs ${f(crM.p.QS)}; 95% CI of the difference ${ci(crM.e.dQS_vs_PERS_lo, crM.e.dQS_vs_PERS_hi)}): the fitted weight of the t0-alpha median was ${fm(crCoef[1])} on the log scale, compared with ${fm(crCoef[4])} for persistence, whereas for urine output it was ${fm(uoCoef[1])} vs ${fm(uoCoef[4])} (Supplementary Table S2).`));

children.push(H2("Part 1: transfer to eICU and refitting at small sites"));
children.push(P(`Applied unchanged to ${n0(uoE.e.n_patients)} eICU patients in ${uoE.e.n_hospitals} hospitals, the MIMIC-IV EMOS reduced the urine quantile score from ${f(uoE.t.QS)} (raw) and ${f(uoE.p.QS)} (persistence) to ${f(uoE.e.QS)} (95% CI ${ci0(uoE.e.QS_lo, uoE.e.QS_hi)}; 95% CI of the difference vs persistence ${ci(uoE.e.dQS_vs_PERS_M_lo, uoE.e.dQS_vs_PERS_M_hi)}), and the creatinine score from ${f(crE.t.QS)} and ${f(crE.p.QS)} to ${f(crE.e.QS)} (95% CI of the difference vs persistence ${ci(crE.e.dQS_vs_PERS_M_lo, crE.e.dQS_vs_PERS_M_hi)}; Table 2). In eICU, raw t0-alpha was worse than persistence for both variables. Coverage of the 80% interval was ${pct(uoE.e.cov80)} for urine output and ${pct(crE.e.cov80)} for creatinine after transfer, versus ${pct(uoE.t.cov80)} and ${pct(crE.t.cov80)} for raw forecasts. Across hospitals with at least 20 patients, the transferred EMOS was better than raw forecasts in ${pct(S.uo.better_T0, 0)} (urine; median ${spct(S.uo.med_T0)}, ${pval(ST.uo_rel_vs_T0.p)}) and ${pct(S.cr.better_T0, 0)} (creatinine; median ${spct(S.cr.med_T0)}, ${pval(ST.cr_rel_vs_T0.p)}) of hospitals, and better than persistence in ${S.uo.better_PERS.toFixed(2) === S.cr.better_PERS.toFixed(2) ? pct(S.uo.better_PERS, 0) + " of hospitals for both variables" : pct(S.uo.better_PERS, 0) + " and " + pct(S.cr.better_PERS, 0)} (medians ${spct(S.uo.med_PERS)} and ${spct(S.cr.med_PERS)}; both ${pval(Math.max(ST.uo_rel_vs_PERS.p, ST.cr_rel_vs_PERS.p))}; Figure 3).`));
children.push(P(`Local refitting did not improve on the transferred model (Figure 3, Table 3; ${n0(N.p1_small_n.fits)} fits in ${nHospSmall.uo} hospitals for urine and ${nHospSmall.cr} for creatinine). With two locally refitted parameters, the median quantile score was ${spct(SM("uo", 10, "SHIFT").median_rel_QS)} (10 patients) to ${spct(SM("uo", 100, "SHIFT").median_rel_QS)} (100 patients) relative to the transferred model for urine output and ${spct(SM("cr", 10, "SHIFT").median_rel_QS)} to ${spct(SM("cr", 100, "SHIFT").median_rel_QS)} for creatinine. EMOS fitted on local patients only was markedly worse with 10 patients (${spct(SM("uo", 10, "LOCAL").median_rel_QS)} and ${spct(SM("cr", 10, "LOCAL").median_rel_QS)}) and approached the transferred model only with 50 to 100 patients (${spct(SM("uo", 100, "LOCAL").median_rel_QS)} and ${spct(SM("cr", 100, "LOCAL").median_rel_QS)}).`));

children.push(H2("Part 2: forecast of day-7 creatinine and recovery"));
children.push(P(`Among ${n0(cM.mu.n)} MIMIC-IV test patients alive without KRT at day 7, the TabPFN forecaster had the lowest CRPS (${f(cM.tp.CRPS)}; 95% CI ${ci0(cM.tp.CRPS_lo, cM.tp.CRPS_hi)}), followed by persistence (${f(cM.pe.CRPS)}), linear regression (${f(cM.ol.CRPS)}) and t0-alpha (${f(cM.t0.CRPS)}; Figure 4, Table 4). The multi-model EMOS assigned almost all weight to TabPFN (${fm(wM[4])}; persistence ${fm(wM[1])}, t0-alpha ${fm(wM[2])}, linear regression ${fm(wM[3])}) and therefore equalled it (CRPS ${f(cM.mu.CRPS)}). Raw t0-alpha intervals for day-7 creatinine covered ${pct(cM.rt0.cov80)} of observations; after EMOS, coverage was ${pct(cM.t0.cov80)}. External results were consistent (eICU CRPS: TabPFN ${f(cE.tp.CRPS)}, multi-model ${f(cE.mu.CRPS)}, persistence ${f(cE.pe.CRPS)}; 80% coverage ${pct(cE.mu.cov80)}; Figure 5).`));
children.push(P(`For the cr7 endpoint (${n0(b15M.fc.n)} test patients, ${n0(b15M.fc.events)} recovered), the forecast route reached an AUROC of ${f(b15M.fc.AUROC)} (95% CI ${ci0(b15M.fc.AUROC_lo, b15M.fc.AUROC_hi)}), equal to the direct TabPFN classifier (${f(b15M.tp.AUROC)}; difference ${sg(b15M.fc.dAUROC_vs_TabPFN)}, 95% CI ${ci(b15M.fc.d_lo, b15M.fc.d_hi)}) and higher than the logistic reference (${f(b15M.lr.AUROC)}), with similar Brier scores (${f(b15M.fc.Brier)} vs ${f(b15M.tp.Brier)}) and calibration (intercept ${fm(b15M.fc.cal_intercept)}, slope ${fm(b15M.fc.cal_slope)}). In eICU (${n0(b15E.fc.n)} patients, ${n0(b15E.fc.events)} recovered), AUROCs were ${f(b15E.fc.AUROC)} and ${f(b15E.tp.AUROC)} (difference ${sg(b15E.fc.dAUROC_vs_TabPFN)}; 95% CI ${ci(b15E.fc.d_lo, b15E.fc.d_hi)}), Brier scores ${f(b15E.fc.Brier)} and ${f(b15E.tp.Brier)}. Across ${H.n} eICU hospitals with at least 30 patients, the median AUROC was ${f(H.med_forecast)} for the forecast route and ${f(H.med_direct)} for the direct classifier (median difference ${sg(H.med_diff)}, IQR ${sg(H.q25)} to ${sg(H.q75)}). The hurdle classifier for death or KRT reached AUROCs of ${f(N.p2_hurdle_mimic)} and ${f(N.p2_hurdle_eicu)}.`));
children.push(P(`At the 2.0 threshold, the same forecast distribution, without refitting, gave AUROCs of ${f(b20M.fc.AUROC)} (MIMIC-IV) and ${f(b20E.fc.AUROC)} (eICU), compared with ${f(b20M.tp.AUROC)} and ${f(b20E.tp.AUROC)} for TabPFN classifiers trained on that endpoint (differences ${sg(b20M.fc.dAUROC_vs_TabPFN)}, 95% CI ${ci(b20M.fc.d_lo, b20M.fc.d_hi)}, and ${sg(b20E.fc.dAUROC_vs_TabPFN)}, 95% CI ${ci(b20E.fc.d_lo, b20E.fc.d_hi)}). Calibration intercepts were ${fm(b20M.fc.cal_intercept)} vs ${fm(b20M.tp.cal_intercept)} in MIMIC-IV and ${fm(b20E.fc.cal_intercept)} vs ${fm(b20E.tp.cal_intercept)} in eICU (Supplementary Table S4).`));
children.push(H2("Clinical usefulness: decision curves"));
children.push(P(`Non-recovery occurred in ${pct(d3M.event_rate)} of MIMIC-IV test and ${pct(d3E.event_rate)} of eICU patients. The forecast route had a higher net benefit than both flagging all and flagging none at threshold probabilities from ${f(dM.use_lo, 2)} to ${f(dM.use_hi, 2)} in MIMIC-IV and from ${f(dE.use_lo, 2)} to ${f(dE.use_hi, 2)} in eICU, the upper end of the examined range (Figure 6). Its decision curve was nearly identical to that of the direct TabPFN classifier (largest absolute difference in net benefit ${f(dM.max_abs_diff, 3)} in MIMIC-IV and ${f(dE.max_abs_diff, 3)} in eICU) and lay above that of the logistic reference across the range. At a threshold of 0.3, for example, the net benefit was ${f(d3M.nb_forecast)} for the forecast route and ${f(d3M.nb_direct)} for direct TabPFN in MIMIC-IV (difference ${sg(d3M.d_fc_direct)}, 95% CI ${ci(d3M.d_lo, d3M.d_hi)}) and ${f(d3E.nb_forecast)} and ${f(d3E.nb_direct)} in eICU (${sg(d3E.d_fc_direct)}, 95% CI ${ci(d3E.d_lo, d3E.d_hi)}), compared with ${f(d3M.nb_lr)} and ${f(d3E.nb_lr)} for the logistic reference. In eICU, this is equivalent to a net reduction of ${Math.round(d3E.fewer_fp100)} unnecessary flags per 100 patients compared with flagging all. ${sigTxt} (Supplementary Table S5). The relative economic value peaked at ${f(dM.peak_v, 2)} (MIMIC-IV) and ${f(dE.peak_v, 2)} (eICU) at cost–loss ratios close to the event rate. Results were similar for the 2.0 threshold, for which the forecast route reused the same distributions (largest absolute difference ${f(Math.max(dM2.max_abs_diff, dE2.max_abs_diff), 3)}; Supplementary Figure S2).`));
children.push(H2("Performance across patient subgroups"));
children.push(P(`Results were consistent across sex, age group and ethnicity (Supplementary Figure S3, Supplementary Tables S6 and S7). In every subgroup, the AUROCs of the forecast route and the direct TabPFN classifier differed by at most ${f(maxSubD)}, and both exceeded the logistic reference. Discrimination was lowest in patients aged 80 years or older (forecast route ${f(SG2("MIMIC-IV test", "≥80 years", "Forecast route").AUROC)} in MIMIC-IV and ${f(SG2("eICU", "≥80 years", "Forecast route").AUROC)} in eICU). The largest calibration deviations of the forecast route occurred in this age group in MIMIC-IV (intercept ${fm(SG2("MIMIC-IV test", "≥80 years", "Forecast route").cal_intercept)}; direct TabPFN ${fm(SG2("MIMIC-IV test", "≥80 years", "Direct TabPFN").cal_intercept)}) and in the small group with other or unknown ethnicity in eICU (${fm(SG2("eICU", "Other or unknown", "Forecast route").cal_intercept)}; direct TabPFN ${fm(SG2("eICU", "Other or unknown", "Direct TabPFN").cal_intercept)}); negative values indicate overestimated recovery. The logistic reference, which does not include sex, was miscalibrated by sex (intercept ${fm(SG2("MIMIC-IV test", "Female", "Direct LR").cal_intercept)} in women and ${fm(SG2("MIMIC-IV test", "Male", "Direct LR").cal_intercept)} in men in MIMIC-IV; ${fm(SG2("eICU", "Female", "Direct LR").cal_intercept)} and ${fm(SG2("eICU", "Male", "Direct LR").cal_intercept)} in eICU), whereas the absolute intercepts of the forecast route were at most ${f(maxFcSexCitl, 2)}. For the hourly forecasts, coverage of the 80% interval after EMOS ranged from ${pct(Math.min(...covE), 0)} to ${pct(Math.max(...covE), 0)} across subgroups, variables and cohorts, compared with ${pct(Math.min(...covT), 0)} to ${pct(Math.max(...covT), 0)} for raw t0-alpha forecasts.`));

// Discussion
children.push(H1("Discussion"));
children.push(P(`In this two-database study of ${n0(atRiskM + atRiskE)} critically ill patients with persisting AKI, statistical post-processing borrowed from weather forecasting turned biased, overconfident zero-shot forecasts of a time-series foundation model into calibrated forecasts of urine output and creatinine. A correction with seven or eight parameters, fitted once in MIMIC-IV, transferred to 123 eICU hospitals and was not improved by refitting with up to 100 local patients. Forecasting day-7 creatinine as a distribution and deriving the recovery probability from it was as accurate as the best direct classifier, internally and externally, provided a second recovery threshold without refitting, and offered the same net benefit across a wide range of decision thresholds. Combining several forecasters, the core of ensemble post-processing in meteorology, added nothing because one forecaster, TabPFN, dominated.`));
children.push(P(`Our findings mirror the experience in meteorology, where raw ensemble output is typically biased and under-dispersive and EMOS restores calibration with few parameters.[[c:gneiting05,vannitsem]] The censored formulation developed for precipitation and wind speed suited urine output, which has a point mass at anuria.[[c:thorarins,scheuerer]] In clinical prediction, the usual remedy for miscalibration in a new setting is model updating, from recalibration-in-the-large to refitting.[[c:janssen,moons]] Our small-site experiment suggests a different emphasis: when the post-processor is small and fitted on a large, heterogeneous source, it transfers well, and limited local data are more likely to add noise than signal. This is consistent with the observation that calibration is particularly vulnerable to dataset shift.[[c:calster,finlayson]] Previous AKI outcome models, including dynamic deep-learning models for major adverse kidney events, have reported discrimination for single binary endpoints;[[c:haredasht,lin,neyra,orakle,wang]] to our knowledge, calibrated forecast distributions of kidney function have not been evaluated.`));
children.push(P(`Several explanations are plausible for the pattern across variables. Urine output is recorded hourly, so the foundation model sees a dense context and learns its short-term dynamics; its errors are largely systematic (underestimation and too narrow intervals) and therefore correctable. Creatinine is measured once or twice a day, so the zero-shot model has little context and its forecasts were worse than persistence; post-processing then rightly shifts the weight to the last measured value. For day-7 creatinine, TabPFN integrates many clinical predictors, including urine output and fluid balance, and already produced well-calibrated distributions; the other forecasters carried no independent information, which is why their combination weights were close to zero. The equivalence of the forecast route and direct classification follows from the same model family being used for both, but the forecast route has practical advantages: one model yields any threshold, such as recovery definitions or KDIGO stages, and an interpretable range for the expected creatinine. The cost–loss view from meteorology adds a practical argument: a calibrated forecast allows each user, whether a nephrologist deciding on a consultation or an intensivist planning KRT, to act at their own threshold, and the decision curves show that this does not cost net benefit compared with a classifier trained for one endpoint.`));
children.push(P(`The strengths of this study include two large databases with temporal and external validation across 123 hospitals, proper scoring rules and calibration measures as primary outcomes, out-of-fold training of the combination weights, an explicit small-site experiment, recomputation of the day-7 creatinine with complete agreement with the stored endpoint, and consistent calibration across sex, age and ethnicity. Calibration by sex was preserved by the forecast route but not by the logistic reference, which illustrates that a well-specified forecaster can avoid group-specific miscalibration without separate models. All analysis code is available.`));
children.push(P(`This study has limitations. First, it is retrospective and based on US databases; the eICU data are from 2014–2015 and contain creatinine values from the ICU only, so day-7 values were censored at ICU discharge. Second, forecasts were verified only in hours with observed data, and observation ended at ICU discharge or death, which is informative censoring. Third, baselines in eICU were in-hospital minima, which lowers the apparent creatinine ratio. Fourth, the foundation model provided only seven quantiles and no ensemble members, so forecasts of events spanning several hours, such as six hours of oliguria, require additional reordering methods (for example, ensemble copula coupling) that we did not apply. Fifth, a single landmark at 48 hours was studied. Sixth, the decision curves assume a generic intervention with a harm–benefit trade-off expressed only by the threshold; the actual benefit depends on an effective intervention for patients at risk of non-recovery. Seventh, the subgroup analyses were descriptive, ethnicity was unknown in about one in six MIMIC-IV patients, and small groups had to be combined, so differences for smaller populations cannot be excluded. Eighth, the hurdle component for death or KRT was the weakest part of the forecast route in eICU. Finally, any deployed forecast changes treatment and may thereby alter the outcomes it predicts; such feedback loops cannot be assessed retrospectively.[[c:feedback,prophecy]]`));
children.push(P(`Clinically, the results support a forecast-first approach to AKI prognosis: issue a calibrated distribution of kidney function and derive decisions and endpoints from it, rather than building a new classifier for every definition. For hospitals without large local datasets, a post-processor fitted on a large public database may be applied directly. Future work should test the approach in local cohorts, extend it to multi-hour events and further landmarks, compare it with conformal prediction, and study its effect on clinical decisions prospectively.`));
counting = false;
if (NPJ) {
  methods();
  children.push(H1("Data availability"));
  children.push(P("MIMIC-IV (version 3.1) and the eICU Collaborative Research Database are available from PhysioNet to credentialed users who complete the required training and sign the data use agreement. The authors do not share patient-level data. Aggregate results underlying the figures and tables are provided in the Supplementary Information."));
  children.push(H1("Code availability"));
  children.push(P("The complete analysis code, from cohort construction to the manuscript numbers, is provided as Supplementary Code and is available at https://github.com/awbene/emos-kidney-forecasting [currently private; to be made public and archived on Zenodo before publication]. The t0-alpha model and TabPFN were used as publicly released."));
} else {
children.push(H1("Declarations"));
children.push(P("Ethics approval and consent: Secondary analysis of de-identified public databases (MIMIC-IV, eICU-CRD) under PhysioNet credentialed access; no additional ethics approval or consent was required. [Confirm local requirements.]"));
children.push(P("Data availability: MIMIC-IV and eICU-CRD are available from PhysioNet to credentialed users. No patient-level data are shared by the authors. Code: see supplement and https://github.com/awbene/emos-kidney-forecasting [to be made public before publication]."));
children.push(P("Funding: [to be completed]. Competing interests: [to be completed]. Author contributions: [to be completed]. Use of AI tools: analysis code and the first draft were prepared with assistance from an AI coding assistant (Claude, Anthropic) and were checked by the authors [adapt to journal policy]."));
}

// References
children.push(H1("References"));
order.forEach((k) => children.push(new Paragraph({ numbering: { reference: "refs", level: 0 }, children: runs(REFS[k], { size: 20 }),
  spacing: { after: 80 } })));

if (NPJ) {
  children.push(H1("Acknowledgements"));
  children.push(P("[Funding sources and acknowledgements to be completed.]"));
  children.push(H1("Author contributions"));
  children.push(P("[To be completed, e.g. using CRediT: conceptualisation, methodology, formal analysis, writing – original draft, writing – review and editing, supervision.]"));
  children.push(H1("Competing interests"));
  children.push(P("[To be completed: The authors declare no competing interests.]"));
}
// Tables
children.push(new Paragraph({ children: [new PageBreak()] }));
children.push(H1("Tables"));
children.push(P("**Table 1.** Characteristics of the study cohorts at the 48-hour landmark", { align: AlignmentType.LEFT }));
const t1cols = ["MIMIC-IV development", "MIMIC-IV test", "eICU"];
children.push(table(["Characteristic", "MIMIC-IV development (<2017)", "MIMIC-IV test (≥2017)", "eICU (external)"],
  N.table1.map((r) => [r.Characteristic.replace(/^ {2}/, "   "), ...t1cols.map((c) => r[c] ?? "")]), [3840, 1840, 1840, 1840]));
children.push(tnote("Continuous variables are shown as median (IQR) or mean (SD) according to visual histogram assessment (Supplementary Figure S1). Baseline creatinine: lowest value 7–365 days before admission (MIMIC-IV), otherwise lowest in-hospital value before AKI onset. eGFR, CKD-EPI 2021 creatinine equation. Cohorts are described without hypothesis tests. AKI, acute kidney injury; eGFR, estimated glomerular filtration rate; IQR, interquartile range; KDIGO, Kidney Disease: Improving Global Outcomes; SD, standard deviation."));

const T2rows = [];
for (const [t, lab, unit] of [["uo", "Urine output", "ml/kg/h"], ["cr", "Creatinine", "mg/dl"]]) {
  for (const [m, me, name] of [["PERS", "PERS_M", "Persistence"], ["T0", "T0", "Raw t0-alpha"], ["EMOS1", "EMOS1_M", "EMOS, t0-alpha only"], ["EMOS2", "EMOS2_M", "EMOS, t0-alpha + persistence"]]) {
    const a = P1M(t, m), b = P1E(t, me);
    T2rows.push([`${lab} (${unit}): ${name}`, `${f(a.QS)} (${ci0(a.QS_lo, a.QS_hi)})`, spct(a.skill_vs_PERS), pct(a.cov80, 0),
      `${f(b.QS)} (${ci0(b.QS_lo, b.QS_hi)})`, spct(b.skill_vs_PERS), pct(b.cov80, 0)]);
  }
}
children.push(P("**Table 2.** Part 1: accuracy and calibration of hourly forecasts, MIMIC-IV temporal test and eICU external validation", { align: AlignmentType.LEFT }));
children.push(table(["Variable and method", "MIMIC-IV QS (95% CI)", "Skill", "80% coverage", "eICU QS (95% CI)", "Skill", "80% coverage"],
  T2rows, [2760, 1520, 1040, 880, 1520, 1040, 880]));
children.push(tnote(`QS, quantile score (mean pinball loss over seven quantile levels; lower is better; in the unit of the variable). Skill (relative to persistence) = 1 − QS/QS(persistence). Coverage: share of observations inside the forecast 10th–90th percentile (ideal 80%). MIMIC-IV: fitted on development years, n=${n0(uoM.e.n_obs)} urine hours (${n0(uoM.e.n_patients)} patients) and ${n0(crM.e.n_obs)} creatinine values (${n0(crM.e.n_patients)} patients). eICU: fitted on all MIMIC-IV patients and applied unchanged; n=${n0(uoE.e.n_obs)} urine hours (${n0(uoE.e.n_patients)} patients) and ${n0(crE.e.n_obs)} creatinine values (${n0(crE.e.n_patients)} patients). CIs from patient-cluster bootstrap (1,000 samples). EMOS, ensemble model output statistics.`));

const T3rows = [];
for (const [t, lab] of [["uo", "Urine output"], ["cr", "Creatinine"]]) {
  for (const n of [10, 25, 50, 100]) {
    const sh = SM(t, n, "SHIFT"), lo = SM(t, n, "LOCAL"), t0 = SM(t, n, "T0"), em = SM(t, n, "EMOS2_M");
    T3rows.push([`${lab}, ${n} local patients (${sh.n_hospitals} hospitals)`,
      `${spct(sh.median_rel_QS)} (${spct(sh.q25)} to ${spct(sh.q75)})`, pct(sh.share_better_than_transfer, 0),
      `${spct(lo.median_rel_QS)} (${spct(lo.q25)} to ${spct(lo.q75)})`, pct(lo.share_better_than_transfer, 0),
      `${spct(t0.median_rel_QS)}`, `${pct(em.median_cov80, 0)} / ${pct(sh.median_cov80, 0)} / ${pct(lo.median_cov80, 0)}`]);
  }
}
children.push(P("**Table 3.** Part 1: refitting EMOS at small eICU sites compared with the transferred MIMIC-IV model", { align: AlignmentType.LEFT }));
children.push(table(["Variable, local fitting sample", "MIMIC-IV EMOS + 2 local parameters: QS change, median (IQR)", "Hospitals improved", "Local-only EMOS: QS change, median (IQR)", "Hospitals improved", "Raw t0-alpha: QS change", "80% coverage: transferred / +2 parameters / local-only"],
  T3rows, [2300, 1700, 900, 1700, 900, 1000, 1700]));
children.push(tnote("Per hospital, the change in QS relative to the transferred MIMIC-IV EMOS on the same local test patients was averaged over 20 random draws of the local fitting sample; the table shows the median (IQR) across hospitals. Positive values mean worse than the transferred model. Hospitals with at least 100 eligible patients; 100-patient samples only where at least 50 patients remained for testing. QS, quantile score; EMOS, ensemble model output statistics."));

const T4rows = [];
const lab4 = { direct_LR_M1: "Direct logistic regression (M1)", direct_TabPFN_M6: "Direct TabPFN classifier (M6)", forecast_EMOS_PERS: "Forecast route: persistence", forecast_EMOS_T0: "Forecast route: t0-alpha", forecast_EMOS_OLS: "Forecast route: linear regression", forecast_EMOS_TPFN: "Forecast route: TabPFN", forecast_EMOS_MULTI: "Forecast route: multi-model EMOS" };
const cmap = { forecast_EMOS_PERS: "EMOS_PERS", forecast_EMOS_T0: "EMOS_T0", forecast_EMOS_OLS: "EMOS_OLS", forecast_EMOS_TPFN: "EMOS_TPFN", forecast_EMOS_MULTI: "EMOS_MULTI" };
for (const k of Object.keys(lab4)) {
  const a = B("mimic", 1.5, k), b = B("eicu", 1.5, k);
  const ca = cmap[k] ? C("mimic", cmap[k]).CRPS : null, cb = cmap[k] ? C("eicu", cmap[k]).CRPS : null;
  T4rows.push([lab4[k], ca === null ? "—" : f(ca), `${f(a.AUROC)} (${ci0(a.AUROC_lo, a.AUROC_hi)})`, k === "direct_TabPFN_M6" ? "reference" : `${sg(a.dAUROC_vs_TabPFN)} (${ci(a.d_lo, a.d_hi)})`, f(a.Brier),
    cb === null ? "—" : f(cb), `${f(b.AUROC)} (${ci0(b.AUROC_lo, b.AUROC_hi)})`, k === "direct_TabPFN_M6" ? "reference" : `${sg(b.dAUROC_vs_TabPFN)} (${ci(b.d_lo, b.d_hi)})`, f(b.Brier)]);
}
children.push(P("**Table 4.** Part 2: day-7 creatinine forecast and recovery at day 7 (creatinine <1.5× baseline), MIMIC-IV temporal test and eICU external validation", { align: AlignmentType.LEFT }));
children.push(table(["Model", "MIMIC-IV CRPS", "MIMIC-IV AUROC (95% CI)", "ΔAUROC vs TabPFN (95% CI)", "Brier", "eICU CRPS", "eICU AUROC (95% CI)", "ΔAUROC vs TabPFN (95% CI)", "Brier"],
  T4rows, [2100, 800, 1300, 1400, 700, 800, 1300, 1400, 700], 15));
children.push(tnote(`CRPS of log(day-7 creatinine/baseline) among patients alive without KRT at day 7 (MIMIC-IV n=${n0(cM.mu.n)}; eICU n=${n0(cE.mu.n)}). AUROC and Brier score for recovery at day 7 (alive, no KRT, last creatinine <1.5× baseline; MIMIC-IV n=${n0(b15M.fc.n)}, ${n0(b15M.fc.events)} recovered; eICU n=${n0(b15E.fc.n)}, ${n0(b15E.fc.events)} recovered). Forecast route: P(recovery) = [1 − P(death or KRT)] × P(creatinine ratio <1.5) from the EMOS distribution. Bootstrap CIs (2,000 samples); differences paired. AUROC, area under the receiver operating characteristic curve; CRPS, continuous ranked probability score; KRT, kidney replacement therapy.`));

// Figures
children.push(new Paragraph({ children: [new PageBreak()] }));
children.push(H1("Figures"));
const FIGS = [
  ["emos_figure1_design.png", "**Figure 1.** Study design. Forecasts were issued 48 hours after AKI onset. Part 1 post-processed zero-shot t0-alpha forecasts of hourly urine output and creatinine with EMOS and tested transfer to eICU and refitting at small sites. Part 2 combined four forecasters of day-7 creatinine and derived the probability of recovery at any threshold, compared with direct classifiers. Patient numbers refer to the at-risk cohorts."],
  ["emos_pilot_all.png", `**Figure 2.** Part 1, MIMIC-IV temporal test. (a, c) Quantile score by lead time for persistence (PERS), raw t0-alpha (T0), EMOS with t0-alpha only (EMOS1) and EMOS with t0-alpha and persistence (EMOS2); lower is better; the number of observations per lead-time block is shown on the x-axis. (b, d) Quantile calibration: observed share of values below each forecast quantile; the dashed line indicates perfect calibration. Creatinine n=${n0(crM.e.n_obs)} values (${n0(crM.e.n_patients)} patients); urine output n=${n0(uoM.e.n_obs)} hours (${n0(uoM.e.n_patients)} patients).`],
  ["emos_figure3_transfer.png", `**Figure 3.** Part 1, transfer to eICU and refitting at small sites. (a, c) Per-hospital relative change in quantile score of the MIMIC-IV EMOS applied unchanged to eICU, compared with raw t0-alpha and with persistence (hospitals with ≥20 patients; n per comparison on the x-axis). Individual hospitals are shown as points; the black line is the median; values below zero favour EMOS. Stars indicate the Wilcoxon signed-rank test against zero: *p<0.05, **p<0.01, ***p<0.001; ns, not significant. (b, d) Change in quantile score relative to the transferred model when EMOS is refitted with 10–100 local patients (median and IQR across hospitals; 20 random draws per hospital). Positive values mean worse than the transferred model.`],
  ["cr7_forecast_all.png", `**Figure 4.** Part 2, MIMIC-IV temporal test. (a) CRPS of the day-7 creatinine forecast (log ratio to baseline) after EMOS for each forecaster and for the multi-model EMOS (mean and 95% bootstrap CI; n=${n0(cM.mu.n)} patients alive without KRT). (b) Calibration of the predicted probability of recovery at day 7 by deciles for the direct logistic regression (M1), the direct TabPFN classifier (M6) and the forecast route (n=${n0(b15M.fc.n)}); the dashed line indicates perfect calibration.`],
  ["cr7_forecast_all_eicu.png", `**Figure 5.** Part 2, eICU external validation. Panels as in Figure 4; all models were fitted on MIMIC-IV (CRPS n=${n0(cE.mu.n)}; calibration n=${n0(b15E.fc.n)}).`],
  ["emos_figure6_dca.png", `**Figure 6.** Decision curves for flagging patients at risk of non-recovery by day 7 (death, KRT or creatinine ≥1.5× baseline). (A, B) Net benefit across threshold probabilities for the forecast route (multi-model EMOS), the forecast route with the persistence forecaster only, the direct TabPFN and logistic regression classifiers, and the strategies of flagging all or no patients; MIMIC-IV temporal test (n=${n0(b15M.fc.n)}) and eICU external validation (n=${n0(b15E.fc.n)}). (C, D) Relative economic value of the cost–loss model, the net benefit relative to the better default strategy (0) and a perfect forecast (1); the x-axis is read as the cost–loss ratio.`],
];
for (const [file, cap] of FIGS) { children.push(image(file)); children.push(caption(cap)); }

// ------------------------------------------------------------------ document ----------------------------------------
const doc = new Document({
  creator: "EMOS kidney forecasting project",
  title: TITLE,
  styles: {
    default: { document: { run: { font: FONT, size: 24 } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true, run: { size: 32, bold: true, font: FONT } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true, run: { size: 28, bold: true, font: FONT } },
    ],
  },
  numbering: { config: [{ reference: "refs", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT,
    style: { paragraph: { indent: { left: 540, hanging: 540 } } } }] }] },
  sections: [{
    properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 } } },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER,
      children: [new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 20 })] })] }) },
    children,
  }],
});
Packer.toBuffer(doc).then((buf) => {
  const OUT = NPJ ? "emos_kidney_forecasting_npj.docx" : "emos_kidney_forecasting.docx";
  fs.writeFileSync(path.join(HERE, OUT), buf);
  console.log(`written ${OUT}; ${NPJ ? "main text excl. Methods" : "main text"} ~${WORDS.main} words; ${order.length} references`);
});
