"""
Feature engineering. Works on real or practice game logs (same columns).

Every feature uses ONLY games before the one being predicted (everything is
shifted by one game), so the backtest never peeks at the future.

Feature groups (used later to measure which "sections" matter, like the datathon):
  form      - recent and season averages, per-minute rates, consistency
  minutes   - recent minutes, minutes trend, games played
  rest      - days of rest, back-to-backs, games in the last 4/6 nights
  matchup   - what this opponent allows to this position, by stat
  pace      - how many points this team's and opponent's games produce
  lineup    - minutes missing from injured/absent teammates, star out
  venue     - home or away
"""
import numpy as np
import pandas as pd

STATS = ["pts", "reb", "ast", "fg3m", "pra"]


def _roll(g, col, w):
    return g[col].transform(lambda s: s.shift(1).rolling(w, min_periods=1).mean())


def build(logs: pd.DataFrame) -> pd.DataFrame:
    df = logs.copy()
    df["date"] = pd.to_datetime(df["date"])
    df["pra"] = df.pts + df.reb + df.ast
    df = df.sort_values(["player_id", "date"]).reset_index(drop=True)
    g = df.groupby(["player_id", "season"], sort=False)

    # ---------- form + minutes ----------
    df["gp"] = g.cumcount()
    for c in STATS + ["min"]:
        df[f"{c}_l5"] = _roll(g, c, 5)
        df[f"{c}_l10"] = _roll(g, c, 10)
        df[f"{c}_szn"] = g[c].transform(lambda s: s.shift(1).expanding().mean())
    for c in STATS:
        df[f"{c}_pm"] = (g[c].transform(lambda s: s.shift(1).rolling(15, min_periods=1).sum())
                         / g["min"].transform(lambda s: s.shift(1).rolling(15, min_periods=1).sum()).replace(0, np.nan))
        df[f"{c}_sd10"] = g[c].transform(lambda s: s.shift(1).rolling(10, min_periods=3).std())
    df["min_trend"] = df.min_l5 - df.min_szn
    # previous season averages help early in a season
    prev = df.groupby(["player_id", "season"])[STATS + ["min"]].mean().reset_index()
    prev["season"] += 1
    df = df.merge(prev.rename(columns={c: f"{c}_prev" for c in STATS + ["min"]}), on=["player_id", "season"], how="left")

    # ---------- rest ----------
    tg = df[["team", "season", "date"]].drop_duplicates().sort_values(["team", "date"])
    tgg = tg.groupby(["team", "season"])
    tg["rest"] = tgg["date"].diff().dt.days.fillna(4).clip(upper=4)
    tg["b2b"] = (tg.rest == 1).astype(int)
    for n in (4, 6):
        tg[f"g_last{n}d"] = tgg["date"].transform(
            lambda s, n=n: s.apply(lambda d: ((s < d) & (s >= d - pd.Timedelta(days=n))).sum()))
    df = df.merge(tg, on=["team", "season", "date"], how="left")

    # ---------- matchup: what each opponent allows, by position and stat ----------
    allowed = df.groupby(["opp", "season", "date", "pos"])[STATS].sum(min_count=1).reset_index().sort_values("date")
    ag = allowed.groupby(["opp", "season", "pos"])
    league = allowed.groupby(["season", "pos"])[STATS].transform(lambda s: s.shift(1).expanding().mean())
    for c in STATS:
        opp_avg = ag[c].transform(lambda s: s.shift(1).rolling(25, min_periods=3).mean())
        allowed[f"opp_{c}"] = opp_avg / league[c].replace(0, np.nan)
    df = df.merge(allowed[["opp", "season", "date", "pos"] + [f"opp_{c}" for c in STATS]],
                  on=["opp", "season", "date", "pos"], how="left")

    # ---------- pace proxy: total points in a team's games ----------
    # join on the actual opponent (min_count=1 keeps not-yet-played games as missing, not zero)
    tp = df.groupby(["team", "opp", "season", "date"]).pts.sum(min_count=1).reset_index(name="team_pts")
    tp = tp.merge(tp.rename(columns={"team": "opp", "opp": "team", "team_pts": "opp_pts"}), on=["team", "opp", "season", "date"])
    tp = tp.drop_duplicates(["team", "season", "date"])
    tp["game_total"] = tp.team_pts + tp.opp_pts
    tp = tp.sort_values("date")
    tp["pace_team"] = tp.groupby(["team", "season"]).game_total.transform(lambda s: s.shift(1).rolling(15, min_periods=3).mean())
    pace = tp[["team", "season", "date", "pace_team"]]
    df = df.merge(pace, on=["team", "season", "date"], how="left")
    df = df.merge(pace.rename(columns={"team": "opp", "pace_team": "pace_opp"}), on=["opp", "season", "date"], how="left")

    # ---------- lineup: who is missing tonight ----------
    rows = []
    for (team, season), t in df.groupby(["team", "season"]):
        piv = t.pivot_table(index="date", columns="player_id", values="min", aggfunc="first").sort_index()
        exp_min = piv.shift(1).rolling(10, min_periods=1).mean()      # usual minutes before tonight
        seen = piv.shift(1).rolling(5, min_periods=1).count() > 0       # played in last 5 team games
        absent = piv.isna() & seen & (exp_min >= 15)
        miss = (exp_min.where(absent)).sum(axis=1)
        star = (exp_min.where(absent)).max(axis=1).fillna(0) >= 30
        rows.append(pd.DataFrame({"team": team, "season": season, "date": piv.index,
                                  "missing_min": miss.values, "star_out": star.astype(int).values}))
    df = df.merge(pd.concat(rows), on=["team", "season", "date"], how="left")
    df["exp_share_boost"] = df.missing_min * (df.min_l10 / 240)

    return df


GROUPS = {
    "form": [f"{c}_{w}" for c in STATS for w in ("l5", "l10", "szn", "pm", "sd10", "prev")],
    "minutes": ["min_l5", "min_l10", "min_szn", "min_prev", "min_trend", "gp"],
    "rest": ["rest", "b2b", "g_last4d", "g_last6d"],
    "matchup": [f"opp_{c}" for c in STATS],
    "pace": ["pace_team", "pace_opp"],
    "lineup": ["missing_min", "star_out", "exp_share_boost"],
    "venue": ["home"],
}
ALL_FEATURES = [f for v in GROUPS.values() for f in v]
