# Weather-style post-processing of kidney function forecasts after AKI (MIMIC-IV, eICU)

Analysis code for the manuscript "Weather-style post-processing of zero-shot forecasts of kidney function after acute
kidney injury: a retrospective multicentre cohort study".

Ensemble model output statistics (EMOS), the statistical post-processing used in operational weather forecasting, is
applied to zero-shot forecasts of a time-series foundation model (t0-alpha) of hourly urine output and creatinine in
critically ill adults with persisting acute kidney injury, transferred from MIMIC-IV to 123 eICU hospitals, and used to
derive the probability of kidney recovery at day 7 from a forecast distribution of creatinine.

**No data are included.** MIMIC-IV 3.1 and eICU-CRD 2.0 are available to credentialed users from PhysioNet
(https://physionet.org) under their data use agreements. Patient-level derived data must not be shared. All scripts
print and save aggregate results only; patient-level intermediate files are written to `data/` and are git-ignored.

## Requirements
- Python 3.11 with the packages in `requirements.txt`; a CUDA GPU (t0-alpha, TabPFN, Chronos-2)
- For `18_fm_sensitivity.py` only: `chronos-forecasting==3.0.0` (model amazon/chronos-2), e.g. in a separate virtual
  environment with access to the other packages
- reprodICU (https://github.com/CUB-CORR/reprodICU), commit 1dfb0c2, with the local patches in
  `patches/reprodICU_local.patch` (polars 2.x fix; chunked eICU joins; empty extracorporeal table for eICU)
- Model weights: t0-alpha (Apache 2.0); TabPFN 2.5 (non-commercial licence tabpfn-2.5-license-v1.1; research use only)
- Node.js with the `docx` package (`emos_paper/package.json`) for the Word documents
- For the TRIPOD+AI checklist: the official TRIPOD+AI checklist (Collins et al., BMJ 2024;385:e078378, Word version
  from https://www.tripod-statement.org) saved as `emos_paper/checklists/TRIPODAI_template.docx`

## Scripts (run order in `run_emos.sh`)
| Script | Content |
|---|---|
| `00_build_reprodicu.py` | harmonised reprodICU tables for MIMIC-IV and eICU |
| `01_build_cohort.py` | AKI onset, baseline creatinine, 48-hour landmark cohort, hourly series, day-7 endpoint |
| `02_t0_forecast.py` | zero-shot t0-alpha forecasts (7 quantiles, 120 hours) |
| `emos_core.py` | shared functions: verification pairs, closed-form CRPS (normal, zero-censored normal), EMOS fitting |
| `09_emos_part1.py` | Part 1: EMOS on MIMIC-IV development years, evaluation on test years |
| `10_emos_transfer.py` | Part 1: transfer to eICU, per-hospital results, small-site refitting |
| `11_cr7_forecast.py` | Part 2: multi-model forecast of day-7 creatinine, recovery probability vs direct classifiers |
| `12_emos_descriptives.py` | Table 1 and distribution histograms |
| `13_emos_figures.py` | design figure and transfer figure (Wilcoxon tests) |
| `14_decision_curves.py` | decision curves and cost–loss relative economic value |
| `15_subgroups.py` | performance by sex, age group and ethnicity |
| `16_part1_revision.py` | Part 1 benchmarks and diagnostics: persistence-only EMOS, linear regression on recent observations, quantile recalibration, PIT and rank histograms, KRT censoring, hospital-cluster bootstrap |
| `17_part2_revision.py` | Part 2 sensitivity analyses: landmark status, timing of the last creatinine (incl. inverse-probability weighting), baseline source, net benefit vs the persistence route |
| `18_fm_sensitivity.py` | foundation-model checks: t0-alpha with carried-forward creatinine and Chronos-2, raw and after EMOS (needs `chronos-forecasting`) |
| `19_flow_figure.py` | participant flow diagram (aggregate counts) |
| `20_timing_sensitivity.py` | Part 2: timing of the last creatinine (weights re-estimated in each bootstrap sample), calibration, net benefit, events not recorded in eICU |
| `emos_paper/` | `collect_numbers.py` (all manuscript numbers from the results), Word builders (`VARIANT=medrxiv` for the preprint, `VARIANT=bmc` for BMC Medical Research Methodology, `VARIANT=npj` for npj Digital Medicine), TRIPOD+AI checklist |

Scripts 00–02 are shared with the companion analysis of kidney recovery (same cohorts and forecasts).

## Licence and citation
The code is released under the MIT License (see `LICENSE`). This licence covers the code in this repository only, not the data or the model weights: MIMIC-IV and eICU-CRD remain under their PhysioNet data use agreements, and TabPFN 2.5 weights under their own non-commercial licence. Archived on Zenodo: [doi:10.5281/zenodo.25836188](https://doi.org/10.5281/zenodo.25836188).
