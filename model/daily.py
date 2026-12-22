"""
Builds board.json, the file the Edge Board site reads.

  1. Finds the next NBA slate and the injury report (ESPN, no key).
  2. Builds tonight's features for every player expected to play and runs the saved models.
  3. If the ODDS_API_KEY secret exists, adds real lines from The Odds API.
     Without it the site still works: lines are stand-ins the viewer replaces by hand.

    python daily.py            # models must exist in artifacts/ (written by train.py)

The Odds API free plan is 500 credits a month and one game costs one credit per market, so the
script spends an even share of what is left each day and says on the board which games it covered.
"""
import calendar
import gzip
import json
import os
import statistics
import unicodedata
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import lightgbm as lgb
import numpy as np
import pandas as pd
import requests

import features as F
from pull_espn import BASE, CACHE, get

HERE = Path(__file__).parent
ART = HERE / "artifacts"
SITE = HERE.parent
ET = ZoneInfo("America/New_York")
STATS = F.STATS
MARKETS = {"player_points": "pts", "player_rebounds": "reb", "player_assists": "ast",
           "player_threes": "fg3m", "player_points_rebounds_assists": "pra"}
ODDS = "https://api.the-odds-api.com/v4/sports/basketball_nba"
# Up to 10 named books cost the same as one region. PrizePicks is asked for first; if the provider
# rejects a name, the call falls back to the plain US sportsbook region.
BOOKS = "prizepicks,draftkings,fanduel,betmgm,williamhill_us,betrivers,bovada"
RUNS_PER_DAY = 1          # only the afternoon run spends odds credits


def norm(s):
    s = unicodedata.normalize("NFKD", str(s)).encode("ascii", "ignore").decode().lower()
    s = s.replace(".", "").replace("'", "").replace("-", " ")
    parts = [p for p in s.split() if p not in ("jr", "sr", "ii", "iii", "iv")]
    return " ".join(parts)


# ---------- ESPN ----------
def slate_games(day):
    sb = get(f"{BASE}/scoreboard?dates={day:%Y%m%d}", tries=3) or {}
    out = []
    for e in sb.get("events", []):
        c = e["competitions"][0]
        if e.get("season", {}).get("type") not in (2, 3, 5):
            continue
        t = {x["homeAway"]: x["team"] for x in c["competitors"]}
        out.append(dict(id=str(e["id"]), tip=e["date"], state=c["status"]["type"].get("state"),
                        home=t["home"]["abbreviation"], away=t["away"]["abbreviation"],
                        home_name=t["home"].get("displayName", ""), away_name=t["away"].get("displayName", "")))
    return out


def find_slate():
    """The first day, starting today, that still has a game that hasn't tipped off."""
    today = datetime.now(ET).date()
    skipped = []
    for i in range(10):
        d = today + timedelta(days=i)
        g = slate_games(d)
        if any(x["state"] == "pre" for x in g):
            return d, [x for x in g if x["state"] == "pre"], skipped
        skipped += [(d, x) for x in g]
    raise SystemExit("no upcoming NBA games in the next 10 days")


def injuries():
    """{normalized name: (status, short note)}; a player listed Out is left off the board."""
    out = {}
    for team in (get(f"{BASE}/injuries", tries=3) or {}).get("injuries", []):
        for i in team.get("injuries", []):
            nm = (i.get("athlete") or {}).get("displayName")
            if nm:
                out[norm(nm)] = (i.get("status", ""), (i.get("details") or {}).get("type") or "")
    return out


# ---------- features for games that haven't been played ----------
def upcoming_rows(logs, games, inj, day):
    cur = logs[logs.season == logs.season.max()]
    last = cur.sort_values("date").groupby("player_id").tail(1)
    fresh = pd.Timestamp(day) - pd.Timedelta(days=21)
    last = last[pd.to_datetime(last.date) >= fresh]
    rows, out, status = [], {}, {}
    for g in games:
        for team, opp, home in ((g["home"], g["away"], 1), (g["away"], g["home"], 0)):
            for p in last[last.team == team].itertuples():
                st, note = inj.get(norm(p.player), ("", ""))
                if st.lower() in ("out", "suspension", "injured reserve"):
                    out.setdefault(g["id"], []).append(dict(t=team, n=p.player, note=note))
                    continue
                if st:
                    status[p.player_id] = st
                # min=0 only marks him as available; every feature uses earlier games
                rows.append(dict(season=p.season, game_id=g["id"], date=str(day), player_id=p.player_id,
                                 player=p.player, pos=p.pos, team=team, opp=opp, home=home, min=0.0,
                                 pts=np.nan, reb=np.nan, ast=np.nan, fg3m=np.nan))
    return pd.DataFrame(rows), out, status


def fix_rest(up, logs, skipped, day):
    """Rest from the schedule, counting games played since the last data pull."""
    cur = logs[logs.season == logs.season.max()]
    dates = {t: set(pd.to_datetime(d.date.unique())) for t, d in cur.groupby("team")}
    for d, g in skipped:
        for t in (g["home"], g["away"]):
            dates.setdefault(t, set()).add(pd.Timestamp(d))
    D = pd.Timestamp(day)
    for t in up.team.unique():
        ds = [x for x in dates.get(t, ()) if x < D]
        m = up.team == t
        rest = min((D - max(ds)).days, 4) if ds else 4
        up.loc[m, "rest"] = rest
        up.loc[m, "b2b"] = int(rest == 1)
        for n in (4, 6):
            up.loc[m, f"g_last{n}d"] = sum(x >= D - pd.Timedelta(days=n) for x in ds)
    return up


def predict(up):
    meta = json.load(open(ART / "calibration.json"))
    load = lambda n: lgb.Booster(model_str=gzip.open(ART / f"{n}.txt.gz", "rt").read())
    X = meta["features"]
    up["pred_min"] = load("min").predict(up[X])
    for s in STATS:
        up[f"mu_{s}"] = load(s).predict(up[X + ["pred_min"]])
    return up, meta


# ---------- real lines ----------
def odds_lines(games, day):
    key = os.environ.get("ODDS_API_KEY", "").strip()
    if not key or os.environ.get("SKIP_ODDS") == "1":
        return [], ("no key" if not key else "skipped"), []
    try:
        r = requests.get(f"{ODDS}/events", params={"apiKey": key}, timeout=30)
    except requests.RequestException as e:
        return [], f"error {type(e).__name__}", []
    if not r.ok:
        return [], f"error {r.status_code}", []
    left = int(float(r.headers.get("x-requests-remaining", 0) or 0))
    today = datetime.now(timezone.utc)
    days_left = calendar.monthrange(today.year, today.month)[1] - today.day + 1
    n_games = max(1, left // (days_left * RUNS_PER_DAY * len(MARKETS))) if left >= len(MARKETS) else 0
    # nicknames are unique; cities are not written the same way everywhere (LA / Los Angeles Clippers)
    nick = lambda n: norm(n).split()[-1] if norm(n) else ""
    names = {(nick(g["home_name"]), nick(g["away_name"])): g["id"] for g in games}
    print(f"odds: {left} credits left, budget {n_games} games, {len(r.json())} events listed")
    lines, covered = [], []
    for ev in r.json():
        gid = names.get((nick(ev["home_team"]), nick(ev["away_team"])))
        if gid is None or datetime.fromisoformat(ev["commence_time"].replace("Z", "+00:00")).astimezone(ET).date() != day:
            continue
        if len(covered) >= n_games:
            break
        q = None
        for where in ({"bookmakers": BOOKS}, {"regions": "us"}):
            try:
                q = requests.get(f"{ODDS}/events/{ev['id']}/odds", timeout=30, params={
                    "apiKey": key, "markets": ",".join(MARKETS), "oddsFormat": "decimal", **where})
            except requests.RequestException:
                break
            if q.ok:
                break
            try:                       # the error code only; never the URL, which holds the key
                why = q.json().get("error_code", "")
            except ValueError:
                why = ""
            print(f"odds: {'/'.join(where)} request refused, HTTP {q.status_code} {why}")
        if q is None or not q.ok:
            continue
        covered.append(gid)
        print(f"odds: {ev['away_team']} at {ev['home_team']}: " + (", ".join(b["title"] for b in q.json().get("bookmakers", [])) or "no books yet"))
        seen = {}
        for b in q.json().get("bookmakers", []):
            for m in b["markets"]:
                st = MARKETS.get(m["key"])
                for o in m["outcomes"] if st else []:
                    if o.get("point") is None or not o.get("description"):
                        continue
                    seen.setdefault((norm(o["description"]), st), {}).setdefault((b["title"], o["point"]), {})[o["name"].lower()] = o["price"]
        for (nm, st), books in seen.items():
            pp = [pt for b, pt in books if b == "PrizePicks"]
            line = pp[0] if pp else statistics.multimode(pt for _, pt in books)[0]
            fair = [(1 / v["over"]) / (1 / v["over"] + 1 / v["under"]) for (_, pt), v in books.items()
                    if pt == line and v.get("over") and v.get("under")]
            lines.append(dict(g=gid, nm=nm, s=st, line=line, src="PrizePicks" if pp else "sportsbooks", books=len({b for b, _ in books}),
                              mkt=round(statistics.mean(fair), 3) if fair else None))
    return lines, "ok", covered


# ---------- output ----------
def main():
    day, games, skipped = find_slate()
    print(f"slate {day}: {len(games)} games")
    files = sorted(CACHE.glob("*.csv"))[-2:]                # last season is needed for *_prev features
    logs = pd.concat([pd.read_csv(p) for p in files], ignore_index=True)
    logs["game_id"] = logs.game_id.astype(str)
    logs = logs[pd.to_datetime(logs.date) < pd.Timestamp(day)]
    inj = injuries()
    new, out, status = upcoming_rows(logs, games, inj, day)
    df = F.build(pd.concat([logs, new], ignore_index=True))
    up = df[df.date == pd.Timestamp(day)].copy()
    up = fix_rest(up, logs, skipped, day)
    up, meta = predict(up)
    up = up[(up.pred_min >= 14) & (up.gp >= 5)]
    lines, odds_status, covered = odds_lines(games, day)
    by_nm = {norm(p.player): int(p.player_id) for p in up.itertuples()}
    real = [dict(id=by_nm[l["nm"]], s=l["s"], line=l["line"], src=l["src"], books=l["books"], mkt=l["mkt"]) for l in lines if l["nm"] in by_nm]

    cur = logs[logs.season == logs.season.max()].sort_values("date")
    hist = {pid: d.tail(10) for pid, d in cur.groupby("player_id")}
    players = []
    for p in up.sort_values("mu_pra", ascending=False).itertuples():
        d = p._asdict()
        r = lambda v, n=1: None if v is None or pd.isna(v) else round(float(v), n)
        players.append(dict(
            id=int(p.player_id), n=p.player, t=p.team, o=p.opp, h=int(p.home), pos=p.pos, g=str(p.game_id),
            q=status.get(p.player_id, ""), min=r(p.pred_min), min10=r(p.min_l10), rest=int(p.rest), b2b=int(p.b2b),
            miss=r(p.missing_min, 0), star=int(p.star_out),
            mu={s: r(d[f"mu_{s}"], 2) for s in STATS}, szn={s: r(d[f"{s}_szn"]) for s in STATS},
            a10={s: r(d[f"{s}_l10"]) for s in STATS}, opp={s: r(d[f"opp_{s}"], 3) for s in STATS},
            log=[[x.date[5:], x.opp, int(x.home), int(x.min), int(x.pts), int(x.reb), int(x.ast), int(x.fg3m)]
                 for x in hist[p.player_id].itertuples()]))
    board = dict(built=datetime.now(timezone.utc).isoformat(timespec="seconds"), slate=str(day),
                 data_through=str(logs.date.max()), pending=sum(1 for _ in skipped),
                 games=[dict(id=g["id"], home=g["home"], away=g["away"], tip=g["tip"], out=out.get(g["id"], []))
                        for g in sorted(games, key=lambda x: x["tip"])],
                 players=players, lines=real, odds=dict(status=odds_status, games=covered),
                 injuries=len(inj), k=meta["k"], iso=meta["iso"])
    assert players, "no players on the board"
    json.dump(board, open(SITE / "board.json", "w"), separators=(",", ":"), allow_nan=False)
    print(f"board.json: {len(players)} players, {len(real)} real lines ({odds_status}), {len(inj)} injury listings")


if __name__ == "__main__":
    main()
