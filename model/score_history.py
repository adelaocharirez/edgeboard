"""
Scores your real PrizePicks history with the model.

For every pick in history/picks.csv it finds the exact game in the ESPN data (same player,
same opponent, same final stat), asks the model what it would have given BEFORE that game,
and compares that to what actually happened. Writes history/scored_picks.csv and
history/history_report.json.

    python score_history.py
"""
import json
import unicodedata
import numpy as np
import pandas as pd
from pathlib import Path
from sklearn.isotonic import IsotonicRegression
from features import ALL_FEATURES
from train import fit_models, fit_spread, k_for, attach_lines, proxy_lines, p_over, TRAIN, VAL

HERE = Path(__file__).parent
H = HERE / "history"
TEAM = {"GSW": "GS", "NOP": "NO", "NYK": "NY", "SAS": "SA", "UTA": "UTAH", "WAS": "WSH"}
STAT = {"Points": ["pts"], "Rebounds": ["reb"], "Assists": ["ast"], "3PTM": ["fg3m"], "PRA": ["pts", "reb", "ast"],
        "Pts+Rebs": ["pts", "reb"], "Pts+Asts": ["pts", "ast"], "Rebs+Asts": ["reb", "ast"]}


def norm(s):
    return unicodedata.normalize("NFKD", str(s)).encode("ascii", "ignore").decode().lower().replace(".", "").strip()


def main():
    df = pd.read_parquet(HERE / "data" / "features.parquet")
    df["date"] = df.date.astype(str)
    print("fitting models (trained on", TRAIN, ") ...")
    df, _, _ = fit_models(df, ALL_FEATURES)
    val = df[df.season.isin(VAL)]
    ks = fit_spread(val)
    pv = attach_lines(val, proxy_lines(df[df.season.isin(VAL)]), ks)
    iso = IsotonicRegression(out_of_bounds="clip", y_min=.02, y_max=.98).fit(pv.p_raw, pv.over)

    cur = df[df.season == df.season.max()].copy()
    cur["nm"] = cur.player.map(norm)
    picks = pd.read_csv(H / "picks.csv")
    rows = []
    for r in picks.itertuples():
        out = r._asdict()
        cols = STAT.get(r.stat)
        if r.tier == "team" or cols is None or r.outcome not in ("hit", "miss"):
            out["scored"] = "no (stat not modeled)" if cols is None and r.tier != "team" else "no"
            rows.append(out)
            continue
        teams = [TEAM.get(t, t) for t in r.game.split("-")]
        c = cur[(cur.nm == norm(r.player)) & cur.opp.isin(teams)]
        if c.empty:
            last = norm(r.player).split()[-1]
            c = cur[cur.nm.str.endswith(last) & cur.opp.isin(teams)]
        c = c[c[cols].sum(axis=1) == float(r.actual)]
        if len(c) != 1:
            out["scored"] = f"no (game not found: {len(c)} matches)"
            rows.append(out)
            continue
        g = c.iloc[0]
        mu = sum(g[f"mu_{x}"] for x in cols) if len(cols) > 1 and r.stat != "PRA" else g[f"mu_{'pra' if r.stat == 'PRA' else cols[0]}"]
        k = k_for(ks, "pra" if len(cols) > 1 else cols[0], mu)
        po = float(iso.predict([p_over(mu, float(r.line), k)])[0])
        out.update(scored="yes", date=g.date, projection=round(float(mu), 1),
                   model_p_over=round(po, 3), model_p_your_side=round(po if r.side == "over" else 1 - po, 3))
        rows.append(out)
    s = pd.DataFrame(rows).drop(columns=["Index"])
    s.to_csv(H / "scored_picks.csv", index=False)

    sc = s[s.scored == "yes"].copy()
    sc["hit"] = (sc.outcome == "hit").astype(int)
    sc["model_agrees"] = sc.model_p_your_side >= .5
    real = sc[sc.tier != "promo"]
    rep = {
        "excluding_promo_lines": dict(agreed=dict(n=int(real.model_agrees.sum()), hit=round(real[real.model_agrees].hit.mean(), 3)),
                                      disagreed=dict(n=int((~real.model_agrees).sum()), hit=round(real[~real.model_agrees].hit.mean(), 3))),
        "picks_total": int(len(s)), "picks_scored": int(len(sc)),
        "not_scored_reasons": s[s.scored != "yes"].scored.value_counts().to_dict(),
        "your_hit_rate_on_scored": round(sc.hit.mean(), 3),
        "model_agreed": dict(n=int(sc.model_agrees.sum()), hit=round(sc[sc.model_agrees].hit.mean(), 3)),
        "model_disagreed": dict(n=int((~sc.model_agrees).sum()), hit=round(sc[~sc.model_agrees].hit.mean(), 3)),
        "model_avg_p_your_side": round(sc.model_p_your_side.mean(), 3),
        "brier_model": round(float(((sc.model_p_your_side - sc.hit) ** 2).mean()), 4),
        "by_confidence": sc.assign(b=pd.cut(sc.model_p_your_side, [0, .4, .5, .6, .7, 1.01], right=False))
                           .groupby("b", observed=True).agg(n=("hit", "size"), model=("model_p_your_side", "mean"), actual=("hit", "mean"))
                           .round(3).reset_index().astype({"b": str}).to_dict("records"),
        "by_tier": sc.groupby("tier").agg(n=("hit", "size"), you_hit=("hit", "mean"), model_p=("model_p_your_side", "mean")).round(3).reset_index().to_dict("records"),
    }
    json.dump(rep, open(H / "history_report.json", "w"), indent=2)
    print(json.dumps(rep, indent=1))
    print(sc.sort_values("model_p_your_side")[["player", "stat", "line", "side", "tier", "projection", "model_p_your_side", "outcome"]].to_string())


if __name__ == "__main__":
    main()
