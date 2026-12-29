// Build the EMOS manuscript (emos_kidney_forecasting.docx) from numbers.json and the figure PNGs.
// Run: NODE_PATH=./node_modules node build_manuscript.js   (after python collect_numbers.py)
const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, PageNumber, Footer, Table, TableRow,
  TableCell, WidthType, ShadingType, BorderStyle, ImageRun, LevelFormat, PageBreak, LineNumberRestartFormat,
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
  lin: PM["39758155"], orakle: PM["40420108"], neyra: PM["35868537"] + " Erratum in: Am J Kidney Dis. 2023;82(3):377-8.", wang: PM["43131633"], tabpfn: PM["39780007"],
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
  t0: "Meyer L, Sole C, Xiang H, Li N, Franceschino L, Quera-Bofarull A, et al. t0: a time-series foundation model for forecasting with context. arXiv. 2026. arXiv:2609.24559." + NP,
  chronos2: "Ansari AF, Shchur O, Küken J, Auer A, Han B, Mercado P, et al. Chronos-2: from univariate to universal forecasting. arXiv. 2025. arXiv:2510.15821." + NP,
  adler: "Adler C, Chang Y, Draxler F, Abdi S, Smyth P. Beyond accuracy: are time series foundation models well-calibrated? In: International Conference on Learning Representations (ICLR); 2026. arXiv:2510.16060." + NP,
  kuleshov: "Kuleshov V, Fenner N, Ermon S. Accurate uncertainties for deep learning using calibrated regression. In: Proceedings of the 35th International Conference on Machine Learning (ICML); 2018. arXiv:1807.00263." + NP,
  romano: "Romano Y, Patterson E, Candès EJ. Conformalized quantile regression. arXiv. 2019. arXiv:1905.03222." + NP,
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
const NPJ = process.env.VARIANT === "npj";
const BMC = process.env.VARIANT === "bmc";   // BMC Medical Research Methodology: structured abstract, Background, Conclusions, Declarations, [n] citations   // npj Digital Medicine format: unstructured abstract, Methods after Discussion
// text with inline markers: [[c:key1,key2]] superscript citation, ^x^ superscript, _x_ italic, **x** bold
function bmcText(t) {
  return t.replace(/Supplementary (Figures?|Tables?) S/g, "Additional file 1: $1 S")
    .replace(/Supplementary Code/g, "Additional file 1 (code)")
    .replace(/Supplementary Information/g, "Additional file 1")
    .replace(/([.,;:)])\[\[c:([^\]]+)\]\]/g, (m, punct, keys) => (punct === ")" ? `) [[c:${keys}]]` : ` [[c:${keys}]]${punct}`));
}
function runs(text, base = {}) {
  if (BMC) text = bmcText(text);
  const out = [];
  const re = /\[\[c:([^\]]+)\]\]|\^([^^]+)\^|\*\*([^*]+)\*\*|_([^_]+)_/g;
  let last = 0, m;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) out.push(new TextRun({ text: text.slice(last, m.index), font: FONT, ...base }));
    if (m[1] && BMC) out.push(new TextRun({ text: "[" + cite(m[1].split(",").map((s) => s.trim())).replace(/,/g, ", ") + "]", font: FONT, ...base }));
    else if (m[1]) out.push(new TextRun({ text: cite(m[1].split(",").map((s) => s.trim())), superScript: true, font: FONT, ...base }));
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
  return new Paragraph({ children: runs(text, opts.run || {}), spacing: { after: 160, line: BMC ? 480 : 360 },
    alignment: opts.align || (BMC ? AlignmentType.LEFT : AlignmentType.JUSTIFIED), ...(opts.para || {}) });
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
// (revision: block spliced into build_manuscript.js; underscores and asterisks are markup in runs(), avoid in prose)
const uoM = { e: P1M("uo", "EMOS2"), e1: P1M("uo", "EMOS1"), t: P1M("uo", "T0"), p: P1M("uo", "PERS") };
const crM = { e: P1M("cr", "EMOS2"), e1: P1M("cr", "EMOS1"), t: P1M("cr", "T0"), p: P1M("cr", "PERS") };
const uoE = { e: P1E("uo", "EMOS2_M"), e1: P1E("uo", "EMOS1_M"), t: P1E("uo", "T0"), p: P1E("uo", "PERS_M") };
const crE = { e: P1E("cr", "EMOS2_M"), e1: P1E("cr", "EMOS1_M"), t: P1E("cr", "T0"), p: P1E("cr", "PERS_M") };
const S = N.p1_sites, ST = N.p1_site_tests;
const BB = (c, thr, m) => get(N[`p2_bin_${c}`], { threshold: thr, model: m });
const set = (c, thr) => ({ lr: BB(c, thr, "direct_LR_M1"), tp: BB(c, thr, "direct_TabPFN_M6"), fc: BB(c, thr, "forecast_EMOS_MULTI"),
  pe: BB(c, thr, "forecast_EMOS_PERS"), plr: BB(c, thr, "direct_PLR_full"),
  pl: thr === "composite" ? null : BB(c, thr, "forecast_PERS_LRhurdle"), raw: thr === "composite" ? null : BB(c, thr, "forecast_rawTPFN") });
const b15M = set("mimic", "1.5"), b15E = set("eicu", "1.5"), b20M = set("mimic", "2.0"), b20E = set("eicu", "2.0");
const b125M = set("mimic", "1.25"), b125E = set("eicu", "1.25"), b30M = set("mimic", "3.0"), b30E = set("eicu", "3.0");
const cpM = set("mimic", "composite"), cpE = set("eicu", "composite");
const cM = { tp: C("mimic", "EMOS_TPFN"), mu: C("mimic", "EMOS_MULTI"), pe: C("mimic", "EMOS_PERS"), t0: C("mimic", "EMOS_T0"), ol: C("mimic", "EMOS_OLS"), rt0: C("mimic", "raw_T0"), rtp: C("mimic", "rawNormal_TPFN"), dmp: C("mimic", "diff_EMOS_MULTI_minus_EMOS_PERS"), dtr: C("mimic", "diff_EMOS_TPFN_minus_rawNormal_TPFN") };
const cE = { tp: C("eicu", "EMOS_TPFN"), mu: C("eicu", "EMOS_MULTI"), pe: C("eicu", "EMOS_PERS"), t0: C("eicu", "EMOS_T0"), ol: C("eicu", "EMOS_OLS"), rt0: C("eicu", "raw_T0"), rtp: C("eicu", "rawNormal_TPFN"), dmp: C("eicu", "diff_EMOS_MULTI_minus_EMOS_PERS"), dtr: C("eicu", "diff_EMOS_TPFN_minus_rawNormal_TPFN") };
const wM = N.p2_coefs_mimic.EMOS_MULTI.theta, wE = N.p2_coefs_eicu.EMOS_MULTI.theta;   // [a0, PERS, T0, OLS, TPFN, ...]
const H = N.p2_hosp;
const DC = (c, thr, pt) => get(N.dca, { cohort: c, threshold: thr, pt: pt });
const DR = (c, thr) => N.dca_range[`${c}|${thr}`];
const dM = DR("MIMIC-IV temporal test", "1.5"), dE = DR("eICU external", "1.5");
const dM2 = DR("MIMIC-IV temporal test", "2.0"), dE2 = DR("eICU external", "2.0");
const d3M = DC("MIMIC-IV temporal test", 1.5, 0.3), d3E = DC("eICU external", 1.5, 0.3);
const sigRows = N.dca.filter((r) => r.d_lo > 0 || r.d_hi < 0);
const sigTxt = sigRows.length === 0 ? "None of the 16 paired comparisons with direct TabPFN (four threshold probabilities, two recovery thresholds, two cohorts) excluded zero"
  : `${sigRows.length === 1 ? "One" : sigRows.length} of the 16 paired comparisons with direct TabPFN excluded zero (${sigRows.map((r) => `${r.cohort === "eICU external" ? "eICU" : "MIMIC-IV"}, ${r.threshold.toFixed(1)}× threshold, pt ${r.pt.toFixed(1)}: ${sg(r.d_fc_direct, 4)}, 95% CI ${ci(r.d_lo, r.d_hi, 4)}, favouring the ${r.d_fc_direct > 0 ? "forecast route" : "direct classifier"}`).join("; ")})`;
const SG2 = (c, g, m) => get(N.sub2, { cohort: c, group: g, model: m });
const sub2fc = N.sub2.filter((r) => r.model === "Forecast route" && r.variable !== "All");
const maxSubD = Math.max(...sub2fc.map((r) => Math.abs(r.dAUROC)));
const sub1 = N.sub1.filter((r) => r.variable !== "All");
const covE = sub1.map((r) => r.cov80_EMOS2), covT = sub1.map((r) => r.cov80_T0);
const maxSexCitl = (m) => Math.max(...N.sub2.filter((r) => r.model === m && r.variable === "Sex").map((r) => Math.abs(r.cal_intercept)));
const uoCoef = N.p1_coefs.uo.EMOS2, crCoef = N.p1_coefs.cr.EMOS2;
const nHospSmall = N.p1_small_n.hospitals;
// revision numbers
const R1 = (coh, t, m) => get(N.rev1, { cohort: coh, target: t, method: m });
const MT = "MIMIC-IV test", EI = "eICU";
const FMx = (k, t, v) => get(N.rev1_fm, { forecaster: k, target: t, version: v });
const AU = (lab, m) => get(N.rev2_auc, { analysis: lab, model: m });
const LM2 = N.rev2[MT], LE2 = N.rev2[EI];
const HX = N.rev1_extra.hospitals, DG = N.rev1_extra.t0_cr_diag, KR = N.rev1_extra.krt, SP = N.rev1_extra.specimen;
const MARGIN = 0.02;
const inMargin = (r) => r.d_lo > -MARGIN && r.d_hi < MARGIN;
const dP = (coh, t, m, ref, bn = "patient") => { const r = R1(coh, t, m); return `${sg(r[`d_vs_${ref}`], 4)}, 95% CI ${ci(r[`d_vs_${ref}_lo_${bn}`], r[`d_vs_${ref}_hi_${bn}`], 4)}`; };
const leadCov = (coh, t, m) => N.rev1_lead.filter((r) => r.cohort === coh && r.target === t && r.method === m).map((r) => r.cov80);
const rngPct = (a) => `${pct(Math.min(...a), 0)} to ${pct(Math.max(...a), 0)}`;
const SMs = (t, n) => SM(t, n, "SHIFT");
const nb3 = (o, pt = "0.3") => o.nb[pt];

// ------------------------------------------------------------------ content ---------------------------------------
const TITLE = (NPJ || BMC) ? "Weather-style post-processing of zero-shot forecasts of kidney function after acute kidney injury: a retrospective multicentre cohort study"
  : "Weather-Style Post-Processing of Kidney Function Forecasts after Acute Kidney Injury: A Retrospective Multicenter Cohort Study";
const children = [];
children.push(new Paragraph({ children: [new TextRun({ text: TITLE, bold: true, size: 32, font: FONT })],
  alignment: AlignmentType.CENTER, spacing: { after: 240 } }));
children.push(P("Benedikt Marahrens^1,2^, Noa Zeiß^1,2^, Oliver Ritter^1,2^, Daniel Patschan^1,2^, Stefan Erfurt^1,2^", { align: AlignmentType.CENTER }));
children.push(P("^1^ University Hospital Brandenburg an der Havel, Internal Medicine 1, Brandenburg an der Havel, Germany; ^2^ Brandenburg Medical School Theodor Fontane, Neuruppin, Germany", { align: AlignmentType.CENTER, run: { size: 20 } }));
children.push(P("Corresponding author: Benedikt Marahrens, University Hospital Brandenburg an der Havel, Internal Medicine 1, Hochstr. 29, 14770 Brandenburg an der Havel, Germany. Telephone +49 3381 41 1521; e-mail b.marahrens@uk-brandenburg.de", { align: AlignmentType.CENTER, run: { size: 20 } }));
if (!NPJ && !BMC) children.push(P("Running title: Post-processing of kidney function forecasts", { align: AlignmentType.CENTER, run: { size: 20 } }));

// Abstract
children.push(H1("Abstract"));
if (NPJ) {
  children.push(P(`Weather forecasting turns raw model output into calibrated predictive distributions by statistical post-processing (ensemble model output statistics, EMOS). We applied this to kidney function in ${n0(atRiskM + atRiskE)} critically ill adults with persisting acute kidney injury from MIMIC-IV and 123 eICU hospitals. Zero-shot forecasts of hourly urine output and creatinine by a time-series foundation model were biased and overconfident (80% interval coverage ${pct(uoM.t.cov80, 0)} and ${pct(crM.t.cov80, 0)}). EMOS improved accuracy and calibration and transferred unchanged to eICU, but a simple regression on recent observations without the foundation model performed equally well, and a second foundation model gave the same result. A probabilistic forecast of day-7 creatinine predicted recovery as well as a direct classifier (external AUROC ${f(b15E.fc.AUROC)} vs ${f(b15E.tp.AUROC)}) and yielded several recovery thresholds from one model. Zero-shot clinical forecasts need post-processing, and simple persistence-based benchmarks are hard to beat.`));
} else {
  children.push(abs("Background", "Prognosis after acute kidney injury (AKI) is usually reduced to a single risk. Weather forecasting instead post-processes raw model output into calibrated distributions (ensemble model output statistics, EMOS). We tested this approach in intensive care, including whether a zero-shot foundation model adds to simple benchmarks."));
  children.push(abs("Methods", `Retrospective, exploratory cohort study of adults with AKI persisting 48 hours after onset in MIMIC-IV (n=${n0(atRiskM)}; temporal split) and eICU (n=${n0(atRiskE)}; 123 hospitals). Part 1 post-processed zero-shot t0-alpha forecasts of hourly urine output and creatinine and compared them with persistence and a simple regression on recent observations. Part 2 forecast day-7 creatinine as a distribution, derived the probability of recovery, and compared it with direct classifiers.`));
  children.push(abs("Results", `Raw forecasts were overconfident (80% interval coverage ${pct(uoM.t.cov80, 0)} for urine output, ${pct(crM.t.cov80, 0)} for creatinine). EMOS improved the urine quantile score by ${spct(uoM.e.skill_vs_PERS, 0).slice(1)} over persistence and transferred unchanged to eICU, but a simple regression without the foundation model performed equally well (difference ${sg(R1(MT, "uo", "EMOS2").d_vs_REG, 4)} ml/kg/h). Recovery derived from the creatinine forecast matched a direct TabPFN classifier (AUROC ${f(b15M.fc.AUROC)} vs ${f(b15M.tp.AUROC)}; eICU ${f(b15E.fc.AUROC)} vs ${f(b15E.tp.AUROC)}) and exceeded a persistence-based route (${f(b15M.pe.AUROC)}; ${f(b15E.pe.AUROC)}) and penalised logistic regression (${f(b15M.plr.AUROC)}; ${f(b15E.plr.AUROC)}). At the landmark, ${pct(LM2.landmark["below_1.5"], 0)} (MIMIC-IV) and ${pct(LE2.landmark["below_1.5"], 0)} (eICU) of patients were already below 1.5× baseline; in the remainder, AUROCs were ${f(AU(MT + "|ratio>=1.5 at landmark", "forecast_EMOS_MULTI").AUROC, 2)} and ${f(AU(EI + "|ratio>=1.5 at landmark", "forecast_EMOS_MULTI").AUROC, 2)}.`));
  children.push(abs("Conclusions", "Zero-shot forecasts of kidney function need post-processing, after which the foundation model added nothing to a simple regression. A forecast distribution of creatinine predicts recovery as well as direct classification and yields several thresholds from one model, but persistence-based benchmarks are hard to beat."));
  children.push(P("Keywords: acute kidney injury; kidney recovery; probabilistic forecasting; ensemble model output statistics; foundation model; calibration; intensive care", { run: { size: 20 } }));
}

counting = true;
// Introduction
children.push(H1(BMC ? "Background" : "Introduction"));
children.push(P(`Acute kidney injury (AKI) affects more than half of critically ill adults and is associated with death, prolonged dependence on kidney replacement therapy (KRT), and chronic kidney disease.[[c:hoste,kellum_rev,longterm]] Whether kidney function recovers in the first days after AKI shapes decisions on fluid and drug management, timing of KRT, and nephrology follow-up, and recovery within seven days separates transient AKI from acute kidney disease.[[c:adqi,kellum_rec]]`));
children.push(P(`Most prognostic models for AKI reduce the clinical question to a single probability of a binary event, such as non-recovery or major adverse kidney events.[[c:haredasht,lin,neyra,orakle,wang]] This framing has practical limitations. Each threshold or definition requires a separate model, although definitions of recovery vary widely; a single probability says nothing about the expected course of urine output or creatinine; and calibration often deteriorates when models are moved to new hospitals.[[c:calster,finlayson]] Recent comparisons also show that complex learners add little discrimination over well-specified regression models.[[c:christo,wang]]`));
children.push(P(`Weather forecasting faced similar problems and addressed them with statistical post-processing. Raw output of numerical weather models is biased and under-dispersive, so a small regression model is fitted to past forecast–observation pairs to correct location and spread. This approach, model output statistics and its ensemble extension EMOS (ensemble model output statistics), produces calibrated predictive distributions and is routine in operational forecasting; recent observations (persistence) are standard predictors and the benchmark that every forecast must beat.[[c:glahn,gneiting05,vannitsem]] Censored variants handle variables with a point mass at zero, such as precipitation.[[c:thorarins,scheuerer]] Epidemic forecasting has adopted proper scoring rules and interval-based evaluation from this field.[[c:gneiting07,bracher,cramer]]`));
children.push(P(`Time-series foundation models now provide zero-shot probabilistic forecasts without training on local data, and tabular foundation models such as TabPFN predict well in small samples.[[c:t0,chronos2,tabpfn]] Whether such forecasts are calibrated for clinical time series, and whether they add information beyond recent observations, is unknown. We asked three questions. First, are zero-shot foundation-model forecasts of hourly urine output and creatinine calibrated, and does EMOS post-processing correct them? Second, what does the foundation model contribute beyond a simple regression on recent observations, and does the correction transfer to other hospitals? Third, does a probabilistic forecast of day-7 creatinine, from which the probability of recovery is derived, perform as well as classifiers trained directly on the recovery endpoint, and how does it compare with persistence-based benchmarks?`));

function methods() {
children.push(H1("Methods"));
children.push(H2("Data sources and study population"));
children.push(P(`We used MIMIC-IV version 3.1 (one academic centre, Boston, USA, 2008–2022) and the eICU Collaborative Research Database (208 US hospitals, 2014–2015), both harmonised with reprodICU.[[c:mimic,eicu,reprodicu]] Both databases are de-identified and available after credentialing; the original projects were approved by the institutional review boards of the Beth Israel Deaconess Medical Center and the Massachusetts Institute of Technology with a waiver of informed consent. Reporting follows TRIPOD+AI.[[c:tripod]] The cohorts and stored foundation-model forecasts are shared with a companion analysis of kidney recovery that compares direct classifiers (Marahrens B, et al., unpublished data); the present study adds the forecasting analyses only.`));
children.push(P(`Adults with AKI in the intensive care unit (ICU) were included at their first ICU stay with AKI. AKI was defined by the KDIGO creatinine and urine-output criteria; AKI onset (time zero) was the first criterion met in the ICU.[[c:kdigo]] Patients with kidney failure, chronic dialysis, kidney transplantation, nephrostomy or bladder irrigation, and patients with missing or implausible body weight (<30 or >300 kg; needed for urine output in ml/kg/h) were excluded. Baseline creatinine was the lowest value 7–365 days before hospital admission (MIMIC-IV only) and otherwise the lowest value from hospital admission to AKI onset, or the first available value if none preceded onset; baseline estimated glomerular filtration rate (eGFR) used the 2021 CKD-EPI creatinine equation.[[c:ckdepi]] Forecasts were issued at a landmark 48 hours after AKI onset, the time from which AKI is considered persistent.[[c:adqi]] Patients were eligible if they were alive, in the ICU and without KRT, still met an AKI criterion at the landmark, and had at least 80% hourly urine-output coverage from onset to the landmark. MIMIC-IV patients admitted before 2017 formed the development set and those admitted in 2017 or later the temporal test set (anchor year groups); eICU served as external validation.`));
children.push(H2("Forecast targets"));
children.push(P(`Part 1 targeted every observed hourly urine output (ml/kg/h) and every serum or plasma creatinine value (mg/dl) during the 120 hours after the landmark, until ICU discharge or death. Charted urine volumes were spread evenly over the interval since the previous record (at most 6 hours), so observed hourly values are partly interpolated and autocorrelated. Part 2 targeted recovery at day 7: alive at day 7, no KRT after the landmark, and a last creatinine between the landmark and day 7 below 1.5 times baseline (ICU and ward values in MIMIC-IV; ICU values only in eICU, so values ended at ICU discharge). Death and KRT counted as non-recovery. Because the last available value may precede day 7, we report its timing. Thresholds of 1.25, 2.0 and 3.0 times baseline tested flexibility.`));
children.push(H2("Raw forecasts and benchmarks"));
children.push(P(`The time-series foundation model t0-alpha (about 102 million parameters; package tfc-t0 version 0.6.1; no training on study data) forecast hourly urine output and creatinine jointly from a 72-hour context (24 hours before AKI onset to the landmark), with diuretic dose, vasopressor and inotrope infusion, net fluid balance and mean arterial pressure as past covariates.[[c:t0]] Creatinine entered as an hourly series in which unmeasured hours were missing. The model natively emits five quantiles (10th to 90th percentile); the package extrapolated the 5th and 95th percentiles with exponential tails pinned through the two outermost native levels. Persistence served as the simple reference: the mean urine output of the last 6 hours or the last creatinine before the landmark, combined with the empirical distribution of its errors in the development set for each lead-time block, which is equivalent to an interval from split-conformal prediction.[[c:romano]] To check whether results depended on the input format or the model, t0-alpha was rerun with creatinine carried forward hourly, and a second foundation model, Chronos-2 (multivariate with past covariates; chronos-forecasting 3.0.0), was run on both inputs.[[c:chronos2]]`));
children.push(H2("Part 1: post-processing of hourly forecasts"));
children.push(P(`EMOS fits a parametric predictive distribution whose location and spread depend on the raw forecast.[[c:gneiting05]] Creatinine was modelled as log-normal. Urine output was modelled on the square-root scale as a normal distribution left-censored at zero, so that anuria receives a point mass.[[c:thorarins,scheuerer]] The location was a linear function of the t0-alpha median, lead time and their interaction, and in the main model (EMOS2) also of the persistence value; the logarithm of the spread was a linear function of the logarithm of the t0-alpha 80% interval width and lead time. EMOS1 used t0-alpha inputs only. To isolate the contribution of the foundation model, two models without it were fitted in the same way: EMOS on persistence only (location: persistence, lead time and their interaction; spread: lead time), and a simple regression on the 6-hour and 24-hour mean urine output before the landmark, or on the last creatinine and the last creatinine measured at least 24 hours before the landmark, each with lead-time interactions. Parameters (six to eight per model) were estimated by minimising the mean continuous ranked probability score (CRPS) in closed form.[[c:gneiting07]] Because EMOS assumes a parametric shape, we also applied quantile recalibration to EMOS2: within each lead-time block, each requested quantile level was replaced by the corresponding quantile of the development-set probability integral transform (PIT) values.[[c:kuleshov]]`));
children.push(P(`For transfer, all models were refitted on all MIMIC-IV patients and applied unchanged to eICU. To mimic a small hospital, we drew 10, 25, 50 or 100 patients from each eICU hospital with at least 100 eligible patients (20 random draws each; 100 only if at least 50 patients remained for testing) and evaluated three options on the remaining patients of the same hospital: the transferred model; the transferred model with two locally refitted intercepts for location and spread (analogous to recalibration-in-the-large[[c:janssen,moons]]); and EMOS fitted on local patients only. In a sensitivity analysis, verification values at or after the first KRT start after the landmark were removed and all models refitted.`));
children.push(H2("Part 2: probabilistic forecast of day-7 creatinine"));
children.push(P(`Because recovery is a hurdle outcome, its probability was decomposed as P(recovery) = [1 − P(death or KRT by day 7)] × P(r < log 1.5 | alive without KRT), where r is the logarithm of the day-7 creatinine divided by baseline. Four forecasters of r were combined: persistence (creatinine at the landmark relative to baseline); t0-alpha (median and 80% interval of the last forecast hour); linear regression on the predictors of the companion study's logistic model with urine features (KDIGO stage, creatinine and its slope, baseline eGFR, age, urine output and oliguric hours 24–48 hours after onset, urine slope); and a TabPFN regressor (version 2.5, default settings) on the full tabular feature set (49 features: urine output blocks and oliguria counts, diuretic dose and response, fluid balance, vasopressor and inotrope hours, mean arterial pressure and landmark laboratory values).[[c:tabpfn]] A multi-model EMOS fitted the location as a weighted sum of the four forecasts and the log-spread from the TabPFN and t0-alpha interval widths and the standard deviation of the four medians. Development-set forecasts of the regression models were out-of-fold (5-fold cross-validation). Single-member EMOS models and the raw TabPFN distribution without EMOS were evaluated for comparison. P(death or KRT by day 7) came from a TabPFN classifier on the same features.`));
children.push(P(`Comparators were classifiers refitted on each endpoint: logistic regression with KDIGO stage, creatinine and its slope, baseline eGFR and age (M1); penalised (L2, cross-validated) logistic regression on the full feature set; and a TabPFN classifier on the full feature set (M6). A fully simple forecast route combined the persistence forecaster with a logistic model for death or KRT on the five reference predictors. For the other thresholds, the classifiers were refitted, whereas the forecast route reused the same distribution. We also evaluated the composite endpoint of the companion study, which additionally requires urine output of at least 0.5 ml/kg/h; the classifiers were refitted on it, and the creatinine forecast route was applied unchanged. For external validation, all models were fitted on all MIMIC-IV patients.`));
children.push(H2("Evaluation and statistical analysis"));
children.push(P(`Forecast distributions were scored with proper scores: in Part 1 the mean pinball loss over the seven quantile levels (quantile score; twice the score approximates the CRPS[[c:bracher,cramer]]), and in Part 2 the closed-form CRPS. Calibration was assessed as coverage of the central 80% and 90% intervals, the observed share of values below each forecast quantile, and PIT histograms (randomised at zero for urine output), overall, by lead time and by hospital. Skill was expressed relative to persistence, and accuracy also as the mean absolute error of the forecast median in the original units. Recovery probabilities were assessed by the area under the receiver operating characteristic curve (AUROC), Brier score, calibration intercept and slope, and decile calibration plots.[[c:calster,hierarchy]] We regarded AUROC differences whose 95% confidence interval (CI) lay within ±${MARGIN} as equivalent; this margin was chosen after the main results were known. CIs came from 1,000 (scores) or 2,000 (AUROC, net benefit) bootstrap samples resampled by patient; in eICU, Part 1 CIs were additionally computed by resampling hospitals. Paired differences used the same bootstrap samples. Per-hospital relative changes in the quantile score were tested against zero with the Wilcoxon signed-rank test. In Part 2, we report the proportion of patients already below each threshold at the landmark and repeated the analysis in patients at or above 1.5 times baseline; in patients whose last creatinine was measured on days 6–7, without and with inverse-probability weighting for having such a value (logistic model on the reference and urine predictors); and by source of the baseline creatinine.`));
children.push(P(`Clinical usefulness was assessed by decision-curve analysis.[[c:vickers06,vickers19,dcaguide]] We assumed that patients predicted not to recover by day 7 would be flagged for an intervention, such as nephrology review, avoidance of nephrotoxic drugs or closer monitoring. Net benefit was compared with flagging all and flagging none over threshold probabilities pt from 0.05 to 0.85, and is equivalent to the relative economic value of the meteorological cost–loss model with cost–loss ratio pt.[[c:richardson]] Differences in net benefit were estimated at pt of 0.2, 0.3, 0.4 and 0.5. Continuous variables were assessed for distributional symmetry by visual inspection of histograms (Supplementary Figure S1) rather than normality tests and summarised as median (interquartile range, IQR) or mean (standard deviation, SD). Performance was described by sex, age group and ethnicity without subgroup hypothesis tests. Two-sided p<0.05 was considered significant. Analyses used Python 3.11 (numpy 2.4, pandas 2.3, scipy 1.17, statsmodels 0.15, scikit-learn 1.7, tabpfn 6.2, tfc-t0 0.6.1, chronos-forecasting 3.0.0); the complete code is provided in the supplement.`));
children.push(H2("Prespecification, missing data and sample size"));
const PK = N.pairs_kept, lost = (o) => o.cr[0] - o.cr[1] + o.uo[0] - o.uo[1], tot = (o) => o.cr[0] + o.uo[0];
children.push(P(`No study protocol was written and the study was not registered; all analyses are exploratory. Part 1 was first run as a pilot that already evaluated the temporal test set; Part 2, the decision curves, the subgroup analyses and all analyses described as ablations or sensitivity analyses (models without the foundation model, quantile recalibration, alternative inputs and Chronos-2, KRT censoring, hospital-level CIs, additional thresholds and comparators, landmark status, timing and baseline analyses, composite endpoint, equivalence margin) were added after earlier test results were known, the last ones after an internal pre-submission review. Forecasts were verified only against observed values; unmeasured hours were not imputed. Verification pairs without a persistence value were excluded (${n0(lost(PK.mimic))} of ${n0(tot(PK.mimic))} pairs in MIMIC-IV and ${n0(lost(PK.eicu))} of ${n0(tot(PK.eicu))} in eICU). Missing predictor values were handled natively by TabPFN and the foundation models and by median imputation in the regression models. Patients whose day-7 endpoint could not be assessed were excluded from Part 2. No formal sample size calculation was performed; the EMOS models have at most eight parameters and were fitted on 272,742 urine-output and 19,116 creatinine verification pairs, and the Part 2 development set contained ${n0(4213)} patients. Patients and the public were not involved in the design or conduct of the study.`));
  if (NPJ || BMC) {
    children.push(H2("Use of artificial intelligence tools"));
    children.push(P("An AI coding assistant (Claude, Anthropic) was used to write and run analysis code and to draft the manuscript text under the authors' direction. The authors checked all code, results and references and take full responsibility for the content. [Wording to be confirmed by the authors.]"));
  }
}
if (!NPJ) methods();

// Results
children.push(H1("Results"));
if (NPJ) children.push(P(`Forecasts were issued 48 hours after the onset of acute kidney injury (AKI). Part 1 post-processed zero-shot forecasts of hourly urine output and creatinine over the next 120 hours and compared them with simple benchmarks; Part 2 forecast creatinine at day 7 and derived the probability of recovery from it (Figure 1; Methods).`));
children.push(H2("Study population"));
children.push(P(`Of ${n0(FM["first ICU stay with AKI in the ICU (patients)"])} MIMIC-IV and ${n0(FE["first ICU stay with AKI in the ICU (patients)"])} eICU patients with AKI in the ICU, ${n0(FM["at risk at the 48-h landmark (AKI persists, alive, no RRT, in ICU)"])} and ${n0(FE["at risk at the 48-h landmark (AKI persists, alive, no RRT, in ICU)"])} still had AKI in the ICU at the landmark, and ${n0(atRiskM)} (development ${n0(4262)}, test ${n0(2883)}) and ${n0(atRiskE)} (123 hospitals) met the urine-coverage criterion (Figure 1, Supplementary Figure S4, Table 1); this criterion excluded ${pct(1 - atRiskM / FM["after excluding bladder irrigation / nephrostomy output in the predictor window"], 0)} of at-risk MIMIC-IV and ${pct(1 - atRiskE / FE["after excluding bladder irrigation / nephrostomy output in the predictor window"], 0)} of at-risk eICU patients. By day 7, ${T1("  Recovered (creatinine <1.5× baseline)", "MIMIC-IV test")} of the MIMIC-IV test patients and ${T1("  Recovered (creatinine <1.5× baseline)", "eICU")} of eICU patients had recovered; the endpoint was assessable in ${n0(evalM)} and ${n0(evalE)} patients. At the landmark, the median creatinine ratio to baseline was ${f(LM2.landmark.median_ratio, 2)} in the MIMIC-IV test set and ${f(LE2.landmark.median_ratio, 2)} in eICU, and ${pct(LM2.landmark["below_1.5"], 0)} and ${pct(LE2.landmark["below_1.5"], 0)} of patients were already below 1.5 times baseline (${pct(LM2.landmark.urine_only_if_below15, 0)} and ${pct(LE2.landmark.urine_only_if_below15, 0)} of these had met only the urine-output criterion); ${pct(LM2.landmark.recovered_if_below15, 0)} and ${pct(LE2.landmark.recovered_if_below15, 0)} of these patients, compared with ${pct(LM2.landmark.recovered_if_ge15, 0)} and ${pct(LE2.landmark.recovered_if_ge15, 0)} of the others, met the recovery endpoint. Among patients alive without KRT, the last creatinine was measured a median of ${f(LM2.timing.median_h_before_day7, 0)} hours (IQR ${f(LM2.timing.iqr[0], 0)}–${f(LM2.timing.iqr[1], 0)}) before day 7 in MIMIC-IV (${pct(LM2.timing.from_ward, 0)} from the ward) and ${f(LE2.timing.median_h_before_day7, 0)} hours (${f(LE2.timing.iqr[0], 0)}–${f(LE2.timing.iqr[1], 0)}) in eICU; ${pct(LM2.timing.within_48h, 0)} and ${pct(LE2.timing.within_48h, 0)} were measured on days 6–7. Verification data comprised a median of 61 (IQR 23–116) observed urine hours and 5 (2–8) creatinine values per MIMIC-IV patient; all creatinine values used for verification were serum, plasma or blood specimens.`));

children.push(H2("Part 1: raw foundation-model forecasts"));
children.push(P(`Raw t0-alpha forecasts were biased and overconfident (Figure 2, Table 2). For urine output, only ${pct(CAL("uo", "T0", 0.5).observed_below)} of observations fell below the forecast median and ${pct(R1(MT, "uo", "T0").above_q95)} above the 95th percentile, and the 80% interval covered ${pct(uoM.t.cov80)}. For creatinine, ${pct(CAL("cr", "T0", 0.05).observed_below)} of observations fell below the 5th percentile, the 80% interval covered ${pct(crM.t.cov80)}, and raw forecasts were less accurate than persistence (quantile score ${f(crM.t.QS)} vs ${f(crM.p.QS)} mg/dl; mean absolute error of the median ${f(crM.t.MAE_median, 2)} vs ${f(crM.p.MAE_median, 2)} mg/dl). The creatinine context was sparse: a median of ${f(DG.n_cr_context_median, 0)} (IQR ${f(DG.n_cr_context_iqr[0], 0)}–${f(DG.n_cr_context_iqr[1], 0)}) values in 72 hours, so about ${pct(DG.share_context_missing, 0)} of context hours were missing. At 1–6 hours, the forecast median was a median ${pct(1 - DG.ratio_median_to_last, 0)} below the last measured value and ${pct(DG.obs_above_median, 0)} of observations lay above it. Carrying creatinine forward reduced the share below the 5th percentile to ${pct(FMx("T0_LOCF", "cr", "raw").below_q05, 0)} but not the error (quantile score ${f(FMx("T0_LOCF", "cr", "raw").QS)}). Chronos-2 was better calibrated for creatinine (80% coverage ${pct(FMx("CHR2", "cr", "raw").cov80, 0)}) but also less accurate than persistence (${f(FMx("CHR2", "cr", "raw").QS)}), and for urine output it performed like t0-alpha (${f(FMx("CHR2", "uo", "raw").QS)} vs ${f(FMx("T0", "uo", "raw").QS)}; Supplementary Table S10).`));

children.push(H2("Part 1: post-processing and the contribution of the foundation model"));
children.push(P(`EMOS2 reduced the urine quantile score from ${f(uoM.t.QS)} to ${f(uoM.e.QS)} ml/kg/h (difference ${sg(uoM.e.dQS_vs_T0)}; 95% CI ${ci(uoM.e.dQS_vs_T0_lo, uoM.e.dQS_vs_T0_hi)}), a skill of ${spct(uoM.e.skill_vs_PERS)} over persistence, and the mean absolute error of the median from ${f(uoM.p.MAE_median, 2)} (persistence) to ${f(uoM.e.MAE_median, 2)} ml/kg/h (${n0(uoM.e.n_obs)} hours, ${n0(uoM.e.n_patients)} patients). The advantage over persistence grew with lead time (${f(LEAD("uo", "1-6 h", "EMOS2").QS)} vs ${f(LEAD("uo", "1-6 h", "PERS").QS)} at 1–6 hours; ${f(LEAD("uo", "73-120 h", "EMOS2").QS)} vs ${f(LEAD("uo", "73-120 h", "PERS").QS)} at 73–120 hours). For creatinine (${n0(crM.e.n_obs)} values, ${n0(crM.e.n_patients)} patients), EMOS2 improved only slightly on persistence (${f(crM.e.QS)} vs ${f(crM.p.QS)}; difference ${dP(MT, "cr", "EMOS2", "PERS")}); the fitted weight of the t0-alpha median was ${fm(crCoef[1])} on the log scale, compared with ${fm(crCoef[4])} for persistence (urine output: ${fm(uoCoef[1])} and ${fm(uoCoef[4])}; Supplementary Table S2).`));
children.push(P(`Models without the foundation model performed almost as well or equally well (Table 2, Supplementary Table S8). EMOS on persistence alone reached a urine quantile score of ${f(R1(MT, "uo", "EMOS_P").QS)} (EMOS2 minus this model: ${dP(MT, "uo", "EMOS2", "EMOS_P")}), and the simple regression on the 6-hour and 24-hour urine means reached ${f(R1(MT, "uo", "REG").QS)} (difference ${dP(MT, "uo", "EMOS2", "REG")}). For creatinine, the simple regression on the last two values reached ${f(R1(MT, "cr", "REG").QS)} (difference ${dP(MT, "cr", "EMOS2", "REG")}). The gain over persistence therefore came from fitting a distribution with lead-time-dependent location and spread to recent observations, not from the foundation model. After EMOS, t0-alpha with carried-forward creatinine and Chronos-2 gave the same scores as the original forecasts (urine ${f(FMx("T0_LOCF", "uo", "EMOS2").QS)} and ${f(FMx("CHR2", "uo", "EMOS2").QS)}; creatinine ${f(FMx("T0_LOCF", "cr", "EMOS2").QS)} and ${f(FMx("CHR2", "cr", "EMOS2").QS)}; Supplementary Table S10).`));
children.push(P(`EMOS improved interval coverage (80% coverage ${pct(uoM.e.cov80)} for urine output and ${pct(crM.e.cov80)} for creatinine), but calibration was not complete (Supplementary Figures S5 and S6). For urine output, ${pct(R1(MT, "uo", "EMOS2").below_median)} of observations fell below the EMOS median and ${pct(R1(MT, "uo", "EMOS2").above_q95)} above the 95th percentile, so the nominal 80% coverage partly reflected offsetting errors in the two tails; persistence with empirical errors was better calibrated across quantile levels (Supplementary Table S3). For creatinine, 80% coverage of EMOS2 ranged from ${rngPct(leadCov(MT, "cr", "EMOS2"))} across lead-time blocks. Quantile recalibration of EMOS2 by lead block corrected these deviations (urine: ${pct(R1(MT, "uo", "EMOS2_QR").below_median)} below the median, ${pct(R1(MT, "uo", "EMOS2_QR").above_q95)} above the 95th percentile; creatinine coverage ${rngPct(leadCov(MT, "cr", "EMOS2_QR"))} across lead blocks) and slightly improved the quantile scores (${f(R1(MT, "uo", "EMOS2_QR").QS)} and ${f(R1(MT, "cr", "EMOS2_QR").QS)}). Removing the ${n0(KR.mimic.pairs_after_krt.cr)} creatinine and ${n0(KR.mimic.pairs_after_krt.uo)} urine values measured after KRT initiation (${KR.mimic.patients_with_krt_after_L} patients) did not change the comparison (creatinine skill of EMOS2 over persistence ${spct(R1(MT + ", KRT-censored", "cr", "EMOS2").skill_vs_PERS)}; urine ${spct(R1(MT + ", KRT-censored", "uo", "EMOS2").skill_vs_PERS)}).`));

children.push(H2("Part 1: transfer to eICU and refitting at small sites"));
children.push(P(`Applied unchanged to ${n0(uoE.e.n_patients)} eICU patients in ${uoE.e.n_hospitals} hospitals, the MIMIC-IV EMOS2 reduced the urine quantile score from ${f(uoE.t.QS)} (raw) and ${f(uoE.p.QS)} (persistence) to ${f(uoE.e.QS)} (difference vs persistence ${dP(EI, "uo", "EMOS2", "PERS", "hospital")}, hospital-clustered CI), and the creatinine score from ${f(crE.t.QS)} and ${f(crE.p.QS)} to ${f(crE.e.QS)} (${dP(EI, "cr", "EMOS2", "PERS", "hospital")}; Table 2). The simple regression again performed similarly (urine ${f(R1(EI, "uo", "REG").QS)}, creatinine ${f(R1(EI, "cr", "REG").QS)}). Coverage of the 80% interval was ${pct(uoE.e.cov80)} for urine output and ${pct(crE.e.cov80)} for creatinine, versus ${pct(uoE.t.cov80)} and ${pct(crE.t.cov80)} for raw forecasts and ${pct(uoE.p.cov80)} and ${pct(crE.p.cov80)} for persistence. Of the 123 hospitals, ${S.uo.n} (urine output; ${n0(S.uo.n_patients)} patients) and ${S.cr.n} (creatinine; ${n0(S.cr.n_patients)} patients) had at least 20 patients. In these, the transferred EMOS2 was better than persistence in ${pct(S.uo.better_PERS, 0) === pct(S.cr.better_PERS, 0) ? pct(S.uo.better_PERS, 0) + " of hospitals for both variables" : pct(S.uo.better_PERS, 0) + " and " + pct(S.cr.better_PERS, 0) + " of hospitals"} (median relative change ${spct(S.uo.med_PERS)} and ${spct(S.cr.med_PERS)}; 10th–90th percentile ${spct(HX.uo.EMOS2.rel_vs_PERS_p10_p90[0])} to ${spct(HX.uo.EMOS2.rel_vs_PERS_p10_p90[1])} and ${spct(HX.cr.EMOS2.rel_vs_PERS_p10_p90[0])} to ${spct(HX.cr.EMOS2.rel_vs_PERS_p10_p90[1])}; both ${pval(Math.max(ST.uo_rel_vs_PERS.p, ST.cr_rel_vs_PERS.p))}; Figure 3), and per-hospital 80% coverage had an IQR of ${pct(HX.uo.EMOS2.cov80_iqr[0], 0)}–${pct(HX.uo.EMOS2.cov80_iqr[1], 0)} (urine) and ${pct(HX.cr.EMOS2.cov80_iqr[0], 0)}–${pct(HX.cr.EMOS2.cov80_iqr[1], 0)} (creatinine).`));
children.push(P(`Only ${nHospSmall.uo} (urine output) and ${nHospSmall.cr} (creatinine) hospitals had at least 100 eligible patients for the small-site experiment, and ${SMs("uo", 100).n_hospitals} and ${SMs("cr", 100).n_hospitals} for samples of 100 patients (Figure 3, Table 3). On average, local refitting did not improve on the transferred model: with two locally refitted parameters, the median quantile score changed by ${spct(SMs("uo", 10).median_rel_QS)} (10 patients) to ${spct(SMs("uo", 100).median_rel_QS)} (100 patients) for urine output and ${spct(SMs("cr", 10).median_rel_QS)} to ${spct(SMs("cr", 100).median_rel_QS)} for creatinine, and improved ${pct(Math.min(SMs("uo", 50).share_better_than_transfer, SMs("cr", 50).share_better_than_transfer, SMs("uo", 100).share_better_than_transfer, SMs("cr", 100).share_better_than_transfer), 0)}–${pct(Math.max(SMs("uo", 50).share_better_than_transfer, SMs("cr", 50).share_better_than_transfer, SMs("uo", 100).share_better_than_transfer, SMs("cr", 100).share_better_than_transfer), 0)} of hospitals with 50–100 local patients. EMOS fitted on local patients only was markedly worse with 10 patients (${spct(SM("uo", 10, "LOCAL").median_rel_QS)} and ${spct(SM("cr", 10, "LOCAL").median_rel_QS)}).`));

children.push(H2("Part 2: forecast of day-7 creatinine and recovery"));
children.push(P(`Among ${n0(cM.mu.n)} MIMIC-IV test patients alive without KRT at day 7, the TabPFN forecaster had the lowest CRPS (${f(cM.tp.CRPS)}; 95% CI ${ci0(cM.tp.CRPS_lo, cM.tp.CRPS_hi)}), followed by persistence (${f(cM.pe.CRPS)}), linear regression (${f(cM.ol.CRPS)}) and t0-alpha (${f(cM.t0.CRPS)}; Figure 4, Table 4). The multi-model EMOS assigned almost all weight to TabPFN (${fm(wM[4])}; persistence ${fm(wM[1])}, t0-alpha ${fm(wM[2])}, linear regression ${fm(wM[3])}) and equalled it (CRPS ${f(cM.mu.CRPS)}; difference to persistence ${sg(cM.dmp.CRPS)}, 95% CI ${ci(cM.dmp.CRPS_lo, cM.dmp.CRPS_hi)}). EMOS did not improve the raw TabPFN distribution (CRPS ${f(cM.rtp.CRPS)}; 80% coverage ${pct(cM.rtp.cov80, 0)} raw and ${pct(cM.tp.cov80, 0)} after EMOS), so Part 2 is effectively a distributional regression with TabPFN rather than post-processing. External results were consistent (eICU CRPS: TabPFN ${f(cE.tp.CRPS)}, persistence ${f(cE.pe.CRPS)}; difference ${sg(cE.dmp.CRPS)}, 95% CI ${ci(cE.dmp.CRPS_lo, cE.dmp.CRPS_hi)}; 80% coverage ${pct(cE.mu.cov80)}; Figure 5).`));
children.push(P(`For recovery at day 7 (${n0(b15M.fc.n)} test patients, ${n0(b15M.fc.events)} recovered), the forecast route reached an AUROC of ${f(b15M.fc.AUROC)} (95% CI ${ci0(b15M.fc.AUROC_lo, b15M.fc.AUROC_hi)}), equivalent to the direct TabPFN classifier (${f(b15M.tp.AUROC)}; difference ${sg(b15M.fc.dAUROC_vs_TabPFN)}, 95% CI ${ci(b15M.fc.d_lo, b15M.fc.d_hi)}). The persistence route with the TabPFN hurdle reached ${f(b15M.pe.AUROC)} (forecast route minus persistence route ${sg(b15M.fc.dAUROC_vs_PERSroute)}, 95% CI ${ci(b15M.fc.d2_lo, b15M.fc.d2_hi)}), the fully simple route of persistence with a logistic hurdle ${f(b15M.pl.AUROC)}, penalised logistic regression on all features ${f(b15M.plr.AUROC)}, and the logistic reference ${f(b15M.lr.AUROC)}. Brier scores were ${f(b15M.fc.Brier)} (forecast route) and ${f(b15M.tp.Brier)} (direct TabPFN), with calibration intercepts of ${fm(b15M.fc.cal_intercept)} and ${fm(b15M.tp.cal_intercept)} and slopes of ${fm(b15M.fc.cal_slope)} and ${fm(b15M.tp.cal_slope)}. In eICU (${n0(b15E.fc.n)} patients, ${n0(b15E.fc.events)} recovered), AUROCs were ${f(b15E.fc.AUROC)} (forecast route), ${f(b15E.tp.AUROC)} (direct TabPFN; difference ${sg(b15E.fc.dAUROC_vs_TabPFN)}, 95% CI ${ci(b15E.fc.d_lo, b15E.fc.d_hi)}), ${f(b15E.pe.AUROC)} (persistence route), ${f(b15E.pl.AUROC)} (fully simple route), ${f(b15E.plr.AUROC)} (penalised logistic regression) and ${f(b15E.lr.AUROC)} (logistic reference), with calibration slopes of ${fm(b15E.fc.cal_slope)} and ${fm(b15E.tp.cal_slope)} for the forecast route and direct TabPFN. Across ${H.n} eICU hospitals with at least 30 patients, the median AUROC was ${f(H.med_forecast)} for the forecast route and ${f(H.med_direct)} for direct TabPFN, and the median calibration intercept ${fm(H.citl_fc_med)} (IQR ${fm(H.citl_fc_iqr[0])} to ${fm(H.citl_fc_iqr[1])}) and ${fm(H.citl_dir_med)} (${fm(H.citl_dir_iqr[0])} to ${fm(H.citl_dir_iqr[1])}).`));
children.push(P(`The same forecast distribution, without refitting, gave AUROCs equivalent to TabPFN classifiers refitted on each threshold (1.25×: ${f(b125M.fc.AUROC)} vs ${f(b125M.tp.AUROC)} in MIMIC-IV, ${f(b125E.fc.AUROC)} vs ${f(b125E.tp.AUROC)} in eICU; 2.0×: ${f(b20M.fc.AUROC)} vs ${f(b20M.tp.AUROC)} and ${f(b20E.fc.AUROC)} vs ${f(b20E.tp.AUROC)}; 3.0×: ${f(b30M.fc.AUROC)} vs ${f(b30M.tp.AUROC)} and ${f(b30E.fc.AUROC)} vs ${f(b30E.tp.AUROC)}; all 95% CIs of the differences within ±${MARGIN}; Supplementary Table S4). Calibration was less stable at higher thresholds: intercepts of the forecast route were ${fm(b20M.fc.cal_intercept)} (2.0×) and ${fm(b30M.fc.cal_intercept)} (3.0×) in MIMIC-IV, compared with ${fm(b20M.tp.cal_intercept)} and ${fm(b30M.tp.cal_intercept)} for the refitted classifiers, and calibration slopes in eICU were ${fm(b20E.fc.cal_slope)} and ${fm(b30E.fc.cal_slope)} (${fm(b20E.tp.cal_slope)} and ${fm(b30E.tp.cal_slope)}). The hurdle classifier for death or KRT reached AUROCs of ${f(N.p2_hurdle_mimic)} and ${f(N.p2_hurdle_eicu)}.`));
children.push(H2("Part 2: sensitivity analyses"));
const r15 = (c, m) => AU(`${c}|ratio>=1.5 at landmark`, m), r67 = (c, m) => AU(`${c}|value on days 6-7, IPW`, m);
children.push(P(`In patients still at or above 1.5 times baseline at the landmark (${n0(r15(MT, "forecast_EMOS_MULTI").n)} MIMIC-IV and ${n0(r15(EI, "forecast_EMOS_MULTI").n)} eICU patients), discrimination was lower but the ranking was unchanged (Table 5): AUROCs were ${f(r15(MT, "forecast_EMOS_MULTI").AUROC)} and ${f(r15(EI, "forecast_EMOS_MULTI").AUROC)} for the forecast route, ${f(r15(MT, "direct_TabPFN_M6").AUROC)} and ${f(r15(EI, "direct_TabPFN_M6").AUROC)} for direct TabPFN, ${f(r15(MT, "forecast_EMOS_PERS").AUROC)} and ${f(r15(EI, "forecast_EMOS_PERS").AUROC)} for the persistence route, and ${f(r15(MT, "direct_PLR_full").AUROC)} and ${f(r15(EI, "direct_PLR_full").AUROC)} for penalised logistic regression; the advantage of the forecast route over the persistence route increased to ${sg(r15(MT, "forecast_EMOS_MULTI").d_vs_forecast_EMOS_PERS)} (95% CI ${ci(r15(MT, "forecast_EMOS_MULTI").d_vs_forecast_EMOS_PERS_lo, r15(MT, "forecast_EMOS_MULTI").d_vs_forecast_EMOS_PERS_hi)}) and ${sg(r15(EI, "forecast_EMOS_MULTI").d_vs_forecast_EMOS_PERS)} (${ci(r15(EI, "forecast_EMOS_MULTI").d_vs_forecast_EMOS_PERS_lo, r15(EI, "forecast_EMOS_MULTI").d_vs_forecast_EMOS_PERS_hi)}). Restricting the endpoint to creatinine values measured on days 6–7 with inverse-probability weighting gave AUROCs of ${f(r67(MT, "forecast_EMOS_MULTI").AUROC)} and ${f(r67(EI, "forecast_EMOS_MULTI").AUROC)} for the forecast route and ${f(r67(MT, "direct_TabPFN_M6").AUROC)} and ${f(r67(EI, "direct_TabPFN_M6").AUROC)} for direct TabPFN. Results were similar with pre-admission and in-hospital baselines in MIMIC-IV (forecast route ${f(AU(MT + "|pre-admission baseline", "forecast_EMOS_MULTI").AUROC)} and ${f(AU(MT + "|in-hospital baseline", "forecast_EMOS_MULTI").AUROC)}). For the composite endpoint that also requires urine output, refitted classifiers reached AUROCs of ${f(cpM.tp.AUROC)} (TabPFN) and ${f(cpM.plr.AUROC)} (penalised logistic regression) in MIMIC-IV, whereas the unchanged creatinine forecast route reached ${f(cpM.fc.AUROC)} and was miscalibrated (intercept ${fm(cpM.fc.cal_intercept)}; eICU ${f(cpE.fc.AUROC)} vs ${f(cpE.tp.AUROC)} for TabPFN).`));
children.push(H2("Clinical usefulness: decision curves"));
children.push(P(`Non-recovery occurred in ${pct(d3M.event_rate)} of MIMIC-IV test and ${pct(d3E.event_rate)} of eICU patients. The forecast route had a higher net benefit than flagging all or none at threshold probabilities from ${f(dM.use_lo, 2)} to ${f(dM.use_hi, 2)} in MIMIC-IV and from ${f(dE.use_lo, 2)} to ${f(dE.use_hi, 2)} in eICU (Figure 6). Its decision curve was nearly identical to that of direct TabPFN (largest absolute difference ${f(dM.max_abs_diff, 3)} and ${f(dE.max_abs_diff, 3)}; ${sigTxt.charAt(0).toLowerCase() + sigTxt.slice(1)}; Supplementary Table S5) and lay slightly above that of the persistence route. At a threshold of 0.3, the net benefit was ${f(d3M.nb_forecast)} for the forecast route, ${f(nb3(LM2).pers)} for the persistence route (difference ${sg(nb3(LM2).d)}, 95% CI ${ci(nb3(LM2).lo, nb3(LM2).hi)}) and ${f(nb3(LM2).pers_lr)} for the fully simple route in MIMIC-IV, and ${f(d3E.nb_forecast)}, ${f(nb3(LE2).pers)} (${sg(nb3(LE2).d)}, 95% CI ${ci(nb3(LE2).lo, nb3(LE2).hi)}) and ${f(nb3(LE2).pers_lr)} in eICU. Compared with flagging all patients, this corresponds to a net reduction of ${Math.round(nb3(LE2).fewer_flags100.forecast_EMOS_MULTI)} (forecast route), ${Math.round(nb3(LE2).fewer_flags100.forecast_EMOS_PERS)} (persistence route), ${Math.round(nb3(LE2).fewer_flags100.forecast_PERS_LRhurdle)} (fully simple route) and ${Math.round(nb3(LE2).fewer_flags100.direct_LR_M1)} (logistic reference) unnecessary flags per 100 eICU patients. Results were similar at the 2.0 threshold (largest absolute difference to direct TabPFN ${f(Math.max(dM2.max_abs_diff, dE2.max_abs_diff), 3)}; Supplementary Figure S2).`));
children.push(H2("Performance across patient subgroups"));
children.push(P(`In every subgroup of sex, age group and ethnicity, the AUROCs of the forecast route and direct TabPFN differed by at most ${f(maxSubD)} (Supplementary Figure S3, Supplementary Tables S6 and S7). Discrimination was lowest in patients aged 80 years or older (forecast route ${f(SG2("MIMIC-IV test", "≥80 years", "Forecast route").AUROC)} in MIMIC-IV and ${f(SG2("eICU", "≥80 years", "Forecast route").AUROC)} in eICU), where recovery was also overestimated (MIMIC-IV intercept ${fm(SG2("MIMIC-IV test", "≥80 years", "Forecast route").cal_intercept)}; direct TabPFN ${fm(SG2("MIMIC-IV test", "≥80 years", "Direct TabPFN").cal_intercept)}). Calibration by sex was similar for the forecast route and direct TabPFN (largest absolute intercepts ${f(maxSexCitl("Forecast route"), 2)} and ${f(maxSexCitl("Direct TabPFN"), 2)}); the logistic reference, which does not include sex, was miscalibrated by sex (MIMIC-IV intercepts ${fm(SG2("MIMIC-IV test", "Female", "Direct LR").cal_intercept)} in women and ${fm(SG2("MIMIC-IV test", "Male", "Direct LR").cal_intercept)} in men). For the hourly forecasts, 80% coverage after EMOS ranged from ${pct(Math.min(...covE), 0)} to ${pct(Math.max(...covE), 0)} across subgroups, variables and cohorts, compared with ${pct(Math.min(...covT), 0)} to ${pct(Math.max(...covT), 0)} for raw t0-alpha.`));

// Discussion
children.push(H1("Discussion"));
children.push(P(`In this exploratory two-database study of ${n0(atRiskM + atRiskE)} critically ill patients with persisting AKI, zero-shot foundation-model forecasts of urine output and creatinine were biased and overconfident, and statistical post-processing borrowed from weather forecasting corrected much of this with six to eight parameters. The correction transferred to 123 eICU hospitals. However, a simple regression on recent observations without the foundation model performed as well, and a second foundation model and an alternative creatinine input gave the same results; the foundation model contributed nothing measurable once the forecasts were post-processed. Deriving recovery at day 7 from a forecast distribution of creatinine matched a TabPFN classifier at four thresholds without refitting and outperformed persistence-based routes and penalised logistic regression, but this advantage is that of a well-specified distributional regression, not of post-processing.`));
children.push(P(`Persistence was hard to beat. In meteorology, recent observations are standard predictors in model output statistics, and skill over persistence is the first test of any forecast.[[c:glahn,vannitsem]] In our data, the gain over the persistence benchmark came from fitting lead-time-dependent location and spread to recent observations, which captures the regression of hourly urine output towards the mean over longer lead times. Raw foundation-model creatinine forecasts were worse than persistence, plausibly because the creatinine context was about ${pct(DG.share_context_missing, 0)} missing, beyond the up to 75% missingness for which the t0 developers reported robustness, and the 72-hour context spans little more than two of the model's 32-step patches.[[c:t0]] A recent evaluation found time-series foundation models not systematically over- or under-confident in short-term forecasting of general time series.[[c:adler]] Our sparse, irregular clinical series, short contexts and long horizons lie outside these conditions, and both foundation models underestimated urine output and were overconfident. The near-zero weights of the foundation model may reflect that it carries no independent information beyond recent values, but collinearity with persistence is an alternative explanation that our data cannot separate.`));
children.push(P(`The transfer results are consistent with the experience in meteorology that a small post-processor fitted on a large, heterogeneous source transfers well, and with the observation that calibration is vulnerable to dataset shift.[[c:gneiting05,calster,finlayson]] They do not show that local data are unhelpful: only ${nHospSmall.uo} and ${nHospSmall.cr} hospitals were large enough for the small-site experiment, local two-parameter updates helped about one-third of them, and between-hospital variation in skill and coverage was substantial. Partial pooling of local updates towards the transferred model, as in hierarchical model updating, may help hospitals with intermediate sample sizes.[[c:janssen,moons]] EMOS was chosen because it delivers a full predictive distribution, including a point mass at anuria, conditional on predictors. Its parametric shape left the median and the upper urine tail miscalibrated; quantile recalibration corrected this, and the persistence benchmark with empirical errors, which corresponds to split-conformal prediction, was well calibrated by construction.[[c:romano,kuleshov]] Conformalised or recalibrated forecasts are therefore natural companions to EMOS.`));
children.push(P(`For recovery at day 7, the forecast route and direct TabPFN were equivalent, and both exceeded penalised logistic regression on the same 49 features by ${f(-b15M.plr.dAUROC_vs_TabPFN, 3)} to ${f(-b15E.plr.dAUROC_vs_TabPFN, 3)} AUROC, a margin within the range of 0.009 to 0.040 reported for gradient boosting over logistic regression with the same predictors in a recent multi-database AKI study.[[c:wang]] Much of the discrimination reflected status at the landmark: ${pct(LM2.landmark["below_1.5"], 0)} of MIMIC-IV and ${pct(LE2.landmark["below_1.5"], 0)} of eICU patients already met the creatinine criterion, ${pct(LM2.landmark.urine_only_if_below15, 0)} and ${pct(LE2.landmark.urine_only_if_below15, 0)} of them included by the urine-output criterion alone. In patients still above the threshold, AUROCs fell to about ${f(r15(MT, "forecast_EMOS_MULTI").AUROC, 2)}, but the advantage of TabPFN over persistence increased. The practical advantage of the forecast route is that one distribution yields several recovery definitions and an interpretable range of expected creatinine. Clinically, a team could read off the probability that creatinine will still exceed twice baseline at day 7, for example to plan KRT or nephrology follow-up, or the expected range of urine output over the next day when deciding on diuretics, and each user can act at their own threshold, which the cost–loss view and the decision curves formalise. This flexibility is limited to creatinine-defined endpoints: for the composite endpoint that includes urine output, the creatinine forecast route was miscalibrated.`));
children.push(P(`The strengths of this study include two large databases with temporal and external validation, proper scoring rules, ablations against simple benchmarks, a second foundation model, out-of-fold combination weights, hospital-clustered uncertainty, and complete code. This study has limitations. First, all analyses are exploratory: no protocol existed, the temporal test set was evaluated during development, and several analyses and the equivalence margin were added after earlier results were known. Second, the data are from US databases, eICU from 2014–2015, and eICU contains ICU creatinine only, so the last available creatinine often preceded day 7 and ICU discharge, which is informative and differs between databases, ended verification; restriction to values on days 6–7 with weighting did not change the conclusions, but competing-risk approaches were not applied. Third, the urine-coverage criterion excluded ${pct(1 - atRiskE / FE["after excluding bladder irrigation / nephrostomy output in the predictor window"], 0)} of at-risk eICU patients, which limits generalisability to units with less complete charting, and baselines in eICU were in-hospital minima, and patients without a baseline before AKI onset received their first ICU value. Fourth, a single landmark was studied, the foundation-model context was limited to 72 hours, and t0-alpha was pretrained on public data that include a healthcare domain; the technical report does not list MIMIC or eICU, but overlap cannot be fully excluded.[[c:t0]] Fifth, forecasts provided quantiles only, so events spanning several hours require reordering methods that we did not apply. Sixth, the decision curves assume a generic intervention, and subgroup analyses were descriptive with combined ethnicity groups. Finally, deployed forecasts may change the outcomes they predict, which cannot be assessed retrospectively.[[c:feedback,prophecy]]`));
if (BMC) { counting = true; children.push(H1("Conclusions")); }
children.push(P(BMC ? `Zero-shot foundation-model forecasts of kidney function should not be used without post-processing, a small post-processor transfers across hospitals, and simple persistence-based benchmarks are hard to beat and should accompany every evaluation. A forecast distribution of creatinine is a practical way to obtain several recovery definitions from one model. Future work should test these findings in local cohorts with complete follow-up, compare EMOS with conformal and hierarchical updating at small sites, extend forecasts to multi-hour events and further landmarks, and study their effect on clinical decisions prospectively.` : `In conclusion, zero-shot foundation-model forecasts of kidney function should not be used without post-processing, a small post-processor transfers across hospitals, and simple persistence-based benchmarks are hard to beat and should accompany every evaluation. A forecast distribution of creatinine is a practical way to obtain several recovery definitions from one model. Future work should test these findings in local cohorts with complete follow-up, compare EMOS with conformal and hierarchical updating at small sites, extend forecasts to multi-hour events and further landmarks, and study their effect on clinical decisions prospectively.`));
counting = false;
if (NPJ) {
  methods();
  children.push(H1("Data availability"));
  children.push(P("MIMIC-IV (version 3.1) and the eICU Collaborative Research Database are available from PhysioNet to credentialed users who complete the required training and sign the data use agreement. The authors do not share patient-level data. Aggregate results underlying the figures and tables are provided in the Supplementary Information."));
  children.push(H1("Code availability"));
  children.push(P("The complete analysis code, from cohort construction to the manuscript numbers, is provided as Supplementary Code and at https://github.com/awbene/emos-kidney-forecasting [to be made public and archived on Zenodo before submission]. t0-alpha, Chronos-2 and TabPFN were used as publicly released."));
} else if (BMC) {
  children.push(H1("Abbreviations"));
  children.push(P("AKI: acute kidney injury; AUROC: area under the receiver operating characteristic curve; CI: confidence interval; CRPS: continuous ranked probability score; eGFR: estimated glomerular filtration rate; eICU-CRD: eICU Collaborative Research Database; EMOS: ensemble model output statistics; ICU: intensive care unit; IPW: inverse-probability weighting; IQR: interquartile range; KDIGO: Kidney Disease: Improving Global Outcomes; KRT: kidney replacement therapy; MAE: mean absolute error; MIMIC-IV: Medical Information Mart for Intensive Care IV; PIT: probability integral transform; QS: quantile score; SD: standard deviation; TRIPOD+AI: Transparent Reporting of a multivariable prediction model for Individual Prognosis Or Diagnosis, extension for artificial intelligence", { align: AlignmentType.LEFT }));
  children.push(H1("Declarations"));
  const D = [
    ["Ethics approval and consent to participate", "This study is a secondary analysis of the de-identified MIMIC-IV and eICU-CRD databases, accessed under PhysioNet credentialed access and data use agreements. The collection of MIMIC-IV was approved by the institutional review boards of the Beth Israel Deaconess Medical Center and the Massachusetts Institute of Technology, and that of eICU-CRD was exempt from institutional review board approval under the safe harbour de-identification of the Health Insurance Portability and Accountability Act; the requirement for informed consent was waived. No additional ethics approval or consent was required for this analysis."],
    ["Consent for publication", "Not applicable."],
    ["Availability of data and materials", "MIMIC-IV (version 3.1) and eICU-CRD (version 2.0) are available from PhysioNet (https://physionet.org) to credentialed users who complete the required training and sign the data use agreement. The authors do not share patient-level data. Aggregate results are provided in Additional file 1. The complete analysis code, from cohort construction to the manuscript numbers, is provided in Additional file 1 and at https://github.com/awbene/emos-kidney-forecasting [to be made public and archived on Zenodo before submission]. t0-alpha, Chronos-2 and TabPFN were used as publicly released."],
    ["Competing interests", "The authors declare that they have no competing interests [to be confirmed by all authors]."],
    ["Funding", "Not applicable. This work received no funding."],
    ["Authors' contributions", "[Draft, to be confirmed] BM: conceptualisation, data curation, formal analysis, software, methodology, writing – original draft. NZ: methodology, validation, writing – original draft. OR and DP: supervision, writing – review and editing. SE: conceptualisation, supervision, writing – original draft. All authors read and approved the final manuscript."],
    ["Acknowledgements", "Not applicable."],
  ];
  for (const [h, t] of D) { children.push(H2(h)); children.push(P(t, { align: AlignmentType.LEFT })); }
} else {
children.push(H1("Declarations"));
children.push(P("Ethics approval and consent: Secondary analysis of de-identified public databases (MIMIC-IV, eICU-CRD) under PhysioNet credentialed access; no additional ethics approval or consent was required."));
children.push(P("Data availability: MIMIC-IV and eICU-CRD are available from PhysioNet to credentialed users. No patient-level data are shared by the authors. Code: see supplement and https://github.com/awbene/emos-kidney-forecasting [to be made public and archived on Zenodo before submission]."));
children.push(P("Funding: This work received no funding. Competing interests: None [to be confirmed by all authors]. Acknowledgments: None. Author contributions (CRediT, draft to be confirmed): Conceptualization, B.M., S.E.; Data curation, Formal analysis and Software, B.M.; Methodology, B.M., N.Z.; Validation, N.Z.; Supervision, O.R., D.P., S.E.; Writing – original draft, B.M., N.Z., S.E.; Writing – review & editing, all authors. Use of AI tools: analysis code and the first draft were prepared with assistance from an AI coding assistant (Claude, Anthropic) and were checked by the authors."));
}

// References
children.push(H1("References"));
order.forEach((k) => children.push(new Paragraph({ numbering: { reference: "refs", level: 0 }, children: runs(REFS[k], { size: 20 }),
  spacing: { after: 80 } })));

if (NPJ) {
  children.push(H1("Acknowledgements"));
  children.push(P("None. This work received no funding."));
  children.push(H1("Author contributions"));
  children.push(P("[Draft, to be confirmed] B.M.: conceptualisation, data curation, formal analysis, software, methodology, writing – original draft. N.Z.: methodology, validation, writing – original draft. O.R. and D.P.: supervision, writing – review and editing. S.E.: conceptualisation, supervision, writing – original draft. All authors reviewed and approved the manuscript."));
  children.push(H1("Competing interests"));
  children.push(P("The authors declare no competing interests [to be confirmed by all authors]."));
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
const T2M = [["PERS", "Persistence + empirical errors"], ["T0", "Raw t0-alpha"], ["EMOS1", "EMOS, t0-alpha only"], ["EMOS2", "EMOS, t0-alpha + persistence"], ["EMOS_P", "EMOS, persistence only"], ["REG", "Simple regression (no foundation model)"], ["EMOS2_QR", "EMOS2 + quantile recalibration"]];
for (const [t, lab, unit] of [["uo", "Urine output", "ml/kg/h"], ["cr", "Creatinine", "mg/dl"]]) {
  for (const [m, name] of T2M) {
    const a = R1(MT, t, m), b = R1(EI, t, m);
    T2rows.push([`${lab} (${unit}): ${name}`, `${f(a.QS)} (${ci0(a.QS_lo_patient, a.QS_hi_patient)})`, spct(a.skill_vs_PERS), f(a.MAE_median, 2), pct(a.cov80, 0),
      `${f(b.QS)} (${ci0(b.QS_lo_hospital, b.QS_hi_hospital)})`, spct(b.skill_vs_PERS), f(b.MAE_median, 2), pct(b.cov80, 0)]);
  }
}
children.push(P("**Table 2.** Part 1: accuracy and calibration of hourly forecasts, MIMIC-IV temporal test and eICU external validation", { align: AlignmentType.LEFT }));
children.push(table(["Variable and method", "MIMIC-IV QS (95% CI)", "Skill", "MAE", "80% cov.", "eICU QS (95% CI)", "Skill", "MAE", "80% cov."],
  T2rows, [2700, 1350, 760, 620, 620, 1350, 760, 620, 620], 15));
children.push(tnote(`QS, quantile score (mean pinball loss over seven quantile levels; lower is better; in the unit of the variable). Skill = 1 − QS/QS(persistence). MAE, mean absolute error of the forecast median. 80% cov., share of observations inside the forecast 10th–90th percentile (ideal 80%). Simple regression: 6-hour and 24-hour mean urine output, or last and earlier creatinine, with lead-time interactions. MIMIC-IV: fitted on development years, n=${n0(uoM.e.n_obs)} urine hours (${n0(uoM.e.n_patients)} patients) and ${n0(crM.e.n_obs)} creatinine values (${n0(crM.e.n_patients)} patients); CIs by patient bootstrap. eICU: fitted on all MIMIC-IV patients and applied unchanged; n=${n0(uoE.e.n_obs)} urine hours (${n0(uoE.e.n_patients)} patients) and ${n0(crE.e.n_obs)} creatinine values (${n0(crE.e.n_patients)} patients); CIs by hospital bootstrap. EMOS, ensemble model output statistics.`));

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
children.push(tnote("Per hospital, the change in QS relative to the transferred MIMIC-IV EMOS on the same local test patients was averaged over 20 random draws of the local fitting sample; the table shows the median (IQR) across hospitals. Positive values mean worse than the transferred model. Only hospitals with at least 100 eligible patients; 100-patient samples only where at least 50 patients remained for testing. QS, quantile score; EMOS, ensemble model output statistics."));

const T4rows = [];
const lab4 = { direct_LR_M1: "Direct logistic regression (M1)", direct_PLR_full: "Direct penalised logistic regression, all features", direct_TabPFN_M6: "Direct TabPFN classifier (M6)", forecast_PERS_LRhurdle: "Forecast route: persistence + logistic hurdle", forecast_EMOS_PERS: "Forecast route: persistence", forecast_EMOS_T0: "Forecast route: t0-alpha", forecast_EMOS_OLS: "Forecast route: linear regression", forecast_rawTPFN: "Forecast route: TabPFN, raw (no EMOS)", forecast_EMOS_TPFN: "Forecast route: TabPFN", forecast_EMOS_MULTI: "Forecast route: multi-model EMOS" };
const cmap = { forecast_EMOS_PERS: "EMOS_PERS", forecast_EMOS_T0: "EMOS_T0", forecast_EMOS_OLS: "EMOS_OLS", forecast_EMOS_TPFN: "EMOS_TPFN", forecast_EMOS_MULTI: "EMOS_MULTI", forecast_rawTPFN: "rawNormal_TPFN" };
for (const k of Object.keys(lab4)) {
  const a = BB("mimic", "1.5", k), b = BB("eicu", "1.5", k);
  const ca = cmap[k] ? C("mimic", cmap[k]).CRPS : null, cb = cmap[k] ? C("eicu", cmap[k]).CRPS : null;
  T4rows.push([lab4[k], ca === null ? "—" : f(ca), `${f(a.AUROC)} (${ci0(a.AUROC_lo, a.AUROC_hi)})`, k === "direct_TabPFN_M6" ? "reference" : `${sg(a.dAUROC_vs_TabPFN)} (${ci(a.d_lo, a.d_hi)})`, f(a.Brier),
    cb === null ? "—" : f(cb), `${f(b.AUROC)} (${ci0(b.AUROC_lo, b.AUROC_hi)})`, k === "direct_TabPFN_M6" ? "reference" : `${sg(b.dAUROC_vs_TabPFN)} (${ci(b.d_lo, b.d_hi)})`, f(b.Brier)]);
}
children.push(P("**Table 4.** Part 2: day-7 creatinine forecast and recovery at day 7 (creatinine <1.5× baseline), MIMIC-IV temporal test and eICU external validation", { align: AlignmentType.LEFT }));
children.push(table(["Model", "MIMIC-IV CRPS", "MIMIC-IV AUROC (95% CI)", "ΔAUROC vs TabPFN (95% CI)", "Brier", "eICU CRPS", "eICU AUROC (95% CI)", "ΔAUROC vs TabPFN (95% CI)", "Brier"],
  T4rows, [2100, 800, 1300, 1400, 700, 800, 1300, 1400, 700], 15));
children.push(tnote(`CRPS of log(day-7 creatinine/baseline) among patients alive without KRT at day 7 (MIMIC-IV n=${n0(cM.mu.n)}; eICU n=${n0(cE.mu.n)}). AUROC and Brier score for recovery at day 7 (alive, no KRT, last creatinine <1.5× baseline; MIMIC-IV n=${n0(b15M.fc.n)}, ${n0(b15M.fc.events)} recovered; eICU n=${n0(b15E.fc.n)}, ${n0(b15E.fc.events)} recovered). Forecast route: P(recovery) = [1 − P(death or KRT)] × P(creatinine ratio <1.5) from the forecast distribution; the hurdle model is a TabPFN classifier except for the fully simple route (logistic regression on five reference predictors). Bootstrap CIs (2,000 samples); differences paired. AUROC, area under the receiver operating characteristic curve; CRPS, continuous ranked probability score; KRT, kidney replacement therapy.`));

const T5rows = [];
const T5A = [["ratio>=1.5 at landmark", "Creatinine ≥1.5× baseline at landmark"], ["value on days 6-7", "Last creatinine on days 6–7"], ["value on days 6-7, IPW", "Last creatinine on days 6–7, IPW"], ["pre-admission baseline", "Pre-admission baseline"], ["in-hospital baseline", "In-hospital baseline"]];
for (const [c, cl] of [[MT, "MIMIC-IV"], [EI, "eICU"]]) for (const [a, al] of T5A) {
  const lab = `${c}|${a}`;
  if (!N.rev2_auc.some((r) => r.analysis === lab)) continue;
  const g = (m) => AU(lab, m);
  T5rows.push([`${cl}: ${al}`, `${n0(g("forecast_EMOS_MULTI").n)} (${n0(g("forecast_EMOS_MULTI").events)})`, f(g("forecast_EMOS_MULTI").AUROC), f(g("direct_TabPFN_M6").AUROC),
    `${sg(g("forecast_EMOS_MULTI").d_vs_direct_TabPFN_M6)} (${ci(g("forecast_EMOS_MULTI").d_vs_direct_TabPFN_M6_lo, g("forecast_EMOS_MULTI").d_vs_direct_TabPFN_M6_hi)})`,
    f(g("forecast_EMOS_PERS").AUROC), `${sg(g("forecast_EMOS_MULTI").d_vs_forecast_EMOS_PERS)} (${ci(g("forecast_EMOS_MULTI").d_vs_forecast_EMOS_PERS_lo, g("forecast_EMOS_MULTI").d_vs_forecast_EMOS_PERS_hi)})`,
    f(g("direct_PLR_full").AUROC), f(g("direct_LR_M1").AUROC)]);
}
children.push(P("**Table 5.** Part 2: sensitivity analyses for recovery at day 7 (creatinine <1.5× baseline), AUROC", { align: AlignmentType.LEFT }));
children.push(table(["Cohort: analysis", "n (recovered)", "Forecast route", "Direct TabPFN", "Δ forecast − TabPFN (95% CI)", "Persistence route", "Δ forecast − persistence (95% CI)", "Penalised LR", "LR (M1)"],
  T5rows, [2050, 1000, 850, 850, 1500, 1150, 1500, 950, 650], 15));
children.push(tnote("Models fitted as in the main analysis and evaluated in the subsets. Days 6–7: patients who died or received KRT plus patients whose last creatinine was measured within 48 hours before day 7; IPW, weighted by the inverse probability of having such a value (logistic model on the reference and urine predictors, among patients alive without KRT). Baseline source available in MIMIC-IV only. LR, logistic regression; KRT, kidney replacement therapy."));

// Figures
children.push(new Paragraph({ children: [new PageBreak()] }));
children.push(H1(BMC ? "Figure titles and legends" : "Figures"));
const STAR = "\u2217";
const FIGS = [
  ["emos_figure1_design.png", "**Figure 1.** Study design. Forecasts were issued 48 hours after AKI onset (time zero). Part 1 post-processed zero-shot t0-alpha forecasts of hourly urine output and creatinine with EMOS, compared them with persistence and a simple regression, and tested transfer to eICU and refitting at small sites. Part 2 combined four forecasters of day-7 creatinine and derived the probability of recovery at several thresholds, compared with direct classifiers. Patient numbers refer to the at-risk cohorts."],
  ["emos_part1_all.png", `**Figure 2.** Part 1, MIMIC-IV temporal test. (a, c) Quantile score by lead time for persistence (PERS), raw t0-alpha (T0), EMOS with t0-alpha only (EMOS1) and EMOS with t0-alpha and persistence (EMOS2); lower is better; the number of observations per lead-time block is shown on the x-axis. (b, d) Quantile calibration: observed share of values below each forecast quantile; the dashed line indicates perfect calibration. Creatinine n=${n0(crM.e.n_obs)} values (${n0(crM.e.n_patients)} patients); urine output n=${n0(uoM.e.n_obs)} hours (${n0(uoM.e.n_patients)} patients). Models without the foundation model are shown in Supplementary Figures S5 and S6.`],
  ["emos_figure3_transfer.png", `**Figure 3.** Part 1, transfer to eICU and refitting at small sites. (a, c) Per-hospital relative change in quantile score of the MIMIC-IV EMOS applied unchanged to eICU, compared with raw t0-alpha and with persistence (hospitals with ≥20 patients; n on the x-axis). Individual hospitals are shown as points; the black line is the median; values below zero favour EMOS. Stars indicate the Wilcoxon signed-rank test against zero: ${STAR}p<0.05, ${STAR}${STAR}p<0.01, ${STAR}${STAR}${STAR}p<0.001; ns, not significant. (b, d) Change in quantile score relative to the transferred model when EMOS is refitted with 10–100 local patients (median and IQR across hospitals; 20 random draws per hospital; number of hospitals on the x-axis). Positive values mean worse than the transferred model.`],
  ["cr7_forecast_all.png", `**Figure 4.** Part 2, MIMIC-IV temporal test. (a) CRPS of the day-7 creatinine forecast (log ratio to baseline) after EMOS for each forecaster and for the multi-model EMOS (mean and 95% bootstrap CI; n=${n0(cM.mu.n)} patients alive without KRT). (b) Calibration of the predicted probability of recovery at day 7 by deciles for the direct logistic regression (M1), the direct TabPFN classifier (M6) and the forecast route (n=${n0(b15M.fc.n)}); the dashed line indicates perfect calibration.`],
  ["cr7_forecast_all_eicu.png", `**Figure 5.** Part 2, eICU external validation. Panels as in Figure 4; all models were fitted on MIMIC-IV (CRPS n=${n0(cE.mu.n)}; calibration n=${n0(b15E.fc.n)}).`],
  ["emos_figure6_dca.png", `**Figure 6.** Decision curves for flagging patients at risk of non-recovery by day 7 (death, KRT or creatinine ≥1.5× baseline). (A, B) Net benefit across threshold probabilities for the forecast route (multi-model EMOS), the forecast route with the persistence forecaster only, the direct TabPFN and logistic regression classifiers, and the strategies of flagging all or no patients; MIMIC-IV temporal test (n=${n0(b15M.fc.n)}) and eICU external validation (n=${n0(b15E.fc.n)}). (C, D) Relative economic value of the cost–loss model, the net benefit relative to the better default strategy (0) and a perfect forecast (1); the x-axis is read as the cost–loss ratio.`],
];
if (BMC) {
  const FD = path.join(HERE, "bmc_figures");
  fs.mkdirSync(FD, { recursive: true });
  FIGS.forEach(([file, cap], i) => {
    fs.copyFileSync(path.join(FIG, file), path.join(FD, `Figure${i + 1}.png`));
    children.push(caption(cap));
  });
} else for (const [file, cap] of FIGS) { children.push(image(file)); children.push(caption(cap)); }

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
    properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 } },
      ...(BMC ? { lineNumbers: { countBy: 1, restart: LineNumberRestartFormat.CONTINUOUS } } : {}) },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER,
      children: [new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 20 })] })] }) },
    children,
  }],
});
Packer.toBuffer(doc).then((buf) => {
  const OUT = NPJ ? "emos_kidney_forecasting_npj.docx" : BMC ? "emos_kidney_forecasting_bmc.docx" : "emos_kidney_forecasting.docx";
  fs.writeFileSync(path.join(HERE, OUT), buf);
  console.log(`written ${OUT}; ${NPJ ? "main text excl. Methods" : "main text"} ~${WORDS.main} words; ${order.length} references`);
});
