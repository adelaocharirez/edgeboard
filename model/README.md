# Edge Board model

Predicts NBA player props (points, rebounds, assists, 3PM, PRA) and gives a calibrated
hit chance for any PrizePicks line.

## How it works

1. **Minutes model:** how many minutes he'll play tonight (rest, back-to-backs, injured teammates, recent role).
2. **Stat models:** expected stat given those minutes, the matchup, pace and lineup.
3. **Spread:** a negative binomial distribution around that expectation turns any line into P(over).
   Because of this, training needs only game logs. Historical lines are needed only to *test*.
4. **Calibration:** an isotonic fit so a "65%" pick really hits about 65% of the time.

Splits never peek at the future: train 2019–22, validate 2023, test 2024–25 (untouched).

## Files

| File | What it does |
|---|---|
| `simulate.py` | Practice league in the exact real-data format (for building and testing) |
| `pull_nba_data.py` | **Run on your laptop.** Pulls 10 seasons of real NBA game logs, no key needed |
| `features.py` | All features, grouped into sections: form, minutes, rest, matchup, pace, lineup, venue |
| `train.py` | Trains, backtests, calibrates, explains (SHAP + drop-a-group), finds correlations |
| `results/` | Report from the practice run |

## Run it

```bash
pip install pandas numpy scikit-learn lightgbm shap scipy pyarrow nba_api
python pull_nba_data.py                                   # real data -> data/game_logs.csv
python -c "import pandas as pd, features as F; F.build(pd.read_csv('data/game_logs.csv')).to_parquet('data/features.parquet')"
python train.py
```

For real seasons, edit `TRAIN / VAL / TEST` at the top of `train.py`, e.g. train 2017–2022,
validate 2023, test 2024–2025. `data/lines.csv` (columns: game_id, player_id, stat, line) is
only needed for the backtest. Your PrizePicks history is the first source of real lines.

API keys (The Odds API, SportsGameOdds) go in a `.env` file on your laptop, never in chat.

## 70/30 test (`split7030.py`)
Oldest 70% of games to learn, newest 30% to test, in time order. Results are in `results/split_7030.json`.
Against stand-in lines the model beats a last-5 average. Against real lines it does not beat the
sportsbooks on its own, so the books' number leads and the model only nudges it.
`refresh.py` refits the site's models on every game so far.
