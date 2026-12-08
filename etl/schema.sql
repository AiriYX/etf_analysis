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


-- Workstream 3: one row per allocation; historical metrics are not repeated per scenario.
CREATE TABLE IF NOT EXISTS public.portfolio_risk_metrics (
    allocation text PRIMARY KEY,
    spy_weight double precision NOT NULL,
    qqq_weight double precision NOT NULL,
    sharpe_ratio double precision NOT NULL,
    annualized_return double precision NOT NULL,
    annualized_volatility double precision NOT NULL,
    history_start text NOT NULL,
    history_end text NOT NULL,
    history_months integer NOT NULL,
    risk_free_model text NOT NULL,
    data_source text NOT NULL,
    CHECK (spy_weight BETWEEN 0 AND 1 AND qqq_weight BETWEEN 0 AND 1
           AND abs(spy_weight + qqq_weight - 1) < 0.000001)
);

CREATE TABLE IF NOT EXISTS public.portfolio_risk_simulations (
    allocation text REFERENCES public.portfolio_risk_metrics(allocation),
    horizon_months integer NOT NULL CHECK (horizon_months > 0),
    start_mood text NOT NULL CHECK (start_mood IN ('All', 'Calm', 'Normal', 'Fear')),
    initial_investment double precision NOT NULL CHECK (initial_investment > 0),
    n_simulations integer NOT NULL,
    block_months integer NOT NULL,
    seed bigint NOT NULL,
    candidate_blocks integer NOT NULL,
    ending_p05 double precision NOT NULL,
    ending_median double precision NOT NULL,
    ending_p95 double precision NOT NULL,
    max_drawdown_p95 double precision NOT NULL CHECK (max_drawdown_p95 BETWEEN 0 AND 1),
    max_dollar_drawdown_p95 double precision NOT NULL CHECK (max_dollar_drawdown_p95 >= 0),
    PRIMARY KEY (allocation, horizon_months, start_mood),
    CHECK (ending_p05 <= ending_median AND ending_median <= ending_p95)
);

-- Tableau can connect directly to this view or use data/portfolio_risk.csv.
CREATE OR REPLACE VIEW public.portfolio_risk AS
SELECT s.*, m.spy_weight, m.qqq_weight, m.sharpe_ratio, m.annualized_return,
       m.annualized_volatility, m.history_start, m.history_end, m.history_months,
       m.risk_free_model, m.data_source
FROM public.portfolio_risk_simulations s
JOIN public.portfolio_risk_metrics m USING (allocation);
