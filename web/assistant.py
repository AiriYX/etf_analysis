"""The Ask AI assistant: Google Gemini, answering only from this project's results.

Gemini reads the question and picks which lookups to run. The lookups below read the
numbers made by refresh.py and forecast.py and do all the arithmetic, so the model
never has to calculate or remember a figure.
"""
import json
import math
import os
import time

import requests

from common import read_js

API_URL = "https://generativelanguage.googleapis.com/v1beta/interactions"
MAX_ROUNDS = 8
DEFAULT_AMOUNT = 50_000

INSTRUCTIONS = """You are the assistant on "Buy the Fear?", a student project that tests whether
beginner investors should wait for the VIX (the market's fear index) to fall before buying.

Rules:
- Use the lookup tools before giving any figure about markets or investments. Every number you
  state must come from a tool result or the user's question. Never use figures from memory.
- If the tools do not cover a question, say the project did not test it, and name something close that it did.
- When you give the forecast, also say how often it was right compared with plain history.
- These are past results and simulations, not promises. Do not tell the user what they personally should buy or sell.
- Start with the answer, in plain words a beginner understands. Use at most 120 words.
- When you compare portfolios, always say which market conditions at the start the result covers.
- Plain text only, with **double asterisks** around the one or two key figures. No lists, headings or tables."""

MARKET, FORECAST = read_js("market"), read_js("forecast")
NAMES = dict(MARKET["tickers"])
MIXES = {"SPY": "100% SPY", "60-40": "60% SPY / 40% QQQ", "50-50": "50% SPY / 50% QQQ", "QQQ": "100% QQQ"}

MARKETS = {"All": "all conditions: calm, normal and high VIX together", "Calm": "calm, VIX under 15",
           "Normal": "normal, VIX 15 to 30", "Fear": "high VIX, over 30"}


class AssistantError(Exception):
    """A problem that can be shown to the user as it is."""


def dollars(growth, amount):
    return f"${growth * amount:,.0f}"


def percent(share):
    return f"{share:.0%}"


def market_today():
    level, vs_year = (FORECAST["now"][name] for name in FORECAST["features"])
    mood = "high fear" if level > 30 else "normal" if level >= 15 else "calm"
    return {"date": FORECAST["through"], "vix": level, "mood": mood,
            "vix_vs_its_past_year_median": f"{math.exp(vs_year) - 1:+.0%}", "prices": FORECAST["price"]}


def invest_now_or_wait(vix_limit, portfolio, amount=DEFAULT_AMOUNT):
    r = MARKET["wait"][f"{vix_limit}|{portfolio}|All start dates"]
    return {"test": f"Invest now, or wait up to 12 months for the VIX to fall below {vix_limit}, then hold to year 10",
            "portfolio": MIXES[portfolio], "market_at_start": "all conditions: calm, normal and high VIX together",
            "invested": dollars(1, amount), "average_value_invest_now": dollars(r["nowEnd"], amount),
            "average_value_after_waiting": dollars(r["waitEnd"], amount),
            "average_cost_of_waiting": dollars(r["nowEnd"] - r["waitEnd"], amount),
            "waiting_won": percent(r["won"]), "vix_fell_in_time": percent(r["hit"]),
            "typical_wait_days": r["days"], "start_dates_tested": r["n"]}


def buy_by_fear_level(ticker, years, amount=DEFAULT_AMOUNT):
    levels = MARKET["outcome"][f"{ticker}|{int(years) * 12}"]
    meaning = {"High VIX": "fear, VIX over 30", "Medium VIX": "normal, VIX 15 to 30", "Low VIX": "calm, VIX under 15"}
    return {"test": f"{NAMES[ticker]} held for {years} years, by the VIX on the day it was bought",
            "invested": dollars(1, amount),
            **{meaning[level]: {"typical": dollars(r["mid"], amount), "bad_case_10th_percentile": dollars(r["bad"], amount),
                                "good_case_90th_percentile": dollars(r["good"], amount),
                                "made_money": percent(r["won"]), "days_tested": r["n"]} for level, r in levels.items()}}


def lump_sum_or_spread(fund, start_month, months_held, amount=DEFAULT_AMOUNT):
    months = int(months_held)
    start = next((s for s in MARKET["growth"] if s.startswith(f"{fund}|{start_month}")), None)
    result = {"long_run_test": "60/40 SPY/QQQ over 10 years: all at once beat 12 monthly payments in 152 of 212 start months (72%), calm and high-VIX starts together"}
    if not start or len(MARKET["growth"][start][0]) <= months:
        return result | {"this_start_month": f"No {months}-month result for {fund} from {start_month}"}
    at_once, spread = (path[months] for path in MARKET["growth"][start])
    return result | {"this_start_month": {
        "fund": fund, "start": start.split("|")[1], "months_held": months, "invested": dollars(1, amount),
        "all_at_once": dollars(at_once, amount), "spread_over_first_month": dollars(spread, amount)}}


def portfolio_risk(portfolio, months_held, market="All", amount=DEFAULT_AMOUNT):
    r = next(r for r in MARKET["risk"] if (r["mix"], r["hold"], r["mood"]) == (MIXES[portfolio], int(months_held), market))
    return {"test": "10,000 simulations built from real returns since 1999", "portfolio": MIXES[portfolio],
            "months_held": months_held, "market_at_start": MARKETS[market], "invested": dollars(1, amount),
            "typical": dollars(r["mid"], amount), "bad_case_5th_percentile": dollars(r["low"], amount),
            "good_case_95th_percentile": dollars(r["high"], amount),
            "drop_in_worst_1_of_20": percent(r["drop"]), "sharpe_ratio_all_conditions": r["sharpe"]}


def forecast(fund, years, amount=DEFAULT_AMOUNT):
    today, score, price = FORECAST["today"][str(years)], FORECAST["score"][str(years)][fund], FORECAST["price"][fund]

    def spread(growths):
        return {name: {"value": dollars(g, amount), "share_price": dollars(g, price)}
                for name, g in zip(["bad_case_10th_percentile", "typical", "good_case_90th_percentile"], growths)}

    return {"method": "k-nearest neighbors: the 20 past months whose VIX was most like today's", "fund": fund,
            "made_on_prices_through": FORECAST["through"], "target_year": FORECAST["year"][str(years)],
            "invested": dollars(1, amount), "model": spread(today["range"][fund]), "plain_history": spread(today["base"][fund]),
            "accuracy_since_2004": {"months_tested": score["n"], "model_range_was_right": percent(score["insideModel"]),
                                    "plain_history_range_was_right": percent(score["insideBase"]), "goal": "80%"}}


AMOUNT = {"type": "number", "description": f"Dollars invested. Use {DEFAULT_AMOUNT} if the user gives no amount."}
FUND = {"type": "string", "enum": ["SPY", "QQQ"]}
PORTFOLIO = {"type": "string", "enum": list(MIXES), "description": "SPY, QQQ, or a SPY-QQQ mix such as 60-40"}


def options(values, description=""):
    return {"type": "string", "enum": [str(v) for v in values], "description": description}


# function: (label shown on the page, when Gemini should use it, its inputs)
TOOLS = {
    market_today: ("Today's market", "The latest VIX, what it means, and SPY and QQQ prices in the project's data.", {}),
    invest_now_or_wait: ("Now or wait?", "Compare investing right away with waiting for the VIX to fall.",
                         {"vix_limit": options([15, 20, 25], "Wait until the VIX is below this"), "portfolio": PORTFOLIO, "amount": AMOUNT}),
    buy_by_fear_level: ("Buying in fear", "What buying a fund or stock on high, normal and low VIX days led to.",
                        {"ticker": options(NAMES, "; ".join(f"{t}: {n}" for t, n in NAMES.items())),
                         "years": options([1, 2, 5, 10], "Years held"), "amount": AMOUNT}),
    lump_sum_or_spread: ("All at once?", "Compare investing all at once with spreading it out, including one real start month.",
                         {"fund": FUND, "start_month": {"type": "string", "description": "YYYY-MM, from 1999-03. Use 2008-07 if none is given."},
                          "months_held": options([6, 12, 24]), "amount": AMOUNT}),
    portfolio_risk: ("How bad can it get?", "Simulated bad, typical and good results and the largest likely drop.",
                     {"portfolio": PORTFOLIO, "months_held": options([6, 12, 24, 120]),
                      "market": options(["All", "Calm", "Normal", "Fear"], "VIX level at the start. All means any."), "amount": AMOUNT}),
    forecast: ("ML forecast", "The project's machine learning forecast for SPY or QQQ from today, and how accurate it has been.",
               {"fund": FUND, "years": options([1, 2, 3, 4, 5], "Years ahead"), "amount": AMOUNT}),
}
FUNCTIONS = {f.__name__: f for f in TOOLS}
DECLARATIONS = [{"type": "function", "name": f.__name__, "description": description,
                 "parameters": {"type": "object", "properties": inputs, "required": list(inputs)}}
                for f, (_, description, inputs) in TOOLS.items()]


def run_lookup(name, arguments):
    try:
        return FUNCTIONS[name](**arguments)
    except (KeyError, TypeError, ValueError, StopIteration):
        return {"error": "The project has no result for that combination."}


def call_gemini(steps):
    """Send the conversation to Gemini. Busy or failed servers get two more tries."""
    for wait in (2, 5, None):
        response = post_to_gemini(steps)
        if response.ok or response.status_code < 500 or wait is None:
            break
        time.sleep(wait)
    if response.ok:
        return response.json()["steps"]
    print(f"Gemini error {response.status_code}: {response.text[:500]}")
    if "API_KEY_INVALID" in response.text or response.status_code in (401, 403):
        raise AssistantError("Gemini did not accept the key. Check GEMINI_API_KEY in .env.")
    if response.status_code == 429:
        raise AssistantError("Gemini's usage limit was reached. Wait a minute and try again.")
    if response.status_code == 503:
        raise AssistantError("Gemini is busy right now. Try again in a minute.")
    raise AssistantError(f"Gemini had a problem (error {response.status_code}). Try again.")


def post_to_gemini(steps):
    key = os.getenv("GEMINI_API_KEY")
    if not key:
        raise AssistantError("No Gemini key yet. Add GEMINI_API_KEY to .env, then restart the server.")
    try:
        return requests.post(API_URL, timeout=60, headers={"x-goog-api-key": key, "Api-Revision": "2026-05-20"}, json={
            "model": os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite"), "store": False, "input": steps,
            "system_instruction": INSTRUCTIONS, "tools": DECLARATIONS, "generation_config": {"thinking_level": "low"}})
    except requests.RequestException:
        raise AssistantError("Could not reach Gemini. Check the internet connection and try again.") from None


def ask(question, history):
    """Answer one question. Returns the answer, the lookups behind it, and the updated history."""
    steps = [*history, {"type": "user_input", "content": [{"type": "text", "text": question}]}]
    lookups = []
    for _ in range(MAX_ROUNDS):
        reply = call_gemini(steps)
        steps += reply  # Gemini needs its own steps back unchanged to continue the conversation.
        calls = [s for s in reply if s["type"] == "function_call"]
        if not calls:
            answer = "".join(part.get("text", "") for s in reply if s["type"] == "model_output" for part in s.get("content", []))
            if not answer.strip():
                break
            return {"answer": answer.strip(), "lookups": lookups, "history": steps}
        for call in calls:
            result = run_lookup(call["name"], call.get("arguments") or {})
            if "error" not in result:
                lookups.append({"label": TOOLS[FUNCTIONS[call["name"]]][0], "result": result})
            steps.append({"type": "function_result", "name": call["name"], "call_id": call["id"],
                          "result": [{"type": "text", "text": json.dumps(result)}]})
    raise AssistantError("Gemini did not finish an answer. Try asking in a different way.")
