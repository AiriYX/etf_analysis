"""Load the extra funds and stocks for the Outcome Dashboard into extra_prices.

They stay out of stock_prices because analysis.ipynb drops any day that is missing
a ticker, so newer stocks would shorten its history.
"""
from db import PRICE_TABLE, upsert
from Extractor import extract, transform

TICKERS = ["DIA", "IWM", "VTI", "EFA", "AAPL", "MSFT", "AMZN", "NVDA",
           "AMD", "GOOGL", "INTC", "CSCO", "JPM", "KO"]


def main():
    df = transform(extract(TICKERS), TICKERS)
    upsert(df, "extra_prices", ["date", "ticker"], [
        PRICE_TABLE.format("extra_prices"),
        "ALTER TABLE extra_prices ENABLE ROW LEVEL SECURITY",  # blocks Supabase's public API
    ])
    print(df.groupby("ticker")["date"].agg(["count", "min", "max"]))


if __name__ == "__main__":
    main()
