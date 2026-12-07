-- Shared input tables for Buy the Fear? (same columns as Extractor.py and Extractor_tBills.py).
-- Safe to re-run: creates the tables only if they are missing.

CREATE TABLE IF NOT EXISTS stock_prices (
    date       date             NOT NULL,
    ticker     text             NOT NULL,
    open       double precision,
    high       double precision,
    low        double precision,
    close      double precision,
    adj_close  double precision,
    volume     bigint,
    PRIMARY KEY (date, ticker)
);

CREATE TABLE IF NOT EXISTS t_bills_yield (
    date           date             NOT NULL,
    maturity       text             NOT NULL,
    yield_percent  double precision,
    PRIMARY KEY (date, maturity)
);
