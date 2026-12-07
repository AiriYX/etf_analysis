"""Create monthly investment paths for Tableau.

Output columns:
Start Date, Month, Strategy, Investment Amount, Monthly Return,
Investment Value, Asset

Compares a $10,000 lump-sum investment with the same $10,000 spread
across trading days in the first calendar month. Uninvested cash earns
no interest. No t_bills_yield table is required.
"""

from pathlib import Path

import numpy as np
import pandas as pd
from sqlalchemy import create_engine
from sqlalchemy.engine import URL

# ==========================================
# 0. SUPABASE CONNECTION
# ==========================================
db_url = URL.create(
    drivername="postgresql+psycopg2",
    username="postgres.ytregijgmlpihalrcgnk",
    password="",
    host="aws-2-us-east-1.pooler.supabase.com",
    port=5432,
    database="postgres",
    query={"sslmode": "require"},
)
engine = create_engine(db_url)

# ==========================================
# 1. SETTINGS
# ==========================================
TOTAL_BUDGET = 10_000.0
MAX_MONTHS = 24
ASSETS = ["SPY", "QQQ"]
OUTPUT_FILE = Path(__file__).resolve().parent.parent / "data" / "investment_paths.csv"

# ==========================================
# 2. LOAD STOCK PRICE DATA ONLY
# ==========================================
stocks_df = pd.read_sql(
    "SELECT date, ticker, adj_close FROM public.stock_prices;",
    con=engine,
    parse_dates=["date"],
)
engine.dispose()

if stocks_df.empty:
    raise ValueError("The stock_prices table contains no data.")

stocks_df["ticker"] = stocks_df["ticker"].astype(str).str.upper()
stocks_df = stocks_df[stocks_df["ticker"].isin(ASSETS)]

prices = stocks_df.pivot_table(
    index="date", columns="ticker", values="adj_close", aggfunc="last"
).sort_index()

missing_assets = [asset for asset in ASSETS if asset not in prices.columns]
if missing_assets:
    raise ValueError(f"Missing ticker data in stock_prices: {missing_assets}")

prices = prices.dropna(subset=ASSETS)
if prices.empty:
    raise ValueError("No dates have valid prices for both SPY and QQQ.")

# First trading day of each calendar month is the historical start date.
monthly_starts = prices.groupby(prices.index.to_period("M")).head(1)

# Last available trading-day price of each calendar month is the valuation price.
month_ends = prices.groupby(prices.index.to_period("M")).tail(1)
month_ends.index = month_ends.index.to_period("M")

# ==========================================
# 3. BUILD MONTHLY ROWS FOR TABLEAU
# ==========================================
records = []

for start_date, start_row in monthly_starts.iterrows():
    start_period = start_date.to_period("M")
    available_periods = month_ends.index[month_ends.index >= start_period]
    if len(available_periods) == 0:
        continue

    # Month 1 is the end of the start month; then Month 2, Month 3, etc.
    selected_periods = available_periods[:MAX_MONTHS]
    first_month_end = start_period.to_timestamp(how="end").normalize()

    # Trading-day prices during the start month, used for the one-month spread.
    first_month_prices = prices.loc[
        (prices.index >= start_date)
        & (prices.index.to_period("M") == start_period)
    ]
    if first_month_prices.empty:
        continue

    for asset in ASSETS:
        initial_price = float(start_row[asset])
        if not np.isfinite(initial_price) or initial_price <= 0:
            continue

        # Lump Sum: invest the entire budget on the start date.
        lump_sum_shares = TOTAL_BUDGET / initial_price

        # Spread Over One Month: invest equal amounts on each trading day
        # in the start month. Remaining cash earns no interest.
        contribution = TOTAL_BUDGET / len(first_month_prices)
        periodic_shares = 0.0
        cash = TOTAL_BUDGET
        for daily_price in first_month_prices[asset].astype(float):
            invest_now = min(contribution, cash)
            periodic_shares += invest_now / daily_price
            cash -= invest_now

        # Month 0 is the initial $10,000 budget for both strategies.
        previous_values = {
            "Lump Sum": TOTAL_BUDGET,
            "Spread Over One Month": TOTAL_BUDGET,
        }
        for strategy in previous_values:
            records.append({
                "Start Date": start_date,
                "Month": 0,
                "Strategy": strategy,
                "Investment Amount": TOTAL_BUDGET,
                "Monthly Return": 0.0,
                "Investment Value": TOTAL_BUDGET,
                "Asset": asset,
            })

        for month_number, period in enumerate(selected_periods, start=1):
            valuation_price = float(month_ends.loc[period, asset])
            current_values = {
                "Lump Sum": lump_sum_shares * valuation_price,
                "Spread Over One Month": periodic_shares * valuation_price + cash,
            }

            for strategy, current_value in current_values.items():
                previous_value = previous_values[strategy]
                monthly_return = (
                    current_value / previous_value - 1.0
                    if previous_value != 0 else 0.0
                )
                records.append({
                    "Start Date": start_date,
                    "Month": month_number,
                    "Strategy": strategy,
                    "Investment Amount": TOTAL_BUDGET,
                    "Monthly Return": monthly_return,
                    "Investment Value": current_value,
                    "Asset": asset,
                })
                previous_values[strategy] = current_value

# ==========================================
# 4. EXPORT ONE TABLEAU-READY CSV
# ==========================================
output = pd.DataFrame(records)
if output.empty:
    raise ValueError("No monthly investment paths were generated. Check stock_prices data.")

output = output[
    [
        "Start Date",
        "Month",
        "Strategy",
        "Investment Amount",
        "Monthly Return",
        "Investment Value",
        "Asset",
    ]
].sort_values(["Asset", "Start Date", "Strategy", "Month"]).reset_index(drop=True)

output.to_csv(OUTPUT_FILE, index=False, date_format="%Y-%m-%d", float_format="%.6f")

print("Export complete:")
print(f"File: {OUTPUT_FILE}")
print(f"Rows: {len(output):,}")
print(f"Assets: {', '.join(sorted(output['Asset'].unique()))}")
print(f"Start dates: {output['Start Date'].nunique():,}")
