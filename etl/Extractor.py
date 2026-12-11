"""Load daily SPY, QQQ and VIX prices from Yahoo Finance into stock_prices."""
import pandas as pd
import yfinance as yf

from db import PRICE_TABLE, upsert

TICKERS = ["SPY", "QQQ", "^VIX"]
START = "1999-01-01"
COLUMNS = ["date", "ticker", "open", "high", "low", "close", "adj_close", "volume"]


def extract(tickers):
    raw = yf.download(tickers, start=START, interval="1d", auto_adjust=False, progress=False)
    if raw.empty:
        raise RuntimeError("Yahoo returned no data; the database was not changed.")
    return raw


def transform(raw, tickers):
    """Reshape to one row per date and ticker, and drop missing or impossible prices."""
    df = raw.stack(level="Ticker", future_stack=True).reset_index()
    df.columns = [c.lower().replace(" ", "_") for c in df.columns]
    df = df[COLUMNS].dropna(subset=["date", "close"])
    df["date"] = pd.to_datetime(df["date"]).dt.date
    df = df[(df["close"] > 0) & ((df["ticker"] == "^VIX") | (df["adj_close"] > 0))]
    df = df.drop_duplicates(["date", "ticker"], keep="last")

    missing = set(tickers) - set(df["ticker"])
    if missing:
        raise RuntimeError(f"No valid prices for {sorted(missing)}; the database was not changed.")
    return df


def main():
    df = transform(extract(TICKERS), TICKERS)
    upsert(df, "stock_prices", ["date", "ticker"], [PRICE_TABLE.format("stock_prices")])
    print(df.groupby("ticker")["date"].agg(["count", "min", "max"]))


if __name__ == "__main__":
    main()
