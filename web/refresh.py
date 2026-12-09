"""Update the website's numbers from Supabase: python web/refresh.py

Runs the same SQL that is inside tableau/etf_analysis.twb, so the website and the
Tableau dashboards always agree. Only reads the database. Writes web/data/market.js.
Needs SUPABASE_DB_URL in .env.
"""
import csv
import json
import os
import re
import xml.etree.ElementTree as ET
from collections import defaultdict
from datetime import date
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import create_engine

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env")
HOLDS = [12, 24, 60, 120]
LEVELS = ["High VIX", "Medium VIX", "Low VIX"]

workbook = ET.parse(ROOT / "tableau" / "etf_analysis.twb").getroot()
params = {c.get("caption"): c for c in workbook.findall(".//datasource[@name='Parameters']/column")}
tickers = [(m.get("value").strip('"'), m.get("alias")) for m in params["Fund or Stock"].iter("member")]


def tableau_sql(datasource, **values):
    """Custom SQL from the workbook, with its parameters filled in."""
    ds = next(d for d in workbook.findall("./datasources/datasource") if d.get("caption") == datasource)
    sql = next(r.text for r in ds.iter("relation") if r.text and r.text.strip())
    for caption, value in values.items():
        name = params[caption.replace("_", " ")].get("name")
        sql = sql.replace(f"<[Parameters].{name}>", f"'{value}'" if isinstance(value, str) else str(value))
    sql = sql.replace("<<", "<").replace(">>", ">")
    if "[Parameters]" in sql:
        raise ValueError(f"A parameter in '{datasource}' was not filled in")
    return sql


url = os.environ["SUPABASE_DB_URL"].replace("postgresql://", "postgresql+psycopg2://", 1)
out = {"updated": date.today().isoformat(), "tickers": tickers, "outcome": {}, "wait": {}}

with create_engine(url).connect() as con:
    def rows(sql):
        return con.exec_driver_sql(sql).mappings().all()

    out["through"] = str(rows("SELECT MAX(date) AS d FROM stock_prices WHERE ticker = 'SPY'")[0]["d"])
    out["vix"] = [[r["m"], round(r["v"], 1)] for r in rows(
        "SELECT TO_CHAR(DATE_TRUNC('month', date), 'YYYY-MM') AS m, MAX(close) AS v "
        "FROM stock_prices WHERE ticker = '^VIX' GROUP BY 1 ORDER BY 1")]

    for ticker, _ in tickers:
        print("Outcome:", ticker)
        cards = {(r["start_mood"], r["holding_months"]): r
                 for r in rows(tableau_sql("Outcomes By Start Mood", Fund_or_Stock=ticker))}
        for hold in HOLDS:
            lines = defaultdict(dict)
            for r in rows(tableau_sql("VIX Simulation", Fund_or_Stock=ticker, Holding_Period=hold)):
                lines[r["vix_level"]][round(r["years"] * 12)] = round(r["typical_growth"], 4)
            entry = {}
            for level, mood in zip(LEVELS, ["Fear", "Normal", "Calm"]):
                card = cards[(mood, hold)]
                entry[level] = {
                    "path": [lines[level][m] for m in range(hold + 1)], "n": card["starts"],
                    "bad": round(1 + card["bad_case_return"], 8), "mid": round(1 + card["typical_return"], 8),
                    "good": round(1 + card["good_case_return"], 8), "won": round(float(card["pct_made_money"]), 4)}
            out["outcome"][f"{ticker}|{hold}"] = entry

    print("Invest now or wait")
    for limit in (15, 20, 25):
        for mix in ("SPY", "60-40", "50-50", "QQQ"):
            for shown in ("All start dates", "Had to wait"):
                res = rows(tableau_sql("Invest Now vs Wait", VIX_Threshold=float(limit), Portfolio=mix, Start_Dates=shown))
                path = {s: [round(r["value_per_dollar"], 4) for r in sorted(res, key=lambda r: r["years"]) if r["strategy"] == s]
                        for s in ("Invest now", "Wait for VIX")}
                f = res[0]
                out["wait"][f"{limit}|{mix}|{shown}"] = {
                    "now": path["Invest now"], "wait": path["Wait for VIX"], "n": f["starts"],
                    "days": float(f["typical_wait_days"]), "hit": round(f["hit_rate"], 4), "won": round(f["wait_win_rate"], 4),
                    "nowEnd": round(f["now_end"], 8), "waitEnd": round(f["wait_end"], 8)}

    print("Portfolio risk")
    out["risk"] = [{
        "mix": r["allocation"], "hold": r["horizon_months"], "mood": r["start_mood"],
        "low": round(r["ending_p05"] / r["initial_investment"], 8), "mid": round(r["ending_median"] / r["initial_investment"], 8),
        "high": round(r["ending_p95"] / r["initial_investment"], 8), "drop": round(r["max_drawdown_p95"], 4),
        "sharpe": round(r["sharpe_ratio"], 3)} for r in rows("SELECT * FROM portfolio_risk")]

# Same file the Investment Growth workbook uses (made by notebooks/tableau_monthly_data.py).
growth = defaultdict(lambda: {"Lump Sum": {}, "Spread Over One Month": {}})
with open(ROOT / "data" / "investment_paths.csv", newline="") as f:
    for r in csv.DictReader(f):
        growth[f"{r['Asset']}|{r['Start Date']}"][r["Strategy"]][int(r["Month"])] = \
            round(float(r["Investment Value"]) / float(r["Investment Amount"]), 4)
out["growth"] = {k: [[v[s][m] for m in sorted(v[s])] for s in ("Lump Sum", "Spread Over One Month")] for k, v in growth.items()}

if len(out["risk"]) != 64 or any(len(v["now"]) != 121 for v in out["wait"].values()):
    raise SystemExit("Some results are missing; data/market.js was not changed.")
target = Path(__file__).parent / "data" / "market.js"
target.write_text("// Made by web/refresh.py. Do not edit by hand.\nwindow.DATA = " + json.dumps(out, separators=(",", ":")) + ";\n")
print(f"Saved {target.name} ({target.stat().st_size // 1024} KB), prices through {out['through']}")
