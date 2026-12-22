"""
Hyperparameter tuning, the way the datathon model went from default settings to tuned.

Random search over LightGBM settings for the two models that carry the most weight
(minutes, and points), scored on the validation season only (2023), with early stopping
so each setting gets its own best number of trees. The best setting is saved to
results/tuned_params.json, and train.py uses it automatically.

    python tune.py
"""
import json
import time
import numpy as np
import pandas as pd
import lightgbm as lgb
from pathlib import Path
from features import ALL_FEATURES
from train import TRAIN, VAL, PARAMS

HERE = Path(__file__).parent
RNG = np.random.default_rng(11)
N_TRIALS = 18


def sample():
    return dict(learning_rate=float(RNG.choice([.02, .03, .05, .08])),
                num_leaves=int(RNG.choice([15, 31, 63, 127])),
                min_child_samples=int(RNG.choice([20, 50, 100, 200, 400])),
                subsample=float(RNG.choice([.6, .7, .8, 1.0])), subsample_freq=1,
                colsample_bytree=float(RNG.choice([.5, .6, .8, 1.0])),
                reg_lambda=float(RNG.choice([0, .5, 1, 5, 20])),
                reg_alpha=float(RNG.choice([0, .1, 1])))


def score(params, tr, va, target, objective):
    m = lgb.LGBMRegressor(objective=objective, n_estimators=3000, verbose=-1, n_jobs=2, **params)
    m.fit(tr[ALL_FEATURES], tr[target], eval_set=[(va[ALL_FEATURES], va[target])],
          eval_metric="poisson" if objective == "poisson" else "l2",
          callbacks=[lgb.early_stopping(100, verbose=False)])
    return m.best_score_["valid_0"]["poisson" if objective == "poisson" else "l2"], m.best_iteration_


def main():
    df = pd.read_parquet(HERE / "data" / "features.parquet")
    tr, va = df[df.season.isin(TRAIN)], df[df.season.isin(VAL)]
    default = {k: v for k, v in PARAMS.items() if k not in ("n_estimators", "verbose", "n_jobs")}
    trials = [default] + [sample() for _ in range(N_TRIALS)]
    rows = []
    for i, p in enumerate(trials):
        t = time.time()
        m_loss, m_it = score(p, tr, va, "min", "regression")
        p_loss, p_it = score(p, tr, va, "pts", "poisson")
        rows.append(dict(trial=i, **p, min_mse=m_loss, pts_poisson=p_loss, min_trees=m_it, pts_trees=p_it))
        print(f"trial {i:2d}{' (default)' if i == 0 else ''}: minutes MSE {m_loss:.3f}, points deviance {p_loss:.4f} ({time.time() - t:.0f}s)")
    r = pd.DataFrame(rows)
    # rank on both models equally
    r["rank"] = r.min_mse.rank() + r.pts_poisson.rank()
    best = r.sort_values("rank").iloc[0]
    keep = ["learning_rate", "num_leaves", "min_child_samples", "subsample", "subsample_freq", "colsample_bytree", "reg_lambda", "reg_alpha"]
    out = {k: (int(best[k]) if k in ("num_leaves", "min_child_samples", "subsample_freq") else float(best[k])) for k in keep}
    out["n_estimators"] = int(max(best.min_trees, best.pts_trees) * 1.1)
    d = r.iloc[0]
    summary = dict(best_trial=int(best.trial), params=out,
                   default=dict(min_mse=round(d.min_mse, 3), pts_poisson=round(d.pts_poisson, 4)),
                   tuned=dict(min_mse=round(best.min_mse, 3), pts_poisson=round(best.pts_poisson, 4)))
    json.dump(out, open(HERE / "results" / "tuned_params.json", "w"), indent=2)
    json.dump(summary, open(HERE / "results" / "tuning_summary.json", "w"), indent=2)
    r.to_csv(HERE / "results" / "tuning_trials.csv", index=False)
    print(json.dumps(summary, indent=1))


if __name__ == "__main__":
    main()
