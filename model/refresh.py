"""Refit the site's models on every game so far. Spread and calibration come from games the
models had not seen (since Dec 2025); then the same models are refit on everything."""
import split7030 as S, train as T, pandas as pd
CUT = "2025-12-01"
df = S.df[S.df.season >= 2018]
held, _, _ = S.fit(df[df.date < CUT], df[df.date >= CUT])
_, ks, iso, _ = S.score(held, held)
_, mm, sm = S.fit(df, df.tail(50))
T.export(mm, sm, ks, iso)
print("exported, trained through", df.date.max())
