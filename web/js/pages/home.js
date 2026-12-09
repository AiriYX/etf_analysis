"use strict";
// The VIX since 1999: green when calm, gold above 30.
function drawVix() {
  const box = $("vix"), W = box.clientWidth, H = box.clientHeight, n = D.vix.length, T = 26, B = 34, small = W < 600;
  const x = i => W * i / (n - 1), y = v => T + (H - T - B) * (1 - v / 85), at = m => D.vix.findIndex(v => v[0] === m);
  const root = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "The VIX since 1999, with peaks above 80 in 2008 and 2020" });
  const fade = svg("linearGradient", { id: "fear", gradientUnits: "userSpaceOnUse", x1: 0, x2: 0, y1: y(34), y2: y(28) });
  fade.append(svg("stop", { offset: 0, style: "stop-color:#d64548" }), svg("stop", { offset: 1, style: "stop-color:var(--vixline, var(--brand))" }));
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
// The five answers, from the same data as the dashboards and the model.
const ten = D.outcome["SPY|120"], now = D.wait["15|SPY|All start dates"], F = window.FORECAST, ai = F.score["1"].SPY;
const gained = months => { const g = Object.values(D.outcome["SPY|" + months]); return pct(g.reduce((s, v) => s + v.won * v.n, 0) / g.reduce((s, v) => s + v.n, 0)); };
$("stats").replaceChildren(...[
  [pct(ten["High VIX"].mid - 1).replace(/^/, "+"), "10-year SPY gain, bought in fear"],
  [pct(now.won), "of the time waiting for calm paid off"],
  [`${pct(ai.insideModel)} vs ${pct(ai.insideBase)}`, "AI vs. history, 1-year accuracy"],
].map(([big, text]) => el("div", {}, el("b", {}, big), el("span", {}, text))));
$("found").replaceChildren(...[
  ["When to invest?", "Now", `Waiting won only ${pct(now.won)} of the time.`],
  ["Lump sum or monthly?", "All at once", "Beat monthly payments 72% of the time."],
  ["How long to hold?", "10 years", `Up ${gained(120)} of the time at 10 years, ${gained(12)} at 1.`],
  ["Does fear help?", "Yes", `$50K → ${usd(ten["High VIX"].mid * 5e4)} from fear, ${usd(ten["Low VIX"].mid * 5e4)} from calm.`],
  ["Can AI predict it?", "Not yet", `${pct(ai.insideModel)} hit rate vs. history's ${pct(ai.insideBase)}.`],
].map(([question, answer, why]) => el("div", {}, el("dt", {}, el("span", {}, question), answer), el("dd", {}, why))));
drawVix();

// Small landing animations. Skipped when the reader prefers less motion.
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  document.body.classList.add("motion");
  // Headline numbers count up from 0.
  for (const b of document.querySelectorAll(".stats b")) {
    const text = b.textContent, start = performance.now();
    const tick = now => {
      const t = Math.min(1, (now - start - 500) / 1300), ease = 1 - (1 - Math.max(0, t)) ** 3;
      b.textContent = text.replace(/\d+/g, n => Math.round(n * ease));
      if (t < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  // Cards and the VIX line appear as you scroll to them.
  const seen = new IntersectionObserver(entries => entries.forEach(e => {
    if (!e.isIntersecting) return;
    e.target.classList.add("in");
    seen.unobserve(e.target);
    const line = e.target.querySelector("#vix path");
    if (line) {
      const len = line.getTotalLength();
      line.animate([{ strokeDasharray: `${len}`, strokeDashoffset: len }, { strokeDasharray: `${len}`, strokeDashoffset: 0 }], { duration: 2200, easing: "ease-in-out" });
    }
  }), { threshold: .2 });
  document.querySelectorAll(".found dl > div, .product, .end").forEach((n, i) => {
    n.classList.add("reveal");
    n.style.setProperty("--d", (i % 5) * 90 + "ms");
    seen.observe(n);
  });
}
onWidthChange(drawVix);
