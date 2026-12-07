"""Load extra funds and stocks for the Outcome Dashboard into Supabase (table extra_prices).

Kept apart from stock_prices on purpose: analysis.ipynb pivots every ticker in
stock_prices and drops days with a missing price, so extra tickers would shrink its history.
Safe to re-run: existing rows are updated. Reads SUPABASE_DB_URL from .env.
"""
from pathlib import Path

import pandas as pd
import yfinance as yf
from sqlalchemy import create_engine, text

TICKERS = ["DIA", "IWM", "VTI", "EFA", "AAPL", "MSFT", "AMZN", "NVDA",
           "AMD", "GOOGL", "INTC", "CSCO", "JPM", "KO"]
COLUMNS = ["date", "ticker", "open", "high", "low", "close", "adj_close", "volume"]

env = (Path(__file__).resolve().parent.parent / ".env").read_text().splitlines()
url = next(l.split("=", 1)[1].strip().strip("'\"") for l in env if l.startswith("SUPABASE_DB_URL="))
engine = create_engine(url.replace("postgresql://", "postgresql+psycopg2://", 1))

raw = yf.download(TICKERS, start="1999-01-01", auto_adjust=False, progress=False)
df = raw.stack(level="Ticker", future_stack=True).reset_index()
df.columns = [c.lower().replace(" ", "_") for c in df.columns]
df = df.dropna(subset=["adj_close"])[COLUMNS]
df["date"] = pd.to_datetime(df["date"]).dt.date
df["volume"] = df["volume"].astype("int64")
missing = set(TICKERS) - set(df["ticker"])
if missing:
    raise SystemExit(f"Yahoo returned no data for {sorted(missing)}; nothing was written.")

with engine.begin() as con:
    con.execute(text("""
        CREATE TABLE IF NOT EXISTS extra_prices (
            date date NOT NULL, ticker text NOT NULL,
            open double precision, high double precision, low double precision,
            close double precision, adj_close double precision, volume bigint,
            PRIMARY KEY (date, ticker))"""))
    # Blocks the public Supabase API; the team's database login is not affected.
    con.execute(text("ALTER TABLE extra_prices ENABLE ROW LEVEL SECURITY"))
    con.execute(text("CREATE TEMP TABLE staging (LIKE extra_prices) ON COMMIT DROP"))
    df.to_sql("staging", con, if_exists="append", index=False, method="multi", chunksize=2000)
    updates = ", ".join(f"{c} = EXCLUDED.{c}" for c in COLUMNS[2:])
    con.execute(text(f"INSERT INTO extra_prices SELECT * FROM staging ON CONFLICT (date, ticker) DO UPDATE SET {updates}"))

print(df.groupby("ticker")["date"].agg(["count", "min", "max"]))
