"use strict";
// The VIX since 1999: green when calm, gold above 30.
function drawVix() {
  const box = $("vix"), W = box.clientWidth, H = box.clientHeight, n = D.vix.length, T = 26, B = 34, small = W < 600;
  const x = i => W * i / (n - 1), y = v => T + (H - T - B) * (1 - v / 85), at = m => D.vix.findIndex(v => v[0] === m);
  const root = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "The VIX since 1999, with peaks above 80 in 2008 and 2020" });
  const fade = svg("linearGradient", { id: "fear", gradientUnits: "userSpaceOnUse", x1: 0, x2: 0, y1: y(34), y2: y(28) });
  fade.append(svg("stop", { offset: 0, style: "stop-color:#c98a0c" }), svg("stop", { offset: 1, style: "stop-color:var(--brand)" }));
  const defs = svg("defs"); defs.append(fade);
  root.append(defs, svg("line", { x1: 0, x2: W, y1: y(30), y2: y(30), style: "stroke:var(--edge);stroke-dasharray:3 6" }),
    svg("path", { d: "M" + D.vix.map((v, i) => x(i).toFixed(1) + " " + y(v[1]).toFixed(1)).join("L"), style: `fill:none;stroke:url(#fear);stroke-width:${small ? 1.5 : 2.25};stroke-linejoin:round` }),
    svg("text", { x: x(at("2005-10")), y: y(30) - 10, "text-anchor": "middle" }, small ? "Fear: 30+" : "Above 30 means fear"));
  for (const [m, text] of [["2008-11", "2008 crisis"], ["2020-03", "COVID"]]) root.append(svg("text", { x: x(at(m)), y: y(D.vix[at(m)][1]) - 10, "text-anchor": "middle", class: "strong" }, text));
  for (let year = 2002; year <= 2025; year += small ? 6 : 3) root.append(svg("text", { x: x(at(year + "-01")), y: H - 8, "text-anchor": "middle" }, year));
  const hair = svg("line", { y1: T, y2: H - B, style: "stroke:var(--edge);visibility:hidden" }), hit = svg("rect", { width: W, height: H, fill: "transparent" });
  hit.addEventListener("pointermove", e => {
    const i = Math.max(0, Math.min(n - 1, Math.round((e.clientX - root.getBoundingClientRect().left) / W * (n - 1))));
    hair.setAttribute("x1", x(i)); hair.setAttribute("x2", x(i)); hair.style.visibility = "visible";
    showTip(e, monthName(D.vix[i][0]), [{ value: D.vix[i][1].toFixed(1), name: "highest VIX close" }]);
  });
  hit.addEventListener("pointerleave", () => { hair.style.visibility = "hidden"; hideTip(); });
  root.append(hair, hit);
  box.replaceChildren(root);
}
// Results for $50,000, from the same data as the dashboards.
const ten = D.outcome["SPY|120"], now = D.wait["15|SPY|All start dates"], drop = mix => pct(D.risk.find(r => r.mix === mix && r.hold === 120 && r.mood === "All").drop);
$("found").replaceChildren(...[
  [usd(ten["High VIX"].mid * 5e4), `is what $50,000 in SPY typically became in 10 years when bought on a high-fear day. On a calm day, it was ${usd(ten["Low VIX"].mid * 5e4)}.`],
  [pct(now.won), `of the time, waiting for calm came out ahead. On average, it ended with ${usd((now.nowEnd - now.waitEnd) * 5e4)} less.`],
  ["72%", "of the time, investing all at once beat spreading it over 12 months."],
  [drop("100% SPY"), `or more is how far SPY fell in the worst 1 in 20 simulations. For QQQ, it was ${drop("100% QQQ")}.`],
].map(([number, text]) => el("div", {}, el("dt", {}, number), el("dd", {}, text))));
$("through").textContent = `Prices through ${new Date(D.through + "T12:00").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}.`;
drawVix();
let width = innerWidth;
addEventListener("resize", () => { if (innerWidth !== width) { width = innerWidth; drawVix(); } });
