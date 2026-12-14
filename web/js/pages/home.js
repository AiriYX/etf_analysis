"use strict";
const MARKET = window.DATA;

function drawVix() {
  const box = $("vix"), width = box.clientWidth, height = box.clientHeight, small = width < 600;
  const top = 26, bottom = 34, plotHeight = height - top - bottom, count = MARKET.vix.length;
  const x = i => width * i / (count - 1), y = v => top + plotHeight * (1 - v / 85), at = month => MARKET.vix.findIndex(v => v[0] === month);
  const root = svg("svg", { viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": "The VIX since 1999, with peaks above 80 in 2008 and 2020" });

  const fade = svg("linearGradient", { id: "fear", gradientUnits: "userSpaceOnUse", x1: 0, x2: 0, y1: y(34), y2: y(28) });
  fade.append(svg("stop", { offset: 0, style: "stop-color:#d64548" }), svg("stop", { offset: 1, style: "stop-color:var(--vixline)" }));
  const defs = svg("defs");
  defs.append(fade);

  root.append(defs,
    svg("line", { x1: 0, x2: width, y1: y(30), y2: y(30), style: "stroke:var(--edge);stroke-dasharray:3 6" }),
    svg("path", { d: linePath(MARKET.vix.map(v => v[1]), x, y), style: `fill:none;stroke:url(#fear);stroke-width:${small ? 1.5 : 2.25};stroke-linejoin:round` }),
    svg("text", { x: x(at("2005-10")), y: y(30) - 10, "text-anchor": "middle" }, small ? "Fear: 30+" : "Above 30 means fear"));
  for (const [month, text] of [["2008-11", "2008 crisis"], ["2020-03", "COVID"]])
    root.append(svg("text", { x: x(at(month)), y: y(MARKET.vix[at(month)][1]) - 10, "text-anchor": "middle", class: "strong" }, text));
  for (let year = 2002; year <= 2025; year += small ? 6 : 3)
    root.append(svg("text", { x: x(at(year + "-01")), y: height - 8, "text-anchor": "middle" }, year));

  hoverLine(root, { x, left: 0, top, plotWidth: width, plotHeight, count }, {
    color: "var(--edge)",
    onMove: (e, i) => showTip(e, monthName(MARKET.vix[i][0]), [{ value: MARKET.vix[i][1].toFixed(1), name: "highest VIX close" }]),
  });
  box.replaceChildren(root);
}

function wonAfter(months) {
  const levels = Object.values(MARKET.outcome["SPY|" + months]);
  return pct(levels.reduce((sum, v) => sum + v.won * v.n, 0) / levels.reduce((sum, v) => sum + v.n, 0));
}

function drawAnswers() {
  const ten = MARKET.outcome["SPY|120"], wait = MARKET.wait["15|SPY|All start dates"], model = window.FORECAST.score["1"].SPY;
  $("stats").replaceChildren(...[
    ["+" + pct(ten["High VIX"].mid - 1), "10-year SPY gain, bought in fear"],
    [pct(wait.won), "of the time waiting for calm paid off"],
    [`${pct(model.insideModel)} vs ${pct(model.insideBase)}`, "ML model vs. history, 1-year accuracy"],
  ].map(([big, text]) => el("div", {}, el("b", {}, big), el("span", {}, text))));
  $("found").replaceChildren(...[
    ["When to invest?", "Now", `Waiting won only ${pct(wait.won)} of the time.`],
    ["Lump sum or monthly?", "All at once", "Beat monthly payments 72% of the time."],
    ["Which mix?", "60/40 SPY/QQQ", "Best return for its risk since 1999, calm and high-VIX markets together."],
    ["How long to hold?", "10 years", `Up ${wonAfter(120)} of the time at 10 years, ${wonAfter(12)} at 1.`],
    ["Does fear help?", "Yes", `$50K → ${usd(ten["High VIX"].mid * 5e4)} from fear, ${usd(ten["Low VIX"].mid * 5e4)} from calm.`],
    ["Can ML predict it?", "Not yet", `${pct(model.insideModel)} hit rate vs. history's ${pct(model.insideBase)}.`],
  ].map(([question, answer, why]) => el("div", {}, el("dt", {}, el("span", {}, question), answer), el("dd", {}, why))));
}

function countUp(node) {
  const text = node.textContent, start = performance.now();
  const step = now => {
    const t = Math.max(0, Math.min(1, (now - start - 500) / 1300)), ease = 1 - (1 - t) ** 3;
    node.textContent = text.replace(/\d+/g, n => Math.round(n * ease));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function revealOnScroll() {
  const seen = new IntersectionObserver(entries => entries.filter(e => e.isIntersecting).forEach(e => {
    e.target.classList.add("in");
    seen.unobserve(e.target);
  }), { threshold: .2 });
  document.querySelectorAll(".found dl > div, .product").forEach((node, i) => {
    node.classList.add("reveal");
    node.style.setProperty("--d", (i % 5) * 90 + "ms");
    seen.observe(node);
  });
}

drawAnswers();
drawVix();
onWidthChange(drawVix);
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  document.body.classList.add("motion");
  document.querySelectorAll(".stats b").forEach(countUp);
  revealOnScroll();
}
