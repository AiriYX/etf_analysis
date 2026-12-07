"use strict";
// The VIX across the full width of the page: soft green when calm, gold above 30.
function drawVix() {
  const box = $("vix"), W = box.clientWidth, H = box.clientHeight, n = D.vix.length, T = 26, B = 34, small = W < 600;
  const x = i => W * i / (n - 1), y = v => T + (H - T - B) * (1 - v / 85), at = m => D.vix.findIndex(v => v[0] === m);
  const root = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "The VIX since 1999, with peaks above 80 in 2008 and 2020" });
  const fade = svg("linearGradient", { id: "fear", gradientUnits: "userSpaceOnUse", x1: 0, x2: 0, y1: y(34), y2: y(28) });
  fade.append(svg("stop", { offset: 0, style: "stop-color:#f4c552" }), svg("stop", { offset: 1, style: "stop-color:#8fc4b0" }));
  const defs = svg("defs"); defs.append(fade);
  root.append(defs, svg("line", { x1: 0, x2: W, y1: y(30), y2: y(30), style: "stroke:var(--tint);stroke-dasharray:3 6;opacity:.8" }),
    svg("path", { class: "trace", d: "M" + D.vix.map((v, i) => x(i).toFixed(1) + " " + y(v[1]).toFixed(1)).join("L"), style: `fill:none;stroke:url(#fear);stroke-width:${small ? 1.5 : 2.25};stroke-linejoin:round` }),
    svg("text", { x: x(at("2005-10")), y: y(30) - 10, "text-anchor": "middle" }, small ? "Fear: 30+" : "Above 30 means fear"));
  for (const [m, text] of [["2008-11", "2008 crisis"], ["2020-03", "COVID"]]) root.append(svg("text", { x: x(at(m)), y: y(D.vix[at(m)][1]) - 10, "text-anchor": "middle", class: "strong" }, text));
  for (let year = 2002; year <= 2025; year += small ? 6 : 3) root.append(svg("text", { x: x(at(year + "-01")), y: H - 8, "text-anchor": "middle" }, year));
  const hair = svg("line", { y1: T, y2: H - B, style: "stroke:var(--tint);visibility:hidden" }), hit = svg("rect", { width: W, height: H, fill: "transparent" });
  hit.addEventListener("pointermove", e => {
    const i = Math.max(0, Math.min(n - 1, Math.round((e.clientX - root.getBoundingClientRect().left) / W * (n - 1))));
    hair.setAttribute("x1", x(i)); hair.setAttribute("x2", x(i)); hair.style.visibility = "visible";
    showTip(e, monthName(D.vix[i][0]), [{ value: D.vix[i][1].toFixed(1), name: "highest VIX close" }]);
  });
  hit.addEventListener("pointerleave", () => { hair.style.visibility = "hidden"; hideTip(); });
  root.append(hair, hit);
  box.replaceChildren(root);
}
$("through").textContent = `Prices through ${new Date(D.through + "T12:00").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}.`;
drawVix();
let width = innerWidth;
addEventListener("resize", () => { if (innerWidth !== width) { width = innerWidth; drawVix(); } });
