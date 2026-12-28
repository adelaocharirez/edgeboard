"""
Market check: how sportsbook odds and the model become one percentage.

Why: the model knows stats, schedules and injuries. Sportsbooks also know the news. When the two
disagree by a lot, the model is usually the one missing something, so its opinion moves the
market's number a little instead of replacing it.

  1. Each book's over/under odds, minus its cut, give a fair chance at that book's line.
  2. That chance is turned into an expected stat ("the books expect 17.1 points"), which lets us
     price ANY line the same way, including goblins and demons.
  3. The pick is the gap: PrizePicks' line priced by the other books. On real lines the model was less
     accurate than the books, so its share `w` is 0 and it only breaks ties.
  4. Every pick's line is checked again just before tip-off. If the books keep moving our way, the
     gaps are real, and that shows up long before wins and losses can prove it.

index.html repeats steps 2 and 3 in JavaScript. Change one, change both.
"""
import json
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.stats import nbinom

HERE = Path(__file__).parent
LEDGER = HERE / "ledger" / "props.csv"
W0, W_SD = .20, .12          # for the "what share would the model earn?" check; the site uses SHARE
SHARE = 0.0                  # the model's say in the final number
RULE = "gap"                 # picks made this way are scored apart from the older ones
MIN_BOOKS = 3                # books needed before their number counts
CAP = 1.0                    # at a 0.20 share the model moves the books' number by 5 points at most
TAKE = .5503                 # what each leg of a standard 3-pick Power Play (6x) needs
MIN_GRADED = 150             # props graded before the share is allowed to move
OVERLAP = 3.0                # one player's props move together, so 3 graded props count as about 1
STAT_IX = {"pts": 1, "reb": 2, "ast": 3, "fg3m": 4}

logit = lambda p: np.log(np.clip(p, .005, .995) / (1 - np.clip(p, .005, .995)))
expit = lambda x: 1 / (1 + np.exp(-x))


def raw(mu, line, kt):
    """(P over, P under) before calibration; what's left over on a whole-number line is a push."""
    mu = max(float(mu), .05)
    k = float(np.interp(mu, kt["mu"], kt["k"]))
    p = k / (k + mu)
    return float(nbinom.sf(np.floor(line), k, p)), float(nbinom.cdf(np.ceil(line) - 1, k, p))


def model_probs(mu, line, kt, iso):
    o, u = raw(mu, line, kt)
    cal = lambda v: float(np.interp(v, iso["x"], iso["y"]))
    return cal(o), 1 - cal(1 - u)


def no_push(over, under):
    """Chance of each side when the line isn't hit exactly. A push drops the leg, so it isn't a loss."""
    t = max(over + under, 1e-9)
    return over / t, under / t


def implied_mean(line, fair_over, kt):
    """The expected stat that makes `fair_over` true at this line."""
    lo, hi = .05, max(4 * line, 6)
    for _ in range(50):
        mid = (lo + hi) / 2
        o, u = raw(mid, line, kt)
        lo, hi = (mid, hi) if o / max(o + u, 1e-9) < fair_over else (lo, mid)
    return (lo + hi) / 2


def pull(model, market):
    """How far the model leans from the market, capped so one wild projection can't run the show."""
    return np.clip(logit(model) - logit(market), -CAP, CAP)


def blend(model, market, w):
    return float(expit(logit(market) + w * pull(model, market)))


def market_mean(quotes, kt):
    """quotes: [(line, over odds, under odds)] in decimal, one or more per book."""
    out = []
    for line, o, u in quotes:
        if o and u and o > 1 and u > 1:
            out.append(implied_mean(line, (1 / o) / (1 / o + 1 / u), kt))
    return float(np.median(out)) if out else None


# ---------- the ledger: every priced prop, before the game and after ----------
COLS = ["slate", "g", "id", "player", "team", "s", "line", "src", "mu", "mkt", "p_model", "p_mkt",
        "p_over", "p_under", "w", "rank", "actual", "result", "rule", "close", "close_at"]


def read_ledger():
    if not LEDGER.exists():
        return pd.DataFrame(columns=COLS)
    return pd.read_csv(LEDGER, dtype={"g": str, "result": object, "rule": object, "close_at": object}).reindex(columns=COLS)


def locked(L, slate, games):
    """Picks already ranked today in games that have started. Those stay picks, win or lose,
    and keep their numbers. Returns (player, rank) pairs."""
    if L.empty:
        return []
    x = L[(L.slate == slate) & (L["rank"] > 0) & ~L.g.isin(games)]
    return [(int(i), int(k)) for i, k in zip(x.id, x["rank"])]


def pick_order(r):
    """Biggest gap first. The model only decides between picks showing the same percentage."""
    over = r["p_over"] >= r["p_under"]
    return -int(100 * max(r["p_over"], r["p_under"]) + .5), -(r["p_model"] if over else 1 - r["p_model"])


def closing(L):
    """Did the books move toward our side between the pick and tip-off?"""
    c = L[(L["rank"] > 0) & (L.rule == RULE) & L.close.notna()]
    if c.empty:
        return dict(n=0, ours=0, against=0)
    move = (c.close - c.mkt) / c.mkt * np.where(c.p_over >= c.p_under, 1, -1)
    return dict(n=int(len(c)), ours=int((move > .01).sum()), against=int((move < -.01).sum()))


def rank_props(rows, already=()):
    """The picks exactly as the site shows them: players on the roster only, standard PrizePicks lines
    only (nothing else can be bet at the standard payout), best side of each prop, one per player."""
    pool = [r for r in rows if r.get("fav") and r["src"] == "PrizePicks" and not r.get("alt") and r.get("books", 0) >= MIN_BOOKS]
    seen, best = {i for i, _ in already}, []
    free = [k for k in range(1, 11) if k not in {k for _, k in already}]
    for r in rows:
        r["rank"] = 0
    for r in sorted(pool, key=pick_order):
        if r["id"] not in seen:
            seen.add(r["id"])
            best.append(r)
    # an entry needs two teams, so the third pick can't be a third teammate
    if len(best) > 3 and len({r["team"] for r in best[:3]}) == 1:
        other = next((i for i, r in enumerate(best) if r["team"] != best[0]["team"]), None)
        if other is not None:
            best.insert(2, best.pop(other))
    for r, k in zip(best, free):
        r["rank"] = k
    return rows


def log_props(rows):
    """Save tonight's props. A later run the same day replaces the earlier numbers for a game."""
    if not rows:
        return
    old, new = read_ledger(), pd.DataFrame(rows).reindex(columns=COLS)
    if len(old):
        gone = old.g.isin(set(new.g)) & old.result.isna()
        kept = {(r.g, int(r.id), r.s): (r.close, r.close_at) for r in old[gone & old.close.notna()].itertuples()}
        for i, r in enumerate(new[["g", "id", "s"]].itertuples(index=False)):   # don't lose closing lines on a reload
            if (r.g, int(r.id), r.s) in kept:
                new["close_at"] = new["close_at"].astype(object)
                new.loc[i, "close"], new.loc[i, "close_at"] = kept[(r.g, int(r.id), r.s)]
        old = old[~gone]
    LEDGER.parent.mkdir(exist_ok=True)
    out = pd.concat([old, new], ignore_index=True) if len(old) else new
    out.to_csv(LEDGER, index=False)


def grade(logs):
    """Fill in what happened. A player with no box score in a finished game is void, like PrizePicks."""
    L = read_ledger()
    if L.empty:
        return L
    logs = logs.assign(game_id=logs.game_id.astype(str))
    done = set(logs.game_id)
    act = logs.assign(pra=logs.pts + logs.reb + logs.ast).set_index(["game_id", "player_id"])
    act = act[~act.index.duplicated()]
    for i in L.index[L.result.isna() & L.g.isin(done)]:
        r = L.loc[i]
        key = (r.g, int(r.id))
        if key not in act.index:
            L.loc[i, "result"] = "void"
            continue
        v = float(act.loc[key, r.s])
        L.loc[i, "actual"] = v
        L.loc[i, "result"] = "over" if v > r.line else "under" if v < r.line else "push"
    L.to_csv(LEDGER, index=False)
    return L


def learn_weight(L):
    # whole-number lines can push, which would read as a lean to the under
    g = L[L.result.isin(["over", "under"]) & L.p_mkt.notna() & (L.line % 1 != 0)] if len(L) else L
    if len(g) < MIN_GRADED:
        return W0, len(g)
    y = (g.result == "over").values.astype(float)
    b, d = logit(g.p_mkt.values.astype(float)), pull(g.p_model.values.astype(float), g.p_mkt.values.astype(float))
    grid = np.linspace(0, 1, 101)
    ll = [np.sum(y * np.log(expit(b + w * d)) + (1 - y) * np.log(1 - expit(b + w * d))) / OVERLAP
          - .5 * ((w - W0) / W_SD) ** 2 for w in grid]
    return round(float(grid[int(np.argmax(ll))]), 2), len(g)


def record(L, w):
    """The public scorecard the site reads."""
    out = dict(w=w, w0=W0, graded=0, days=[], buckets=[], recent=[], brier={})
    if L.empty:
        return out
    L = L[L.result.notna()].copy()
    d = L[L.result.isin(["over", "under"])].copy()
    if d.empty:
        return out
    d["side"] = np.where(d.p_over >= d.p_under, "over", "under")
    d["p"] = d[["p_over", "p_under"]].max(axis=1) / (d.p_over + d.p_under)
    d["hit"] = (d.side == d.result).astype(int)
    out["graded"] = int(len(d))
    out["close"] = closing(L)
    top = d[(d["rank"] > 0) & (d.rule == RULE)]
    past = d[(d["rank"] > 0) & (d.rule != RULE)]
    trio = [x.sort_values("rank").head(3) for _, x in top.groupby("slate")]
    out["three"] = [dict(d=x.slate.iloc[0], hit=int(x.hit.sum()), n=len(x)) for x in trio][-60:]
    out["before"] = dict(hit=int(past.hit.sum()), n=int(len(past)))
    tally = lambda x: dict(hit=int(x.hit.sum()), n=int(len(x)), exp=round(float(x.p.sum()), 1))
    out["take"], out["all"] = tally(top[top.p >= TAKE]), tally(top)
    out["days"] = [dict(d=k, hit=int(x.hit.sum()), n=int(len(x)), exp=round(float(x.p.sum()), 1)) for k, x in top.groupby("slate")][-60:]
    for lo, hi, nm in ((.5, .525, "50 to 52%"), (.525, .55, "53 to 55%"), (.55, .577, "55 to 58%"), (.577, 1.01, "58% and up")):
        x = d[(d.p >= lo) & (d.p < hi) & (d.src == "PrizePicks")]      # only props he could have played
        if len(x):
            out["buckets"].append(dict(b=nm, n=int(len(x)), hit=round(float(x.hit.mean()), 3), said=round(float(x.p.mean()), 3)))
    m = d[d.p_mkt.notna()]
    if len(m):
        y = (m.result == "over").astype(float)
        comb = m.p_over / (m.p_over + m.p_under)
        out["brier"] = {k: round(float(((v - y) ** 2).mean()), 4) for k, v in dict(model=m.p_model, market=m.p_mkt, combined=comb).items()}
    r = L[L["rank"] > 0].sort_values(["slate", "rank"], ascending=[False, True]).head(30)
    out["recent"] = [dict(d=x.slate, n=x.player, t=x.team, s=x.s, line=x.line, side="over" if x.p_over >= x.p_under else "under",
                          p=round(float(max(x.p_over, x.p_under)), 3), a=None if pd.isna(x.actual) else x.actual, r=x.result) for x in r.itertuples()]
    return out


def results(logs, days=14):
    """Final stats by game for the last two weeks, so the site can grade entries saved on a phone."""
    c = logs[logs.season == logs.season.max()]
    keep = sorted(c.date.astype(str).unique())[-days:]
    c = c[c.date.astype(str).isin(keep)]
    out = {}
    for r in c.itertuples():
        out.setdefault(str(r.game_id), {})[str(int(r.player_id))] = [int(r.min), int(r.pts), int(r.reb), int(r.ast), int(r.fg3m)]
    return out


def dump(obj, path):
    json.dump(obj, open(path, "w"), separators=(",", ":"), allow_nan=False)
