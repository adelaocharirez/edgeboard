"""
70/30 test, in time order: learn from the oldest 70% of games, test once on the newest 30%.
A random 70/30 would let the model study games played after the ones it is graded on.
Inside the 70%, the last part is held out to set the spread and calibration and to choose settings.
Then: how much does training on newer seasons help this month's games?
"""
import json, sys
import numpy as np, pandas as pd, lightgbm as lgb
from sklearn.metrics import log_loss
import train as T
from features import ALL_FEATURES as FE, STATS

df = pd.read_parquet(T.DATA / "features.parquet")
df = df[df.season >= 2017].sort_values(["date", "game_id"]).reset_index(drop=True)
df["date"] = df.date.astype(str)
lines = T.proxy_lines(df)
X = FE + ["pred_min"]

def fit(tr, ap, half=None):
    """half: a game this many days old counts half as much. Returns ap with projections."""
    w = None
    if half:
        age = (pd.to_datetime(tr.date.max()) - pd.to_datetime(tr.date)).dt.days
        w = np.power(.5, age / half).values
    P = T.PARAMS
    mm = lgb.LGBMRegressor(**P).fit(tr[FE], tr["min"], sample_weight=w)
    folds = pd.factorize(tr.game_id)[0] % 4
    oof = np.zeros(len(tr))
    for k in range(4):
        a = folds != k
        oof[~a] = lgb.LGBMRegressor(**P).fit(tr[FE][a], tr["min"][a], sample_weight=None if w is None else w[a]).predict(tr[FE][~a])
    tr, ap = tr.assign(pred_min=oof), ap.assign(pred_min=mm.predict(ap[FE]))
    sm = {}
    for s in STATS:
        sm[s] = lgb.LGBMRegressor(objective="poisson", **P).fit(tr[X], tr[s], sample_weight=w)
        ap[f"mu_{s}"] = sm[s].predict(ap[X])
    return ap, mm, sm

def score(val, te):
    ks = T.fit_spread(val)
    pv, pt = T.attach_lines(val, lines, ks), T.attach_lines(te, lines, ks)
    iso = T.Smooth().fit(pv.p_raw, pv.over)
    pt["p_over"] = iso.predict(pt.p_raw)
    p = pt.p_over.values; hit = np.where(p >= .5, pt.over, 1 - pt.over)
    c = np.maximum(p, 1 - p); l5 = np.choose(pt.stat.map({s: i for i, s in enumerate(STATS)}).values, [pt[f"{s}_l5"].values for s in STATS])
    r = dict(n=len(pt), hit=hit.mean(), last5=np.where(l5 > pt.line, pt.over, 1 - pt.over).mean(), logloss=log_loss(pt.over, p),
             hit55=hit[c >= .55].mean(), said55=c[c >= .55].mean(),
             min_mae=(te["min"] - te.pred_min).abs().mean(), pts_mae=(te.pts - te.mu_pts).abs().mean(), pts_mae_l10=(te.pts - te.pts_l10).abs().mean())
    return {k: round(float(v), 4) for k, v in r.items()}, ks, iso, pt

if __name__ == "__main__":
    days = np.array(sorted(df.date.unique())); cum = df.groupby("date").size().reindex(days).cumsum() / len(df)
    c70 = days[np.searchsorted(cum.values, .70)]; c58 = days[np.searchsorted(cum.values, .58)]
    a, v, t = df[df.date < c58], df[(df.date >= c58) & (df.date < c70)], df[df.date >= c70]
    print("train+settings", df.date.min(), "to", c70, "| test", c70, "to", df.date.max(), len(a) + len(v), len(t), flush=True)
    best = None; out = {}
    for h in (None, 730):
        both, _, _ = fit(a, pd.concat([v, t]), h)
        bv, bt = both[both.date < c70], both[both.date >= c70]
        half = v.date.quantile(.5, interpolation="nearest") if False else np.sort(v.date.values)[len(v) // 2]
        sel, *_ = score(bv[bv.date < half], bv[bv.date >= half])
        res, *_ = score(bv, bt)
        print("half-life", h, "| settings part", sel["logloss"], sel["hit"], "| TEST", res, flush=True)
        if best is None or sel["logloss"] < best[0]: best = (sel["logloss"], h, res)
    out["test_7030"] = dict(split_date=str(c70), half_life=best[1], **best[2]); h = best[1]
    # this month's games: old training window vs newest data
    led = pd.read_csv(T.HERE / "ledger" / "props.csv", dtype={"g": str}); led = led[led.result.isin(["over", "under"])]
    for nm, tr_to, val_from in (("live now: through spring 2025", "2025-08-01", None), ("through Nov 2026", "2026-12-01", 1)):
        tr = df[(df.date < tr_to) & (df.season >= 2018)]
        va = df[df.season == 2025] if val_from is None else tr[tr.date >= "2025-12-01"]
        if val_from: tr = tr
        fitrows = tr if val_from is None else tr[tr.date < "2025-12-01"]
        ap, _, _ = fit(fitrows, pd.concat([va, df[df.date >= "2026-12-01"]]).drop_duplicates(["game_id", "player_id"]), h)
        val, te = ap[ap.date < "2026-12-01"], ap[ap.date >= "2026-12-01"]
        res, ks, iso, _ = score(val, te)
        if val_from:   # same calibration, model refit on everything through November
            te, _, _ = fit(tr, df[df.date >= "2026-12-01"], h); 
            pt = T.attach_lines(te, lines, ks); p = iso.predict(pt.p_raw); hh = np.where(p >= .5, pt.over, 1 - pt.over)
            res.update(hit=round(hh.mean(), 4), logloss=round(log_loss(pt.over, p), 4), min_mae=round((te["min"] - te.pred_min).abs().mean(), 4), pts_mae=round((te.pts - te.mu_pts).abs().mean(), 4))
        L = led.merge(te.assign(g=te.game_id.astype(str)), left_on=["g", "id"], right_on=["g", "player_id"], suffixes=("", "_f"))
        m = np.choose(L.s.map({s: i for i, s in enumerate(STATS)}).values, [L[f"mu_{s}"].values for s in STATS])
        p = np.array([iso.predict(T.p_over(x, l, T.k_for(ks, s, x))) for x, l, s in zip(m, L.line, L.s)]); y = (L.result == "over").astype(float).values
        half = L.line % 1 != 0
        res["real_lines"] = dict(n=int(half.sum()), hit=round(float(((p > .5) == y)[half].mean()), 4), brier=round(float(((p - y) ** 2)[half].mean()), 4), brier_books=round(float(((L.p_mkt - y) ** 2)[half].mean()), 4))
        out[nm] = res; print(nm, res, flush=True)
    json.dump(out, open(T.RES / "split_7030.json", "w"), indent=1)
