"""Load daily 3-month Treasury yields from Alpha Vantage into t_bills_yield."""
import os

import pandas as pd
import requests

from db import upsert

SETUP = [
    """CREATE TABLE IF NOT EXISTS t_bills_yield (
        date date NOT NULL, maturity text NOT NULL, yield_percent double precision,
        PRIMARY KEY (date, maturity))""",
    # Older copies of this table lost their primary key, and the upsert needs a unique index.
    "CREATE UNIQUE INDEX IF NOT EXISTS t_bills_yield_date_maturity_uq ON t_bills_yield (date, maturity)",
]


def extract():
    api_key = os.getenv("ALPHAVANTAGE_API_KEY")
    if not api_key:
        raise ValueError("ALPHAVANTAGE_API_KEY is missing from .env")
    response = requests.get("https://www.alphavantage.co/query", timeout=30, params={
        "function": "TREASURY_YIELD", "interval": "daily", "maturity": "3month", "apikey": api_key})
    response.raise_for_status()
    rows = response.json().get("data")
    if not rows:
        raise RuntimeError("No Treasury yields returned; the database was not changed.")
    return pd.DataFrame(rows)


def transform(raw):
    df = pd.DataFrame({
        "date": pd.to_datetime(raw["date"], errors="coerce"),
        "maturity": "3month",
        "yield_percent": pd.to_numeric(raw["value"], errors="coerce"),
    }).dropna()
    df = df[(df["date"] >= "1991-01-01") & df["yield_percent"].between(-99.99, 100)]
    df = df.drop_duplicates(["date", "maturity"], keep="last").sort_values("date")
    if df.empty:
        raise RuntimeError("No valid Treasury yields; the database was not changed.")
    df["date"] = df["date"].dt.date
    return df


if __name__ == "__main__":
    upsert(transform(extract()), "t_bills_yield", ["date", "maturity"], SETUP)
