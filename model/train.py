"""
Edge Board model: train, backtest, explain.

  Stage 1  minutes model        how many minutes will he play tonight?
  Stage 2  stat models          expected pts / reb / ast / 3PM / PRA given those minutes
  Stage 3  distribution         negative binomial spread around that expectation
                                -> P(over line) for ANY line, so no historical lines
                                   are needed to train (only to test)
  Stage 4  calibration          isotonic fit so "65%" really means 65%

Splits (never peek at the future):
  train 2019-2022 | validate 2023 (spread + calibration) | test 2024-2025 (untouched)

Run:  python3 train.py            -> results/report.md, results/report.json, results/top10.json
"""
import json
import numpy as np
import pandas as pd
import lightgbm as lgb
import shap
from pathlib import Path
from scipy.stats import nbinom
from sklearn.isotonic import IsotonicRegression
from sklearn.metrics import log_loss, roc_auc_score, brier_score_loss
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from features import GROUPS, ALL_FEATURES, STATS

HERE = Path(__file__).parent
DATA, RES = HERE / "data", HERE / "results"
# research split: the honest two-season backtest. live split (SPLIT=live): the models the site uses,
# trained through 2024-25, calibrated on 2025-26, checked on the current season, which they never saw.
import os
LIVE = os.environ.get("SPLIT") == "live"
TRAIN, VAL, TEST = ((list(range(2018, 2025)), [2025], [2026]) if LIVE else
                    ([2017, 2018, 2019, 2020, 2021, 2022], [2023], [2024, 2025]))
OUTNAME = "report_live.json" if LIVE else "report.json"
BREAKEVEN = {"6-pick Flex": .542, "5-pick Flex": .550, "2-pick Power": .577}
# Assumed payouts for the simulation only; PrizePicks changes these, update as needed.
FLEX6 = {6: 25, 5: 2, 4: .4}
POWER2 = 3.0
PARAMS = dict(learning_rate=.05, num_leaves=31, min_child_samples=80, subsample=.8, subsample_freq=1,
              colsample_bytree=.8, reg_lambda=1.0, n_estimators=400, verbose=-1, n_jobs=2)
if (HERE / "results" / "tuned_params.json").exists():   # written by tune.py
    PARAMS = {**json.load(open(HERE / "results" / "tuned_params.json")), "verbose": -1, "n_jobs": 2}


class Smooth:
    """Calibration as one smooth curve. As accurate as isotonic steps here, without flat spots."""
    def fit(self, p, y):
        lg = lambda v: np.log(np.clip(v, .005, .995) / (1 - np.clip(v, .005, .995)))
        m = LogisticRegression(C=1e6).fit(lg(np.asarray(p)).reshape(-1, 1), y)
        self.X_thresholds_ = np.r_[.005, np.linspace(.01, .99, 99), .995]
        self.y_thresholds_ = m.predict_proba(lg(self.X_thresholds_).reshape(-1, 1))[:, 1]
        return self

    def predict(self, p):
        return np.interp(p, self.X_thresholds_, self.y_thresholds_)


def proxy_lines(df):
    """Until real historical lines exist (your PrizePicks history), build stand-in lines the way a
    simple book would: 60% last-10 average + 40% season average, set at the half point.
    Real books are sharper, so hit rates against these are optimistic; calibration is still real."""
    rows = []
    base = df[(df.gp >= 5) & (df.min_l10 >= 20)]
    for st in STATS:
        est = .6 * base[f"{st}_l10"] + .4 * base[f"{st}_szn"]
        line = (est.round() - .5).where(est.round() - .5 >= .5)
        rows.append(pd.DataFrame({"game_id": base.game_id, "player_id": base.player_id, "stat": st, "line": line}).dropna())
    return pd.concat(rows, ignore_index=True)


def fit_models(df, feats):
    tr = df[df.season.isin(TRAIN)]
    mmod = lgb.LGBMRegressor(**PARAMS).fit(tr[feats], tr["min"])
    df = df.assign(pred_min=mmod.predict(df[feats]))
    # out-of-fold minutes for the training rows, so stage 2 doesn't learn from leaked minutes
    for s in TRAIN:
        f = df.season.isin(TRAIN) & (df.season != s)
        m = lgb.LGBMRegressor(**PARAMS).fit(df.loc[f, feats], df.loc[f, "min"])
        df.loc[df.season == s, "pred_min"] = m.predict(df.loc[df.season == s, feats])
    smods, X = {}, feats + ["pred_min"]
    tr = df[df.season.isin(TRAIN)]
    for st in STATS:
        smods[st] = lgb.LGBMRegressor(objective="poisson", **PARAMS).fit(tr[X], tr[st])
        df[f"mu_{st}"] = smods[st].predict(df[X])
    return df, mmod, smods


def fit_spread(val):
    """Negative binomial dispersion k per stat AND per expected-value range: a star's 28-point
    projection is far more predictable than a bench player's 4, so one k per stat is too crude.
    Returns {stat: (bin_centers, k_values)}; k_for() interpolates between them."""
    ks = {}
    grid = np.geomspace(.5, 300, 90)
    for st in STATS:
        mu, y = val[f"mu_{st}"].clip(.05).values, val[st].values
        edges = np.unique(np.quantile(mu, np.linspace(0, 1, 9)))
        cen, kk = [], []
        for a, b in zip(edges[:-1], edges[1:]):
            m = (mu >= a) & (mu <= b)
            if m.sum() < 500:
                continue
            ll = [nbinom.logpmf(y[m], k, k / (k + mu[m])).sum() for k in grid]
            cen.append(float(np.median(mu[m]))); kk.append(float(grid[int(np.argmax(ll))]))
        ks[st] = (cen, kk)
    return ks


def k_for(ks, st, mu):
    cen, kk = ks[st]
    return np.interp(mu, cen, kk)


def p_over(mu, line, k):
    return nbinom.sf(np.floor(line), k, k / (k + np.clip(mu, .05, None)))


def attach_lines(df, lines, ks):
    lines = lines.merge(df, on=["game_id", "player_id"], how="inner")
    lines["mu"] = [r for r in np.choose(lines.stat.map({s: i for i, s in enumerate(STATS)}).values,
                                        [lines[f"mu_{s}"].values for s in STATS])]
    lines["actual"] = np.choose(lines.stat.map({s: i for i, s in enumerate(STATS)}).values,
                                [lines[s].values for s in STATS])
    lines["p_raw"] = [p_over(m, l, k_for(ks, s, m)) for m, l, s in zip(lines.mu, lines.line, lines.stat)]
    lines["over"] = (lines.actual > lines.line).astype(int)
    return lines


def evaluate(props):
    out = {}
    p = props.p_over
    out["props_tested"] = int(len(props))
    out["logloss_model"] = round(log_loss(props.over, p), 4)
    out["logloss_coinflip"] = round(log_loss(props.over, np.full(len(p), props.over.mean())), 4)
    out["brier"] = round(brier_score_loss(props.over, p), 4)
    out["auc"] = round(roc_auc_score(props.over, p), 4)
    props = props.assign(side=np.where(p >= .5, "over", "under"), p_pick=np.maximum(p, 1 - p))
    props["hit"] = np.where(props.side == "over", props.over, 1 - props.over)
    # baseline: what the app shows you (last-5 average vs line)
    l5 = np.choose(props.stat.map({s: i for i, s in enumerate(STATS)}).values, [props[f"{s}_l5"].values for s in STATS])
    props["base_hit"] = np.where(l5 > props.line, props.over, 1 - props.over)
    out["hit_all_model"] = round(props.hit.mean(), 4)
    out["hit_all_last5_rule"] = round(props.base_hit.mean(), 4)
    out["hit_always_under"] = round(1 - props.over.mean(), 4)
    # calibration
    bins = [.5, .55, .6, .65, .7, 1.01]
    props["bucket"] = pd.cut(props.p_pick, bins, right=False,
                             labels=["50-55%", "55-60%", "60-65%", "65-70%", "70%+"])
    cal = props.groupby("bucket", observed=True).agg(n=("hit", "size"), promised=("p_pick", "mean"), actual=("hit", "mean"))
    out["calibration"] = cal.round(4).reset_index().to_dict("records")
    for name, be in BREAKEVEN.items():
        sel = props[props.p_pick >= be]
        out[f"above_{name}"] = dict(n=int(len(sel)), share=round(len(sel) / len(props), 4), hit=round(sel.hit.mean(), 4))
    # lift, like the datathon's top-10% slide: how the most confident picks do vs all picks
    top10pct = props[props.p_pick >= props.p_pick.quantile(.9)]
    out["top_10pct_confident"] = dict(n=int(len(top10pct)), hit=round(top10pct.hit.mean(), 4),
                                      lift_vs_all=round(top10pct.hit.mean() / props.hit.mean(), 3))
    # daily top 10, one prop per player
    best = props.sort_values("p_pick", ascending=False).drop_duplicates(["date", "player_id"])
    top = best.groupby("date").head(10)
    out["daily_top10_hit"] = round(top.hit.mean(), 4)
    out["daily_top10_n"] = int(len(top))
    # entry simulation (assumed payouts)
    f6 = best.groupby("date").head(6).groupby("date").hit.agg(["sum", "size"])
    f6 = f6[f6["size"] == 6]
    p2 = best.groupby("date").head(2).groupby("date").hit.agg(["sum", "size"])
    p2 = p2[p2["size"] == 2]
    out["sim_6flex_return_per_$1"] = round(f6["sum"].map(lambda h: FLEX6.get(h, 0)).mean(), 3)
    out["sim_2power_return_per_$1"] = round(p2["sum"].map(lambda h: POWER2 if h == 2 else 0).mean(), 3)
    out["sim_days"] = int(len(f6))
    # segments
    seg = {}
    props["b2b_lbl"] = props.b2b.map({1: "back-to-back", 0: "rested"})
    props["home_lbl"] = props.home.map({1: "home", 0: "away"})
    props["star_lbl"] = props.star_out.map({1: "teammate star out", 0: "full lineup"})
    conf = props[props.p_pick >= .542]
    for col in ["stat", "side", "b2b_lbl", "home_lbl", "star_lbl"]:
        seg[col] = conf.groupby(col).agg(n=("hit", "size"), model_hit=("hit", "mean"),
                                         last5_rule_hit=("base_hit", "mean")).round(4).reset_index().to_dict("records")
    out["segments_confident_picks"] = seg
    return out, props


def importance(df, props_test, ks, base_ll):
    """Two views, like the datathon: SHAP share per feature group, and drop-a-group retraining."""
    feats = ALL_FEATURES
    # SHAP on each stat model
    _, _, smods = fit_models(df, feats)
    te = df[df.season.isin(TEST)].sample(3000, random_state=1)
    X = feats + ["pred_min"]
    share = {g: 0.0 for g in list(GROUPS) + ["minutes_model"]}
    for st in STATS:
        sv = np.abs(shap.TreeExplainer(smods[st]).shap_values(te[X])).mean(0)
        tot = sv.sum()
        for g, cols in GROUPS.items():
            share[g] += sv[[X.index(c) for c in cols]].sum() / tot / len(STATS)
        share["minutes_model"] += sv[X.index("pred_min")] / tot / len(STATS)
    shap_share = {k: round(v, 4) for k, v in sorted(share.items(), key=lambda x: -x[1])}
    # ablation: retrain without each group, how much worse do the over/under probabilities get?
    import os
    if os.environ.get("SKIP_ABLATION"):
        return shap_share, {"skipped": "set SKIP_ABLATION to rerun; see earlier report"}
    lines = pd.read_csv(DATA / "lines.csv") if (DATA / "lines.csv").exists() else proxy_lines(df)
    abl = {}
    for g, cols in GROUPS.items():
        f = [c for c in feats if c not in cols]
        d2, _, _ = fit_models(df, f)
        pr = attach_lines(d2[d2.season.isin(TEST)], lines, ks)
        ll = log_loss(pr.over, pr.p_raw.clip(1e-4, 1 - 1e-4))
        abl[g] = round(ll - base_ll, 5)
        print(f"  without {g:8s}: logloss +{abl[g]:.5f}")
    return shap_share, dict(sorted(abl.items(), key=lambda x: -x[1]))


def correlations(df, props):
    """Which props move together in the same game (residual correlations on the test seasons)."""
    te = df[df.season.isin(TEST)].copy()
    for st in STATS:
        te[f"res_{st}"] = te[st] - te[f"mu_{st}"]
    out = {}
    c = lambda a, b: round(float(np.corrcoef(a, b)[0, 1]), 3)
    main = te[te.min_l10 >= 24]
    out["same player: pts & ast"] = c(main.res_pts, main.res_ast)
    out["same player: pts & reb"] = c(main.res_pts, main.res_reb)
    out["same player: reb & ast"] = c(main.res_reb, main.res_ast)
    out["same player: pts & 3PM"] = c(main.res_pts, main.res_fg3m)
    te["rk"] = te.groupby(["game_id", "team"]).min_l10.rank(ascending=False, method="first")
    a = te[te.rk == 1].set_index(["game_id", "team"])
    b = te[te.rk == 2].set_index(["game_id", "team"])
    j = a.join(b, lsuffix="_1", rsuffix="_2", how="inner")
    out["teammates (top 2): pts & pts"] = c(j.res_pts_1, j.res_pts_2)
    out["teammates: star ast & 2nd option pts"] = c(j.res_ast_1, j.res_pts_2)
    bigs = te[te.pos == "B"].sort_values("min_l10", ascending=False).drop_duplicates(["game_id", "team"]).set_index(["game_id", "team"])
    jb = bigs.join(a, lsuffix="_b", rsuffix="_s", how="inner")
    jb = jb[jb.player_id_b != jb.player_id_s]
    out["teammates: top big reb & star reb"] = c(jb.res_reb_b, jb.res_reb_s)
    opp = a.reset_index()[["game_id", "team", "opp", "res_pts"]]
    jo = opp.merge(opp, left_on=["game_id", "opp"], right_on=["game_id", "team"], suffixes=("", "_o"))
    out["opposing stars: pts & pts"] = c(jo.res_pts, jo.res_pts_o)
    return dict(sorted(out.items(), key=lambda x: -abs(x[1])))


EN_FEATS = ["model_edge", "last5_vs_line", "season_vs_line", "min_trend", "b2b", "rest", "star_out",
            "missing_min", "home", "opp_allows", "pace_team", "pace_opp"]


def en_frame(p, ks):
    """Features for the readable model, all measured against the line in standard deviations."""
    k = np.array([k_for(ks, s, m) for s, m in zip(p.stat, p.mu)])
    sd = np.sqrt(p.mu + p.mu ** 2 / k)
    pick = lambda base: np.choose(p.stat.map({s: i for i, s in enumerate(STATS)}).values, [p[f"{s}_{base}"].values for s in STATS])
    opp = np.choose(p.stat.map({s: i for i, s in enumerate(STATS)}).values, [p[f"opp_{s}"].values for s in STATS])
    return pd.DataFrame({"model_edge": (p.mu - p.line) / sd, "last5_vs_line": (pick("l5") - p.line) / sd,
                         "season_vs_line": (pick("szn") - p.line) / sd, "min_trend": p.min_trend, "b2b": p.b2b,
                         "rest": p.rest, "star_out": p.star_out, "missing_min": p.missing_min, "home": p.home,
                         "opp_allows": opp - 1, "pace_team": p.pace_team, "pace_opp": p.pace_opp}).fillna(0)


def elastic_net(pv, pt, ks):
    """Elastic-net logistic regression on over/under, trained on the validation season, tested on the
    test seasons: odds ratios per 1 standard deviation of each factor, which anyone can read."""
    Xv, Xt = en_frame(pv, ks), en_frame(pt, ks)
    sc = StandardScaler().fit(Xv)
    m = LogisticRegression(penalty="elasticnet", solver="saga", l1_ratio=.5, C=.5, max_iter=3000).fit(sc.transform(Xv), pv.over)
    pr = m.predict_proba(sc.transform(Xt))[:, 1]
    odds = {f: round(float(np.exp(c)), 3) for f, c in zip(EN_FEATS, m.coef_[0])}
    return dict(auc_test=round(roc_auc_score(pt.over, pr), 4), logloss_test=round(log_loss(pt.over, pr), 4),
                odds_ratio_per_1sd=dict(sorted(odds.items(), key=lambda x: -abs(np.log(x[1])))))


def export(mmod, smods, ks, iso):
    """Save the exact models that were backtested, so daily.py only has to predict."""
    import gzip
    art = HERE / "artifacts"
    art.mkdir(exist_ok=True)
    for name, m in {"min": mmod, **smods}.items():
        with gzip.open(art / f"{name}.txt.gz", "wt", compresslevel=9) as f:
            f.write(m.booster_.model_to_string())
    json.dump({"features": ALL_FEATURES, "k": {s: {"mu": v[0], "k": v[1]} for s, v in ks.items()},
               "iso": {"x": [round(float(v), 5) for v in iso.X_thresholds_], "y": [round(float(v), 5) for v in iso.y_thresholds_]}},
              open(art / "calibration.json", "w"))


def main():
    RES.mkdir(exist_ok=True)
    df = pd.read_parquet(DATA / "features.parquet")
    df = df[df.season.isin(TRAIN + VAL + TEST)].reset_index(drop=True)
    df["date"] = df.date.astype(str)
    lines = pd.read_csv(DATA / "lines.csv") if (DATA / "lines.csv").exists() else proxy_lines(df)
    lines["game_id"] = lines.game_id.astype(df.game_id.dtype)
    print(f"{len(lines):,} prop lines ({'real' if (DATA / 'lines.csv').exists() else 'proxy'})")
    print("training minutes + stat models ...")
    df, mmod, smods = fit_models(df, ALL_FEATURES)
    val, test = df[df.season.isin(VAL)], df[df.season.isin(TEST)]
    min_mae = float(np.abs(test["min"] - test.pred_min).mean())
    min_mae_base = float(np.abs(test["min"] - test.min_l10).mean())
    ks = fit_spread(val)
    pv = attach_lines(val, lines, ks)
    iso = Smooth().fit(pv.p_raw, pv.over)
    if LIVE:
        export(mmod, smods, ks, iso)
    pt_src = test.copy()
    pt_src.to_parquet(DATA / f"pred_{'live' if LIVE else 'research'}.parquet")
    pt = attach_lines(test, lines, ks)
    pt["p_over"] = iso.predict(pt.p_raw)
    print("evaluating on untouched test seasons ...")
    res, scored = evaluate(pt)
    res["minutes_mae_model"] = round(min_mae, 2)
    res["minutes_mae_last10avg"] = round(min_mae_base, 2)
    res["nb_spread_k"] = {k: {"at_mu": [round(c, 1) for c in v[0]], "k": [round(x, 1) for x in v[1]]} for k, v in ks.items()}
    res["elastic_net"] = elastic_net(pv, pt, ks)
    res["params_used"] = {k: v for k, v in PARAMS.items() if k not in ("verbose", "n_jobs")}
    base_ll = log_loss(pt.over, pt.p_raw.clip(1e-4, 1 - 1e-4))
    print("feature-group importance (SHAP + drop-a-group retraining) ...")
    res["shap_share_by_group"], res["ablation_logloss_increase"] = importance(df, pt, ks, base_ll)
    res["same_game_correlations"] = correlations(df, scored)
    # top 10 on the last test date, in the shape Edge Board reads
    last = scored[scored.date == scored.date.max()].sort_values("p_pick", ascending=False).drop_duplicates("player_id").head(10)
    top10 = [dict(player=r.player, team=r.team, opp=r.opp, stat=r.stat, line=r.line, side=r.side,
                  projection=round(r.mu, 1), hit_pct=round(100 * r.p_pick, 1), result=int(r.hit)) for r in last.itertuples()]
    json.dump(res, open(RES / OUTNAME, "w"), indent=2, default=str)
    json.dump(top10, open(RES / "top10.json", "w"), indent=2)
    print(json.dumps({k: v for k, v in res.items() if k not in ("segments_confident_picks",)}, indent=1, default=str))


if __name__ == "__main__":
    main()
