"""Make data/investment_paths.csv for Tableau: python notebooks/tableau_monthly_data.py

Compares investing $10,000 at once with spreading it evenly over the trading days of the
first month, for every start month. Money not yet invested earns no interest.
"""
import os
from pathlib import Path

import pandas as pd
from dotenv import load_dotenv
from sqlalchemy import create_engine

ROOT = Path(__file__).resolve().parent.parent
OUTPUT_FILE = ROOT / "data" / "investment_paths.csv"
BUDGET = 10_000.0
MAX_MONTHS = 24
ASSETS = ["SPY", "QQQ"]
COLUMNS = ["Start Date", "Month", "Strategy", "Investment Amount", "Monthly Return", "Investment Value", "Asset"]


def load_prices():
    load_dotenv(ROOT / ".env")
    engine = create_engine(os.environ["SUPABASE_DB_URL"].replace("postgresql://", "postgresql+psycopg2://", 1))
    rows = pd.read_sql("SELECT date, ticker, adj_close FROM public.stock_prices WHERE ticker IN ('SPY', 'QQQ')",
                       engine, parse_dates=["date"])
    prices = rows.pivot(index="date", columns="ticker", values="adj_close").sort_index()
    return prices[ASSETS].dropna()


def investment_values(first_month, month_ends):
    """Value of each strategy at the start (month 0) and at every month end."""
    daily_buy = BUDGET / len(first_month)
    shares = {"Lump Sum": BUDGET / first_month.iloc[0], "Spread Over One Month": (daily_buy / first_month).sum()}
    return {strategy: [BUDGET, *(month_ends * count)] for strategy, count in shares.items()}


def build_rows(prices):
    by_month = prices.groupby(prices.index.to_period("M"))
    month_ends = by_month.tail(1)
    rows = []
    for i, (_, first_month) in enumerate(by_month):
        for asset in ASSETS:
            values = investment_values(first_month[asset], month_ends[asset].iloc[i:i + MAX_MONTHS])
            for strategy, path in values.items():
                for month, value in enumerate(path):
                    monthly_return = value / path[month - 1] - 1 if month else 0.0
                    rows.append([first_month.index[0], month, strategy, BUDGET, monthly_return, value, asset])
    return pd.DataFrame(rows, columns=COLUMNS).sort_values(["Asset", "Start Date", "Strategy", "Month"])


def main():
    output = build_rows(load_prices())
    output.to_csv(OUTPUT_FILE, index=False, date_format="%Y-%m-%d", float_format="%.6f")
    print(f"Saved {len(output):,} rows, {output['Start Date'].nunique()} start dates, to {OUTPUT_FILE}")


if __name__ == "__main__":
    main()
