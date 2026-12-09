"""Make the website's forecast: python web/forecast.py

A k-nearest-neighbor model driven by the VIX. For any day, it describes the market's
fear with two numbers: the VIX level, and how the VIX compares with its past year.
It then finds the 20 past month starts with the most similar fear and looks at what
SPY and QQQ did 1 to 5 years after them. Their 10th, 50th and 90th percentiles are
the forecast range, turned into prices for each year ahead (for example 2027 to 2031).

Walk-forward test: for every month since 2004, the model only sees months whose
result was already known on that day. We compare it with a simple baseline that
ignores today's market and uses all past months.

Only reads the database. Writes web/data/forecast.js. Needs SUPABASE_DB_URL in .env.
"""
import json
import os
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd
from dotenv import load_dotenv
from sqlalchemy import create_engine

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env")
K = 20                                  # similar months to use
HORIZONS = {str(y): 252 * y for y in range(1, 6)}   # 1 to 5 years, in trading days
FUNDS = ["SPY", "QQQ"]
FEATURES = ["VIX level", "VIX vs. its past year"]
FIRST_TEST = "2004-01-01"               # needs a few years of history first

url = os.environ["SUPABASE_DB_URL"].replace("postgresql://", "postgresql+psycopg2://", 1)
with create_engine(url).connect() as con:
    px = pd.read_sql("SELECT date, ticker, adj_close, close FROM stock_prices "
                     "WHERE ticker IN ('SPY', 'QQQ', '^VIX') ORDER BY date", con)
px["date"] = pd.to_datetime(px["date"])
wide = px.pivot(index="date", columns="ticker", values="adj_close")
wide["VIX"] = px[px.ticker == "^VIX"].set_index("date")["close"]
wide = wide[["SPY", "QQQ", "VIX"]].dropna()

closes = px[px.ticker.isin(FUNDS)].pivot(index="date", columns="ticker", values="close")
# The two fear numbers that describe a day. Each only uses data up to that day.
spy, vix = wide["SPY"], wide["VIX"]
feat = pd.DataFrame({
    FEATURES[0]: np.log(vix),
    FEATURES[1]: np.log(vix / vix.rolling(252).median()),
})
# What happened next: growth of $1 after each horizon, and the day it became known.
pos = pd.Series(np.arange(len(wide)), index=wide.index)
ahead = {}
for h, n in HORIZONS.items():
    for f in FUNDS:
        ahead[f"{f}|{h}"] = wide[f].shift(-n) / wide[f]
    ahead[f"known|{h}"] = pd.Series(wide.index, index=wide.index).shift(-n)

# One row per month: its first trading day.
months = feat.dropna().groupby(feat.dropna().index.to_period("M")).head(1).index
M = pd.DataFrame(index=months)
for c in FEATURES:
    M[c] = feat.loc[months, c]
for key, s in ahead.items():
    M[key] = s.loc[months]


def band(values):
    return [round(float(v), 4) for v in np.percentile(values, [10, 50, 90])]


def neighbors(day, h, k=K):
    """Past months whose h-year result was known on `day`, nearest first."""
    pool = M[(M[f"known|{h}"] <= day)]
    if len(pool) < k:
        return None, None
    x = pool[FEATURES]
    mu, sd = x.mean(), x.std()       # scale with the past only
    today = (feat.loc[day] - mu) / sd
    dist = np.sqrt((((x - mu) / sd - today) ** 2).sum(axis=1))
    return pool, dist.sort_values().index


def walk_forward(h, k):
    """One forecast per month since FIRST_TEST, each using only what was known that day."""
    rows = []
    for day in M.index[M.index >= FIRST_TEST]:
        pool, order = neighbors(day, h, k)
        if pool is None or pd.isna(M.at[day, f"known|{h}"]):
            continue
        near = order[:k]
        row = [str(day.date()), round(float(np.exp(feat.at[day, FEATURES[0]])), 1)]
        for f in FUNDS:
            row += [band(pool.loc[near, f"{f}|{h}"]), band(pool[f"{f}|{h}"]), round(float(M.at[day, f"{f}|{h}"]), 4)]
        rows.append(row)
    return rows


def scores(rows):
    """How often the real result was inside the 80% range, and how far the middle guess missed."""
    score = {}
    for i, f in enumerate(FUNDS):
        model = np.array([r[2 + 3 * i] for r in rows]); base = np.array([r[3 + 3 * i] for r in rows])
        real = np.array([r[4 + 3 * i] for r in rows])
        inside = lambda b: float(np.mean((real >= b[:, 0]) & (real <= b[:, 2])))
        miss = lambda b: float(np.median(np.abs(real - b[:, 1])))
        # Pinball loss over the three percentiles: lower is better, and it rewards narrow ranges that still hit.
        pin = lambda b: float(np.mean([np.mean(np.maximum(q * (real - b[:, j]), (q - 1) * (real - b[:, j])))
                                       for j, q in enumerate((.1, .5, .9))]))
        score[f] = {"n": len(rows), "insideModel": round(inside(model), 3), "insideBase": round(inside(base), 3),
                    "missModel": round(miss(model), 4), "missBase": round(miss(base), 4),
                    "skill": round(1 - pin(model) / pin(base), 3),
                    "widthModel": round(float(np.median(model[:, 2] - model[:, 0])), 4),
                    "widthBase": round(float(np.median(base[:, 2] - base[:, 0])), 4)}
    return score


out = {"made": date.today().isoformat(), "from": str(wide.index[0].date()), "through": str(wide.index[-1].date()),
       "days": len(wide), "months": len(M), "testFrom": FIRST_TEST, "k": K, "features": FEATURES,
       "today": {}, "test": {}, "score": {}, "tries": {}}

for h in HORIZONS:
    out["test"][h] = walk_forward(h, K)
    out["score"][h] = scores(out["test"][h])
    # Did more similar months help? Reported whatever the answer.
    out["tries"][h] = {k: scores(walk_forward(h, k)) for k in (K, 50, 100)}

# Today's forecast, with the most similar months.
last = feat.dropna().index[-1]
for h in HORIZONS:
    pool, order = neighbors(last, h)
    near = order[:K]
    out["today"][h] = {
        "day": str(last.date()),
        "range": {f: band(pool.loc[near, f"{f}|{h}"]) for f in FUNDS},
        "base": {f: band(pool[f"{f}|{h}"]) for f in FUNDS},
        "similar": [[str(d.date()), round(float(np.exp(M.at[d, FEATURES[0]])), 1),
                     round(float(np.exp(M.at[d, FEATURES[1]]) - 1), 3)] + [round(float(M.at[d, f"{f}|{h}"]), 4) for f in FUNDS]
                    for d in near[:6]],
    }
# Simulation inputs: the monthly path of $1 over the 5 years after each of today's 20 look-alike
# months. The page strings random 12-month pieces of these together to play out 1,000 futures.
pool, order = neighbors(last, "5")
months_list = list(M.index)
out["sim"] = {"months": [str(d.date()) for d in order[:K]]}
for f in FUNDS:
    out["sim"][f] = [[round(float(wide.at[months_list[months_list.index(d) + m], f] / wide.at[d, f]), 4) for m in range(61)]
                     for d in order[:K]]
out["now"] = {c: round(float(feat[c].dropna().iloc[-1]), 4) for c in FEATURES}
out["now"][FEATURES[0]] = round(float(vix.iloc[-1]), 1)
# Today's price and the year each forecast lands in, so the page can say "SPY in 2031".
out["price"] = {f: round(float(closes[f].dropna().iloc[-1]), 2) for f in FUNDS}
out["year"] = {h: wide.index[-1].year + int(h) for h in HORIZONS}

target = Path(__file__).parent / "data" / "forecast.js"
target.write_text("// Made by web/forecast.py. Do not edit by hand.\nwindow.FORECAST = " + json.dumps(out, separators=(",", ":")) + ";\n")
print(f"Saved {target.name} ({target.stat().st_size // 1024} KB), prices through {out['through']}")
for h, s in out["score"].items():
    for f, v in s.items():
        print(f"{h}y {f}: n={v['n']} inside80 model {v['insideModel']:.0%} base {v['insideBase']:.0%} | "
              f"median miss model {v['missModel']:.3f} base {v['missBase']:.3f} | skill {v['skill']:+.1%} | "
              f"width model {v['widthModel']:.2f} base {v['widthBase']:.2f}")
