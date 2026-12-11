"""Train and test the website's forecast: python web/forecast.py

A k-nearest-neighbor model driven by the VIX. Two numbers describe the fear on any day:
the VIX, and the VIX compared with its past year. The model finds the 20 past month starts
with the most similar fear; the 10th, 50th and 90th percentiles of what SPY and QQQ did
1 to 5 years later are the forecast.

Walk-forward test: for every month since 2004, the model only sees results that were
already known that day. The baseline ignores the VIX and uses every past month.

Only reads the database. Writes data/forecast.js.
"""
import numpy as np
import pandas as pd

from common import get_engine, today, write_js

K = 20
FUNDS = ["SPY", "QQQ"]
HORIZONS = {str(years): 252 * years for years in range(1, 6)}  # in trading days
LEVEL, VS_YEAR = FEATURES = ["VIX level", "VIX vs. its past year"]
PERCENTILES = [10, 50, 90]
FIRST_TEST = "2004-01-01"


def load_prices():
    with get_engine().connect() as connection:
        prices = pd.read_sql("SELECT date, ticker, adj_close, close FROM stock_prices "
                             "WHERE ticker IN ('SPY', 'QQQ', '^VIX') ORDER BY date", connection, parse_dates=["date"])
    closes = prices.pivot(index="date", columns="ticker", values="close")
    daily = prices.pivot(index="date", columns="ticker", values="adj_close")[FUNDS]
    daily["VIX"] = closes["^VIX"]
    return daily.dropna(), closes[FUNDS]


def build_features(daily):
    vix = daily["VIX"]
    return pd.DataFrame({LEVEL: np.log(vix), VS_YEAR: np.log(vix / vix.rolling(252).median())}).dropna()


def build_months(daily, features):
    """One row per month start: its fear, what $1 became, and the day each result was known."""
    table = features.copy()
    for h, days in HORIZONS.items():
        for fund in FUNDS:
            table[f"{fund}|{h}"] = daily[fund].shift(-days) / daily[fund]
        table[f"known|{h}"] = pd.Series(daily.index, index=daily.index).shift(-days)
    return table.groupby(table.index.to_period("M")).head(1)


def band(values):
    return [round(float(v), 4) for v in np.percentile(values, PERCENTILES)]


class Forecaster:
    def __init__(self, features, months):
        self.features, self.months = features, months

    def neighbors(self, day, h):
        """Past months whose result was known on this day, most similar fear first."""
        known = self.months[self.months[f"known|{h}"] <= day]
        past = known[FEATURES]
        # Scaled with past months only, so the test never sees the future.
        gap = (past - self.features.loc[day]) / past.std()
        distance = np.sqrt((gap ** 2).sum(axis=1))
        return known.loc[distance.sort_values().index]

    def walk_forward(self, h, k):
        rows = []
        for day in self.months.index[self.months.index >= FIRST_TEST]:
            past = self.neighbors(day, h)
            actual = self.months.loc[day]
            if len(past) < k or pd.isna(actual[f"known|{h}"]):
                continue
            row = [str(day.date()), round(float(np.exp(actual[LEVEL])), 1)]
            for fund in FUNDS:
                results = past[f"{fund}|{h}"]
                row += [band(results[:k]), band(results), round(float(actual[f"{fund}|{h}"]), 4)]
            rows.append(row)
        return rows


def score(rows, fund):
    """Compare the model and the baseline with what really happened."""
    first = 2 + 3 * FUNDS.index(fund)
    model, base, real = (np.array([r[first + i] for r in rows]) for i in range(3))

    def inside(b):
        return float(np.mean((real >= b[:, 0]) & (real <= b[:, 2])))

    def miss(b):
        return float(np.median(np.abs(real - b[:, 1])))

    def width(b):
        return float(np.median(b[:, 2] - b[:, 0]))

    def pinball(b):
        """Lower is better. Rewards narrow ranges that still catch the result."""
        errors = [real - b[:, i] for i in range(3)]
        return float(np.mean([np.mean(np.maximum(p / 100 * e, (p / 100 - 1) * e)) for p, e in zip(PERCENTILES, errors)]))

    return {"n": len(rows), "insideModel": round(inside(model), 3), "insideBase": round(inside(base), 3),
            "missModel": round(miss(model), 4), "missBase": round(miss(base), 4),
            "skill": round(1 - pinball(model) / pinball(base), 3),
            "widthModel": round(width(model), 4), "widthBase": round(width(base), 4)}


def scores(rows):
    return {fund: score(rows, fund) for fund in FUNDS}


def forecast_today(past, day, h):
    near = past[:K]
    return {
        "day": str(day.date()),
        "range": {fund: band(near[f"{fund}|{h}"]) for fund in FUNDS},
        "base": {fund: band(past[f"{fund}|{h}"]) for fund in FUNDS},
        "similar": [[str(d.date()), round(float(np.exp(r[LEVEL])), 1), round(float(np.exp(r[VS_YEAR]) - 1), 3)]
                    + [round(float(r[f"{fund}|{h}"]), 4) for fund in FUNDS] for d, r in near[:6].iterrows()],
    }


def simulation_paths(daily, months, starts):
    """Monthly value of $1 over the 5 years after each look-alike month. The page samples from these."""
    paths = {"months": [str(d.date()) for d in starts]}
    for fund in FUNDS:
        monthly = daily.loc[months.index, fund].to_numpy()
        first = [months.index.get_loc(d) for d in starts]
        paths[fund] = [[round(float(v), 4) for v in monthly[i:i + 61] / monthly[i]] for i in first]
    return paths


def main():
    daily, closes = load_prices()
    features = build_features(daily)
    months = build_months(daily, features)
    model = Forecaster(features, months)
    last = features.index[-1]

    tests = {h: model.walk_forward(h, K) for h in HORIZONS}
    out = {
        "made": today(), "from": str(daily.index[0].date()), "through": str(daily.index[-1].date()),
        "days": len(daily), "months": len(months), "testFrom": FIRST_TEST, "k": K, "features": FEATURES,
        "today": {h: forecast_today(model.neighbors(last, h), last, h) for h in HORIZONS},
        "test": tests,
        "score": {h: scores(rows) for h, rows in tests.items()},
        "tries": {h: {k: scores(model.walk_forward(h, k)) for k in (K, 50, 100)} for h in HORIZONS},
        "sim": simulation_paths(daily, months, model.neighbors(last, "5").index[:K]),
        "now": {LEVEL: round(float(daily["VIX"].iloc[-1]), 1), VS_YEAR: round(float(features[VS_YEAR].iloc[-1]), 4)},
        "price": {fund: round(float(closes[fund].dropna().iloc[-1]), 2) for fund in FUNDS},
        "year": {h: daily.index[-1].year + int(h) for h in HORIZONS},
    }
    write_js("forecast", "FORECAST", out)
    for h, funds in out["score"].items():
        for fund, s in funds.items():
            print(f"{h}y {fund}: result inside the range, model {s['insideModel']:.0%}, history {s['insideBase']:.0%}")


if __name__ == "__main__":
    main()
