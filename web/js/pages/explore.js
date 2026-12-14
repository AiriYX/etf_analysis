"use strict";
const D = window.DATA;
const MIXES = [["SPY", "All SPY"], ["60-40", "60 SPY / 40 QQQ"], ["50-50", "50 SPY / 50 QQQ"], ["QQQ", "All QQQ"]];
const HOLDS = [[12, "1 year"], [24, "2 years"], [60, "5 years"], [120, "10 years"]];
const STARTS = Object.keys(D.growth).filter(k => k.startsWith("SPY|") && D.growth[k][0].length === 25).map(k => k.slice(4)).sort();
const yearTicks = m => m <= 24 ? Array.from({ length: m / 3 + 1 }, (_, i) => [i * 3, i ? i * 3 + " mo" : "Start"]) : Array.from({ length: m / 12 + 1 }, (_, i) => [i * 12, i ? i + " yr" : "Start"]);
const monthHead = i => i === 0 ? "Start" : i % 12 ? `Month ${i}` : `Year ${i / 12}`;

const state = { amount: 50000, limit: "15", mix: "SPY", shown: "All start dates", ticker: "SPY", hold: "120", asset: "SPY", start: "2008-07-01", keep: "24", years: "120", mood: "All" };

/** Draw lines with a legend. Pointing at a line or its name fades the others. */
function drawLines(series, months, label, onLight = () => {}) {
  let lit = -1;
  const light = i => {
    if (i === lit) return;
    lit = i;
    for (const set of [$("legend").children, $("chart").querySelectorAll(".series")]) [...set].forEach((n, k) => { n.classList.toggle("lit", k === i); n.classList.toggle("dim", i >= 0 && k !== i); });
    onLight(i);
  };
  $("legend").replaceChildren(...series.map((s, i) => {
    const name = el("button", { type: "button" }, key(s), s.name, el("b", {}, usd(s.end ?? s.values.at(-1))));
    name.addEventListener("pointerenter", e => { if (e.pointerType === "mouse") light(i); });
    name.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") light(-1); });
    name.addEventListener("focus", () => { if (name.matches(":focus-visible")) light(i); });
    name.addEventListener("blur", () => light(-1));
    name.addEventListener("click", e => { if (e.pointerType === "touch") light(lit === i ? -1 : i); });
    return name;
  }));
  lineChart($("chart"), { near: light, series, xTicks: yearTicks(months), head: monthHead, format: short, formatFull: usd, label });
  fillTable($("table"), ["", ...series.map(s => s.name)], series[0].values.map((_, i) => i).filter(i => months <= 24 || i % 12 === 0).map(i => [monthHead(i), ...series.map(s => usd(s.values[i]))]));
}
const facts = list => statList($("facts"), list);

const VIEWS = {
  pick: { title: "What if you had invested on any day in history?", note: "", controls: [], tableauOnly: true },
  wait: {
    title: "Invest now, or wait for the VIX to fall?",
    controls: [["limit", "Wait until VIX is below", [["15", "15"], ["20", "20"], ["25", "25"]]], ["mix", "Portfolio", MIXES],
      ["shown", "Market when you start", [["All start dates", "Both calm and high VIX"], ["Had to wait", "Only VIX above your limit"]]]],
    note: "Monthly starts since 1999 · 10-year hold · wait capped at 12 months.",
    draw(a) {
      const r = D.wait[`${state.limit}|${state.mix}|${state.shown}`], gap = (r.nowEnd - r.waitEnd) * a;
      const market = state.shown === "All start dates" ? "calm and high-VIX start months together" : `only months that started with the VIX at ${state.limit} or higher`;
      rich($("result"), `After 10 years, waiting left you with **${usd(Math.abs(gap))} ${gap >= 0 ? "less" : "more"}** on average. This covers **${market}**.`);
      drawLines([{ name: "Invest now", color: COLOR.now, values: r.now.map(v => v * a), end: r.nowEnd * a }, { name: `Wait for VIX below ${state.limit}`, color: COLOR.later, values: r.wait.map(v => v * a), end: r.waitEnd * a }], 120, "Average value over 10 years: invest now and wait");
      facts([["Waiting came out ahead", pct(r.won)], ["VIX fell in time", pct(r.hit)], ["Typical wait", Math.round(r.days) + " days"], ["Start dates tested", r.n]]);
    },
  },
  outcome: {
    title: "What happened to people who bought when it was scary?",
    controls: [["ticker", "Fund or stock", D.tickers], ["hold", "Hold for", HOLDS]],
    note: "Low VIX < 15 · High VIX > 30 · bad/good = 10th/90th percentile.",
    draw(a) {
      const r = D.outcome[`${state.ticker}|${state.hold}`], hi = r["High VIX"], lo = r["Low VIX"], name = D.tickers.find(t => t[0] === state.ticker)[1];
      rich($("result"), `${usd(a)} in ${name} typically became **${usd(hi.mid * a)}** when bought on a high-fear day, and **${usd(lo.mid * a)}** on a calm one.`);
      drawLines([["High VIX", COLOR.high], ["Medium VIX", COLOR.medium, true], ["Low VIX", COLOR.low]].map(([k, color, dash]) => ({ name: k, color, dash, values: r[k].path.map(v => v * a), end: r[k].mid * a })), +state.hold, `Typical value of ${name} by VIX level on the start day`, i => show(["High VIX", "Medium VIX", "Low VIX"][Math.max(0, i)]));
      const show = k => facts([["Start days", k], ["Bad case", usd(r[k].bad * a)], ["Good case", usd(r[k].good * a)], ["Made money", pct(r[k].won)], ["Days tested", r[k].n.toLocaleString("en-US")]]);
      show("High VIX");
    },
  },
  growth: {
    title: "All at once, or spread it out?",
    controls: [["asset", "Fund", [["SPY", "S&P 500 (SPY)"], ["QQQ", "Nasdaq-100 (QQQ)"]]], ["start", "Start month", STARTS.map(s => [s, monthName(s)])], ["keep", "Hold for", [["6", "6 months"], ["12", "12 months"], ["24", "24 months"]]]],
    note: "72% = 60/40 SPY/QQQ, 12 payments, 10 years, 212 start months, calm and high VIX together.",
    draw(a) {
      const start = D.growth[`${state.asset}|${state.start}`] ? state.start : STARTS.find(s => s.slice(0, 7) === state.start.slice(0, 7) && D.growth[`${state.asset}|${s}`]);
      const m = +state.keep, pair = start && D.growth[`${state.asset}|${start}`];
      if (!pair) {
        $("result").textContent = `${state.asset} has no data for ${monthName(state.start)}. Pick a later month.`;
        for (const id of ["legend", "chart", "table", "facts"]) $(id).replaceChildren();
        return;
      }
      const [all, spread] = pair.map(p => p.slice(0, m + 1).map(v => v * a)), gap = all[m] - spread[m];
      rich($("result"), `Starting in ${monthName(state.start)}, **${gap >= 0 ? "all at once" : "spreading it out"}** finished **${usd(Math.abs(gap))}** ahead after ${m} months.`);
      drawLines([{ name: "All at once", color: COLOR.now, values: all }, { name: "Spread over one month", color: COLOR.later, values: spread }], m, "Value over time: all at once and spread over one month");
      facts([["All at once won, long-run test", "72%"], ["Start months won", "152 of 212"]]);
    },
  },
  risk: {
    title: "How bad can it get?",
    controls: [["years", "Hold for", [[6, "6 months"], [12, "1 year"], [24, "2 years"], [120, "10 years"]]], ["mood", "Market when you start", [["All", "All: calm to high VIX"], ["Calm", "Calm (VIX under 15)"], ["Normal", "Normal (15 to 30)"], ["Fear", "High VIX (over 30)"]]]],
    note: "10,000 simulations from real returns since 1999 · 5th/95th percentile · Sharpe ratio always covers all markets.",
    draw(a) {
      const names = { "100% SPY": "All SPY", "100% QQQ": "All QQQ", "60% SPY / 40% QQQ": "60 SPY / 40 QQQ", "50% SPY / 50% QQQ": "50 SPY / 50 QQQ" };
      const rows = MIXES.map(([, name]) => ({ name, ...D.risk.find(r => names[r.mix] === name && r.hold === +state.years && r.mood === state.mood) }));
      const spy = rows[0], qqq = rows[3];
      const market = { All: "in any market (calm or high VIX)", Calm: "in a calm market", Normal: "in a normal market", Fear: "in a high-VIX market" }[state.mood];
      rich($("result"), `Starting **${market}** and holding ${span(+state.years)}, about 1 in 20 simulated paths fell **${pct(spy.drop)} or more** in SPY, and **${pct(qqq.drop)} or more** in QQQ.`);
      $("legend").replaceChildren(el("div", {}, "Bar: bad case to good case"), el("div", {}, "Dot: typical result"), el("div", {}, `Upright line: the ${usd(a)} you put in`));
      rangeChart($("chart"), rows, a, "Simulated ending values by portfolio");
      facts(rows.map(r => [r.name + ": bad-case drop", pct(r.drop)]));
      fillTable($("table"), ["Portfolio", "Bad case", "Typical", "Good case", "Bad-case drop", "Sharpe ratio (all markets)"], rows.map(r => [r.name, usd(r.low * a), usd(r.mid * a), usd(r.high * a), pct(r.drop), r.sharpe.toFixed(2)]));
    },
  },
};

function drawTableau(id) {
  const info = window.DASHBOARDS[id], src = info.tableau && embedUrl(info.tableau), box = $("tableau");
  if (src) {
    if (box.querySelector("iframe")?.src !== new URL(src).href) box.replaceChildren(tableauFrame(src, VIEWS[id].title), el("a", { href: info.tableau, target: "_blank", rel: "noopener" }, "Open in Tableau Public"));
    fitTableau();
    return;
  }
  const card = el("div", { className: "empty" }, el("h3", {}, info.tableau ? "This Tableau link doesn't work" : "Tableau view not linked yet"),
    el("p", {}, `Dashboard owner: ${info.owner} Paste the Tableau Public address into web/data/dashboards.js to show it here.`));
  if (info.file) card.append(el("a", { href: "https://github.com/AiriYX/etf_analysis/blob/main/tableau/" + info.file, target: "_blank", rel: "noopener" }, "Get the Tableau workbook"));
  box.replaceChildren(card);
}

let tab = "pick", view = "web";
function controls() {
  $("controls").replaceChildren(amountInput(state.amount, v => { state.amount = v; draw(); }, { live: true }), ...VIEWS[tab].controls.map(([name, label, options]) => {
    const select = el("select", {}, ...options.map(([value, text]) => el("option", { value }, text)));
    select.value = state[name];
    select.addEventListener("change", () => { state[name] = select.value; draw(); });
    return el("label", {}, label, select);
  }));
}
function draw() {
  hideTip();
  const only = VIEWS[tab].tableauOnly;
  document.querySelector(".switch").hidden = !!only;
  if (only) { $("web").hidden = true; $("tableau").hidden = false; drawTableau(tab); return; }
  $("web").hidden = view !== "web"; $("tableau").hidden = view === "web";
  $("view-web").setAttribute("aria-pressed", view === "web"); $("view-tableau").setAttribute("aria-pressed", view !== "web");
  view === "web" ? VIEWS[tab].draw(state.amount) : drawTableau(tab);
}
function open(id) {
  tab = id;
  for (const b of document.querySelectorAll("[role=tab]")) { const on = b.id === "tab-" + id; b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1; }
  $("panel").setAttribute("aria-labelledby", "tab-" + id);
  $("title").textContent = VIEWS[id].title; $("note").textContent = VIEWS[id].note;
  const info = window.DASHBOARDS[id];
  $("by").textContent = info.file || info.tableau ? "Tableau dashboard by " + info.owner : "";
  controls(); draw();
}
const tabs = [...document.querySelectorAll("[role=tab]")];
tabs.forEach((b, i) => {
  b.addEventListener("click", () => { open(b.id.slice(4)); history.replaceState(null, "", "#" + tab); });
  b.addEventListener("keydown", e => { const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (step) { const next = tabs[(i + step + tabs.length) % tabs.length]; next.focus(); next.click(); } });
});
$("view-web").onclick = () => { view = "web"; draw(); };
$("view-tableau").onclick = () => { view = "tableau"; draw(); };

const base = D.wait["15|SPY|All start dates"], risk = D.risk.find(r => r.mix === "100% SPY" && r.hold === 120 && r.mood === "All"), ten = D.outcome["SPY|120"];
for (const [id, text] of Object.entries({
  pick: "Click a day and see",
  wait: `Waiting cost ${usd((base.nowEnd - base.waitEnd) * 5e4)}`,
  outcome: `High fear became ${short(ten["High VIX"].mid * 5e4)}`,
  growth: "Yes, 72% of the time",
  risk: `1 in 20 simulations fell ${pct(risk.drop)}+`,
})) $("tab-" + id).append(el("small", {}, text));
const asked = () => VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : "pick";
addEventListener("hashchange", () => open(asked()));
open(asked());
onWidthChange(() => { draw(); fitTableau(); });
