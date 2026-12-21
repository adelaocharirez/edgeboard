"""
Run this ON YOUR LAPTOP (my workspace can't reach NBA.com).

Pulls every regular-season player game log for the last 10 seasons from NBA.com
(free, no API key) and saves it in the exact columns the model expects.

    pip install nba_api pandas pyarrow
    python pull_nba_data.py            # takes a few minutes, writes data/game_logs.csv

Then follow the 'Run it' steps in README.md (build features, then python train.py).
"""
import time
import pandas as pd
from pathlib import Path
from nba_api.stats.endpoints import leaguegamelog

FIRST, LAST = 2016, 2026          # season start years: 2016-17 ... 2026-27 (current)
OUT = Path(__file__).parent / "data"
# NBA.com quietly ignores requests that don't look like a browser on nba.com
HEADERS = {
    "Host": "stats.nba.com",
    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Accept": "application/json, text/plain, */*",
    "Accept-Language": "en-US,en;q=0.9",
    "Accept-Encoding": "gzip, deflate, br",
    "Connection": "keep-alive",
    "Referer": "https://www.nba.com/",
    "Origin": "https://www.nba.com",
    "x-nba-stats-origin": "stats",
    "x-nba-stats-token": "true",
    "Pragma": "no-cache",
    "Cache-Control": "no-cache",
}


def to_minutes(v):
    if pd.isna(v):
        return 0.0
    if isinstance(v, str) and ":" in v:
        m, s = v.split(":")
        return int(m) + int(s) / 60
    return float(v)


def infer_pos(df):
    """Game logs don't include position, so infer it from how a player produces:
    big = rebounds-heavy, guard = assists-heavy, wing = everything else."""
    per = df.groupby("player_id")[["reb", "ast", "min"]].sum()
    reb_pm, ast_pm = per.reb / per["min"].clip(1), per.ast / per["min"].clip(1)
    pos = pd.Series("W", index=per.index)
    pos[reb_pm >= .25] = "B"
    pos[(ast_pm >= .14) & (reb_pm < .25)] = "G"
    return df.player_id.map(pos)


def main():
    OUT.mkdir(exist_ok=True)
    frames = []
    for yr in range(FIRST, LAST + 1):
        season = f"{yr}-{str(yr + 1)[-2:]}"
        for attempt in range(3):
            try:
                d = leaguegamelog.LeagueGameLog(season=season, player_or_team_abbreviation="P",
                                                season_type_all_star="Regular Season",
                                                headers=HEADERS, timeout=100).get_data_frames()[0]
                break
            except Exception as e:                       # NBA.com is flaky, retry politely
                print(f"  {season} attempt {attempt + 1} failed: {e}")
                time.sleep(5 * (attempt + 1))
        else:
            if not frames:
                raise SystemExit("NBA.com isn't answering from this network. Try a phone hotspot or turn off any VPN, then run again.")
            continue
        d = pd.DataFrame({
            "season": yr,
            "game_id": d.GAME_ID,
            "date": pd.to_datetime(d.GAME_DATE).dt.date.astype(str),
            "player_id": d.PLAYER_ID,
            "player": d.PLAYER_NAME,
            "team": d.TEAM_ABBREVIATION,
            "opp": d.MATCHUP.str.split().str[-1],
            "home": d.MATCHUP.str.contains("vs.").astype(int),
            "min": d.MIN.map(to_minutes).round(1),
            "pts": d.PTS, "reb": d.REB, "ast": d.AST, "fg3m": d.FG3M,
        })
        d = d[d["min"] > 0]
        frames.append(d)
        print(f"{season}: {len(d):,} player-games")
        time.sleep(1.5)
    logs = pd.concat(frames, ignore_index=True)
    logs["pos"] = infer_pos(logs)
    logs.to_csv(OUT / "game_logs.csv", index=False)
    print("saved", OUT / "game_logs.csv", f"({len(logs):,} rows). Send this file to Claude, or follow README.md to train.")


if __name__ == "__main__":
    main()
