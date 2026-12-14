# Buy the Fear?

**Should investors wait for the VIX (the market's "fear index") to fall before investing?**

CSC 46000 term project, Fall 2026. We compare SPY and QQQ using market data from 1999 to today.

## What we found so far

**Waiting did not pay off on average.** We compared investing $50,000 right away with waiting up to 12 months for the VIX to fall below a chosen level, then holding until year 10.

| 100% SPY, average after 10 years | Invest now | Wait | Waiting won on |
|---|---|---|---|
| VIX below 15 | $130,639 | $128,447 | 22% of start dates |
| VIX below 20 | $130,639 | $127,094 | 8% of start dates |
| VIX below 25 | $130,639 | $129,364 | 4% of start dates |

These use 214 monthly start dates, with cash earning 0% while waiting. Adding Treasury bill interest did not change the conclusion. Source: [vix_entry_timing.ipynb](notebooks/vix_entry_timing.ipynb).

The start dates overlap, so they are not independent tests. Past results do not predict future returns, and this is not financial advice.

## How it works

```mermaid
flowchart LR
    A[Yahoo Finance<br/>SPY, QQQ, VIX] --> B[etl/<br/>Python loaders]
    T[Alpha Vantage<br/>Treasury yields] --> B
    B --> C[(Supabase<br/>PostgreSQL)]
    C --> D[notebooks/<br/>Analysis]
    C --> E[tableau/<br/>VIX dashboards]
    D --> F[Lump sum vs. periodic<br/>dashboard]
```

## What's in each folder

| Folder | What it holds |
|---|---|
| [etl/](etl) | Table schema and the scripts that download prices and Treasury yields |
| [notebooks/](notebooks) | Lump sum vs. periodic analysis, VIX entry timing, and the script that prepares Tableau data |
| [tableau/](tableau) | `pickadayrevised.twbx` (the VIX dashboards published to Tableau Public), `etf_analysis.twb` (earlier version, also read by `web/refresh.py`), `etf_analysis_interactive.twb` (earlier interactive version), `portfolio_risk.twb` (portfolio risk) and `Lumpsum_periodic_compare.twbx` (lump sum vs. periodic) |
| [web/](web) | Project website: dashboards, the machine learning forecast, and Ask AI (Google Gemini) |
| [data/](data) | Generated CSV behind the lump sum vs. periodic dashboard |
| [docs/archive/](docs/archive) | Early planning documents from a previous project idea |

## Open the dashboards

1. Install Tableau Desktop.
2. Open `tableau/pickadayrevised.twbx`. It includes its data, so no password is needed. Refreshing the data needs the Supabase password (ask team lead).
3. Start with these three tabs:
   - **Pick a Day:** choose a day to see how an investment made then turned out.
   - **Outcome Dashboard:** pick a fund or stock, VIX level, amount and holding period to see what happened historically.
   - **Should I Wait?:** compare investing now with waiting for the VIX to fall.

`tableau/Lumpsum_periodic_compare.twbx` also opens without a password.

## Run the code

```bash
pip install -r requirement.txt
```

Create a file named `.env` in the main folder. It is ignored by Git; never commit it.

```
SUPABASE_DB_URL=postgresql://USER:PASSWORD@HOST:5432/postgres
DB_USER=
DB_PASSWORD=
DB_HOST=
DB_PORT=5432
DB_NAME=postgres
ALPHAVANTAGE_API_KEY=
GEMINI_API_KEY=
```

| Script | What it does |
|---|---|
| `python etl/Extractor.py` | Loads SPY, QQQ and VIX prices. Uses Supabase if `SUPABASE_DB_URL` is set, otherwise the `DB_*` database |
| `python etl/Extractor_tBills.py` | Loads 3-month Treasury yields |
| `python etl/load_extra_prices.py` | Loads the extra funds and stocks for the Outcome Dashboard |
| `python notebooks/tableau_monthly_data.py` | Rebuilds `data/investment_paths.csv` for the lump sum dashboard |
| `python web/refresh.py` | Rebuilds the website's numbers from the database |
| `python web/forecast.py` | Retrains and re-tests the forecast model, then updates the website |
| `python web/server.py` | Opens the website with Ask AI at `localhost:8000` |

## Where machine learning and AI are used

| | Forecast | Ask AI |
|---|---|---|
| What it is | Machine learning: k-nearest neighbors | Generative AI: Google Gemini |
| What it does | Predicts a range for SPY and QQQ from the VIX | Explains our results in plain words |
| Where its numbers come from | Past months with a similar VIX | Lookups into our own tested results |
| Code | `web/forecast.py` | `web/assistant.py` |

Gemini does not predict prices. It may have seen past market results in its training data, so it could not be tested fairly on the past.

To turn on Ask AI, create a free key at [Google AI Studio](https://aistudio.google.com/apikey), add it to `.env` as `GEMINI_API_KEY`, and run `python web/server.py`.

## Run it with Docker

Install Docker Desktop, then run this in the main folder:

```bash
docker compose up --build
```

It starts a local PostgreSQL database, creates the tables and loads SPY, QQQ and VIX prices. Treasury yields load too if `ALPHAVANTAGE_API_KEY` is in `.env`. It does not touch Supabase.

Connect at `localhost`, port `5433`. The database, user and password are all `etf_analysis`.

To stop it, run `docker compose down`. Your data is kept.

## Team

| Workstream | Python | Tableau |
|---|---|---|
| 1. Lump sum vs. periodic | J.S. | B.C. |
| 2. VIX and entry timing | E.F. | A.W. |
| 3. Portfolio returns and risk | S. | A. |
| A/B testing | E.F. | |
