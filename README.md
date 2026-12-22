# Edge Board

NBA player prop hub: ranks the over/under picks most likely to hit, with calibrated hit chances,
the model's projection against the line, and the reasons behind each pick.

- `index.html`: the Edge Board site (served by GitHub Pages)
- `board.json`: tonight's projections and lines, rebuilt twice a day
- `model/`: minutes and stat models, backtest, tuning ([details](model/README.md))
- `record.json`, `results.json`: the graded record and recent box scores
- `engine.js`, `scene.js`, `app.js`: the site's math, 3D views and screens
- `model/market.py`: combines the model with sportsbook odds, keeps and grades the ledger in `model/ledger/`
- `model/daily.py`: builds the board from the saved models in `model/artifacts/`
- `.github/workflows/pull-data.yml`: the daily update

Backtest lines are stand-ins built from player averages, so results against real lines will be lower.

API keys go in **Settings > Secrets and variables > Actions**, never in code.
