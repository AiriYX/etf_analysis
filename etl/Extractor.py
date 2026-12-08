import yfinance as yf
import pandas as pd
from sqlalchemy import create_engine, URL
from sqlalchemy.dialects.postgresql import insert
import os
from pathlib import Path
from dotenv import load_dotenv
from sqlalchemy import text

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

#get the require data from yahoo finance api
tickers = ["SPY", "QQQ", "^VIX"]
data = yf.download(
    tickers,
    start="1999-01-01",
    interval="1d",
    auto_adjust=False,
    group_by="ticker"
)
if data.empty:
    raise RuntimeError("No data downloaded!")

#convert data into data that easy for database
frames = []

for ticker in tickers:
    ticker_data = data[ticker].copy()
    ticker_data["Ticker"] = ticker
    frames.append(ticker_data)

df = pd.concat(frames)
df.columns.name = None

#clean data
df.index.name = "Date"
df = df.reset_index()
df = df.dropna(subset=["Close"])
for col in ["Open", "High", "Low", "Close", "Adj Close", "Volume"]:
    df[col] = pd.to_numeric(df[col], errors="coerce")
df = df[(df["Close"] > 0) & ((df["Ticker"] == "^VIX") | (df["Adj Close"] > 0))]
df = df.drop_duplicates(subset=["Date", "Ticker"], keep="last")
if set(tickers) - set(df["Ticker"]):
    raise RuntimeError("One or more tickers returned no valid prices.")

#import data to the database
db_url = os.getenv("SUPABASE_DB_URL") or URL.create(
    drivername="postgresql+psycopg2",
    username=os.getenv("DB_USER", "postgres"),
    password=os.getenv("DB_PASSWORD"),
    host=os.getenv("DB_HOST", "localhost"),
    port=int(os.getenv("DB_PORT", "5432")),
    database=os.getenv("DB_NAME", "etf_analysis"),
)
engine = create_engine(db_url)

df.columns = [
    str(col).lower().replace(" ", "_")
    for col in df.columns
]
df["date"] = pd.to_datetime(df["date"], errors="coerce").dt.date
df = df.dropna(subset=["date"])

# Update existing date/ticker rows instead of creating duplicates.
def upsert_prices(pd_table, connection, keys, data_iter):
    data = [dict(zip(keys, row)) for row in data_iter]
    if not data:
        return 0

    stmt = insert(pd_table.table).values(data)
    stmt = stmt.on_conflict_do_update(
        index_elements=["date", "ticker"],
        set_={key: stmt.excluded[key] for key in keys if key not in ("date", "ticker")}
    )

    result = connection.execute(stmt)
    return result.rowcount

with engine.begin() as connection:
    connection.execute(text("""CREATE TABLE IF NOT EXISTS stock_prices (
        date date NOT NULL, ticker text NOT NULL, open double precision,
        high double precision, low double precision, close double precision,
        adj_close double precision, volume bigint, PRIMARY KEY (date, ticker))"""))
    print("Successfully connected to PostgreSQL!")

    #Since pandas to_sql can't handle duplicate primary key by itself, therefore I create a function to handle it.
    df.to_sql(
        name="stock_prices",
        con=connection,
        if_exists="append",
        index=False,
        chunksize=1000,
        method=upsert_prices
    )

print("Downloaded data:")
print(df.head())
print("Total records:", len(df))
print(f"Successfully imported!")
