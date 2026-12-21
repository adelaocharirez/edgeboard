"""Checks which free NBA data sources answer from GitHub's servers. Writes model/data/probe.txt."""
import time
import requests
from pathlib import Path

UA = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
      "Referer": "https://www.nba.com/", "Origin": "https://www.nba.com", "Accept": "application/json"}
out = []


def get(name, url):
    t = time.time()
    try:
        r = requests.get(url, headers=UA, timeout=25)
        out.append(f"{name}: HTTP {r.status_code} in {time.time() - t:.1f}s, {len(r.content):,} bytes")
        return r.json() if r.ok else None
    except Exception as e:
        out.append(f"{name}: FAILED {type(e).__name__} after {time.time() - t:.1f}s")


get("stats.nba.com", "https://stats.nba.com/stats/leaguegamelog?Counter=10&Direction=DESC&LeagueID=00&PlayerOrTeam=P&Season=2025-26&SeasonType=Regular%20Season&Sorter=DATE")
sch = get("cdn.nba.com schedule", "https://cdn.nba.com/static/json/staticData/scheduleLeagueV2.json")
if sch:
    games = [g for d in sch["leagueSchedule"]["gameDates"] for g in d["games"] if g.get("gameStatus") == 3]
    out.append(f"  season {sch['leagueSchedule'].get('seasonYear')}, finished games: {len(games)}")
    if games:
        b = get("cdn.nba.com boxscore (recent)", f"https://cdn.nba.com/static/json/liveData/boxscore/boxscore_{games[-1]['gameId']}.json")
        if b:
            p = b["game"]["homeTeam"]["players"]
            out.append(f"  players in box: {len(p)}, stat keys: {list(p[0]['statistics'])[:10]}")
for gid in ["0021700001", "0022000001", "0022300001"]:
    get(f"cdn.nba.com boxscore old {gid}", f"https://cdn.nba.com/static/json/liveData/boxscore/boxscore_{gid}.json")
sb = get("ESPN scoreboard recent", "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=20261219")
if sb and sb.get("events"):
    s = get("ESPN summary recent", "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=" + sb["events"][0]["id"])
    if s:
        out.append(f"  ESPN box labels: {s['boxscore']['players'][0]['statistics'][0].get('labels')}")
sb = get("ESPN scoreboard 2017", "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=20171101")
if sb and sb.get("events"):
    s = get("ESPN summary 2017", "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=" + sb["events"][0]["id"])
    if s:
        out.append(f"  2017 box players: {len(s['boxscore']['players'][0]['statistics'][0].get('athletes', []))}")
Path("model/data").mkdir(parents=True, exist_ok=True)
Path("model/data/probe.txt").write_text("\n".join(out) + "\n")
print("\n".join(out))
