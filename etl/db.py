"""Database connection and upsert shared by the ETL scripts."""
import os
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import URL, create_engine, text
from sqlalchemy.dialects.postgresql import insert

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

PRICE_TABLE = """CREATE TABLE IF NOT EXISTS {} (
    date date NOT NULL, ticker text NOT NULL,
    open double precision, high double precision, low double precision,
    close double precision, adj_close double precision, volume bigint,
    PRIMARY KEY (date, ticker))"""


def get_engine():
    """Use Supabase when SUPABASE_DB_URL is set, otherwise the DB_* settings (Docker)."""
    url = os.getenv("SUPABASE_DB_URL")
    if url:
        return create_engine(url.replace("postgresql://", "postgresql+psycopg2://", 1))
    return create_engine(URL.create(
        drivername="postgresql+psycopg2",
        username=os.getenv("DB_USER", "postgres"),
        password=os.getenv("DB_PASSWORD"),
        host=os.getenv("DB_HOST", "localhost"),
        port=int(os.getenv("DB_PORT", "5432")),
        database=os.getenv("DB_NAME", "etf_analysis"),
    ))


def upsert(df, table, keys, setup):
    """Run the setup SQL, then insert every row, updating rows whose keys already exist."""
    def insert_or_update(pd_table, connection, columns, rows):
        stmt = insert(pd_table.table).values([dict(zip(columns, row)) for row in rows])
        updates = {c: stmt.excluded[c] for c in columns if c not in keys}
        return connection.execute(stmt.on_conflict_do_update(index_elements=keys, set_=updates)).rowcount

    with get_engine().begin() as connection:
        for sql in setup:
            connection.execute(text(sql))
        df.to_sql(table, connection, if_exists="append", index=False, chunksize=1000, method=insert_or_update)
    print(f"Saved {len(df):,} rows to {table}")
