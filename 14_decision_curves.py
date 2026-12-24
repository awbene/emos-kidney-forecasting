"""
Step 14: decision-curve analysis and cost-loss relative economic value for the day-7 recovery endpoint.

Clinical decision: patients predicted NOT to recover by day 7 (death, KRT, or creatinine >= 1.5 x baseline) are
flagged for an intervention (e.g. nephrology review, avoidance of nephrotoxins, closer monitoring, KRT planning).
So the event is non-recovery and every model's risk is 1 - P(recovered).

Net benefit (Vickers & Elkin 2006) at threshold probability pt:
    NB(pt) = TP/n - FP/n * pt / (1 - pt)
compared with "flag all" (NB_all = s - (1 - s) pt / (1 - pt), s = event rate) and "flag none" (NB = 0).

Relative economic value (cost-loss model, meteorology; Richardson 2000). A user whose cost of acting C and loss L
from an unprotected event give the cost-loss ratio alpha = C / L acts when the forecast risk exceeds alpha.
Value relative to the best default (always / never act) and to a perfect forecast:
    V(alpha) = (E_default - E_forecast) / (E_default - E_perfect)
With alpha = pt this equals the net benefit standardised by the best default strategy:
    V = (NB - max(0, NB_all)) / (s - max(0, NB_all))
(checked numerically below). V = 1 is a perfect forecast, V <= 0 no better than the best default.

Inputs: results/cr7_forecast_probs_all.npz (MIMIC-IV temporal test) and _all_eicu.npz (eICU external), written by
11_cr7_forecast.py. Uncertainty: patient bootstrap (2000 resamples) of the difference in NB between the forecast
route (multi-model EMOS) and direct TabPFN at prespecified thresholds 0.2 / 0.3 / 0.4 / 0.5.
Outputs: results/dca_netbenefit.csv, results/dca_differences.csv, figures/emos_figure6_dca.png (threshold 1.5),
         figures/emos_figureS2_dca_2.0.png (threshold 2.0)
"""
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns

HERE = Path(__file__).resolve().parent
RNG = np.random.default_rng(2026)
N_BOOT = 2000
PT = np.round(np.arange(0.05, 0.851, 0.01), 2)          # threshold probabilities shown
PT_TEST = [0.2, 0.3, 0.4, 0.5]                          # prespecified for the bootstrap comparison
MODELS = {"forecast_EMOS_MULTI": "Forecast route (multi-model EMOS)",
          "direct_TabPFN_M6": "Direct TabPFN classifier",
          "direct_LR_M1": "Direct logistic regression",
          "forecast_EMOS_PERS": "Forecast route (persistence EMOS)"}
COHORTS = {"_all": "MIMIC-IV temporal test", "_all_eicu": "eICU external"}
plt.rcParams.update({"font.size": 12})
PAL = sns.color_palette("colorblind")
COL = dict(zip(MODELS, [PAL[0], PAL[1], PAL[2], PAL[4]]))


def net_benefit(ev, risk, pt):
    """ev: 1 = event (non-recovery); risk: predicted event probability; pt: array of thresholds."""
    n = len(ev)
    flag = risk[None, :] >= pt[:, None]
    tp = (flag & (ev[None, :] == 1)).sum(1) / n
    fp = (flag & (ev[None, :] == 0)).sum(1) / n
    return tp - fp * pt / (1 - pt)


def nb_all(s, pt):
    return s - (1 - s) * pt / (1 - pt)


def rel_value(nb, s, pt):
    base = np.maximum(0, nb_all(s, pt))
    return (nb - base) / (s - base)


def rel_value_costloss(ev, risk, alpha):
    """Direct cost-loss computation (expenses in units of L) for the numerical check."""
    s = ev.mean()
    act = risk >= alpha
    e_fc = alpha * act.mean() + ((~act) & (ev == 1)).mean()
    e_def, e_perf = min(alpha, s), s * alpha
    return (e_def - e_fc) / (e_def - e_perf)


rows, drows, store = [], [], {}
for tag, cname in COHORTS.items():
    z = np.load(HERE / "results" / f"cr7_forecast_probs{tag}.npz")
    for thr in ("1.5", "2.0"):
        ev = 1 - z[f"{thr}__y"].astype(int)                     # non-recovery
        s = ev.mean()
        risks = {m: 1 - z[f"{thr}__{m}"] for m in MODELS}
        # numerical check of the NB <-> cost-loss value identity
        for a in (0.15, 0.35, 0.6):
            v1 = rel_value(net_benefit(ev, risks["direct_TabPFN_M6"], np.array([a])), s, np.array([a]))[0]
            assert abs(v1 - rel_value_costloss(ev, risks["direct_TabPFN_M6"], a)) < 1e-9
        curves = {}
        for m, r in risks.items():
            nb = net_benefit(ev, r, PT)
            curves[m] = nb
            for p, b in zip(PT, nb):
                rows.append(dict(cohort=cname, threshold=thr, model=m, pt=p, n=len(ev), events=int(ev.sum()),
                                 net_benefit=b, nb_all=nb_all(s, p), rel_value=rel_value(b, s, p)))
        store[(tag, thr)] = (ev, s, curves)
        # bootstrap: NB(forecast) - NB(direct TabPFN), NB(forecast) - max(NB_all, 0) at PT_TEST
        pt = np.array(PT_TEST)
        rf, rd = risks["forecast_EMOS_MULTI"], risks["direct_TabPFN_M6"]
        dfd, dfb = [], []
        for _ in range(N_BOOT):
            b = RNG.integers(0, len(ev), len(ev))
            nbf = net_benefit(ev[b], rf[b], pt)
            dfd.append(nbf - net_benefit(ev[b], rd[b], pt))
            dfb.append(nbf - np.maximum(0, nb_all(ev[b].mean(), pt)))
        dfd, dfb = np.array(dfd), np.array(dfb)
        nbf, nbd = net_benefit(ev, rf, pt), net_benefit(ev, rd, pt)
        for i, p in enumerate(pt):
            drows.append(dict(cohort=cname, threshold=thr, pt=p, n=len(ev), event_rate=s,
                              nb_forecast=nbf[i], nb_direct=nbd[i], nb_lr=net_benefit(ev, risks["direct_LR_M1"],
                                                                                     pt)[i],
                              nb_all=nb_all(s, p), d_fc_direct=nbf[i] - nbd[i],
                              d_lo=np.percentile(dfd[:, i], 2.5), d_hi=np.percentile(dfd[:, i], 97.5),
                              d_fc_default=nbf[i] - max(0, nb_all(s, p)),
                              dd_lo=np.percentile(dfb[:, i], 2.5), dd_hi=np.percentile(dfb[:, i], 97.5),
                              v_forecast=rel_value(nbf[i], s, p), v_direct=rel_value(nbd[i], s, p),
                              # net reduction in unnecessary flags per 100 patients vs flag-all
                              fewer_fp100=100 * (nbf[i] - nb_all(s, p)) * (1 - p) / p))

nbdf, ddf = pd.DataFrame(rows), pd.DataFrame(drows)
nbdf.to_csv(HERE / "results" / "dca_netbenefit.csv", index=False)
ddf.to_csv(HERE / "results" / "dca_differences.csv", index=False)

# useful range: thresholds where the forecast route beats both defaults, and where it is within 0.005 of direct
for (cname, thr), g in nbdf[nbdf.model == "forecast_EMOS_MULTI"].groupby(["cohort", "threshold"]):
    use = g[(g.net_benefit > 0) & (g.net_benefit > g.nb_all)].pt
    d = g.set_index("pt").net_benefit - nbdf[(nbdf.cohort == cname) & (nbdf.threshold == thr) &
                                            (nbdf.model == "direct_TabPFN_M6")].set_index("pt").net_benefit
    print(f"{cname} thr {thr}: event rate {g.events.iloc[0] / g.n.iloc[0]:.3f}; forecast route beats both defaults "
          f"for pt {use.min():.2f}-{use.max():.2f}; |NB forecast - direct| max {d.abs().max():.4f} "
          f"(median {d.median():+.4f})")
pd.set_option("display.width", 250)
print(ddf.round(4).to_string(index=False))


# ---- figures -------------------------------------------------------------------------------------------------------
def figure(thr, fname):
    fig, axes = plt.subplots(2, 2, figsize=(13, 10), sharex=True)
    for j, (tag, cname) in enumerate(COHORTS.items()):
        ev, s, curves = store[(tag, thr)]
        ax, axv = axes[0, j], axes[1, j]
        for m, nb in curves.items():
            ls = "--" if m == "forecast_EMOS_PERS" else "-"
            ax.plot(PT, nb, color=COL[m], lw=2.2 if m == "forecast_EMOS_MULTI" else 1.6, ls=ls, label=MODELS[m])
            axv.plot(PT, rel_value(nb, s, PT), color=COL[m], lw=2.2 if m == "forecast_EMOS_MULTI" else 1.6, ls=ls)
        ax.plot(PT, nb_all(s, PT), color="grey", lw=1.2, label="Flag all")
        ax.axhline(0, color="black", lw=1, label="Flag none")
        ax.set_ylim(-0.05, s + 0.03)
        ax.set_title(f"{cname}\n(n={len(ev):,}; non-recovery {s:.0%})")
        ax.set_ylabel("Net benefit")
        axv.axhline(0, color="black", lw=1)
        axv.set_ylim(-0.1, 0.8)
        axv.set_ylabel("Relative economic value")
        axv.set_xlabel("Threshold probability / cost-loss ratio")
        for a, lab in ((ax, "AB"[j]), (axv, "CD"[j])):
            a.text(-0.12, 1.04, lab, transform=a.transAxes, fontsize=15, fontweight="bold")
    axes[0, 0].legend(frameon=False, fontsize=10.5, loc="upper right")
    sns.despine()
    plt.tight_layout()
    plt.savefig(HERE / "figures" / fname, dpi=300, bbox_inches="tight")
    plt.close()


figure("1.5", "emos_figure6_dca.png")
figure("2.0", "emos_figureS2_dca_2.0.png")
print("saved figures/emos_figure6_dca.png, figures/emos_figureS2_dca_2.0.png")
