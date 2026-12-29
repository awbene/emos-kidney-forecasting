"""
Step 11: multi-model probabilistic forecast of the day-7 creatinine, combined by EMOS, versus direct classification
of the cr7 endpoint (MIMIC-IV, all-ICU AKI cohort, development years -> temporal test years).

cr7 endpoint (01_build_cohort.py): recovered = alive at day 7, no KRT after L, and the last creatinine in (L, t0 + 7 d]
(ICU or ward) < 1.5 x baseline. This is a hurdle outcome, so the forecast route is
    P(recovered) = [1 - P(death or KRT by day 7)] x P(r < log 1.5 | alive, no KRT),   r = log(day-7 creatinine / baseline)
like a precipitation forecast (probability of precipitation x amount distribution).

Members (forecasts of r, all available at the 48-h landmark; development predictions are out-of-fold, 5-fold CV)
  PERS    persistence: log(creatinine at L / baseline)
  T0      t0-alpha zero-shot: median and q10/q90 of the creatinine forecast at the end of the horizon / baseline
  OLS     linear regression on the paper's LR + urine predictors (M2 features); Gaussian residual spread
  TPFN    TabPFN regressor (v2.5, no tuning) on the paper's full tabular feature set (M5/M6 features); quantiles
Post-processing (minimum-CRPS EMOS, Normal on r, fitted on the out-of-fold development forecasts)
  EMOS_<member>  single-member EMOS: mu = a0 + a1 * median, log sigma = b0 + b1 * log(member spread)
  EMOS_MULTI     multi-model EMOS: mu = a0 + sum a_k * median_k, log sigma = b0 + b1 log(TPFN spread)
                 + b2 log(T0 spread) + b3 log(SD of the member medians)   (classic ensemble-spread term)
Hurdle part: P(death or KRT by day 7) from a TabPFN classifier on the same features (out-of-fold not needed).
Direct comparators (as in the manuscript, refitted here on y_cr7): LR reference (M1) and TabPFN (M6).

Test-set evaluation (aggregates only)
  a) continuous forecast of r among survivors without KRT: CRPS (closed form, Normal), MAE of the median, 80% coverage
  b) cr7 endpoint (1.5 x baseline): AUROC (bootstrap CI, paired difference vs direct TabPFN), Brier, calibration
     intercept / slope
  c) flexibility: a second threshold (2.0 x baseline, i.e. still KDIGO stage >= 2 at day 7), read from the SAME forecast
     distribution; direct LR / TabPFN classifiers have to be refitted for it.
The day-7 creatinine value is recomputed from the same sources as 01 and checked against the stored endpoint.
Outputs: results/cr7_forecast_continuous_all.csv, cr7_forecast_binary_all.csv, cr7_forecast_emos_coefs_all.json,
         figures/cr7_forecast_all.png
"""
import json
import os
import warnings
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import polars as pl
import seaborn as sns
import statsmodels.api as sm
from scipy import optimize
from scipy.stats import norm
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LinearRegression, LogisticRegression
from sklearn.metrics import brier_score_loss, roc_auc_score
from sklearn.model_selection import KFold
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

import emos_core as ec

warnings.filterwarnings("ignore")
HERE = Path(__file__).resolve().parent
TAG = os.environ.get("DATA_TAG", "_all")
P = Path(os.environ.get("REPRODICU_DIR", Path.home() / "reprodICU_output" / "reprodICU_mimic4"))
MIMIC = Path(os.environ.get("MIMIC4_DIR", Path.home() / "Downloads" / "mimic-iv-3.1"))
LM, END, S = 48, 168, 3600.0
N_CI = int(os.environ.get("N_CI", 2000))
RNG = np.random.default_rng(2026)
THR = {"1.5": np.log(1.5), "2.0": np.log(2.0), "1.25": np.log(1.25), "3.0": np.log(3.0)}   # 1.25 / 3.0 added in revision
QLV = [0.1, 0.25, 0.5, 0.75, 0.9]
ID, T = "Global ICU Stay ID", "Time Relative to Admission (seconds)"

# ---- 1. cohort, features, day-7 creatinine -----------------------------------------------------------------------
EXT = os.environ.get("EXTERNAL_TAG", "")           # "_eicu": fit on ALL MIMIC-IV patients, evaluate on eICU


def load(tag, reprodicu_dir, ward):
    """Cohort + t0 features + t0 end-of-horizon creatinine quantiles + recomputed day-7 creatinine (ICU labs, plus
    MIMIC-IV ward labs if ward=True; eICU has no ward labs, as in its stored cr7 endpoint)."""
    c = pd.read_parquet(HERE / "data" / f"cohort{tag}.parquet").merge(
        pd.read_parquet(HERE / "data" / f"t0_features{tag}.parquet"), on="sid")
    Q = np.load(HERE / "data" / f"t0_quantiles{tag}.npy").astype(np.float32)      # cohort order (as 02)
    assert (pd.read_parquet(HERE / "data" / f"cohort{tag}.parquet").sid.to_numpy() == c.sid.to_numpy()).all()
    qend = np.sort(Q[:, 1, -1, :], axis=1)                                          # creatinine, last horizon hour
    c["t0_r_q10"] = np.log(np.maximum(qend[:, 1], 0.05) / c.baseline_cr)
    c["t0_r_q50"] = np.log(np.maximum(qend[:, 3], 0.05) / c.baseline_cr)
    c["t0_r_q90"] = np.log(np.maximum(qend[:, 5], 0.05) / c.baseline_cr)
    cache = HERE / "data" / f"cr7_value{tag}.parquet"
    if cache.exists():
        cv7 = pd.read_parquet(cache)
    else:
        ids = pl.Series(c.sid.tolist()).implode()
        labs = (pl.scan_parquet(Path(reprodicu_dir) / "timeseries_labs.parquet").filter(pl.col(ID).is_in(ids))
                .select(ID, pl.col(T).alias("t"), pl.col("Creatinine").struct.field("value").alias("cr"))
                .filter(pl.col("cr").is_not_null() & (pl.col("cr") > 0.1) & (pl.col("cr") < 25))
                .collect().to_pandas())
        labs.columns = ["sid", "t", "cr"]
        parts = [labs]
        if ward:
            stay = c.sid.str.replace("mimic4-", "", regex=False).astype(int)
            icu = pd.read_csv(MIMIC / "icu" / "icustays.csv.gz", usecols=["subject_id", "hadm_id", "stay_id", "intime"])
            icu = icu[icu.stay_id.isin(stay)]
            adm = pd.read_csv(MIMIC / "hosp" / "admissions.csv.gz", usecols=["hadm_id", "admittime", "dischtime"])
            icu = icu.merge(adm, on="hadm_id")
            for k in ("intime", "admittime", "dischtime"):
                icu[k] = pd.to_datetime(icu[k])
            le = (pl.scan_parquet(MIMIC / "hosp" / "labevents.parquet")
                  .filter((pl.col("itemid") == 50912) & pl.col("subject_id").is_in(icu.subject_id.unique().tolist()))
                  .select("subject_id", "charttime", "valuenum").collect().to_pandas())
            le["charttime"] = pd.to_datetime(le.charttime)
            le = le[(le.valuenum > 0.1) & (le.valuenum < 25)].merge(icu, on="subject_id")
            le = le[(le.charttime >= le.admittime) & (le.charttime <= le.dischtime)]
            parts.append(pd.DataFrame({"sid": "mimic4-" + le.stay_id.astype(str),
                                       "t": (le.charttime - le.intime).dt.total_seconds(), "cr": le.valuenum}))
        allc = pd.concat(parts, ignore_index=True).merge(c[["sid", "t0"]], on="sid")
        allc = allc[(allc.t > (allc.t0 + LM) * S) & (allc.t <= (allc.t0 + END) * S)]
        cv7 = allc.sort_values("t").groupby("sid").tail(1)[["sid", "cr"]].rename(columns={"cr": "cr7_value"})
        cv7.to_parquet(cache)
    c = c.merge(cv7, on="sid", how="left")
    c = c[c.y_cr7.notna()].reset_index(drop=True)
    c["D"] = c.outcome7_detail.isin(["death", "rrt"]).astype(int)            # hurdle event
    c["r7"] = np.log(c.cr7_value / c.baseline_cr)
    chk = c[c.D == 0]
    agree = np.mean((chk.cr7_value < 1.5 * chk.baseline_cr).astype(int) == chk.y_cr7)
    print(f"{tag}: day-7 creatinine recomputed, agreement with stored cr7 endpoint {agree:.4f} "
          f"(n={len(chk)}, missing value {chk.cr7_value.isna().sum()})")
    return c


c = load(TAG, P, ward=True)
if EXT:
    e = load(TAG + EXT, Path.home() / "reprodICU_output" / "reprodICU_eicu", ward=False)
    c = pd.concat([c.assign(split="development"), e.assign(split="test")], ignore_index=True)
    TAG += EXT

# features exactly as in 03_models.py
for v in ["cr_L", "bun_L", "lac_L", "diuretic_total_mg", "t0_cr_end_ratio", "diuretic_response_ml_per_mg"]:
    c[f"log_{v}"] = np.log1p(c[v].clip(lower=0))
c["female"] = c.female.astype(int)
c["aki_uo_only"] = (c.aki_type == "urine").astype(int)
c["aki_cr_only"] = (c.aki_type == "creatinine").astype(int)
nb = LM // 6
REF = ["stage_L", "log_cr_L", "cr_slope_per_day", "baseline_egfr", "age"]
UR3 = [f"uo_mean_{LM - 24}_{LM}", f"h_lt05_{LM - 24}_{LM}", "uo_slope_last24"]
URALL = ([f"uo_blk{b + 1}" for b in range(nb)]
         + [x for x in c.columns if x.split("_")[0] in ("h", "longest") or x.startswith("uo_mean")]
         + ["uo_slope_last24", "log_diuretic_total_mg", "diuretic_response_ml_per_mg", "cum_balance_ml",
            "uo_under_vaso", "vasopressor_hours", "inotrope_hours", "map_mean"])
LABS = ["bun_L", "k_L", "hco3_L", "lac_L", "hb_L", "cr_L_ratio", "cr_peak_ratio", "female", "aki_uo_only",
        "aki_cr_only"]
TAB = list(dict.fromkeys(REF + URALL + LABS))
c["pers_r"] = np.log(c.cr_L_ratio.clip(lower=0.05))
c["pers_r"] = c.pers_r.fillna(c.pers_r.median())

dev, test = c[c.split == "development"].reset_index(drop=True), c[c.split == "test"].reset_index(drop=True)
print(f"development {len(dev)} (death/KRT {dev.D.sum()}), test {len(test)} (death/KRT {test.D.sum()})")


# ---- 2. member forecasts (out-of-fold on development, refit on all development for test) ------------------------
def tpfn_reg():
    from tabpfn import TabPFNRegressor
    return TabPFNRegressor(device="cuda", random_state=1)


def tpfn_clf():
    from tabpfn import TabPFNClassifier
    return TabPFNClassifier(device="cuda", random_state=1)


def ols():
    return make_pipeline(SimpleImputer(strategy="median"), StandardScaler(), LinearRegression())


def lr():
    return make_pipeline(SimpleImputer(strategy="median"), StandardScaler(), LogisticRegression(C=1e4, max_iter=5000))


def plr():
    """Revision: penalised (L2, 5-fold CV-tuned) logistic regression on the full tabular feature set."""
    from sklearn.linear_model import LogisticRegressionCV
    return make_pipeline(SimpleImputer(strategy="median"), StandardScaler(),
                         LogisticRegressionCV(Cs=10, cv=5, scoring="neg_log_loss", max_iter=5000))


def chunks(f, X, n=500):
    return [f(X[i:i + n]) for i in range(0, len(X), n)]


def member_fit_predict(tr, te):
    """OLS and TabPFN forecasts of r for rows te, trained on survivors without KRT in tr. Returns dict of
    (median, spread) on the log-ratio scale; spread = q90 - q10."""
    s = tr[tr.D == 0]
    out = {}
    m = ols().fit(s[REF + UR3].to_numpy(float), s.r7)
    res_sd = np.std(s.r7 - m.predict(s[REF + UR3].to_numpy(float)))
    out["OLS"] = (m.predict(te[REF + UR3].to_numpy(float)), np.full(len(te), 2 * 1.2816 * res_sd))
    m = tpfn_reg().fit(s[TAB].to_numpy(float), s.r7.to_numpy())
    qs = [np.column_stack(p) for p in chunks(lambda x: m.predict(x, output_type="quantiles", quantiles=QLV),
                                             te[TAB].to_numpy(float))]
    qs = np.sort(np.vstack(qs), axis=1)
    out["TPFN"] = (qs[:, 2], np.maximum(qs[:, 4] - qs[:, 0], 1e-3))
    return out


def add_members(d, mem):
    d["PERS_m"], d["PERS_s"] = d.pers_r, np.nan
    d["T0_m"], d["T0_s"] = d.t0_r_q50, np.maximum(d.t0_r_q90 - d.t0_r_q10, 1e-3)
    for k, (mm, ss) in mem.items():
        d[f"{k}_m"], d[f"{k}_s"] = mm, ss
    return d


oof = {k: (np.empty(len(dev)), np.empty(len(dev))) for k in ("OLS", "TPFN")}
for f, (tr_i, te_i) in enumerate(KFold(5, shuffle=True, random_state=1).split(dev)):
    mem = member_fit_predict(dev.iloc[tr_i], dev.iloc[te_i])
    for k in oof:
        oof[k][0][te_i], oof[k][1][te_i] = mem[k]
    print(f"  out-of-fold fold {f + 1}/5 done", flush=True)
dev = add_members(dev, oof)
test = add_members(test, member_fit_predict(dev, test))
MEMBERS = ["PERS", "T0", "OLS", "TPFN"]


# ---- 3. EMOS (Normal on r, minimum CRPS) --------------------------------------------------------------------------
def emos_design(d, members, spread_terms):
    A = np.column_stack([np.ones(len(d))] + [d[f"{k}_m"].to_numpy() for k in members])
    Bc = [np.ones(len(d))] + [np.log(d[f"{k}_s"].to_numpy()) for k in spread_terms]
    if len(members) > 1:
        Bc.append(np.log(np.maximum(np.std(np.column_stack([d[f"{k}_m"] for k in members]), axis=1), 1e-3)))
    return A, np.column_stack(Bc)


def fit(d, members, spread_terms):
    A, B = emos_design(d, members, spread_terms)
    y = d.r7.to_numpy()
    x0 = np.zeros(A.shape[1] + B.shape[1])
    x0[1:A.shape[1]] = 1 / len(members)
    x0[A.shape[1]] = np.log(np.std(y))
    f = lambda th: np.mean(ec.crps_norm(y, A @ th[:A.shape[1]], np.exp(np.clip(B @ th[A.shape[1]:], -8, 5))))
    return optimize.minimize(f, x0, method="L-BFGS-B").x


def predict(d, th, members, spread_terms):
    A, B = emos_design(d, members, spread_terms)
    return A @ th[:A.shape[1]], np.exp(np.clip(B @ th[A.shape[1]:], -8, 5))


SPEC = {"EMOS_PERS": (["PERS"], []), "EMOS_T0": (["T0"], ["T0"]), "EMOS_OLS": (["OLS"], ["OLS"]),
        "EMOS_TPFN": (["TPFN"], ["TPFN"]), "EMOS_MULTI": (MEMBERS, ["TPFN", "T0"])}
sdev = dev[dev.D == 0].reset_index(drop=True)
theta = {k: fit(sdev, *v) for k, v in SPEC.items()}
fc = {k: predict(test, theta[k], *v) for k, v in SPEC.items()}            # (mu, sigma) for every test patient

# ---- 4a. continuous forecast quality (test survivors without KRT) ------------------------------------------------
st = (test.D == 0).to_numpy()
y = test.r7.to_numpy()[st]
rows = []
for k, (mu, sd) in fc.items():
    crps = ec.crps_norm(y, mu[st], sd[st])
    q10, q90 = mu[st] - 1.2816 * sd[st], mu[st] + 1.2816 * sd[st]
    bs = [crps[RNG.integers(0, len(y), len(y))].mean() for _ in range(1000)]
    rows.append(dict(method=k, n=len(y), CRPS=crps.mean(), CRPS_lo=np.percentile(bs, 2.5),
                     CRPS_hi=np.percentile(bs, 97.5), MAE=np.mean(np.abs(y - mu[st])),
                     cov80=np.mean((q10 <= y) & (y <= q90))))
# raw members as point forecasts (MAE) and raw T0 / TPFN interval coverage
for k in MEMBERS:
    m = test[f"{k}_m"].to_numpy()[st]
    r = dict(method=f"raw_{k}", n=len(y), MAE=np.mean(np.abs(y - m)))
    if k in ("T0", "TPFN"):
        lo = test.t0_r_q10.to_numpy()[st] if k == "T0" else m - test.TPFN_s.to_numpy()[st] / 2
        hi = test.t0_r_q90.to_numpy()[st] if k == "T0" else m + test.TPFN_s.to_numpy()[st] / 2
        r["cov80"] = np.mean((lo <= y) & (y <= hi))
    rows.append(r)
# revision: raw TabPFN quantiles as a Normal (median, (q90 - q10) / 2.563) without EMOS; paired CRPS differences
mu_raw, sd_raw = test.TPFN_m.to_numpy(), test.TPFN_s.to_numpy() / (2 * 1.2816)
fc_raw = (mu_raw, sd_raw)
crps_raw = ec.crps_norm(y, mu_raw[st], sd_raw[st])
rows.append(dict(method="rawNormal_TPFN", n=len(y), CRPS=crps_raw.mean(), MAE=np.mean(np.abs(y - mu_raw[st])),
                 cov80=np.mean((mu_raw[st] - 1.2816 * sd_raw[st] <= y) & (y <= mu_raw[st] + 1.2816 * sd_raw[st]))))
crps_all = {k: ec.crps_norm(y, mu[st], sd[st]) for k, (mu, sd) in fc.items()}
crps_all["rawNormal_TPFN"] = crps_raw
bidx = [RNG.integers(0, len(y), len(y)) for _ in range(1000)]
for a_, b_ in (("EMOS_MULTI", "EMOS_PERS"), ("EMOS_TPFN", "EMOS_PERS"), ("EMOS_TPFN", "rawNormal_TPFN"),
               ("EMOS_MULTI", "EMOS_TPFN")):
    dd = crps_all[a_] - crps_all[b_]
    bs = [dd[b].mean() for b in bidx]
    rows.append(dict(method=f"diff_{a_}_minus_{b_}", n=len(y), CRPS=dd.mean(), CRPS_lo=np.percentile(bs, 2.5),
                     CRPS_hi=np.percentile(bs, 97.5)))
cont = pd.DataFrame(rows)
cont.to_csv(HERE / "results" / f"cr7_forecast_continuous{TAG}.csv", index=False)
pd.set_option("display.width", 220)
print("\n=== a) forecast of log(day-7 creatinine / baseline), test survivors without KRT ===")
print(cont.round(4).to_string(index=False))

# ---- 4b/c. binary endpoints ---------------------------------------------------------------------------------------
clfD = tpfn_clf().fit(dev[TAB].to_numpy(float), dev.D.to_numpy())
pD = np.concatenate([p[:, 1] for p in chunks(clfD.predict_proba, test[TAB].to_numpy(float))])
# revision: fully simple hurdle (logistic regression on the 5 reference predictors) for the persistence route
pD_lr = lr().fit(dev[REF].to_numpy(float), dev.D.to_numpy()).predict_proba(test[REF].to_numpy(float))[:, 1]


def cal(yb, p):
    p = np.clip(p, 1e-6, 1 - 1e-6)
    lp = np.log(p / (1 - p))
    slope = sm.GLM(yb, sm.add_constant(lp), family=sm.families.Binomial()).fit().params[1]
    citl = sm.GLM(yb, np.ones_like(lp), family=sm.families.Binomial(), offset=lp).fit().params[0]
    return citl, slope


brow, probs = [], {}
for thr_name, thr in THR.items():
    yb_dev = ((dev.D == 0) & (dev.r7 < thr)).astype(int).to_numpy()
    yb = ((test.D == 0) & (test.r7 < thr)).astype(int).to_numpy()
    if thr_name == "1.5":
        assert (yb == test.y_cr7.astype(int).to_numpy()).mean() > 0.99
    pr = {}
    m = lr().fit(dev[REF].to_numpy(float), yb_dev)
    pr["direct_LR_M1"] = m.predict_proba(test[REF].to_numpy(float))[:, 1]
    m = tpfn_clf().fit(dev[TAB].to_numpy(float), yb_dev)
    pr["direct_TabPFN_M6"] = np.concatenate([p[:, 1] for p in chunks(m.predict_proba, test[TAB].to_numpy(float))])
    for k, (mu, sd) in fc.items():
        pr[f"forecast_{k}"] = (1 - pD) * norm.cdf((thr - mu) / sd)
    # revision comparators
    pr["direct_PLR_full"] = plr().fit(dev[TAB].to_numpy(float), yb_dev).predict_proba(test[TAB].to_numpy(float))[:, 1]
    pr["forecast_PERS_LRhurdle"] = (1 - pD_lr) * norm.cdf((thr - fc["EMOS_PERS"][0]) / fc["EMOS_PERS"][1])
    pr["forecast_rawTPFN"] = (1 - pD) * norm.cdf((thr - fc_raw[0]) / fc_raw[1])
    probs[thr_name] = (yb, pr)
    ref = pr["direct_TabPFN_M6"]
    ref2 = pr["forecast_EMOS_PERS"]
    idx = [RNG.integers(0, len(yb), len(yb)) for _ in range(N_CI)]
    idx = [b for b in idx if 0 < yb[b].sum() < len(b)]
    ab_ref = np.array([roc_auc_score(yb[b], ref[b]) for b in idx])
    ab_ref2 = np.array([roc_auc_score(yb[b], ref2[b]) for b in idx])
    for k, p in pr.items():
        a = roc_auc_score(yb, p)
        ab = np.array([roc_auc_score(yb[b], p[b]) for b in idx])
        dd = ab - ab_ref
        d2 = ab - ab_ref2
        citl, slope = cal(yb, p)
        brow.append(dict(threshold=thr_name, model=k, n=len(yb), events=int(yb.sum()), AUROC=a,
                         AUROC_lo=np.percentile(ab, 2.5), AUROC_hi=np.percentile(ab, 97.5),
                         dAUROC_vs_TabPFN=a - roc_auc_score(yb, ref), d_lo=np.percentile(dd, 2.5),
                         d_hi=np.percentile(dd, 97.5), dAUROC_vs_PERSroute=a - roc_auc_score(yb, ref2),
                         d2_lo=np.percentile(d2, 2.5), d2_hi=np.percentile(d2, 97.5),
                         Brier=brier_score_loss(yb, p), cal_intercept=citl, cal_slope=slope))
# revision: composite endpoint of the companion study (creatinine AND urine output; recovery by day 7 or ICU
# discharge). Direct classifiers are refitted on it; the creatinine forecast route (1.5x) is evaluated unchanged.
dv, tv = dev.y.notna().to_numpy(), test.y.notna().to_numpy()
yc_dev, yc = dev.y.to_numpy()[dv].astype(int), test.y.to_numpy()[tv].astype(int)
prc = {"direct_LR_M1": lr().fit(dev[REF].to_numpy(float)[dv], yc_dev).predict_proba(test[REF].to_numpy(float)[tv])[:, 1],
       "direct_PLR_full": plr().fit(dev[TAB].to_numpy(float)[dv], yc_dev).predict_proba(test[TAB].to_numpy(float)[tv])[:, 1]}
m = tpfn_clf().fit(dev[TAB].to_numpy(float)[dv], yc_dev)
prc["direct_TabPFN_M6"] = np.concatenate([p[:, 1] for p in chunks(m.predict_proba, test[TAB].to_numpy(float)[tv])])
for k in ("forecast_EMOS_MULTI", "forecast_EMOS_PERS"):
    prc[k] = probs["1.5"][1][k][tv]
idx = [RNG.integers(0, len(yc), len(yc)) for _ in range(N_CI)]
idx = [b for b in idx if 0 < yc[b].sum() < len(b)]
ab_ref = np.array([roc_auc_score(yc[b], prc["direct_TabPFN_M6"][b]) for b in idx])
for k, p in prc.items():
    ab = np.array([roc_auc_score(yc[b], p[b]) for b in idx])
    citl, slope = cal(yc, p)
    brow.append(dict(threshold="composite", model=k, n=len(yc), events=int(yc.sum()), AUROC=roc_auc_score(yc, p),
                     AUROC_lo=np.percentile(ab, 2.5), AUROC_hi=np.percentile(ab, 97.5),
                     dAUROC_vs_TabPFN=roc_auc_score(yc, p) - roc_auc_score(yc, prc["direct_TabPFN_M6"]),
                     d_lo=np.percentile(ab - ab_ref, 2.5), d_hi=np.percentile(ab - ab_ref, 97.5),
                     Brier=brier_score_loss(yc, p), cal_intercept=citl, cal_slope=slope))
bin_ = pd.DataFrame(brow)
bin_.to_csv(HERE / "results" / f"cr7_forecast_binary{TAG}.csv", index=False)
# per-patient test probabilities (kept locally, never shared) for the decision-curve analysis in 14_decision_curves.py
np.savez_compressed(HERE / "results" / f"cr7_forecast_probs{TAG}.npz",
                    **{f"{t}__{k}": v for t, (yb, pr) in probs.items() for k, v in pr.items()},
                    **{f"{t}__y": yb for t, (yb, pr) in probs.items()},
                    **{f"comp__{k}": v for k, v in prc.items()}, comp__y=yc, comp__mask=tv,
                    meta__ratioL=test.cr_L_ratio.to_numpy(float), meta__last_h=test.cr7_last_h_before_day7.to_numpy(float),
                    meta__D=test.D.to_numpy(), meta__base_pre=test.baseline_pre_admission.to_numpy(bool),
                    meta__site=test.care_site.astype(str).to_numpy(), meta__pD=pD, meta__pD_lr=pD_lr,
                    meta__mu_multi=fc["EMOS_MULTI"][0], meta__sd_multi=fc["EMOS_MULTI"][1],
                    meta__from_ward=test.cr7_from_ward.to_numpy(float),
                    meta__X_ipw=test[REF + UR3].to_numpy(float))
print("\n=== b/c) recovered at day 7 (alive, no KRT, creatinine < threshold x baseline), test ===")
print(bin_.round(3).to_string(index=False))
print(f"hurdle model P(death or KRT by day 7), TabPFN: test AUROC {roc_auc_score(test.D, pD):.3f}")
print(f"hurdle model logistic (reference predictors): test AUROC {roc_auc_score(test.D, pD_lr):.3f}")
if EXT:   # per hospital (>= 30 patients, >= 5 per class): forecast route vs direct TabPFN, threshold 1.5
    yb, pr = probs["1.5"]
    hrows = []
    for s, idx in test.groupby("care_site").groups.items():
        idx = np.asarray(idx)
        if len(idx) < 30 or min(yb[idx].sum(), len(idx) - yb[idx].sum()) < 5:
            continue
        hrows.append(dict(site=s, n=len(idx), auc_direct=roc_auc_score(yb[idx], pr["direct_TabPFN_M6"][idx]),
                          auc_forecast=roc_auc_score(yb[idx], pr["forecast_EMOS_MULTI"][idx]),
                          auc_lr=roc_auc_score(yb[idx], pr["direct_LR_M1"][idx]),
                          citl_direct=cal(yb[idx], pr["direct_TabPFN_M6"][idx])[0],
                          citl_forecast=cal(yb[idx], pr["forecast_EMOS_MULTI"][idx])[0],
                          oe_direct=yb[idx].mean() / pr["direct_TabPFN_M6"][idx].mean(),
                          oe_forecast=yb[idx].mean() / pr["forecast_EMOS_MULTI"][idx].mean()))
    hs = pd.DataFrame(hrows)
    hs.to_csv(HERE / "results" / f"cr7_forecast_hospitals{TAG}.csv", index=False)
    dlt = hs.auc_forecast - hs.auc_direct
    print(f"per hospital ({len(hs)} hospitals, {hs.n.sum()} patients): median AUROC direct TabPFN "
          f"{hs.auc_direct.median():.3f}, forecast route {hs.auc_forecast.median():.3f}, direct LR "
          f"{hs.auc_lr.median():.3f}; forecast - direct median {dlt.median():+.3f} (IQR {dlt.quantile(.25):+.3f} to "
          f"{dlt.quantile(.75):+.3f}), forecast better in {np.mean(dlt > 0):.0%}")
(HERE / "results" / f"cr7_forecast_emos_coefs{TAG}.json").write_text(json.dumps(
    {k: dict(members=SPEC[k][0], spread_terms=SPEC[k][1], theta=np.round(v, 4).tolist()) for k, v in theta.items()},
    indent=1))
print(json.dumps({k: np.round(v, 3).tolist() for k, v in theta.items()}))

# ---- 5. figure: CRPS by method (a), calibration of the cr7 probability (b) -----------------------------------------
pal = sns.color_palette("colorblind")
fig, axes = plt.subplots(1, 2, figsize=(13, 5.5))
ax = axes[0]
lab = {"EMOS_PERS": "Persistence", "EMOS_T0": "t0-alpha", "EMOS_OLS": "Linear\nregression", "EMOS_TPFN": "TabPFN",
       "EMOS_MULTI": "Multi-model\nEMOS"}
cc = cont[cont.method.isin(list(lab))].reset_index(drop=True)
for i, r in cc.iterrows():
    ax.errorbar(i, r.CRPS, yerr=[[r.CRPS - r.CRPS_lo], [r.CRPS_hi - r.CRPS]], fmt="o", color=pal[i], ms=8, capsize=5,
                lw=2)
ax.set_xticks(range(len(cc)), [lab[m] for m in cc.method], fontsize=11)
ax.set_ylabel("CRPS, log(day-7 creatinine / baseline)\n(lower = better; mean, 95% CI)", fontsize=12)
COHORT = "eICU, external" if EXT else "MIMIC-IV temporal test"
ax.set_title(f"a  Day-7 creatinine forecast after EMOS\n    {COHORT}, n={int(cc.n[0]):,} survivors without KRT",
             loc="left", fontsize=11)
ax = axes[1]
yb, pr = probs["1.5"]
for i, k in enumerate(["direct_LR_M1", "direct_TabPFN_M6", "forecast_EMOS_MULTI"]):
    p = pr[k]
    bins = np.quantile(p, np.linspace(0, 1, 11))
    g = np.clip(np.digitize(p, bins[1:-1]), 0, 9)
    xm = [p[g == j].mean() for j in range(10)]
    ym = [yb[g == j].mean() for j in range(10)]
    r = bin_[(bin_.threshold == "1.5") & (bin_.model == k)].iloc[0]
    ax.plot(xm, ym, marker="o", color=pal[[0, 3, 4][i]], lw=2,
            label={"direct_LR_M1": "Direct LR (M1)", "direct_TabPFN_M6": "Direct TabPFN (M6)",
                   "forecast_EMOS_MULTI": "Forecast route (multi-model EMOS)"}[k] + f", AUROC {r.AUROC:.3f}")
ax.plot([0, 1], [0, 1], color="grey", ls="--", lw=1)
ax.set_xlabel("Predicted probability of recovery by day 7 (deciles)", fontsize=12)
ax.set_ylabel("Observed proportion recovered", fontsize=12)
ax.set_title(f"b  Calibration, recovery at day 7\n    {COHORT}, n={len(yb):,}, {int(yb.sum()):,} recovered", loc="left",
             fontsize=11)
ax.legend(frameon=False, fontsize=10, loc="upper left")
sns.despine()
plt.tight_layout()
plt.savefig(HERE / "figures" / f"cr7_forecast{TAG}.png", dpi=300, bbox_inches="tight")
print("done")
