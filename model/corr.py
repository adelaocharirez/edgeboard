"""How much two props in the same game move together, beyond what the projections already expect.
Writes artifacts/corr.json: 5x5 tables (pts, reb, ast, fg3m, pra) for the same player, teammates, opponents."""
import json
import numpy as np
import pandas as pd
from pathlib import Path
from features import STATS

HERE = Path(__file__).parent


def main():
    d = pd.read_parquet(HERE / "data" / "pred_research.parquet")
    d = d[d.min_l10 >= 22]
    for s in STATS:
        mu = d[f"mu_{s}"].clip(lower=.05)
        d[f"z_{s}"] = ((d[s] - mu) / np.sqrt(mu + mu ** 2 / 10)).clip(-4, 4)
    z = [f"z_{s}" for s in STATS]
    base = d[["game_id", "team", "player_id"] + z]
    C = lambda a, b: [[round(float(np.corrcoef(a[f"z_{x}"], b[f"z_{y}"])[0, 1]), 3) for y in STATS] for x in STATS]
    j = base.merge(base, on="game_id", suffixes=("_a", "_b"))
    j = j[j.player_id_a != j.player_id_b]
    half = lambda q, k: q[[c for c in q if c.endswith(k)]].rename(columns=lambda c: c[:-2])
    mate, opp = j[j.team_a == j.team_b], j[j.team_a != j.team_b]
    out = dict(stats=STATS, same=C(base, base), mate=C(half(mate, "_a"), half(mate, "_b")), opp=C(half(opp, "_a"), half(opp, "_b")))
    json.dump(out, open(HERE / "artifacts" / "corr.json", "w"))
    for k in ("same", "mate", "opp"):
        print(k); print(pd.DataFrame(out[k], STATS, STATS).to_string())


if __name__ == "__main__":
    main()
