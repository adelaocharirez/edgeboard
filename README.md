# Edge Board

NBA player prop hub: ranks the over/under picks most likely to hit, with calibrated hit chances,
the model's projection against the line, and the reasons behind each pick.

- `index.html` — the Edge Board site (served by GitHub Pages)
- `model/` — minutes + stat models, backtest, feature-group importance, correlations ([details](model/README.md))
- `.github/workflows/pull-data.yml` — pulls real NBA game logs daily into `model/data/`

The site currently shows **sample numbers**. Don't bet off it until the real model is wired in.

API keys go in **Settings → Secrets and variables → Actions**, never in code.
