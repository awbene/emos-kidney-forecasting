#!/bin/bash
# Full pipeline for "Weather-style post-processing of zero-shot forecasts of kidney function after acute kidney
# injury: a retrospective multicentre cohort study". Requires credentialed PhysioNet access (MIMIC-IV 3.1, eICU-CRD 2.0), reprodICU with
# patches/reprodICU_local.patch, a CUDA GPU, Python packages in requirements.txt and Node.js for the Word documents.
# All scripts print aggregate results only; patient-level files stay in data/ (never share them).
set -e
cd "$(dirname "$0")"
PY=python
mkdir -p data results figures logs
export POPULATION=all

# 1. harmonised data (reprodICU) - MIMIC-IV, then eICU
$PY 00_build_reprodicu.py > logs/build_mimic4.log 2>&1
REPRODICU_DATASETS=eICU REPRODICU_DIR=~/reprodICU_output/reprodICU_eicu \
  $PY 00_build_reprodicu.py > logs/build_eicu.log 2>&1

# 2. cohorts at the 48-hour landmark and zero-shot t0-alpha forecasts
DATA_TAG=_all $PY 01_build_cohort.py > logs/cohort_all.log 2>&1
REPRODICU_DATASETS=eICU REPRODICU_DIR=~/reprodICU_output/reprodICU_eicu DATA_TAG=_all_eicu PREADM_BASELINE=0 \
  SPLIT_YEAR=9999 $PY 01_build_cohort.py > logs/cohort_all_eicu.log 2>&1
DATA_TAG=_all $PY 02_t0_forecast.py 2>&1 | grep -v -i warn > logs/t0_all.log
DATA_TAG=_all_eicu $PY 02_t0_forecast.py 2>&1 | grep -v -i warn > logs/t0_all_eicu.log

# 3. Part 1: EMOS post-processing (MIMIC-IV temporal test), transfer to eICU and small-site refitting
$PY 09_emos_part1.py > logs/emos_part1_all.log 2>&1
$PY 10_emos_transfer.py > logs/emos_transfer_eicu.log 2>&1        # log is read by emos_paper/collect_numbers.py

# 4. Part 2: multi-model forecast of day-7 creatinine (MIMIC-IV temporal test; eICU external validation)
$PY 11_cr7_forecast.py > logs/cr7_forecast_all.log 2>&1           # logs are read by collect_numbers.py
EXTERNAL_TAG=_eicu $PY 11_cr7_forecast.py > logs/cr7_forecast_all_eicu.log 2>&1

# 5. descriptives, figures, decision curves, subgroups
$PY 12_emos_descriptives.py > logs/emos_descriptives.log 2>&1
$PY 13_emos_figures.py > logs/emos_figures.log 2>&1
$PY 14_decision_curves.py > logs/decision_curves.log 2>&1
$PY 15_subgroups.py > logs/subgroups.log 2>&1

# 5b. benchmarks, diagnostics and sensitivity analyses (Part 1 and Part 2), foundation-model check, flow diagram
$PY 16_part1_revision.py > logs/part1_revision.log 2>&1
$PY 17_part2_revision.py > logs/part2_revision.log 2>&1
${PY_CHRONOS:-$PY} 18_fm_sensitivity.py > logs/fm_sensitivity.log 2>&1   # needs chronos-forecasting 3.0.0
$PY 19_flow_figure.py > logs/flow_figure.log 2>&1
$PY 20_timing_sensitivity.py > logs/timing_sensitivity.log 2>&1

# 6. manuscript numbers and Word documents (standard and npj Digital Medicine versions) + TRIPOD+AI checklist
cd emos_paper
(cd refs && $PY fetch_refs.py > /dev/null)                   # PubMed records (public metadata)
$PY collect_numbers.py
npm install --silent
for V in "" npj bmc medrxiv; do
  VARIANT=$V node build_manuscript.js
  VARIANT=$V node build_supplement.js
done
[ -f checklists/TRIPODAI_template.docx ] && $PY make_tripod_npj.py && VARIANT=bmc $PY make_tripod_npj.py || echo "TRIPOD+AI template not found - see README"
echo DONE
