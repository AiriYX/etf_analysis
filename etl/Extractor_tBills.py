import os
from pathlib import Path
from dotenv import load_dotenv
import requests
import pandas as pd
from sqlalchemy import create_engine, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.engine import URL

# loading data from .env into system environment
load_dotenv(Path(__file__).resolve().parent.parent / ".env")

# getting data from alphavantage API
api_key = os.getenv("ALPHAVANTAGE_API_KEY")
if not api_key:
    raise ValueError("ALPHAVANTAGE_API_KEY is missing from .env")
response = requests.get("https://www.alphavantage.co/query", params={
    "function": "TREASURY_YIELD", "interval": "daily",
    "maturity": "3month", "apikey": api_key
}, timeout=30)
response.raise_for_status()
df = pd.DataFrame(response.json().get("data", []))
if df.empty:
    raise RuntimeError("No Treasury yields returned; database was not changed.")


# data transform and cleaning
df["date"] = pd.to_datetime(df["date"], errors="coerce")
df = df[df["date"] >= "1991-01-01"]
df["yield_percent"] = pd.to_numeric(df["value"], errors="coerce")
df["maturity"] = "3month"
df = df.dropna(subset=["date", "yield_percent"])[["date", "maturity", "yield_percent"]]
df = df[df["yield_percent"].between(-99.99, 100)]
df = df.drop_duplicates(["date", "maturity"], keep="last").sort_values("date")
df["date"] = df["date"].dt.date
if df.empty:
    raise RuntimeError("No valid Treasury yields; database was not changed.")

print("Downloaded data:")
print(df.head())
print(df.info())
print("Total records:", len(df))
print("Successfully imported!")

# Importing data to database
db_url = os.getenv("SUPABASE_DB_URL") or URL.create(
    drivername="postgresql+psycopg2",
    username=os.getenv("DB_USER", "postgres"),
    password=os.getenv("DB_PASSWORD"),
    host=os.getenv("DB_HOST", "localhost"),
    port=int(os.getenv("DB_PORT", "5432")),
    database=os.getenv("DB_NAME", "etf_analysis"),
)
engine = create_engine(db_url)

# Preserve the existing table and its keys; update matching dates instead of replacing it.
def upsert_yields(pd_table, connection, keys, data_iter):
    rows = [dict(zip(keys, row)) for row in data_iter]
    if not rows:
        return 0
    stmt = insert(pd_table.table).values(rows)
    stmt = stmt.on_conflict_do_update(
        index_elements=["date", "maturity"],
        set_={"yield_percent": stmt.excluded.yield_percent}
    )
    return connection.execute(stmt).rowcount

with engine.begin() as connection:
    connection.execute(text("""CREATE TABLE IF NOT EXISTS t_bills_yield (
        date date NOT NULL, maturity text NOT NULL, yield_percent double precision,
        PRIMARY KEY (date, maturity))"""))
    # The old loader used if_exists="replace", which may have removed the key.
    # This index restores uniqueness; if existing rows conflict, stop rather than delete them.
    connection.execute(text("""CREATE UNIQUE INDEX IF NOT EXISTS t_bills_yield_date_maturity_uq
        ON t_bills_yield (date, maturity)"""))
    df.to_sql("t_bills_yield", connection, if_exists="append", index=False,
              chunksize=1000, method=upsert_yields)

print(f"Successfully saved {len(df)} rows to PostgreSQL!")
