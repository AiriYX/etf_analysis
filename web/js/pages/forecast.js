"use strict";
// The AI forecast page. All numbers come from data/forecast.js (made by web/forecast.py).
const F = window.FORECAST, H = [["1", "1 year"], ["2", "2 years"], ["5", "5 years"]];
const FUNDS = [["SPY", "S&P 500 (SPY)"], ["QQQ", "Nasdaq-100 (QQQ)"]];
const st = { fund: "SPY", amount: 50000, h: "1" };
const fundName = () => FUNDS.find(f => f[0] === st.fund)[1];
const hName = h => H.find(x => x[0] === h)[1];

const fundSeg = () => segmented("Fund", FUNDS.map(([v]) => [v, v]), st.fund, v => { st.fund = v; draw(); });
const hSeg = () => segmented("How far ahead", H, st.h, v => { st.h = v; draw(); });
const amountBox = () => amountInput(st.amount, v => { st.amount = v; draw(); });

// Today's fear (the model's two inputs) and today's prices.
const N = F.now, f = F.features, money = usd;
statList($("now"), [
  ["VIX today", N[f[0]].toFixed(1), N[f[0]] > 30 ? "fear" : N[f[0]] >= 15 ? "normal" : "calm"],
  ["VIX vs. its past year", change(Math.exp(N[f[1]])), "vs. 1-year median"],
  ["SPY today", money(F.price.SPY), "S&P 500"],
  ["QQQ today", money(F.price.QQQ), "Nasdaq-100"],
  ]);
// Where the data comes from, shown as a live feed strip.
const shortDay = d => dayName(d, "short");
$("feed").replaceChildren(el("span", { className: "live" }, el("i"), `Data: ${shortDay(F.from)} → ${shortDay(F.through)}`));
const YEARS = Object.keys(F.year);

// ---- The simulation: 1,000 futures built from the 20 look-alike months ----
// Each simulated future strings together five 12-month pieces. Piece y comes from a random look-alike
// month's real year y, so year 1 always follows a day that felt like today.
const SIMS = 1000, MONTHS = 60;
const sim = { runs: 0, paths: null, t: 0, frame: 0, done: false };
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let x = Math.imul(seed ^ seed >>> 15, 1 | seed); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; }; }
function simulate(seed) {
  const real = F.sim[st.fund], rand = rng(seed), out = [];
  for (let n = 0; n < SIMS; n++) {
    const p = new Float32Array(MONTHS + 1); p[0] = 1;
    for (let y = 0; y < 5; y++) {
      const r = real[Math.floor(rand() * real.length)], base = r[12 * y];
      for (let m = 1; m <= 12; m++) p[12 * y + m] = p[12 * y] * r[12 * y + m] / base;
    }
    out.push(p);
  }
  return out;
}
const pctl = (vals, q) => { const s = Float64Array.from(vals).sort(); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
const monthLabel = m => { const d = new Date(F.through + "T12:00"); d.setMonth(d.getMonth() + m); return d.toLocaleDateString("en-US", { month: "short", year: "numeric" }); };

function simFrame(box) {
  const W = box.clientWidth, height = W < 600 ? 320 : 420, L = 70, R = W < 600 ? 16 : 120, T = 18, B = 34, a = st.amount;
  const hi = sim.paths ? pctl(sim.paths.map(p => Math.max(...p)), .99) : F.today["5"].range[st.fund][2] * 1.3;
  const ys = ticks(0, Math.max(hi, F.today["5"].range[st.fund][2] * 1.1) * a, 5);
  const x = m => L + (W - L - R) * m / MONTHS, y = v => T + (height - T - B) * (1 - (v - ys[0]) / (ys.at(-1) - ys[0]));
  const canvas = el("canvas", { width: W * devicePixelRatio, height: height * devicePixelRatio, ariaHidden: "true" });
  Object.assign(canvas.style, { width: W + "px", height: height + "px", position: "absolute", inset: 0 });
  const root = svg("svg", { viewBox: `0 0 ${W} ${height}`, height, role: "img", "aria-label": `Simulated futures for ${usd(a)} in ${st.fund}, from today to ${F.year[5]}` });
  root.style.position = "relative";
  for (const v of ys) root.append(svg("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), style: "stroke:var(--line)" }), svg("text", { x: L - 8, y: y(v) + 5, "text-anchor": "end" }, short(v)));
  root.append(svg("line", { x1: L, x2: W - R, y1: y(a), y2: y(a), style: "stroke:var(--edge);stroke-dasharray:4 5" }), svg("text", { x: L + 6, y: y(a) + 20 }, "What you put in"));
  for (let yr = 0; yr <= 5; yr++) root.append(svg("text", { x: x(12 * yr), y: height - 8, "text-anchor": "middle", style: yr ? "" : "font-weight:700" }, yr ? F.year[yr] : "Today"));
  // The model's 80% range, as a faint band behind the futures.
  const band = [[0, 1, 1]].concat(YEARS.map(h => [12 * h, ...[0, 2].map(i => F.today[h].range[st.fund][i])]));
  root.append(svg("path", { d: "M" + band.map(([m, lo]) => `${x(m)} ${y(lo * a)}`).join("L") + "L" + [...band].reverse().map(([m, , up]) => `${x(m)} ${y(up * a)}`).join("L") + "Z", style: "fill:#5b43d61a;stroke:#5b43d655;stroke-dasharray:3 4" }));
  const overlay = svg("g"), hair = svg("line", { y1: T, y2: height - B, style: "stroke:var(--soft);visibility:hidden" });
  root.append(overlay, hair);
  const wrap = el("div", { className: "simcanvas" }, canvas, root);
  Object.assign(wrap.style, { position: "relative", height: height + "px" });
  box.replaceChildren(wrap);
  const ctx = canvas.getContext("2d"); ctx.scale(devicePixelRatio, devicePixelRatio);
  ctx.beginPath(); ctx.rect(L, T, W - L - R, height - T - B); ctx.clip();
  return { x, y, ctx, overlay, root, hair, W, R, T, B, height, L };
}
function stats(t) {
  const now = sim.paths.map(p => p[t]), a = st.amount;
  return { bad: pctl(now, .1) * a, mid: pctl(now, .5) * a, good: pctl(now, .9) * a, up: now.filter(v => v > 1).length / SIMS };
}
function showStats(t) {
  const s = sim.paths ? stats(t) : null, a = st.amount;
  $("clock").textContent = sim.paths ? monthLabel(t) : monthLabel(0);
  $("simstats").replaceChildren(...[
    ["Futures running", sim.paths ? SIMS.toLocaleString() : "0"],
    ["Typical so far", s ? usd(s.mid) : usd(a)],
    ["1 in 10 below", s ? usd(s.bad) : "–"],
    ["Ahead of what you put in", s ? pct(s.up) : "–"],
  ].map(([dt, dd]) => el("div", {}, el("dt", {}, dt), el("dd", {}, dd))));
}
function finish(g) {
  const a = st.amount, q = [.1, .5, .9].map(k => Array.from({ length: MONTHS + 1 }, (_, m) => pctl(sim.paths.map(p => p[m]), k) * a));
  q.forEach((line, i) => g.overlay.append(svg("path", { d: "M" + line.map((v, m) => `${g.x(m).toFixed(1)} ${g.y(v).toFixed(1)}`).join("L"),
    style: `fill:none;stroke:${i === 1 ? "var(--violet)" : "var(--night)"};stroke-width:${i === 1 ? 3.5 : 1.75};${i === 1 ? "" : "stroke-dasharray:6 5"}` })));
  if (g.R > 60) {   // where the 1,000 futures ended, as a sideways histogram
    const ends = sim.paths.map(p => p[MONTHS] * a), bins = 24, top = g.y(0), span = (g.height - g.T - g.B) / bins, counts = new Array(bins).fill(0);
    for (const v of ends) { const k = Math.min(bins - 1, Math.max(0, Math.floor((top - g.y(v)) / span))); counts[k]++; }
    const most = Math.max(...counts);
    counts.forEach((c, k) => c && g.overlay.append(svg("rect", { x: g.W - g.R + 10, y: top - (k + 1) * span + 1, width: (g.R - 50) * c / most, height: Math.max(1, span - 2), rx: 2, style: "fill:#5b43d6aa" })));
    g.overlay.append(svg("text", { x: g.W - g.R + 10, y: g.T + 4 }, "Where they ended"));
  }
  [[q[0], "Bad case"], [q[1], "Typical"], [q[2], "Good case"]].forEach(([line, name]) => g.overlay.append(svg("text", { x: g.x(MONTHS) - 6, y: g.y(line[MONTHS]) - 8, "text-anchor": "end", style: "font-weight:700;fill:var(--ink)" }, `${name} ${short(line[MONTHS])}`)));
  const s = stats(MONTHS);
  rich($("today-result"), `${usd(a)} → typically **${usd(s.mid)}** by ${F.year[5]}. **${pct(s.up)}** of futures ended ahead.`);
  // Hover any month to read the spread.
  const hit = svg("rect", { x: g.L, y: g.T, width: g.W - g.L - g.R, height: g.height - g.T - g.B, fill: "transparent" });
  hit.addEventListener("pointermove", e => {
    const m = Math.max(0, Math.min(MONTHS, Math.round((e.clientX - g.root.getBoundingClientRect().left - g.L) / (g.W - g.L - g.R) * MONTHS)));
    g.hair.setAttribute("x1", g.x(m)); g.hair.setAttribute("x2", g.x(m)); g.hair.style.visibility = "visible";
    showTip(e, monthLabel(m), [{ name: "Good case (top 10%)", value: usd(q[2][m]) }, { name: "Typical", value: usd(q[1][m]), color: "var(--violet)" }, { name: "Bad case (bottom 10%)", value: usd(q[0][m]) }]);
  });
  hit.addEventListener("pointerleave", () => { g.hair.style.visibility = "hidden"; hideTip(); });
  g.overlay.append(hit);
  $("run").textContent = "↻ Run again";
  $("run").disabled = false;
}
function runSim() {
  cancelAnimationFrame(sim.frame);
  sim.runs++; sim.paths = simulate(20261207 + sim.runs * 7919);
  const g = simFrame($("today-chart")), a = st.amount, ctx = g.ctx;
  ctx.lineWidth = 1; ctx.strokeStyle = "rgba(91, 67, 214, 0.07)";
  $("run").textContent = "Simulating…"; $("run").disabled = true;
  const slow = matchMedia("(prefers-reduced-motion: reduce)").matches, length = slow ? 0 : 5200, start = performance.now();
  let drawn = 0;
  const step = now => {
    const t = length ? Math.min(MONTHS, Math.floor((now - start) / length * MONTHS)) : MONTHS;
    if (t > drawn) {
      ctx.beginPath();
      for (const p of sim.paths) { ctx.moveTo(g.x(drawn), g.y(p[drawn] * a)); for (let m = drawn + 1; m <= t; m++) ctx.lineTo(g.x(m), g.y(p[m] * a)); }
      ctx.stroke(); drawn = t; showStats(t);
    }
    if (t < MONTHS) sim.frame = requestAnimationFrame(step); else finish(g);
  };
  sim.frame = requestAnimationFrame(step);
}
function idleSim() {
  cancelAnimationFrame(sim.frame); sim.paths = null;
  simFrame($("today-chart")); showStats(0);
  $("run").textContent = `▶ Run ${SIMS.toLocaleString()} futures`; $("run").disabled = false;
  const five = F.today["5"].range[st.fund];
  rich($("today-result"), `Model's typical by ${F.year[5]}: **${usd(five[1] * st.amount)}**. Press run to watch it play out.`);
}
$("run").onclick = runSim;

// Line chart of each month's forecast against what happened.
function testChart(box) {
  const rows = F.test[st.h], i0 = st.fund === "SPY" ? 2 : 5, W = box.clientWidth, height = 396, L = 56, R = 12, T = 30, B = 32;
  const m = rows.map(r => r[i0]), b = rows.map(r => r[i0 + 1]), real = rows.map(r => r[i0 + 2]);
  const all = [...m.flat(), ...b.flat(), ...real].map(v => v - 1), ys = ticks(Math.min(...all), Math.max(...all), 5);
  const x = i => L + (W - L - R) * i / (rows.length - 1), y = v => T + (height - T - B) * (1 - (v - 1 - ys[0]) / (ys.at(-1) - ys[0]));
  const root = svg("svg", { viewBox: `0 0 ${W} ${height}`, height, role: "img", "aria-label": `Each month's ${hName(st.h)} forecast for ${st.fund} next to the real result` });
  root.append(svg("text", { x: L, y: 12, class: "axis-title" }, `${st.fund} return ${hName(st.h)} later, by start month`));
  for (const v of ys) root.append(svg("line", { x1: L, x2: W - R, y1: y(v + 1), y2: y(v + 1), style: `stroke:${v === 0 ? "var(--edge)" : "var(--line)"}` }),
    svg("text", { x: L - 8, y: y(v + 1) + 5, "text-anchor": "end" }, (v > 0 ? "+" : "") + Math.round(v * 100) + "%"));
  const step = W < 700 ? 6 : 3;
  rows.forEach((r, i) => { const yr = +r[0].slice(0, 4); if (r[0].slice(5, 7) === "01" && yr % step === 0) root.append(svg("text", { x: x(i), y: height - 8, "text-anchor": "middle" }, yr)); });
  const line = vals => "M" + vals.map((v, i) => x(i).toFixed(1) + " " + y(v).toFixed(1)).join("L");
  root.append(svg("path", { d: line(m.map(v => v[2])) + "L" + m.map((v, i) => [i, v[0]]).reverse().map(([i, v]) => x(i).toFixed(1) + " " + y(v).toFixed(1)).join("L") + "Z", style: "fill:#5b43d633;stroke:none" }));
  for (const k of [0, 2]) root.append(svg("path", { d: line(b.map(v => v[k])), style: "fill:none;stroke:var(--soft);stroke-width:1.5;stroke-dasharray:6 5" }));
  root.append(svg("path", { d: line(real), style: "fill:none;stroke:var(--later);stroke-width:2.25;stroke-linejoin:round" }));
  const hair = svg("line", { y1: T, y2: height - B, style: "stroke:var(--soft);visibility:hidden" }), hit = svg("rect", { x: L, y: T, width: W - L - R, height: height - T - B, fill: "transparent" });
  hit.addEventListener("pointermove", e => {
    const i = Math.max(0, Math.min(rows.length - 1, Math.round((e.clientX - root.getBoundingClientRect().left - L) / (W - L - R) * (rows.length - 1))));
    hair.setAttribute("x1", x(i)); hair.setAttribute("x2", x(i)); hair.style.visibility = "visible";
    const inside = real[i] >= m[i][0] && real[i] <= m[i][2];
    showTip(e, `${monthName(rows[i][0])} (VIX ${rows[i][1]})`, [
      { name: "AI model said", value: `${change(m[i][0])} to ${change(m[i][2])}` },
      { name: "History said", value: `${change(b[i][0])} to ${change(b[i][2])}` },
      { name: inside ? "Real result (inside the AI range)" : "Real result (outside the AI range)", value: change(real[i]), color: "var(--later)" },
    ]);
  });
  hit.addEventListener("pointerleave", () => { hair.style.visibility = "hidden"; hideTip(); });
  root.append(hair, hit);
  box.replaceChildren(root);
}

function draw() {
  hideTip();
  const t = F.today[st.h], a = st.amount, name = fundName();
  // Today
  $("pick-today").replaceChildren(fundSeg(), amountBox());
  const p = F.price[st.fund];
  sim.paths ? runSim() : idleSim();
  $("years").replaceChildren(el("thead", {}, el("tr", {}, ...["Year", "Bad (share)", "Typical", "Good", `Your ${short(a)}`].map(h => el("th", {}, h)))),
    el("tbody", {}, ...YEARS.map(h => { const r = F.today[h].range[st.fund];
      return el("tr", {}, el("td", {}, String(F.year[h])), el("td", {}, money(r[0] * p)), el("td", {}, el("b", {}, money(r[1] * p))), el("td", {}, money(r[2] * p)), el("td", {}, usd(r[1] * a))); })));

  // Similar months
  $("pick-similar").replaceChildren(hSeg());
  $("similar").replaceChildren(el("thead", {}, el("tr", {}, ...["Month", "VIX", "VIX vs. its year", "SPY later", "QQQ later"].map(h => el("th", {}, h)))),
    el("tbody", {}, ...t.similar.map(r => el("tr", {}, el("td", {}, monthName(r[0])), el("td", {}, r[1].toFixed(1)), el("td", {}, (r[2] >= 0 ? "+" : "−") + Math.abs(Math.round(r[2] * 100)) + "%"), el("td", {}, change(r[3])), el("td", {}, change(r[4]))))));

  const wins = H.filter(([h]) => F.score[h][st.fund].skill > 0).length;
  $("accuracy-lead").textContent = `Accuracy = how often the real price landed inside the predicted range, every month since ${F.testFrom.slice(0, 4)}. Target: 80%.` + (wins ? ` The AI won at ${wins} of 3 horizons.` : " Plain history was more accurate at every horizon.");
  // Report card
  $("verdict").replaceChildren(...H.map(([h, label]) => {
    const v = F.score[h][st.fund], bar = (who, p, c) => el("div", {}, el("span", {}, who), el("i", { style: `--w:${p * 100}%;--c:${c}` }), el("b", {}, pct(p)));
    return el("div", {}, el("h3", {}, `${label} ahead`),
      el("span", { className: "chip" + (v.skill > 0 ? " ok" : "") }, v.skill > 0 ? "AI more accurate" : "History more accurate"),
      el("div", { className: "meter2" }, bar("AI accuracy", v.insideModel, "var(--model)"), bar("History accuracy", v.insideBase, "var(--medium)"), el("span", { className: "goal" }, `Goal 80% · ${v.n} months`)));
  }));


  // Test on the past
  $("pick-test").replaceChildren(fundSeg(), hSeg());
  const v = F.score[st.h][st.fund];
  const hits = r => Math.round(r * v.n);
  rich($("test-result"), `The real ${st.h}-year return landed inside the AI's range in **${hits(v.insideModel)} of ${v.n} months** (${pct(v.insideModel)}). History's range caught **${hits(v.insideBase)}** (${pct(v.insideBase)}).`);
  testChart($("test-chart"));
}
draw();
onWidthChange(draw);
