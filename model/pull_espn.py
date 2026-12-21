"""
Pulls real NBA player box scores from ESPN's public scores feed (no key needed).
NBA.com blocks cloud servers; ESPN doesn't, so this runs in GitHub Actions.

Writes one file per season to data/espn/<start_year>.csv (cached: finished seasons are
pulled once, the current season is topped up each run), plus data/game_logs.csv with
everything combined in the columns the model expects.

    python pull_espn.py              # all seasons 2016-17 to now
    python pull_espn.py --current    # only top up the current season (daily run)
"""
import sys
import time
import requests
import pandas as pd
from datetime import date, datetime
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor

BASE = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba"
OUT = Path(__file__).parent / "data"
CACHE = OUT / "espn"
FIRST = 2016
S = requests.Session()
S.headers["User-Agent"] = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0 Safari/537.36"


def get(url, tries=4):
    for i in range(tries):
        try:
            r = S.get(url, timeout=30)
            if r.ok:
                return r.json()
        except requests.RequestException:
            pass
        time.sleep(2 * (i + 1))
    return None


def current_start_year():
    t = date.today()
    return t.year if t.month >= 9 else t.year - 1


def day_events(d):
    """Finished regular-season games on one date (ESPN accepts single dates, not ranges)."""
    sb = get(f"{BASE}/scoreboard?dates={d:%Y%m%d}", tries=2)
    if sb is None:
        return None
    out = {}
    for e in sb.get("events", []):
        comp = e["competitions"][0]
        if e.get("season", {}).get("type") != 2 or not comp["status"]["type"].get("completed"):
            continue
        day = pd.Timestamp(e["date"]).tz_convert("America/New_York").date().isoformat()
        teams = {c["homeAway"]: c["team"]["abbreviation"] for c in comp["competitors"]}
        out[e["id"]] = (day, teams.get("home"), teams.get("away"))
    return out


def season_events(y):
    """Finished regular-season games of the season starting in year y (Oct .. Aug covers the 2020 bubble)."""
    days = [d.date() for d in pd.date_range(f"{y}-10-01", f"{y + 1}-08-31") if d.date() < date.today()]
    with ThreadPoolExecutor(12) as ex:
        res = list(ex.map(day_events, days))
    failed = sum(r is None for r in res)
    if failed > len(days) * .2:
        raise RuntimeError(f"ESPN scoreboard failed on {failed} of {len(days)} days")
    events = {}
    for r in res:
        events.update(r or {})
    return events


def pos_group(p):
    p = (p or "").upper()
    if "C" in p:
        return "B"
    if p.startswith("G") or p in ("PG", "SG"):
        return "G"
    return "W"


def to_int(v):
    try:
        return int(str(v).split("-")[0])
    except ValueError:
        return 0


def box(args):
    try:
        return _box(args)
    except Exception as e:                      # one odd game never kills the run
        print(f"  skipped game {args[0]}: {type(e).__name__} {e}")
        return []


def _box(args):
    gid, (day, home, away), y = args
    s = get(f"{BASE}/summary?event={gid}")
    rows = []
    for team in (s or {}).get("boxscore", {}).get("players", []):
        abbr = team["team"]["abbreviation"]
        opp = away if abbr == home else home
        st = team["statistics"][0]
        lab = st.get("labels", [])
        if "MIN" not in lab:
            continue
        ix = {l: i for i, l in enumerate(lab)}
        if not all(k in ix for k in ("PTS", "REB", "AST", "3PT")):
            continue
        for a in st.get("athletes", []):
            v = a.get("stats") or []
            if not a.get("athlete", {}).get("id"):
                continue
            if a.get("didNotPlay") or len(v) < len(lab):
                continue
            mins = to_int(v[ix["MIN"]])
            if mins <= 0:
                continue
            rows.append(dict(season=y, game_id=gid, date=day, player_id=int(a["athlete"]["id"]),
                             player=a["athlete"]["displayName"], pos=pos_group((a["athlete"].get("position") or {}).get("abbreviation")),
                             team=abbr, opp=opp, home=int(abbr == home), min=mins,
                             pts=to_int(v[ix["PTS"]]), reb=to_int(v[ix["REB"]]), ast=to_int(v[ix["AST"]]),
                             fg3m=to_int(v[ix["3PT"]])))
    return rows


def pull_season(y):
    path = CACHE / f"{y}.csv"
    have = pd.read_csv(path) if path.exists() else pd.DataFrame()
    done = set(have.game_id.astype(str)) if len(have) else set()
    ev = {g: v for g, v in season_events(y).items() if g not in done}
    if not ev:
        print(f"{y}-{str(y + 1)[-2:]}: up to date ({len(done)} games)")
        return
    t = time.time()
    with ThreadPoolExecutor(12) as ex:
        rows = [r for rs in ex.map(box, [(g, v, y) for g, v in ev.items()]) for r in rs]
    new = pd.DataFrame(rows)
    if new.empty:
        print(f"{y}-{str(y + 1)[-2:]}: no rows parsed from {len(ev)} games")
        return
    allr = pd.concat([have, new], ignore_index=True) if len(have) else new
    allr.sort_values(["date", "game_id"]).to_csv(path, index=False)
    print(f"{y}-{str(y + 1)[-2:]}: +{len(ev)} games, {len(new):,} player rows in {time.time() - t:.0f}s")


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    cur = current_start_year()
    probe = day_events(date(2025, 11, 1))
    if not probe:
        sys.exit("ESPN scoreboard isn't answering as expected; stopping early.")
    years = [cur] if "--current" in sys.argv else range(cur, FIRST - 1, -1)   # newest first
    for y in years:
        if y < cur and (CACHE / f"{y}.csv").exists() and "--refresh" not in sys.argv:
            print(f"{y}-{str(y + 1)[-2:]}: cached")
            continue
        try:
            pull_season(y)                       # each season is saved as soon as it finishes
        except Exception as e:
            print(f"{y}-{str(y + 1)[-2:]}: FAILED {type(e).__name__} {e}")
    files = sorted(CACHE.glob("*.csv"))
    if not files:
        sys.exit("no data pulled")
    logs = pd.concat([pd.read_csv(p) for p in files], ignore_index=True)
    logs.to_csv(OUT / "game_logs.csv", index=False)
    print(f"game_logs.csv: {len(logs):,} rows, latest game {logs.date.max()} ({datetime.now():%Y-%m-%d %H:%M})")


if __name__ == "__main__":
    main()
