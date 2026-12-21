"""
Practice data generator.

Builds a fake NBA league (players, schedule, injuries, minutes, box scores and
prop lines) in EXACTLY the same columns that pull_nba_data.py produces from the
real NBA stats site. That lets the whole pipeline be built and tested before the
real data arrives: swap the CSV, rerun, done.

The fake league has realistic structure baked in (back-to-backs cut minutes,
injured teammates raise usage, opponents differ by stat, pace matters), and the
fake "book" prices most of that in but not all of it. So the model CAN find an
edge here. On real data, how much edge exists is exactly what the backtest will
tell us. Nothing here proves an edge on real lines.

Output: data/game_logs.csv, data/lines.csv
"""
import numpy as np
import pandas as pd
from pathlib import Path

RNG = np.random.default_rng(7)
SEASONS = list(range(2018, 2026))          # 8 seasons, labelled by start year
N_TEAMS, ROSTER, GAMES = 30, 13, 82
STATS = ["pts", "reb", "ast", "fg3m"]
OUT = Path(__file__).parent / "data"


def make_players():
    rows, pid = [], 0
    for t in range(N_TEAMS):
        for slot in range(ROSTER):
            # slot 0-1 stars, 2-4 starters, 5-8 rotation, 9-12 bench
            base_min = [35, 34, 31, 30, 29, 24, 22, 20, 17, 12, 9, 7, 5][slot]
            pos = RNG.choice(["G", "W", "B"], p=[.38, .34, .28])
            usage = RNG.lognormal(0, .18) * (1.35 if slot < 2 else 1.0)
            rate = {  # per-minute rates by position
                "pts": .50 * usage,
                "reb": {"G": .12, "W": .17, "B": .29}[pos] * RNG.lognormal(0, .2),
                "ast": {"G": .17, "W": .09, "B": .07}[pos] * RNG.lognormal(0, .25) * (1.2 if slot < 2 else 1),
                "fg3m": {"G": .072, "W": .062, "B": .02}[pos] * RNG.lognormal(0, .35),
            }
            rows.append(dict(player_id=pid, team_idx=t, slot=slot, pos=pos,
                             base_min=base_min, age=int(RNG.integers(20, 34)), **{f"r_{k}": v for k, v in rate.items()}))
            pid += 1
    return pd.DataFrame(rows)


def schedule(season):
    """82 games per team with realistic gaps (about 1 in 5 games is a back-to-back)."""
    start = pd.Timestamp(f"{season}-10-22")
    games, gid = [], 0
    days = pd.date_range(start, periods=200)
    team_last = {t: None for t in range(N_TEAMS)}
    played = {t: 0 for t in range(N_TEAMS)}
    for d in days:
        avail = [t for t in range(N_TEAMS) if played[t] < GAMES and RNG.random() < .62
                 and not (team_last[t] == d - pd.Timedelta(days=1) and RNG.random() < .7)]
        RNG.shuffle(avail)
        for a, b in zip(avail[::2], avail[1::2]):
            games.append(dict(season=season, game_id=f"{season}{gid:05d}", date=d, home=a, away=b))
            played[a] += 1; played[b] += 1; gid += 1
            team_last[a] = team_last[b] = d
    return pd.DataFrame(games)


def simulate():
    OUT.mkdir(exist_ok=True)
    players = make_players()
    team_names = [f"T{t:02d}" for t in range(N_TEAMS)]
    logs, lines = [], []
    for season in SEASONS:
        # each season: team defense by stat, pace, and players age
        d_def = {s: RNG.normal(1, .07, N_TEAMS) for s in STATS}
        pace = RNG.normal(1, .035, N_TEAMS)
        players["age"] += 1
        age_mult = np.where(players.age < 27, 1 + .015 * (27 - players.age) * -1 + .04, 1 - .02 * (players.age - 29).clip(0))
        sched = schedule(season)
        last_game = {}
        recent = {}                       # player_id -> list of recent stat dicts (for book lines)
        injured = {}                      # player_id -> games remaining out
        for g in sched.itertuples():
            for side, team, opp in (("home", g.home, g.away), ("away", g.away, g.home)):
                rest = (g.date - last_game[team]).days if team in last_game else 3
                b2b = rest == 1
                roster = players[players.team_idx == team]
                out = []
                for p in roster.itertuples():
                    if injured.get(p.player_id, 0) > 0:
                        injured[p.player_id] -= 1; out.append(p)
                    elif RNG.random() < .025:
                        injured[p.player_id] = int(RNG.geometric(.25)); out.append(p)
                out_ids = {p.player_id for p in out}
                star_out = any(p.slot < 2 for p in out)
                big_out = any(p.slot < 5 and p.pos == "B" for p in out)
                missing_min = sum(p.base_min for p in out if p.slot < 9)
                blowout = abs(RNG.normal(0, 11)) > 18
                for p in roster.itertuples():
                    if p.player_id in out_ids:
                        continue
                    m = p.base_min * age_mult[p.player_id]
                    m += missing_min * (.13 if p.slot < 9 else .05)
                    m *= .94 if b2b else 1.0
                    m *= .85 if (blowout and p.slot < 5) else (1.25 if blowout else 1)
                    m = float(np.clip(RNG.normal(m, 3.2), 0, 46))
                    if m < 1:
                        continue
                    row = dict(season=season, game_id=g.game_id, date=g.date.date().isoformat(),
                               player_id=p.player_id, player=f"Player {p.player_id:03d}", pos=p.pos,
                               team=team_names[team], opp=team_names[opp], home=int(side == "home"),
                               min=round(m, 1))
                    truth = {}
                    for s in STATS:
                        mu = m * getattr(p, f"r_{s}") * d_def[s][opp] * pace[team] ** .5 * pace[opp] ** .5
                        mu *= 1.02 if side == "home" else 1
                        if s in ("pts", "ast") and star_out and p.slot >= 2:
                            mu *= 1.10
                        if s == "reb" and big_out and p.slot < 9:
                            mu *= 1.12
                        if b2b:
                            mu *= .97
                        k = {"pts": 8, "reb": 6, "ast": 5, "fg3m": 3}[s]        # dispersion
                        val = RNG.negative_binomial(k, k / (k + max(mu, .05)))
                        row[s] = int(val); truth[s] = mu
                    logs.append(row)

                    # the fake book: sees recent form + most of the true situation, not all
                    hist = recent.setdefault(p.player_id, [])
                    if len(hist) >= 5 and p.slot < 9:
                        for s in STATS + ["pra"]:
                            avg10 = np.mean([h[s] for h in hist[-10:]])
                            avg_all = np.mean([h[s] for h in hist[-40:]])
                            true_mu = (sum(truth[x] for x in ("pts", "reb", "ast")) if s == "pra" else truth[s])
                            book = .45 * true_mu + .35 * avg10 + .20 * avg_all + RNG.normal(0, .06 * max(true_mu, 1))
                            line = np.floor(book) + .5
                            if line < 1:
                                continue
                            lines.append(dict(game_id=g.game_id, player_id=p.player_id, stat=s, line=line))
                    hist.append({**{s: row[s] for s in STATS}, "pra": row["pts"] + row["reb"] + row["ast"]})
                last_game[team] = g.date
        print(f"season {season}: {len(logs):,} player-games so far")
    pd.DataFrame(logs).to_csv(OUT / "game_logs.csv", index=False)
    pd.DataFrame(lines).to_csv(OUT / "lines.csv", index=False)
    print("wrote", OUT / "game_logs.csv", "and", OUT / "lines.csv")


if __name__ == "__main__":
    simulate()
