"use strict";
const F = window.FORECAST;
const HORIZONS = [["1", "1 year"], ["2", "2 years"], ["5", "5 years"]];
const FUNDS = [["SPY", "SPY"], ["QQQ", "QQQ"]];
const state = { fund: "SPY", amount: 50000, years: "1" };

const set = name => value => { state[name] = value; draw(); };
const fundPicker = () => segmented("Fund", FUNDS, state.fund, set("fund"));
const yearsPicker = () => segmented("How far ahead", HORIZONS, state.years, set("years"));

function drawToday() {
  const [level, vsYear] = F.features, vix = F.now[level];
  statList($("now"), [
    ["VIX today", vix.toFixed(1), vix > 30 ? "fear" : vix >= 15 ? "normal" : "calm"],
    ["VIX vs. its past year", change(Math.exp(F.now[vsYear])), "vs. 1-year median"],
    ["SPY today", usd(F.price.SPY), "S&P 500"],
    ["QQQ today", usd(F.price.QQQ), "Nasdaq-100"],
  ]);
  $("feed").replaceChildren(el("span", { className: "live" }, el("i"), `Data: ${dayName(F.from, "short")} → ${dayName(F.through, "short")}`));
}

function drawPrices() {
  const price = F.price[state.fund];
  fillTable($("years"), ["Year", "Bad (share)", "Typical", "Good", `Your ${short(state.amount)}`], Object.entries(F.year).map(([years, year]) => {
    const [bad, typical, good] = F.today[years].range[state.fund];
    return [year, usd(bad * price), el("b", {}, usd(typical * price)), usd(good * price), usd(typical * state.amount)];
  }));
}

function drawSimilar() {
  fillTable($("similar"), ["Month", "VIX", "VIX vs. its year", "SPY later", "QQQ later"], F.today[state.years].similar.map(
    ([month, vix, vsYear, spy, qqq]) => [monthName(month), vix.toFixed(1), signedPct(vsYear), change(spy), change(qqq)]));
}

function drawVerdict() {
  const wins = HORIZONS.filter(([h]) => F.score[h][state.fund].skill > 0).length;
  $("accuracy-lead").textContent = `Accuracy = how often the real price landed inside the predicted range, every month since ${F.testFrom.slice(0, 4)}. Target: 80%.`
    + (wins ? ` The model won at ${wins} of 3 horizons.` : " Plain history was more accurate at every horizon.");
  const bar = (name, share, color) => el("div", {}, el("span", {}, name), el("i", { style: `--w:${share * 100}%;--c:${color}` }), el("b", {}, pct(share)));
  $("verdict").replaceChildren(...HORIZONS.map(([h, label]) => {
    const s = F.score[h][state.fund], won = s.skill > 0;
    return el("div", {}, el("h3", {}, `${label} ahead`),
      el("span", { className: "chip" + (won ? " ok" : "") }, won ? "Model more accurate" : "History more accurate"),
      el("div", { className: "meter2" }, bar("Model", s.insideModel, "var(--model)"), bar("History", s.insideBase, "var(--medium)"),
        el("span", { className: "goal" }, `Goal 80% · ${s.n} months`)));
  }));
}

function drawTest() {
  const s = F.score[state.years][state.fund], hits = share => Math.round(share * s.n);
  rich($("test-result"), `The real ${state.years}-year return landed inside the model's range in **${hits(s.insideModel)} of ${s.n} months** (${pct(s.insideModel)}). History's range caught **${hits(s.insideBase)}** (${pct(s.insideBase)}).`);

  const first = state.fund === "SPY" ? 2 : 5;
  const rows = F.test[state.years].map(r => ({ month: r[0], vix: r[1], model: r[first], history: r[first + 1], real: r[first + 2] }));
  const all = rows.flatMap(r => [...r.model, ...r.history, r.real]).map(v => v - 1);
  const box = $("test-chart"), width = box.clientWidth, horizon = HORIZONS.find(h => h[0] === state.years)[1];
  const frame = chartFrame({
    width, height: 396, left: 56, right: 12, top: 30, bottom: 32, count: rows.length, yTicks: ticks(Math.min(...all), Math.max(...all), 5),
    format: v => (v > 0 ? "+" : "") + Math.round(v * 100) + "%",
    label: `Each month's ${horizon} forecast for ${state.fund} next to the real result`,
  });
  const { root, x, height, left, right } = frame, y = growth => frame.y(growth - 1);

  root.append(svg("text", { x: left, y: 12, class: "axis-title" }, `${state.fund} return ${horizon} later, by start month`),
    svg("line", { x1: left, x2: width - right, y1: y(1), y2: y(1), style: "stroke:var(--edge)" }));
  const every = width < 700 ? 6 : 3;
  rows.forEach((r, i) => {
    const year = +r.month.slice(0, 4);
    if (r.month.slice(5, 7) === "01" && year % every === 0) root.append(svg("text", { x: x(i), y: height - 8, "text-anchor": "middle" }, year));
  });

  const modelLow = points(rows.map(r => r.model[0]), x, y).split("L").reverse().join("L");
  root.append(svg("path", { d: `${linePath(rows.map(r => r.model[2]), x, y)}L${modelLow}Z`, style: "fill:#5b43d633;stroke:none" }));
  for (const k of [0, 2]) root.append(svg("path", { d: linePath(rows.map(r => r.history[k]), x, y), style: "fill:none;stroke:var(--soft);stroke-width:1.5;stroke-dasharray:6 5" }));
  root.append(svg("path", { d: linePath(rows.map(r => r.real), x, y), style: "fill:none;stroke:var(--later);stroke-width:2.25;stroke-linejoin:round" }));

  hoverLine(root, frame, { onMove(e, i) {
    const { month, vix, model, history, real } = rows[i], inside = real >= model[0] && real <= model[2];
    showTip(e, `${monthName(month)} (VIX ${vix})`, [
      { name: "Model said", value: `${change(model[0])} to ${change(model[2])}` },
      { name: "History said", value: `${change(history[0])} to ${change(history[2])}` },
      { name: `Real result (${inside ? "inside" : "outside"} the model's range)`, value: change(real), color: "var(--later)" },
    ]);
  } });
  box.replaceChildren(root);
}

function draw() {
  hideTip();
  $("pick-today").replaceChildren(fundPicker(), amountInput(state.amount, set("amount")));
  $("pick-similar").replaceChildren(yearsPicker());
  $("pick-test").replaceChildren(fundPicker(), yearsPicker());
  simulator.show(F, state.fund, state.amount);
  drawPrices();
  drawSimilar();
  drawVerdict();
  drawTest();
}

$("run").onclick = () => simulator.run();
drawToday();
draw();
onWidthChange(draw);
