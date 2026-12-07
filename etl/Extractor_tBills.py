import os
import getpass
import platform
from dotenv import load_dotenv
import requests
import pandas as pd
from sqlalchemy import Date, create_engine
from sqlalchemy.engine import URL

# loading data from .env into system environment
load_dotenv()

# getting data from alphavantage API
url = f"https://www.alphavantage.co/query?function=TREASURY_YIELD&interval=daily&maturity=3month&apikey={os.getenv("ALPHAVANTAGE_API_KEY")}"
r = requests.get(url).json().get("data", [])
df = pd.DataFrame(r)
print(df.info())


# data transform and cleaning
df["date"] = pd.to_datetime(df["date"], errors="coerce")
df = df[df["date"] >= "1991-01-01"]
df["yield_percent"] = pd.to_numeric(df["value"], errors="coerce")
df["maturity"] = "3month"
df = df.dropna(subset=["date", "yield_percent"])[["date", "maturity", "yield_percent"]]
df = df.sort_values(by = "date", ascending = True).reset_index(drop = True)

print("Downloaded data:")
print(df.head())
print(df.info())
print("Total records:", len(df))
print("Successfully imported!")

# Importing data to database
is_mac = platform.system() == "Darwin"

DB_USER = os.getenv("DB_USER", "postgres")
DB_PASSWORD = os.getenv("DB_PASSWORD")
DB_HOST = os.getenv("DB_HOST", "localhost")
DB_PORT = int(os.getenv("DB_PORT", 5432))
DB_NAME = os.getenv("DB_NAME", "etf_analysis")

db_url = URL.create(
    drivername="postgresql+psycopg2",
    username=getpass.getuser() if is_mac else DB_USER,
    password=None if is_mac else DB_PASSWORD,
    host=DB_HOST,
    port=DB_PORT,
    database=DB_NAME,
)

# Creating a SQLAlchemy engine
engine = create_engine(db_url)

df.to_sql(
    name="t_bills_yield",
    con=engine,
    if_exists="replace",
    index=False
)

print(f"Successfully saved {len(df)} rows to PostgreSQL!")
