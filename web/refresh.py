"""Update the website's numbers from Supabase: python web/refresh.py

Runs the SQL stored inside tableau/etf_analysis.twb, so the website and the Tableau
dashboards always agree. Only reads the database. Writes data/market.js.
"""
import csv
import xml.etree.ElementTree as ET
from collections import defaultdict

from common import ROOT, get_engine, today, write_js

HOLDS = [12, 24, 60, 120]
MOODS = {"High VIX": "Fear", "Medium VIX": "Normal", "Low VIX": "Calm"}
LIMITS = [15, 20, 25]
MIXES = ["SPY", "60-40", "50-50", "QQQ"]
START_DATES = ["All start dates", "Had to wait"]

workbook = ET.parse(ROOT / "tableau" / "etf_analysis.twb").getroot()
params = {c.get("caption"): c for c in workbook.findall(".//datasource[@name='Parameters']/column")}


def tableau_sql(datasource, **values):
    """Custom SQL from the workbook, with its parameters filled in."""
    source = next(d for d in workbook.findall("./datasources/datasource") if d.get("caption") == datasource)
    sql = next(r.text for r in source.iter("relation") if r.text and r.text.strip())
    for caption, value in values.items():
        name = params[caption.replace("_", " ")].get("name")
        sql = sql.replace(f"<[Parameters].{name}>", f"'{value}'" if isinstance(value, str) else str(value))
    sql = sql.replace("<<", "<").replace(">>", ">")
    if "[Parameters]" in sql:
        raise ValueError(f"A parameter in '{datasource}' was not filled in")
    return sql


def vix_by_month(query):
    rows = query("SELECT TO_CHAR(DATE_TRUNC('month', date), 'YYYY-MM') AS month, MAX(close) AS vix "
                 "FROM stock_prices WHERE ticker = '^VIX' GROUP BY 1 ORDER BY 1")
    return [[r["month"], round(r["vix"], 1)] for r in rows]


def outcomes(query, ticker):
    """Growth of $1 by VIX level on the start day, for each holding period."""
    cards = {(r["start_mood"], r["holding_months"]): r
             for r in query(tableau_sql("Outcomes By Start Mood", Fund_or_Stock=ticker))}
    result = {}
    for hold in HOLDS:
        paths = defaultdict(dict)
        for r in query(tableau_sql("VIX Simulation", Fund_or_Stock=ticker, Holding_Period=hold)):
            paths[r["vix_level"]][round(r["years"] * 12)] = round(r["typical_growth"], 4)
        result[f"{ticker}|{hold}"] = {level: {
            "path": [paths[level][m] for m in range(hold + 1)],
            "n": cards[mood, hold]["starts"],
            "bad": round(1 + cards[mood, hold]["bad_case_return"], 8),
            "mid": round(1 + cards[mood, hold]["typical_return"], 8),
            "good": round(1 + cards[mood, hold]["good_case_return"], 8),
            "won": round(float(cards[mood, hold]["pct_made_money"]), 4),
        } for level, mood in MOODS.items()}
    return result


def now_or_wait(query, limit, mix, start_dates):
    rows = query(tableau_sql("Invest Now vs Wait", VIX_Threshold=float(limit), Portfolio=mix, Start_Dates=start_dates))
    rows = sorted(rows, key=lambda r: r["years"])

    def path(strategy):
        return [round(r["value_per_dollar"], 4) for r in rows if r["strategy"] == strategy]

    summary = rows[0]
    return {
        "now": path("Invest now"), "wait": path("Wait for VIX"), "n": summary["starts"],
        "days": float(summary["typical_wait_days"]), "hit": round(summary["hit_rate"], 4),
        "won": round(summary["wait_win_rate"], 4),
        "nowEnd": round(summary["now_end"], 8), "waitEnd": round(summary["wait_end"], 8),
    }


def portfolio_risk(query):
    return [{
        "mix": r["allocation"], "hold": r["horizon_months"], "mood": r["start_mood"],
        "low": round(r["ending_p05"] / r["initial_investment"], 8),
        "mid": round(r["ending_median"] / r["initial_investment"], 8),
        "high": round(r["ending_p95"] / r["initial_investment"], 8),
        "drop": round(r["max_drawdown_p95"], 4), "sharpe": round(r["sharpe_ratio"], 3),
    } for r in query("SELECT * FROM portfolio_risk")]


def lump_sum_paths():
    """Growth of $1 all at once and spread over a month, from the file behind the Tableau workbook."""
    paths = defaultdict(lambda: {"Lump Sum": {}, "Spread Over One Month": {}})
    with open(ROOT / "data" / "investment_paths.csv", newline="") as f:
        for r in csv.DictReader(f):
            growth = float(r["Investment Value"]) / float(r["Investment Amount"])
            paths[f"{r['Asset']}|{r['Start Date']}"][r["Strategy"]][int(r["Month"])] = round(growth, 4)
    return {start: [[path[m] for m in sorted(path)] for path in both.values()] for start, both in paths.items()}


def main():
    tickers = [(m.get("value").strip('"'), m.get("alias")) for m in params["Fund or Stock"].iter("member")]
    out = {"updated": today(), "tickers": tickers, "outcome": {}, "wait": {}}

    with get_engine().connect() as connection:
        def query(sql):
            return connection.exec_driver_sql(sql).mappings().all()

        out["through"] = str(query("SELECT MAX(date) AS d FROM stock_prices WHERE ticker = 'SPY'")[0]["d"])
        out["vix"] = vix_by_month(query)
        for ticker, _ in tickers:
            print("Outcome:", ticker)
            out["outcome"] |= outcomes(query, ticker)
        print("Invest now or wait")
        for limit in LIMITS:
            for mix in MIXES:
                for start_dates in START_DATES:
                    out["wait"][f"{limit}|{mix}|{start_dates}"] = now_or_wait(query, limit, mix, start_dates)
        print("Portfolio risk")
        out["risk"] = portfolio_risk(query)

    out["growth"] = lump_sum_paths()
    if len(out["risk"]) != 64 or any(len(v["now"]) != 121 for v in out["wait"].values()):
        raise SystemExit("Some results are missing; data/market.js was not changed.")
    write_js("market", "DATA", out)


if __name__ == "__main__":
    main()
