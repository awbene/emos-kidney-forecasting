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
const NP = "";   // non-PubMed references verified via Crossref/arXiv on 2026-12-31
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
  reprodicu: "CUB-CORR. reprodICU: harmonisation of international intensive care databases. GitHub. Commit 1dfb0c2. Accessed December 7, 2026. https://github.com/CUB-CORR/reprodICU",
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
const MEDRXIV = process.env.VARIANT === "medrxiv";   // preprint: BMC text and title, figures embedded, no line numbers
const BMC = process.env.VARIANT === "bmc" || MEDRXIV;   // BMC Medical Research Methodology: structured abstract, Background, Conclusions, Declarations, [n] citations   // npj Digital Medicine format: unstructured abstract, Methods after Discussion
// text with inline markers: [[c:key1,key2]] superscript citation, ^x^ superscript, _x_ italic, **x** bold
function bmcText(t) {
  return t.replace(/Supplementary (Figures?|Tables?) S/g, "Additional file 1: $1 S")
    .replace(/Supplementary Code/g, "Additional file 1 (code)")
    .replace(/Supplementary Information/g, "Additional file 1")
    .replace(/(the )?Supplementary Methods/g, "Additional file 1")
    .replace(/([.,;:)])\[\[c:([^\]]+)\]\]/g, (m, punct, keys) => (punct === ")" ? `) [[c:${keys}]]` : ` [[c:${keys}]]${punct}`))
    .replace(/([^\s(\[])\[\[c:/g, "$1 [[c:");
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
const WORDS = { main: 0, abstract: 0 };
// Word-style count: headings and citation numbers included
const wc = (t) => (BMC ? bmcText(t) : t).replace(/\[\[c:([^\]]+)\]\]/g, (m, k) => (BMC ? "[" + cite(k.split(",").map((s) => s.trim())).replace(/,/g, ", ") + "]" : ""))
  .split(/\s+/).filter(Boolean).length;
let counting = false;
function P(text, opts = {}) {
  if (counting) WORDS.main += wc(text);
  return new Paragraph({ children: runs(text, opts.run || {}), spacing: { after: 160, line: BMC && !MEDRXIV ? 480 : 360 },
    alignment: opts.align || AlignmentType.JUSTIFIED, ...(opts.para || {}) });
}
// newPage: pageBreakBefore instead of a separate page-break paragraph (which can spill onto an empty page)
const H1 = (t, newPage = false) => { if (counting) WORDS.main += wc(t); return new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text: t, font: FONT })],
  spacing: { before: 360, after: 160 }, pageBreakBefore: newPage }); };
const H2 = (t) => { if (counting) WORDS.main += wc(t); return new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun({ text: t, font: FONT })],
  spacing: { before: 240, after: 120 } }); };
function abs(head, text) {
  WORDS.abstract += wc(head + ": " + text);
  return new Paragraph({ children: [new TextRun({ text: head + ": ", bold: true, font: FONT }), ...runs(text)],
    spacing: { after: 120, line: 320 }, alignment: AlignmentType.JUSTIFIED });
}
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
    margins: { top: 40, bottom: 40, left: 45, right: 45 },
    children: [new Paragraph({ children: runs(String(txt), { size: fs, bold: head }),
      alignment: first ? AlignmentType.LEFT : AlignmentType.CENTER })],
  });
  return new Table({
    width: { size: total, type: WidthType.DXA }, columnWidths: widths,
    rows: [new TableRow({ tableHeader: true, children: header.map((h, i) => cell(h, widths[i], true, i === 0)) }),
      ...rows.map((r) => new TableRow({ cantSplit: true, children: r.map((c, i) => cell(c, widths[i], false, i === 0)) }))],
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
// title page on its own (same layout as the MAKE/JCE manuscript); the word count line is filled in at the end
const BL = () => new Paragraph({ children: [] });
const LEFT = { align: AlignmentType.LEFT };
for (let k = 0; k < 4; k++) children.push(BL());
children.push(new Paragraph({ children: [new TextRun({ text: TITLE, bold: true, size: 32, font: FONT })],
  alignment: AlignmentType.CENTER, spacing: { after: 240 } }));
children.push(BL());
children.push(P("Benedikt Marahrens^1,2^, Noa Zeiß^1,2^, Oliver Ritter^1,2^, Daniel Patschan^1,2^, Stefan Erfurt^1,2^", LEFT));
children.push(BL());
children.push(P("^1^University Hospital Brandenburg an der Havel, Internal Medicine 1, Hochstr. 29, 14770 Brandenburg an der Havel, Germany", LEFT));
children.push(P("^2^Brandenburg Medical School Theodor Fontane, Hochstr. 29, 14770 Brandenburg an der Havel, Germany", LEFT));
children.push(BL());
children.push(P("**Corresponding author:** Dr. med. Benedikt Marahrens, M. Sc., University Hospital Brandenburg an der Havel, Internal Medicine 1, Hochstr. 29, 14770 Brandenburg an der Havel, Germany. Telephone: 0049 3381 41 1521; Fax: 0049 3381 41 1509; E-mail: b.marahrens@uk-brandenburg.de; ORCID: 0000-0002-6234-5229", LEFT));
children.push(BL());
children.push(P("**Running title:** Post-processing of kidney function forecasts", LEFT));
const COUNT_AT = children.length;

// Abstract
children.push(H1("Abstract", true));
if (NPJ) {
  children.push(P(`Weather forecasting turns raw model output into calibrated predictive distributions by statistical post-processing (ensemble model output statistics, EMOS). We applied this to kidney function in ${n0(atRiskM + atRiskE)} critically ill adults with persisting acute kidney injury from MIMIC-IV and 123 eICU hospitals. Zero-shot forecasts of hourly urine output and creatinine by a time-series foundation model were biased and overconfident (80% interval coverage ${pct(uoM.t.cov80, 0)} and ${pct(crM.t.cov80, 0)}). EMOS improved accuracy and calibration and transferred unchanged to eICU, but a simple regression on recent observations without the foundation model performed equally well, and a second foundation model gave the same result. A probabilistic forecast of the last creatinine up to day 7 predicted recovery as well as a direct classifier (external AUROC ${f(b15E.fc.AUROC)} vs ${f(b15E.tp.AUROC)}) and yielded several recovery thresholds from one model. Zero-shot clinical forecasts need post-processing, and simple persistence-based benchmarks are hard to beat.`));
} else {
  children.push(abs("Background", "Prognosis after acute kidney injury (AKI) is usually reduced to a single risk. Weather forecasting instead post-processes raw model output into calibrated distributions (ensemble model output statistics, EMOS). We tested this approach in intensive care, including whether a zero-shot foundation model adds to simple benchmarks."));
  children.push(abs("Methods", `Retrospective, exploratory cohort study of adults with AKI persisting 48 hours after onset in MIMIC-IV (n=${n0(atRiskM)}; temporal split) and eICU (n=${n0(atRiskE)}; 123 hospitals). Part 1 post-processed zero-shot t0-alpha forecasts of hourly urine output and creatinine and compared them with persistence and a simple regression on recent observations. Part 2 forecast the last available creatinine up to day 7 (ICU values only in eICU) as a distribution, derived the probability of recovery, and compared it with direct classifiers.`));
  children.push(abs("Results", `Raw forecasts were overconfident (80% interval coverage ${pct(uoM.t.cov80, 0)} for urine output, ${pct(crM.t.cov80, 0)} for creatinine). EMOS improved the urine quantile score by ${spct(uoM.e.skill_vs_PERS, 0).slice(1)} over persistence and transferred unchanged to eICU, but a simple regression without the foundation model performed equally well (difference ${sg(R1(MT, "uo", "EMOS2").d_vs_REG, 4)} ml/kg/h). Recovery derived from the creatinine forecast matched a direct TabPFN classifier (AUROC ${f(b15M.fc.AUROC)} vs ${f(b15M.tp.AUROC)}; eICU ${f(b15E.fc.AUROC)} vs ${f(b15E.tp.AUROC)}) and exceeded a persistence-based route (${f(b15M.pe.AUROC)}; ${f(b15E.pe.AUROC)}) and penalised logistic regression (${f(b15M.plr.AUROC)}; ${f(b15E.plr.AUROC)}). At the landmark, ${pct(LM2.landmark["below_1.5"], 0)} (MIMIC-IV) and ${pct(LE2.landmark["below_1.5"], 0)} (eICU) of patients were already below 1.5× baseline; in the remainder, AUROCs were ${f(AU(MT + "|ratio>=1.5 at landmark", "forecast_EMOS_MULTI").AUROC, 2)} and ${f(AU(EI + "|ratio>=1.5 at landmark", "forecast_EMOS_MULTI").AUROC, 2)}. With creatinine values from days 6–7 only (weighted), AUROCs were ${f(AU(MT + "|value on days 6-7, IPW", "forecast_EMOS_MULTI").AUROC)} and ${f(AU(EI + "|value on days 6-7, IPW", "forecast_EMOS_MULTI").AUROC)}.`));
  children.push(abs("Conclusions", "Zero-shot forecasts of kidney function need post-processing, after which the foundation model added nothing to a simple regression. A forecast distribution of creatinine predicts recovery as well as direct classification and yields several thresholds from one model, but persistence-based benchmarks are hard to beat."));
  children.push(P("**Keywords:** acute kidney injury; kidney recovery; probabilistic forecasting; ensemble model output statistics; foundation model; calibration; intensive care", LEFT));
}

counting = true;
// Introduction
children.push(H1(BMC ? "Background" : "Introduction", true));
children.push(P(`Acute kidney injury (AKI) affects more than half of critically ill adults and is associated with death, prolonged dependence on kidney replacement therapy (KRT), and chronic kidney disease.[[c:hoste,kellum_rev,longterm]] Whether kidney function recovers in the first days after AKI shapes decisions on fluid and drug management, timing of KRT, and nephrology follow-up, and recovery within seven days separates transient AKI from acute kidney disease.[[c:adqi,kellum_rec]]`));
children.push(P(`Most prognostic models for AKI reduce the clinical question to a single probability of a binary event, such as non-recovery or major adverse kidney events.[[c:haredasht,lin,neyra,orakle,wang]] Each threshold or definition then needs a separate model, although definitions of recovery vary widely; a single probability says nothing about the expected course of urine output or creatinine; and calibration often deteriorates in new hospitals.[[c:calster,finlayson]] Complex learners also add little discrimination over well-specified regression models.[[c:christo,wang]]`));
children.push(P(`Weather forecasting addressed similar problems with statistical post-processing. Raw output of numerical weather models is biased and under-dispersive, so a small regression model fitted to past forecast–observation pairs corrects location and spread. Model output statistics and its ensemble extension EMOS (ensemble model output statistics) produce calibrated predictive distributions in routine forecasting, with recent observations (persistence) as standard predictors and as the benchmark that every forecast must beat.[[c:glahn,gneiting05,vannitsem]] Censored variants handle variables with a point mass at zero, such as precipitation.[[c:thorarins,scheuerer]]`));
children.push(P(`Time-series foundation models now provide zero-shot probabilistic forecasts without local training, and tabular foundation models such as TabPFN predict well in small samples.[[c:t0,chronos2,tabpfn]] Whether such forecasts are calibrated for clinical time series, and whether they add information beyond recent observations, is unknown. We asked three questions. Are zero-shot foundation-model forecasts of hourly urine output and creatinine calibrated, and does EMOS correct them? What does the foundation model add to a simple regression on recent observations, and does the correction transfer to other hospitals? Does a probabilistic forecast of day-7 creatinine predict recovery as well as classifiers trained on the recovery endpoint?`));

function methods() {
children.push(H1("Methods"));
children.push(H2("Data sources and study population"));
children.push(P(`We used MIMIC-IV version 3.1 (one academic centre, Boston, USA, 2008–2022) and the eICU Collaborative Research Database (208 US hospitals, 2014–2015), both harmonised with reprodICU.[[c:mimic,eicu,reprodicu]] Both databases are de-identified; the original projects were approved by the institutional review boards of the Beth Israel Deaconess Medical Center and the Massachusetts Institute of Technology with a waiver of informed consent (MIMIC-IV) or exempt from board approval under the safe harbour de-identification provision (eICU). Reporting follows TRIPOD+AI.[[c:tripod]] The cohorts and stored foundation-model forecasts are shared with a companion study of kidney recovery that compares direct classifiers (Erfurt S, et al., preprint submitted to medRxiv); the present study adds the forecasting analyses.`));
children.push(P(`Adults with AKI in the intensive care unit (ICU) were included at their first ICU stay with AKI, defined by the KDIGO creatinine and urine-output criteria; AKI onset (time zero) was the first criterion met in the ICU.[[c:kdigo]] We excluded patients with kidney failure, chronic dialysis, kidney transplantation, nephrostomy or bladder irrigation, or missing or implausible body weight (<30 or >300 kg). Baseline creatinine was the lowest value 7–365 days before hospital admission (MIMIC-IV only) and otherwise the lowest value from admission to AKI onset, or the first available value; baseline estimated glomerular filtration rate (eGFR) used the 2021 CKD-EPI equation.[[c:ckdepi]] Forecasts were issued 48 hours after AKI onset, when AKI is considered persistent.[[c:adqi]] Patients were eligible if they were alive, in the ICU, without KRT and still met an AKI criterion at this landmark, and had at least 80% hourly urine-output coverage since onset. MIMIC-IV patients admitted before 2017 formed the development set and later patients the temporal test set; eICU served as external validation.`));
children.push(H2("Forecast targets"));
children.push(P(`Part 1 targeted every observed hourly urine output (ml/kg/h) and serum or plasma creatinine value (mg/dl) during the 120 hours after the landmark, until ICU discharge or death. Charted urine volumes were spread evenly over the interval since the previous record (at most 6 hours), so hourly values are partly interpolated. Part 2 targeted recovery at day 7: alive at day 7, no KRT after the landmark, and the last available creatinine after the landmark and up to day 7 (hereafter day-7 creatinine) below 1.5 times baseline (ICU and ward values in MIMIC-IV; ICU values only in eICU, where the last value can precede day 7 by days). Death and KRT counted as non-recovery. Deaths after hospital discharge and KRT after ICU discharge were recorded in MIMIC-IV only. Thresholds of 1.25, 2.0 and 3.0 times baseline tested flexibility.`));
children.push(H2("Raw forecasts and benchmarks"));
children.push(P(`The time-series foundation model t0-alpha (about 102 million parameters; tfc-t0 0.6.1) forecast hourly urine output and creatinine jointly from a 72-hour context (24 hours before AKI onset to the landmark), with diuretic dose, vasopressor and inotrope infusion, net fluid balance and mean arterial pressure as past covariates; unmeasured creatinine hours were missing.[[c:t0]] The model emits the 10th to 90th percentiles; the package extrapolated the 5th and 95th percentiles with exponential tails. Persistence served as the simple reference: the mean urine output of the last 6 hours or the last creatinine, combined with the empirical distribution of its development-set errors per lead-time block, which is equivalent to split-conformal prediction.[[c:romano]] To check dependence on input format and model, t0-alpha was rerun with creatinine carried forward hourly, and a second foundation model, Chronos-2, was run on both inputs.[[c:chronos2]]`));
children.push(H2("Part 1: post-processing of hourly forecasts"));
children.push(P(`EMOS fits a parametric predictive distribution whose location and spread depend on the raw forecast.[[c:gneiting05]] Creatinine was modelled as log-normal, and urine output on the square-root scale as a normal distribution left-censored at zero, which gives anuria a point mass.[[c:thorarins,scheuerer]] In the main model (EMOS2), the location was a linear function of the t0-alpha median, the persistence value, lead time and the median–lead-time interaction, and the log-spread a linear function of the log t0-alpha 80% interval width and lead time; EMOS1 omitted persistence. Two models without the foundation model isolated its contribution: EMOS on persistence only, and a simple regression on the 6-hour and 24-hour mean urine output, or on the last creatinine and the last value at least 24 hours earlier, with lead-time interactions. The six to eight parameters per model were estimated by minimising the closed-form continuous ranked probability score (CRPS).[[c:gneiting07]] Because EMOS assumes a parametric shape, we also applied quantile recalibration to EMOS2 within each lead-time block, using development-set probability integral transform (PIT) values.[[c:kuleshov]]`));
children.push(P(`For transfer, all models were refitted on all MIMIC-IV patients and applied unchanged to eICU. To mimic a small hospital, we drew 10, 25, 50 or 100 patients from each eICU hospital with at least 100 eligible patients (20 draws each) and compared, on the remaining patients, the transferred model, the transferred model with two locally refitted intercepts (analogous to recalibration-in-the-large[[c:janssen,moons]]), and EMOS fitted on local patients only (Supplementary Methods). In a sensitivity analysis, values at or after KRT initiation were removed and all models refitted.`));
children.push(H2("Part 2: probabilistic forecast of day-7 creatinine"));
children.push(P(`Because recovery is a hurdle outcome, its probability was decomposed as P(recovery) = [1 − P(death or KRT by day 7)] × P(r < log 1.5 | alive without KRT), where r is the logarithm of the day-7 creatinine divided by baseline. A multi-model EMOS combined four forecasters of r: persistence (creatinine at the landmark relative to baseline), t0-alpha, a linear regression on the predictors of the companion study's logistic model, and a TabPFN regressor (version 2.5, default settings) on the full tabular feature set of 49 features (Supplementary Methods).[[c:tabpfn]] Its location was a weighted sum of the four forecasts, and its log-spread depended on the forecast interval widths and the spread of the four medians. Development-set forecasts of the regression models were out-of-fold (5-fold cross-validation). Single-member models and the raw TabPFN distribution were evaluated for comparison. P(death or KRT by day 7) came from a TabPFN classifier on the same features.`));
children.push(P(`Comparators were classifiers refitted on each endpoint: logistic regression with KDIGO stage, creatinine and its slope, baseline eGFR and age (M1); penalised (L2) logistic regression on the full feature set; and a TabPFN classifier on the full feature set (M6). A fully simple route combined the persistence forecaster with a logistic model for death or KRT on the five reference predictors. For the other thresholds and for the companion study's composite endpoint, which also requires urine output of at least 0.5 ml/kg/h, the classifiers were refitted, whereas the forecast route reused the same distribution. For external validation, all models were fitted on all MIMIC-IV patients.`));
children.push(H2("Evaluation and statistical analysis"));
children.push(P(`Forecast distributions were scored with proper scores: the quantile score (mean pinball loss over seven quantile levels; twice the score approximates the CRPS[[c:bracher,cramer]]) in Part 1 and the CRPS in Part 2. Calibration was assessed by 80% and 90% interval coverage, the share of observations below each forecast quantile and PIT histograms, overall, by lead time and by hospital. Skill was expressed relative to persistence, and accuracy also as the mean absolute error of the forecast median. Recovery probabilities were assessed by the area under the receiver operating characteristic curve (AUROC), Brier score, calibration intercept and slope, and calibration plots.[[c:calster,hierarchy]] AUROC differences whose 95% confidence interval (CI) lay within ±${MARGIN} were regarded as equivalent; this margin was chosen after the main results were known. CIs came from 1,000 or 2,000 bootstrap samples of patients, with paired differences on the same samples; in eICU, Part 1 CIs also resampled hospitals. Per-hospital relative changes in the quantile score were tested with the Wilcoxon signed-rank test. Part 2 sensitivity analyses were restricted to patients at or above 1.5 times baseline at the landmark and to patients whose last creatinine was measured on days 6–7 (unweighted and with inverse-probability weighting, the weights being re-estimated in each bootstrap sample; AUROC, Brier score, calibration and net benefit), and varied the baseline source. In MIMIC-IV, we counted the events that eICU does not record.`));
children.push(P(`Clinical usefulness was assessed by decision-curve analysis, assuming that patients predicted not to recover would be flagged for an intervention such as nephrology review.[[c:vickers06,vickers19,dcaguide]] Net benefit, which equals the relative economic value of the meteorological cost–loss model,[[c:richardson]] was compared over threshold probabilities pt of 0.05–0.85, and differences were estimated at pt of 0.2 to 0.5. Continuous variables were assessed by visual inspection of histograms (Supplementary Figure S1) rather than normality tests and summarised as median (interquartile range, IQR) or mean (standard deviation, SD). Performance was described by sex, age group and ethnicity without hypothesis tests. Two-sided p<0.05 was considered significant. Software versions are listed in the Supplementary Methods.`));
children.push(H2("Prespecification, missing data and sample size"));
const PK = N.pairs_kept, lost = (o) => o.cr[0] - o.cr[1] + o.uo[0] - o.uo[1], tot = (o) => o.cr[0] + o.uo[0];
children.push(P(`No study protocol was written and the study was not registered; all analyses are exploratory. Part 1 was first run as a pilot that already evaluated the temporal test set; Part 2, the decision curves, subgroup analyses, ablations, sensitivity analyses and the equivalence margin were added after earlier results were known, the last ones after internal and AI-assisted pre-submission reviews. Forecasts were verified only against observed values. Verification pairs without a persistence value were excluded (${n0(lost(PK.mimic))} of ${n0(tot(PK.mimic))} in MIMIC-IV and ${n0(lost(PK.eicu))} of ${n0(tot(PK.eicu))} in eICU). Missing predictors were handled natively by TabPFN and the foundation models and by median imputation in regression models; patients without an assessable day-7 endpoint were excluded from Part 2. No formal sample size calculation was performed; the EMOS models have at most eight parameters and were fitted on 272,742 urine-output and 19,116 creatinine pairs, and the Part 2 development set had ${n0(4213)} patients. Patients and the public were not involved in the design or conduct of the study.`));
  if (NPJ || BMC) {
    children.push(H2("Use of artificial intelligence tools"));
    children.push(P("During the preparation of this work the authors used Claude (Anthropic), through the Claude Code agent, to write and run analysis code under the authors' instructions, to search and format references, to draft and edit the manuscript text, and to generate an automated critical review of an earlier draft. Codex (OpenAI) was used for a further automated critical review of the analysis code and manuscript. All patient data remained on local computers; only code, text and aggregate results were processed by the tools. After using these tools, the authors checked the code, the results and every reference, reviewed and edited the content as needed, and take full responsibility for the content of the published article."));
  }
}
if (!NPJ) methods();

// Results
children.push(H1("Results"));
if (NPJ) children.push(P(`Forecasts were issued 48 hours after the onset of acute kidney injury (AKI). Part 1 post-processed zero-shot forecasts of hourly urine output and creatinine over the next 120 hours and compared them with simple benchmarks; Part 2 forecast creatinine at day 7 and derived the probability of recovery from it (Figure 1; Methods).`));
children.push(H2("Study population"));
children.push(P(`Of ${n0(FM["first ICU stay with AKI in the ICU (patients)"])} MIMIC-IV and ${n0(FE["first ICU stay with AKI in the ICU (patients)"])} eICU patients with AKI in the ICU, ${n0(FM["at risk at the 48-h landmark (AKI persists, alive, no RRT, in ICU)"])} and ${n0(FE["at risk at the 48-h landmark (AKI persists, alive, no RRT, in ICU)"])} still had AKI in the ICU at the landmark, and ${n0(atRiskM)} (development ${n0(4262)}, test ${n0(2883)}) and ${n0(atRiskE)} (123 hospitals) met the urine-coverage criterion, which excluded ${pct(1 - atRiskM / FM["after excluding bladder irrigation / nephrostomy output in the predictor window"], 0)} and ${pct(1 - atRiskE / FE["after excluding bladder irrigation / nephrostomy output in the predictor window"], 0)} of at-risk patients (Figure 1, Supplementary Figure S4, Table 1). By day 7, ${T1("  Recovered (creatinine <1.5× baseline)", "MIMIC-IV test")} of MIMIC-IV test and ${T1("  Recovered (creatinine <1.5× baseline)", "eICU")} of eICU patients had recovered; the endpoint was assessable in ${n0(evalM)} and ${n0(evalE)} patients. At the landmark, ${pct(LM2.landmark["below_1.5"], 0)} and ${pct(LE2.landmark["below_1.5"], 0)} of patients were already below 1.5 times baseline (${pct(LM2.landmark.urine_only_if_below15, 0)} and ${pct(LE2.landmark.urine_only_if_below15, 0)} of them had met only the urine-output criterion), and ${pct(LM2.landmark.recovered_if_below15, 0)} and ${pct(LE2.landmark.recovered_if_below15, 0)} of these recovered, compared with ${pct(LM2.landmark.recovered_if_ge15, 0)} and ${pct(LE2.landmark.recovered_if_ge15, 0)} of the others. Among patients alive without KRT, the last creatinine was measured a median of ${f(LM2.timing.median_h_before_day7, 0)} hours (IQR ${f(LM2.timing.iqr[0], 0)}–${f(LM2.timing.iqr[1], 0)}) before day 7 in MIMIC-IV (${pct(LM2.timing.from_ward, 0)} from the ward) and ${f(LE2.timing.median_h_before_day7, 0)} hours (${f(LE2.timing.iqr[0], 0)}–${f(LE2.timing.iqr[1], 0)}) in eICU; ${pct(LM2.timing.within_48h, 0)} and ${pct(LE2.timing.within_48h, 0)} were measured on days 6–7.`));

children.push(H2("Part 1: raw foundation-model forecasts"));
children.push(P(`Raw t0-alpha forecasts were biased and overconfident (Figure 2, Table 2). For urine output, ${pct(CAL("uo", "T0", 0.5).observed_below)} of observations fell below the forecast median and ${pct(R1(MT, "uo", "T0").above_q95)} above the 95th percentile, and the 80% interval covered ${pct(uoM.t.cov80)}. For creatinine, ${pct(CAL("cr", "T0", 0.05).observed_below)} fell below the 5th percentile, the 80% interval covered ${pct(crM.t.cov80)}, and forecasts were less accurate than persistence (quantile score ${f(crM.t.QS)} vs ${f(crM.p.QS)} mg/dl). The creatinine context was sparse (median ${f(DG.n_cr_context_median, 0)} values in 72 hours; ${pct(DG.share_context_missing, 0)} of hours missing), and at 1–6 hours the forecast median lay a median ${pct(1 - DG.ratio_median_to_last, 0)} below the last measured value. Carrying creatinine forward did not reduce the error (quantile score ${f(FMx("T0_LOCF", "cr", "raw").QS)}), and Chronos-2 was also less accurate than persistence for creatinine (${f(FMx("CHR2", "cr", "raw").QS)}) and similar to t0-alpha for urine output (${f(FMx("CHR2", "uo", "raw").QS)} vs ${f(FMx("T0", "uo", "raw").QS)}; Supplementary Table S10).`));

children.push(H2("Part 1: post-processing and the contribution of the foundation model"));
children.push(P(`EMOS2 reduced the urine quantile score from ${f(uoM.t.QS)} to ${f(uoM.e.QS)} ml/kg/h (difference ${sg(uoM.e.dQS_vs_T0)}; 95% CI ${ci(uoM.e.dQS_vs_T0_lo, uoM.e.dQS_vs_T0_hi)}), a skill of ${spct(uoM.e.skill_vs_PERS)} over persistence, with larger gains at longer lead times (${f(LEAD("uo", "73-120 h", "EMOS2").QS)} vs ${f(LEAD("uo", "73-120 h", "PERS").QS)} at 73–120 hours). For creatinine, EMOS2 improved only slightly on persistence (${f(crM.e.QS)} vs ${f(crM.p.QS)}; difference ${dP(MT, "cr", "EMOS2", "PERS")}); the fitted weight of the t0-alpha median was ${fm(crCoef[1])} on the log scale, compared with ${fm(crCoef[4])} for persistence (Supplementary Table S2).`));
children.push(P(`Models without the foundation model performed as well (Table 2, Supplementary Table S8). The simple regression on recent urine output reached a quantile score of ${f(R1(MT, "uo", "REG").QS)} (EMOS2 minus regression ${dP(MT, "uo", "EMOS2", "REG")}), EMOS on persistence alone ${f(R1(MT, "uo", "EMOS_P").QS)}, and the regression on the last two creatinine values ${f(R1(MT, "cr", "REG").QS)} (${dP(MT, "cr", "EMOS2", "REG")}). The gain over persistence therefore came from fitting lead-time-dependent location and spread to recent observations, not from the foundation model. After EMOS, carried-forward creatinine and Chronos-2 gave the same scores as the original t0-alpha forecasts (urine ${f(FMx("T0_LOCF", "uo", "EMOS2").QS)} and ${f(FMx("CHR2", "uo", "EMOS2").QS)}; creatinine ${f(FMx("T0_LOCF", "cr", "EMOS2").QS)} and ${f(FMx("CHR2", "cr", "EMOS2").QS)}).`));
children.push(P(`EMOS improved 80% interval coverage (${pct(uoM.e.cov80)} for urine output, ${pct(crM.e.cov80)} for creatinine), but calibration was incomplete (Supplementary Figures S5 and S6): ${pct(R1(MT, "uo", "EMOS2").below_median)} of urine observations fell below the EMOS median and ${pct(R1(MT, "uo", "EMOS2").above_q95)} above the 95th percentile, and creatinine coverage ranged from ${rngPct(leadCov(MT, "cr", "EMOS2"))} across lead-time blocks; persistence with empirical errors was better calibrated across quantile levels (Supplementary Table S3). Quantile recalibration corrected these deviations (${pct(R1(MT, "uo", "EMOS2_QR").below_median)} below the median, ${pct(R1(MT, "uo", "EMOS2_QR").above_q95)} above the 95th percentile; creatinine coverage ${rngPct(leadCov(MT, "cr", "EMOS2_QR"))}) and slightly improved the scores (${f(R1(MT, "uo", "EMOS2_QR").QS)} and ${f(R1(MT, "cr", "EMOS2_QR").QS)}). Removing values after KRT initiation (${KR.mimic.patients_with_krt_after_L} patients) did not change the results (skill of EMOS2 over persistence ${spct(R1(MT + ", KRT-censored", "cr", "EMOS2").skill_vs_PERS)} for creatinine and ${spct(R1(MT + ", KRT-censored", "uo", "EMOS2").skill_vs_PERS)} for urine output).`));

children.push(H2("Part 1: transfer to eICU and refitting at small sites"));
children.push(P(`Applied unchanged to ${n0(uoE.e.n_patients)} eICU patients in ${uoE.e.n_hospitals} hospitals, the MIMIC-IV EMOS2 reduced the urine quantile score from ${f(uoE.t.QS)} (raw) and ${f(uoE.p.QS)} (persistence) to ${f(uoE.e.QS)} (difference vs persistence ${dP(EI, "uo", "EMOS2", "PERS", "hospital")}, hospital-clustered CI) and the creatinine score from ${f(crE.t.QS)} and ${f(crE.p.QS)} to ${f(crE.e.QS)} (${dP(EI, "cr", "EMOS2", "PERS", "hospital")}; Table 2); the simple regression performed similarly (${f(R1(EI, "uo", "REG").QS)} and ${f(R1(EI, "cr", "REG").QS)}). The 80% interval covered ${pct(uoE.e.cov80)} and ${pct(crE.e.cov80)}, versus ${pct(uoE.t.cov80)} and ${pct(crE.t.cov80)} for raw forecasts. Among the ${S.uo.n} (urine output) and ${S.cr.n} (creatinine) hospitals with at least 20 patients, the transferred EMOS2 was better than persistence in ${pct(S.uo.better_PERS, 0) === pct(S.cr.better_PERS, 0) ? pct(S.uo.better_PERS, 0) + " of hospitals for both variables" : pct(S.uo.better_PERS, 0) + " and " + pct(S.cr.better_PERS, 0) + " of hospitals"} (median relative change ${spct(S.uo.med_PERS)} and ${spct(S.cr.med_PERS)}; both ${pval(Math.max(ST.uo_rel_vs_PERS.p, ST.cr_rel_vs_PERS.p))}; Figure 3), and per-hospital 80% coverage had an IQR of ${pct(HX.uo.EMOS2.cov80_iqr[0], 0)}–${pct(HX.uo.EMOS2.cov80_iqr[1], 0)} (urine) and ${pct(HX.cr.EMOS2.cov80_iqr[0], 0)}–${pct(HX.cr.EMOS2.cov80_iqr[1], 0)} (creatinine; Supplementary Table S9).`));
children.push(P(`Only ${nHospSmall.uo} (urine output) and ${nHospSmall.cr} (creatinine) hospitals had at least 100 eligible patients for the small-site experiment (Figure 3, Table 3). On average, local refitting did not improve on the transferred model: with two refitted parameters, the median quantile score changed by ${spct(SMs("uo", 10).median_rel_QS)} (10 patients) to ${spct(SMs("uo", 100).median_rel_QS)} (100 patients) for urine output and ${spct(SMs("cr", 10).median_rel_QS)} to ${spct(SMs("cr", 100).median_rel_QS)} for creatinine, improving ${pct(Math.min(SMs("uo", 50).share_better_than_transfer, SMs("cr", 50).share_better_than_transfer, SMs("uo", 100).share_better_than_transfer, SMs("cr", 100).share_better_than_transfer), 0)}–${pct(Math.max(SMs("uo", 50).share_better_than_transfer, SMs("cr", 50).share_better_than_transfer, SMs("uo", 100).share_better_than_transfer, SMs("cr", 100).share_better_than_transfer), 0)} of hospitals with 50–100 local patients; local-only EMOS was markedly worse with 10 patients (${spct(SM("uo", 10, "LOCAL").median_rel_QS)} and ${spct(SM("cr", 10, "LOCAL").median_rel_QS)}).`));

children.push(H2("Part 2: forecast of day-7 creatinine and recovery"));
children.push(P(`Among ${n0(cM.mu.n)} MIMIC-IV test patients alive without KRT at day 7, the TabPFN forecaster had the lowest CRPS (${f(cM.tp.CRPS)}; 95% CI ${ci0(cM.tp.CRPS_lo, cM.tp.CRPS_hi)}), followed by persistence (${f(cM.pe.CRPS)}), linear regression (${f(cM.ol.CRPS)}) and t0-alpha (${f(cM.t0.CRPS)}; Figure 4, Table 4). The multi-model EMOS gave TabPFN almost all weight (${fm(wM[4])}) and equalled it (CRPS ${f(cM.mu.CRPS)}), and EMOS did not improve the raw TabPFN distribution (${f(cM.rtp.CRPS)}), so Part 2 is effectively distributional regression with TabPFN rather than post-processing. Results in eICU were consistent (TabPFN ${f(cE.tp.CRPS)}, persistence ${f(cE.pe.CRPS)}; Figure 5).`));
children.push(P(`For recovery at day 7 (${n0(b15M.fc.n)} test patients, ${n0(b15M.fc.events)} recovered), the forecast route reached an AUROC of ${f(b15M.fc.AUROC)} (95% CI ${ci0(b15M.fc.AUROC_lo, b15M.fc.AUROC_hi)}), equivalent to the direct TabPFN classifier (${f(b15M.tp.AUROC)}; difference ${sg(b15M.fc.dAUROC_vs_TabPFN)}, 95% CI ${ci(b15M.fc.d_lo, b15M.fc.d_hi)}), and exceeded the persistence route (${f(b15M.pe.AUROC)}; difference ${sg(b15M.fc.dAUROC_vs_PERSroute)}, 95% CI ${ci(b15M.fc.d2_lo, b15M.fc.d2_hi)}), the fully simple route (${f(b15M.pl.AUROC)}), penalised logistic regression (${f(b15M.plr.AUROC)}) and the logistic reference (${f(b15M.lr.AUROC)}). Calibration intercepts were ${fm(b15M.fc.cal_intercept)} and ${fm(b15M.tp.cal_intercept)} and slopes ${fm(b15M.fc.cal_slope)} and ${fm(b15M.tp.cal_slope)} for the forecast route and direct TabPFN. In eICU (${n0(b15E.fc.n)} patients, ${n0(b15E.fc.events)} recovered), the corresponding AUROCs were ${f(b15E.fc.AUROC)}, ${f(b15E.tp.AUROC)} (difference ${sg(b15E.fc.dAUROC_vs_TabPFN)}, 95% CI ${ci(b15E.fc.d_lo, b15E.fc.d_hi)}), ${f(b15E.pe.AUROC)}, ${f(b15E.pl.AUROC)}, ${f(b15E.plr.AUROC)} and ${f(b15E.lr.AUROC)}, with calibration slopes of ${fm(b15E.fc.cal_slope)} and ${fm(b15E.tp.cal_slope)}. Across ${H.n} eICU hospitals with at least 30 patients, the median AUROC was ${f(H.med_forecast)} for the forecast route and ${f(H.med_direct)} for direct TabPFN.`));
children.push(P(`Without refitting, the same distribution gave AUROCs equivalent to TabPFN classifiers refitted at 1.25, 2.0 and 3.0 times baseline (for example 2.0×: ${f(b20M.fc.AUROC)} vs ${f(b20M.tp.AUROC)} in MIMIC-IV and ${f(b20E.fc.AUROC)} vs ${f(b20E.tp.AUROC)} in eICU; all 95% CIs of the differences within ±${MARGIN}; Supplementary Table S4), but calibration was less stable at higher thresholds (MIMIC-IV intercepts ${fm(b20M.fc.cal_intercept)} at 2.0× and ${fm(b30M.fc.cal_intercept)} at 3.0×, versus ${fm(b20M.tp.cal_intercept)} and ${fm(b30M.tp.cal_intercept)} for the refitted classifiers).`));
children.push(H2("Part 2: sensitivity analyses"));
const T3 = (c, a, m = "forecast_EMOS_MULTI") => get(N.rev3, { cohort: c, analysis: a, model: m });
const CAP = N.rev3_capture;
const capD = Math.max(...["forecast_EMOS_MULTI", "direct_TabPFN_M6"].map((m) => Math.abs(CAP[MT].auroc[m][0] - CAP[MT].auroc[m][1])));
const CAPMAX = (Math.ceil(capD * 1000) / 1000).toFixed(3);
const r15 = (c, m) => AU(`${c}|ratio>=1.5 at landmark`, m), r67 = (c, m) => AU(`${c}|value on days 6-7, IPW`, m);
children.push(P(`In patients still at or above 1.5 times baseline at the landmark (${n0(r15(MT, "forecast_EMOS_MULTI").n)} MIMIC-IV and ${n0(r15(EI, "forecast_EMOS_MULTI").n)} eICU patients), AUROCs were lower but the ranking was unchanged (Table 5): ${f(r15(MT, "forecast_EMOS_MULTI").AUROC)} and ${f(r15(EI, "forecast_EMOS_MULTI").AUROC)} for the forecast route, ${f(r15(MT, "direct_TabPFN_M6").AUROC)} and ${f(r15(EI, "direct_TabPFN_M6").AUROC)} for direct TabPFN, and ${f(r15(MT, "forecast_EMOS_PERS").AUROC)} and ${f(r15(EI, "forecast_EMOS_PERS").AUROC)} for the persistence route (forecast minus persistence route ${sg(r15(MT, "forecast_EMOS_MULTI").d_vs_forecast_EMOS_PERS)}, 95% CI ${ci(r15(MT, "forecast_EMOS_MULTI").d_vs_forecast_EMOS_PERS_lo, r15(MT, "forecast_EMOS_MULTI").d_vs_forecast_EMOS_PERS_hi)}, and ${sg(r15(EI, "forecast_EMOS_MULTI").d_vs_forecast_EMOS_PERS)}, ${ci(r15(EI, "forecast_EMOS_MULTI").d_vs_forecast_EMOS_PERS_lo, r15(EI, "forecast_EMOS_MULTI").d_vs_forecast_EMOS_PERS_hi)}). Restricting the analysis to patients with a last creatinine from days 6–7 (or death or KRT) left the model ranking unchanged, but absolute performance was lower in eICU (Supplementary Table S11). With inverse-probability weighting, the AUROC of the forecast route was ${f(T3(MT, "d67_ipw").AUROC)} in MIMIC-IV and ${f(T3(EI, "d67_ipw").AUROC)} in eICU (all patients ${f(T3(MT, "all").AUROC)} and ${f(T3(EI, "all").AUROC)}), the calibration slope ${fm(T3(MT, "d67_ipw").cal_slope)} and ${fm(T3(EI, "d67_ipw").cal_slope)} (all patients ${fm(T3(MT, "all").cal_slope)} and ${fm(T3(EI, "all").cal_slope)}), and the net benefit at a threshold of 0.3 remained above that of flagging all patients (${f(T3(MT, "d67_ipw")["nb_0.3"])} vs ${f(T3(MT, "d67_ipw")["nball_0.3"])} and ${f(T3(EI, "d67_ipw")["nb_0.3"])} vs ${f(T3(EI, "d67_ipw")["nball_0.3"])}). Without weighting, the eICU AUROC was ${f(T3(EI, "d67").AUROC)} and the calibration intercept ${fm(T3(EI, "d67").cal_intercept)}, so recovery was overestimated in this subset. Results were similar for both baseline sources (MIMIC-IV ${f(AU(MT + "|pre-admission baseline", "forecast_EMOS_MULTI").AUROC)} and ${f(AU(MT + "|in-hospital baseline", "forecast_EMOS_MULTI").AUROC)}). For the composite endpoint that also requires urine output, the unchanged creatinine forecast route was inferior to refitted TabPFN (MIMIC-IV ${f(cpM.fc.AUROC)} vs ${f(cpM.tp.AUROC)}) and miscalibrated (intercept ${fm(cpM.fc.cal_intercept)}).`));
children.push(H2("Clinical usefulness: decision curves"));
children.push(P(`Non-recovery occurred in ${pct(d3M.event_rate)} of MIMIC-IV test and ${pct(d3E.event_rate)} of eICU patients. The forecast route had a higher net benefit than flagging all or none at threshold probabilities from ${f(dM.use_lo, 2)} to ${f(dM.use_hi, 2)} in MIMIC-IV and ${f(dE.use_lo, 2)} to ${f(dE.use_hi, 2)} in eICU (Figure 6), with a decision curve nearly identical to that of direct TabPFN (largest absolute difference ${f(dM.max_abs_diff, 3)} and ${f(dE.max_abs_diff, 3)}; Supplementary Table S5) and slightly above that of the persistence route (difference at pt 0.3 ${sg(nb3(LM2).d)}, 95% CI ${ci(nb3(LM2).lo, nb3(LM2).hi)}, and ${sg(nb3(LE2).d)}, 95% CI ${ci(nb3(LE2).lo, nb3(LE2).hi)}). Compared with flagging all patients at pt 0.3, this corresponds to ${Math.round(nb3(LE2).fewer_flags100.forecast_EMOS_MULTI)} (forecast route), ${Math.round(nb3(LE2).fewer_flags100.forecast_EMOS_PERS)} (persistence route), ${Math.round(nb3(LE2).fewer_flags100.forecast_PERS_LRhurdle)} (fully simple route) and ${Math.round(nb3(LE2).fewer_flags100.direct_LR_M1)} (logistic reference) fewer unnecessary flags per 100 eICU patients. Results were similar at the 2.0× threshold (Supplementary Figure S2).`));
children.push(H2("Performance across patient subgroups"));
children.push(P(`In every subgroup of sex, age group and ethnicity, the AUROCs of the forecast route and direct TabPFN differed by at most ${f(maxSubD)} (Supplementary Figure S3, Tables S6 and S7). Discrimination was lowest in patients aged 80 years or older (${f(SG2("MIMIC-IV test", "≥80 years", "Forecast route").AUROC)} and ${f(SG2("eICU", "≥80 years", "Forecast route").AUROC)}). Calibration by sex was similar for the forecast route and direct TabPFN (largest absolute intercepts ${f(maxSexCitl("Forecast route"), 2)} and ${f(maxSexCitl("Direct TabPFN"), 2)}); the logistic reference, which does not include sex, was miscalibrated by sex (MIMIC-IV intercepts ${fm(SG2("MIMIC-IV test", "Female", "Direct LR").cal_intercept)} in women and ${fm(SG2("MIMIC-IV test", "Male", "Direct LR").cal_intercept)} in men). For the hourly forecasts, 80% coverage after EMOS ranged from ${pct(Math.min(...covE), 0)} to ${pct(Math.max(...covE), 0)} across subgroups, versus ${pct(Math.min(...covT), 0)} to ${pct(Math.max(...covT), 0)} for raw t0-alpha.`));

// Discussion
children.push(H1("Discussion"));
children.push(P(`In this exploratory study of ${n0(atRiskM + atRiskE)} critically ill patients with persisting AKI in two databases, zero-shot foundation-model forecasts of urine output and creatinine were biased and overconfident, and post-processing borrowed from weather forecasting corrected much of this with six to eight parameters and transferred to 123 eICU hospitals. A simple regression on recent observations performed as well, however, and a second foundation model and an alternative creatinine input gave the same results: after post-processing, the foundation model contributed nothing measurable. Recovery at day 7 derived from a forecast distribution of creatinine matched a TabPFN classifier at four thresholds without refitting, but this reflects a well-specified distributional regression rather than post-processing.`));
children.push(P(`Persistence was hard to beat. In meteorology, recent observations are standard predictors in model output statistics, and skill over persistence is the first test of any forecast.[[c:glahn,vannitsem]] Here, the gain came from fitting lead-time-dependent location and spread to recent observations, which captures the regression of hourly urine output towards the mean. Raw creatinine forecasts were worse than persistence, plausibly because about ${pct(DG.share_context_missing, 0)} of the creatinine context was missing, beyond the 75% for which the t0 developers reported robustness, and the 72-hour context spans little more than two of the model's 32-hour patches.[[c:t0]] A recent evaluation found time-series foundation models not systematically over- or underconfident in short-term forecasting of general time series;[[c:adler]] sparse, irregular clinical series with long horizons lie outside these conditions. The near-zero weights of the foundation model may reflect a lack of independent information, but collinearity with persistence is an alternative explanation that our data cannot separate.`));
children.push(P(`The transfer results agree with the meteorological experience that a small post-processor fitted on a large, heterogeneous source transfers well, although calibration is vulnerable to dataset shift.[[c:gneiting05,calster,finlayson]] They do not show that local data are unhelpful: few hospitals were large enough for the small-site experiment, local updates helped about one-third of them, and between-hospital variation was substantial; partial pooling towards the transferred model may help hospitals of intermediate size.[[c:janssen,moons]] EMOS provides a full predictive distribution, including a point mass at anuria, but its parametric shape left the median and the upper urine tail miscalibrated. Quantile recalibration corrected this, and persistence with empirical errors, which corresponds to split-conformal prediction, was calibrated by construction,[[c:romano,kuleshov]] so recalibrated or conformalised forecasts are natural companions to EMOS.`));
children.push(P(`For recovery at day 7, the forecast route and direct TabPFN exceeded penalised logistic regression on the same 49 features by ${f(-b15M.plr.dAUROC_vs_TabPFN, 3)} to ${f(-b15E.plr.dAUROC_vs_TabPFN, 3)} AUROC, within the range of 0.009 to 0.040 reported for gradient boosting over logistic regression in a recent multi-database AKI study.[[c:wang]] Much of the discrimination reflected status at the landmark, when ${pct(LM2.landmark["below_1.5"], 0)} and ${pct(LE2.landmark["below_1.5"], 0)} of patients already met the creatinine criterion; in the remaining patients, AUROCs fell to about ${f(r15(MT, "forecast_EMOS_MULTI").AUROC, 2)}, but the advantage over persistence increased. The practical advantage of the forecast route is that one distribution yields several recovery definitions and a range of expected creatinine: a team could read off the probability that creatinine will still exceed twice baseline at day 7, for example to plan KRT or nephrology follow-up, and act at its own threshold, as the cost–loss view and the decision curves formalise. This flexibility is limited to creatinine-defined endpoints.`));
children.push(P(`Strengths include two large databases with temporal and external validation, proper scoring rules, ablations against simple benchmarks, a second foundation model, hospital-clustered uncertainty and complete code. This study has limitations. First, all analyses are exploratory, and several analyses and the equivalence margin were added after earlier results were known. Second, the data are from US databases; competing-risk approaches were not applied. eICU contains ICU creatinine only, so the last available value often preceded day 7; restriction to values from days 6–7 lowered performance in eICU but did not change the model ranking. eICU also lacks deaths after hospital discharge and KRT after ICU discharge, so some non-recovery may have been missed. In the MIMIC-IV test set, such events affected ${CAP[MT].missed} of ${n0(CAP[MT].n)} patients (${pct(CAP[MT].missed_share, 1)}), and counting all of them as recovered changed the AUROC of the forecast route and direct TabPFN by less than ${CAPMAX}; however, ${n0(CAP[EI].alive_hosp_discharge_before_day7)} of ${n0(CAP[EI].n)} eICU patients left hospital alive before day 7, and their later status is unknown. Third, the urine-coverage criterion excluded ${pct(1 - atRiskE / FE["after excluding bladder irrigation / nephrostomy output in the predictor window"], 0)} of at-risk eICU patients, and eICU baselines were in-hospital values. Fourth, a single landmark and a 72-hour context were studied, and overlap between the t0-alpha pretraining data and our databases cannot be fully excluded.[[c:t0]] Fifth, forecasts provided quantiles only, so multi-hour events were not assessed. Sixth, the decision curves assumed a generic intervention, and subgroup analyses were descriptive. Finally, deployed forecasts may change the outcomes they predict.[[c:feedback,prophecy]]`));
if (BMC) { counting = true; children.push(H1("Conclusions")); }
children.push(P(BMC ? `Zero-shot foundation-model forecasts of kidney function should not be used without post-processing; a small post-processor transfers across hospitals, and persistence-based benchmarks are hard to beat and should accompany every evaluation. A forecast distribution of creatinine is a practical way to obtain several recovery definitions from one model. Future work should test these findings in local cohorts, compare EMOS with conformal and hierarchical updating at small sites, and study the effect of such forecasts on clinical decisions prospectively.` : `In conclusion, zero-shot foundation-model forecasts of kidney function should not be used without post-processing; a small post-processor transfers across hospitals, and persistence-based benchmarks are hard to beat and should accompany every evaluation. A forecast distribution of creatinine is a practical way to obtain several recovery definitions from one model. Future work should test these findings in local cohorts, compare EMOS with conformal and hierarchical updating at small sites, and study the effect of such forecasts on clinical decisions prospectively.`));
counting = false;
if (NPJ) {
  methods();
  children.push(H1("Data availability"));
  children.push(P("MIMIC-IV (version 3.1) and the eICU Collaborative Research Database are available from PhysioNet to credentialed users who complete the required training and sign the data use agreement. The authors do not share patient-level data. Aggregate results underlying the figures and tables are provided in the Supplementary Information."));
  children.push(H1("Code availability"));
  children.push(P("The complete analysis code, from cohort construction to the manuscript numbers, is available at https://github.com/awbene/emos-kidney-forecasting (archived on Zenodo, doi:10.5281/zenodo.25836188). t0-alpha, Chronos-2 and TabPFN were used as publicly released."));
} else if (BMC) {
  children.push(H1("Abbreviations"));
  children.push(P("AKI: acute kidney injury; AUROC: area under the receiver operating characteristic curve; CI: confidence interval; CRPS: continuous ranked probability score; eGFR: estimated glomerular filtration rate; eICU-CRD: eICU Collaborative Research Database; EMOS: ensemble model output statistics; ICU: intensive care unit; IPW: inverse-probability weighting; IQR: interquartile range; KDIGO: Kidney Disease: Improving Global Outcomes; KRT: kidney replacement therapy; MAE: mean absolute error; MIMIC-IV: Medical Information Mart for Intensive Care IV; PIT: probability integral transform; QS: quantile score; SD: standard deviation; TRIPOD+AI: Transparent Reporting of a multivariable prediction model for Individual Prognosis Or Diagnosis, extension for artificial intelligence"));
  children.push(H1("Declarations"));
  const D = [
    ["Ethics approval and consent to participate", "This study is a secondary analysis of the de-identified MIMIC-IV and eICU-CRD databases, accessed under PhysioNet credentialed access and data use agreements. The collection of MIMIC-IV was approved by the institutional review boards of the Beth Israel Deaconess Medical Center and the Massachusetts Institute of Technology, and that of eICU-CRD was exempt from institutional review board approval under the safe harbour de-identification of the Health Insurance Portability and Accountability Act; the requirement for informed consent was waived. No additional ethics approval or consent was required for this analysis."],
    ["Consent for publication", "Not applicable."],
    ["Clinical trial number", "Not applicable."],
    ["Availability of data and materials", "MIMIC-IV (version 3.1) and eICU-CRD (version 2.0) are available from PhysioNet (https://physionet.org) to credentialed users who complete the required training and sign the data use agreement. The authors do not share patient-level data. Aggregate results are provided in Additional file 1. The complete analysis code, from cohort construction to the manuscript numbers, is available at https://github.com/awbene/emos-kidney-forecasting (archived on Zenodo, doi:10.5281/zenodo.25836188). t0-alpha, Chronos-2 and TabPFN were used as publicly released."],
    ["Competing interests", "The authors declare that they have no competing interests."],
    ["Funding", "Not applicable. This work received no funding."],
    ["Authors' contributions", "BM: conceptualisation, data curation, formal analysis, software, methodology, writing – original draft, writing – review and editing. NZ: methodology, validation, writing – original draft, writing – review and editing. OR and DP: supervision, writing – review and editing. SE: conceptualisation, supervision, writing – original draft, writing – review and editing. All authors read and approved the final manuscript."],
    ["Acknowledgements", "Not applicable."],
  ];
  for (const [h, t] of D) { children.push(H2(h)); children.push(P(t)); }
} else {
children.push(H1("Declarations"));
children.push(P("Ethics approval and consent: Secondary analysis of de-identified public databases (MIMIC-IV, eICU-CRD) under PhysioNet credentialed access; no additional ethics approval or consent was required."));
children.push(P("Data availability: MIMIC-IV and eICU-CRD are available from PhysioNet to credentialed users. No patient-level data are shared by the authors. Code: https://github.com/awbene/emos-kidney-forecasting (archived on Zenodo, doi:10.5281/zenodo.25836188)."));
children.push(P("Funding: This work received no funding. Competing interests: None. Acknowledgments: None. Author contributions (CRediT): Conceptualization, B.M., S.E.; Data curation, Formal analysis and Software, B.M.; Methodology, B.M., N.Z.; Validation, N.Z.; Supervision, O.R., D.P., S.E.; Writing – original draft, B.M., N.Z., S.E.; Writing – review & editing, all authors. Use of AI tools: analysis code and the first draft were prepared with assistance from an AI coding assistant (Claude, Anthropic); Claude and Codex (OpenAI) were also used for automated critical reviews. All output was checked by the authors."));
}

// References
children.push(H1("References", true));
// BMC style: no PMIDs; page ranges abbreviated (784-791 -> 784-91), as in the BMC reference examples
const shortPages = (t) => t.replace(/:(\d+)-(\d+)\./g, (m, a, b) => {
  if (a.length !== b.length) return m;
  let i = 0; while (i < a.length - 1 && a[i] === b[i]) i++;
  return `:${a}-${b.slice(i)}.`;
});
const refText = (k) => (BMC ? shortPages(REFS[k].replace(/\s*PMID: \d+\.?/g, "")) : REFS[k]);
order.forEach((k) => children.push(new Paragraph({ numbering: { reference: "refs", level: 0 }, children: runs(refText(k), { size: 20 }),
  spacing: { after: 80 } })));

if (NPJ) {
  children.push(H1("Acknowledgements"));
  children.push(P("None. This work received no funding."));
  children.push(H1("Author contributions"));
  children.push(P("B.M.: conceptualisation, data curation, formal analysis, software, methodology, writing – original draft, writing – review and editing. N.Z.: methodology, validation, writing – original draft, writing – review and editing. O.R. and D.P.: supervision, writing – review and editing. S.E.: conceptualisation, supervision, writing – original draft, writing – review and editing. All authors reviewed and approved the manuscript."));
  children.push(H1("Competing interests"));
  children.push(P("The authors declare no competing interests."));
}
// Tables
children.push(H1("Tables", true));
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
children.push(P("**Table 2.** Part 1: accuracy and calibration of hourly forecasts, MIMIC-IV temporal test and eICU external validation", { align: AlignmentType.LEFT, para: { pageBreakBefore: true } }));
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
children.push(P("**Table 3.** Part 1: refitting EMOS at small eICU sites compared with the transferred MIMIC-IV model", { align: AlignmentType.LEFT, para: { pageBreakBefore: true } }));
children.push(table(["Variable, local fitting sample", "MIMIC-IV EMOS + 2 local parameters: QS change, median (IQR)", "Hospitals improved", "Local-only EMOS: QS change, median (IQR)", "Hospitals improved", "Raw t0-alpha: QS change", "80% coverage: transferred / +2 parameters / local-only"],
  T3rows, [1900, 1750, 850, 1650, 850, 860, 1500]));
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
children.push(P("**Table 4.** Part 2: day-7 creatinine forecast and recovery at day 7 (creatinine <1.5× baseline), MIMIC-IV temporal test and eICU external validation", { align: AlignmentType.LEFT, para: { pageBreakBefore: true } }));
children.push(table(["Model", "MIMIC-IV CRPS", "MIMIC-IV AUROC (95% CI)", "ΔAUROC vs TabPFN (95% CI)", "Brier", "eICU CRPS", "eICU AUROC (95% CI)", "ΔAUROC vs TabPFN (95% CI)", "Brier"],
  T4rows, [2100, 800, 1300, 1400, 700, 800, 1300, 1400, 700], 15));
children.push(tnote(`CRPS of log(day-7 creatinine/baseline) among patients alive without KRT at day 7 (MIMIC-IV n=${n0(cM.mu.n)}; eICU n=${n0(cE.mu.n)}). Day-7 creatinine: last available value after the landmark and up to day 7 (ICU and ward values in MIMIC-IV, ICU values only in eICU). AUROC and Brier score for recovery at day 7 (alive, no KRT, day-7 creatinine <1.5× baseline; MIMIC-IV n=${n0(b15M.fc.n)}, ${n0(b15M.fc.events)} recovered; eICU n=${n0(b15E.fc.n)}, ${n0(b15E.fc.events)} recovered). Forecast route: P(recovery) = [1 − P(death or KRT)] × P(creatinine ratio <1.5) from the forecast distribution; the hurdle model is a TabPFN classifier except for the fully simple route (logistic regression on five reference predictors). Bootstrap CIs (2,000 samples); differences paired. AUROC, area under the receiver operating characteristic curve; CRPS, continuous ranked probability score; KRT, kidney replacement therapy.`));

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
children.push(P("**Table 5.** Part 2: sensitivity analyses for recovery at day 7 (creatinine <1.5× baseline), AUROC", { align: AlignmentType.LEFT, para: { pageBreakBefore: true } }));
children.push(table(["Cohort: analysis", "n (recovered)", "Forecast route", "Direct TabPFN", "Δ forecast − TabPFN (95% CI)", "Persistence route", "Δ forecast − persistence (95% CI)", "Penalised LR", "LR (M1)"],
  T5rows, [1600, 1000, 840, 790, 1340, 1040, 1340, 870, 540], 15));
children.push(tnote("Models fitted as in the main analysis and evaluated in the subsets. Days 6–7: patients who died or received KRT plus patients whose last creatinine was measured within 48 hours before day 7; IPW, weighted by the inverse probability of having such a value (logistic model on the reference and urine predictors, among patients alive without KRT; CIs include the re-estimation of the weights). Calibration and net benefit for these analyses are given in Supplementary Table S11. Baseline source available in MIMIC-IV only. LR, logistic regression; KRT, kidney replacement therapy."));

// Figures
children.push(H1(BMC && !MEDRXIV ? "Figure titles and legends" : "Figures", true));
const STAR = "\u2217";
const FIGS = [
  ["emos_figure1_design.png", "**Figure 1.** Study design. Forecasts were issued 48 hours after AKI onset (time zero). Part 1 post-processed zero-shot t0-alpha forecasts of hourly urine output and creatinine with EMOS, compared them with persistence and a simple regression, and tested transfer to eICU and refitting at small sites. Part 2 combined four forecasters of day-7 creatinine and derived the probability of recovery at several thresholds, compared with direct classifiers. Patient numbers refer to the at-risk cohorts."],
  ["emos_part1_all.png", `**Figure 2.** Part 1, MIMIC-IV temporal test. (a, c) Quantile score by lead time for persistence (PERS), raw t0-alpha (T0), EMOS with t0-alpha only (EMOS1) and EMOS with t0-alpha and persistence (EMOS2); lower is better; the number of observations per lead-time block is shown on the x-axis. (b, d) Quantile calibration: observed share of values below each forecast quantile; the dashed line indicates perfect calibration. Creatinine n=${n0(crM.e.n_obs)} values (${n0(crM.e.n_patients)} patients); urine output n=${n0(uoM.e.n_obs)} hours (${n0(uoM.e.n_patients)} patients). Models without the foundation model are shown in Supplementary Figures S5 and S6.`],
  ["emos_figure3_transfer.png", `**Figure 3.** Part 1, transfer to eICU and refitting at small sites. (a, c) Per-hospital relative change in quantile score of the MIMIC-IV EMOS applied unchanged to eICU, compared with raw t0-alpha and with persistence (hospitals with ≥20 patients; n on the x-axis). Individual hospitals are shown as points; the black line is the median; values below zero favour EMOS. Stars indicate the Wilcoxon signed-rank test against zero: ${STAR}p<0.05, ${STAR}${STAR}p<0.01, ${STAR}${STAR}${STAR}p<0.001; ns, not significant. (b, d) Change in quantile score relative to the transferred model when EMOS is refitted with 10–100 local patients (median and IQR across hospitals; 20 random draws per hospital; number of hospitals on the x-axis). Positive values mean worse than the transferred model.`],
  ["cr7_forecast_all.png", `**Figure 4.** Part 2, MIMIC-IV temporal test. (a) CRPS of the day-7 creatinine forecast (log ratio to baseline) after EMOS for each forecaster and for the multi-model EMOS (mean and 95% bootstrap CI; n=${n0(cM.mu.n)} patients alive without KRT). (b) Calibration of the predicted probability of recovery at day 7 by deciles for the direct logistic regression (M1), the direct TabPFN classifier (M6) and the forecast route (n=${n0(b15M.fc.n)}); the dashed line indicates perfect calibration.`],
  ["cr7_forecast_all_eicu.png", `**Figure 5.** Part 2, eICU external validation. Panels as in Figure 4; all models were fitted on MIMIC-IV (CRPS n=${n0(cE.mu.n)}; calibration n=${n0(b15E.fc.n)}).`],
  ["emos_figure6_dca.png", `**Figure 6.** Decision curves for flagging patients at risk of non-recovery by day 7 (death, KRT or creatinine ≥1.5× baseline). (A, B) Net benefit across threshold probabilities for the forecast route (multi-model EMOS), the forecast route with the persistence forecaster only, the direct TabPFN and logistic regression classifiers, and the strategies of flagging all or no patients; MIMIC-IV temporal test (n=${n0(b15M.fc.n)}) and eICU external validation (n=${n0(b15E.fc.n)}). (C, D) Relative economic value of the cost–loss model, the net benefit relative to the better default strategy (0) and a perfect forecast (1); the x-axis is read as the cost–loss ratio.`],
];
if (BMC && !MEDRXIV) {
  const FD = path.join(HERE, "bmc_figures");
  fs.mkdirSync(FD, { recursive: true });
  FIGS.forEach(([file, cap], i) => {
    fs.copyFileSync(path.join(FIG, file), path.join(FD, `Figure${i + 1}.png`));
    children.push(caption(cap));
  });
} else for (const [file, cap] of FIGS) { children.push(image(file)); children.push(caption(cap)); }

// ------------------------------------------------------------------ document ----------------------------------------
if (!NPJ) children.splice(COUNT_AT, 0, P(`**Word count:** abstract ${WORDS.abstract}; main text ${n0(WORDS.main)}. **Tables:** 5. **Figures:** ${FIGS.length}. **References:** ${order.length}.`, LEFT));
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
      ...(BMC && !MEDRXIV ? { lineNumbers: { countBy: 1, restart: LineNumberRestartFormat.CONTINUOUS } } : {}) },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER,
      children: [new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 20 })] })] }) },
    children,
  }],
});
Packer.toBuffer(doc).then((buf) => {
  const OUT = MEDRXIV ? "emos_kidney_forecasting_medrxiv.docx" : NPJ ? "emos_kidney_forecasting_npj.docx" : BMC ? "emos_kidney_forecasting_bmc.docx" : "emos_kidney_forecasting.docx";
  fs.writeFileSync(path.join(HERE, OUT), buf);
  console.log(`written ${OUT}; ${NPJ ? "main text excl. Methods" : "main text"} ~${WORDS.main} words; ${order.length} references`);
});
