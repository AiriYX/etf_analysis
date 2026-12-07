// Shared helpers and charts for both pages.
"use strict";
const D = window.DATA, $ = id => document.getElementById(id);
const COLOR = { high: "var(--high)", medium: "var(--medium)", low: "var(--low)", now: "var(--now)", later: "var(--later)" };
const usd = v => "$" + Math.round(v).toLocaleString("en-US");
const short = v => v >= 1e6 ? "$" + +(v / 1e6).toFixed(2) + "M" : v >= 1e4 ? "$" + +(v / 1e3).toFixed(1) + "K" : usd(v);
const pct = v => Math.round(v * 100) + "%";
const span = m => m < 12 ? m + " months" : m === 12 ? "1 year" : m / 12 + " years";
const monthName = d => new Date(d.slice(0, 7) + "-15T12:00").toLocaleDateString("en-US", { month: "long", year: "numeric" });

function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) k in node ? node[k] = v : node.setAttribute(k, v);
  node.append(...kids);
  return node;
}
function svg(tag, attrs = {}, text) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) k === "style" ? node.style.cssText = v : node.setAttribute(k, v);
  if (text != null) node.textContent = text;
  return node;
}
const key = s => el("span", { className: "key" + (s.dash ? " dash" : ""), style: `border-color:${s.color}` });
// "Plain **bold** plain" to text and <b>, without innerHTML
const rich = (node, str) => node.replaceChildren(...str.split("**").map((t, i) => i % 2 ? el("b", {}, t) : t));

function ticks(lo, hi, count) {
  const raw = (hi - lo) / count, p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(n => n * p).find(n => n >= raw);
  const out = [];
  for (let v = Math.floor(lo / step) * step; v < hi + step * .999; v += step) out.push(+v.toFixed(6));
  return out;
}
function showTip(e, head, rows) {
  const tip = $("tip");
  tip.replaceChildren(el("div", {}, head), ...rows.map(r => el("div", {}, ...(r.color ? [key(r)] : []), el("b", {}, r.value), r.name)));
  tip.hidden = false;
  const w = tip.offsetWidth, x = e.clientX + 18 + w > innerWidth ? e.clientX - w - 18 : e.clientX + 18;
  tip.style.left = Math.max(8, x) + "px";
  tip.style.top = Math.max(8, e.clientY - tip.offsetHeight - 14) + "px";
}
const hideTip = () => { $("tip").hidden = true; };

function lineChart(box, { series, xTicks, head, fmt, full = fmt, height = 330, limit, marks = [], range, label, near = () => {} }) {
  const W = box.clientWidth, n = series[0].values.length, L = 58, R = 14, T = 16, B = 34;
  const all = series.flatMap(s => s.values), ys = range || ticks(Math.min(...all), Math.max(...all), 5);
  const lo = ys[0], hi = ys.at(-1);
  const x = i => L + (W - L - R) * i / (n - 1), y = v => T + (height - T - B) * (1 - (v - lo) / (hi - lo));
  const root = svg("svg", { viewBox: `0 0 ${W} ${height}`, height, role: "img", "aria-label": label });
  for (const v of ys) root.append(svg("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), style: "stroke:var(--line)" }),
    svg("text", { x: L - 10, y: y(v) + 5, "text-anchor": "end" }, fmt(v)));
  const every = Math.ceil(xTicks.length / Math.max(2, Math.floor((W - L) / 76)));
  xTicks.forEach(([i, t], k) => { if (k % every === 0) root.append(svg("text", { x: x(i), y: height - 8, "text-anchor": i === n - 1 ? "end" : "middle" }, t)); });
  if (limit) root.append(svg("line", { x1: L, x2: W - R, y1: y(limit.at), y2: y(limit.at), style: "stroke:var(--high);stroke-width:1.5" }),
    svg("text", { x: x(limit.x), y: y(limit.at) - 8 }, W < 600 ? "Fear" : limit.text));
  for (const s of series) root.append(svg("path", { class: "series", d: "M" + s.values.map((v, i) => x(i).toFixed(1) + " " + y(v).toFixed(1)).join("L"),
    style: `fill:none;stroke:${s.color};stroke-linejoin:round;stroke-linecap:round;${s.dash ? "stroke-dasharray:7 6" : ""}` }));
  for (const m of marks) root.append(svg("text", { x: x(m.i), y: y(series[0].values[m.i]) - 10, "text-anchor": "middle", class: "strong" }, m.text));
  const hair = svg("line", { y1: T, y2: height - B, style: "stroke:var(--soft);visibility:hidden" });
  const hit = svg("rect", { x: L, y: T, width: W - L - R, height: height - T - B, fill: "transparent" });
  hit.addEventListener("pointermove", e => {
    const i = Math.max(0, Math.min(n - 1, Math.round((e.clientX - root.getBoundingClientRect().left - L) / (W - L - R) * (n - 1))));
    hair.setAttribute("x1", x(i)); hair.setAttribute("x2", x(i)); hair.style.visibility = "visible";
    const py = e.clientY - root.getBoundingClientRect().top, gaps = series.map(s => Math.abs(y(s.values[i]) - py)), best = Math.min(...gaps);
    near(best < 24 ? gaps.indexOf(best) : -1);
    showTip(e, head(i), series.map(s => ({ ...s, value: full(s.values[i]) })));
  });
  hit.addEventListener("pointerleave", () => { hair.style.visibility = "hidden"; hideTip(); near(-1); });
  root.append(hair, hit);
  box.replaceChildren(root);
}

// One row per portfolio: bad case to good case, with a dot on the typical result.
function rangeChart(box, rows, amount, label) {
  const W = box.clientWidth, row = 76, T = 8, H = T + rows.length * row + 34, small = W < 600, L = small ? 0 : 170, R = 30;
  const xs = ticks(0, Math.max(...rows.map(r => r.high)) * amount, small ? 3 : 5), x = v => L + (W - L - R) * v / xs.at(-1);
  const root = svg("svg", { viewBox: `0 0 ${W} ${H}`, height: H, role: "img", "aria-label": label });
  for (const v of xs) root.append(svg("line", { x1: x(v), x2: x(v), y1: T, y2: H - 30, style: "stroke:var(--line)" }),
    svg("text", { x: x(v), y: H - 8, "text-anchor": v || !small ? "middle" : "start" }, short(v)));
  root.append(svg("line", { x1: x(amount), x2: x(amount), y1: T, y2: H - 30, style: "stroke:var(--soft);stroke-width:1.5" }));
  rows.forEach((r, i) => {
    const cy = T + i * row + 46, mid = x(r.mid * amount);
    root.append(svg("text", { x: 0, y: small ? cy - 26 : cy + 5, class: "strong" }, r.name),
      svg("rect", { x: x(r.low * amount), y: cy - 7, width: x(r.high * amount) - x(r.low * amount), height: 14, rx: 4, style: "fill:var(--range)" }),
      svg("circle", { cx: mid, cy, r: 8, style: "fill:var(--accent);stroke:var(--back);stroke-width:2" }),
      svg("text", { x: mid, y: cy - 16, "text-anchor": "middle", class: "strong" }, small ? "" : usd(r.mid * amount)));
    const hit = svg("rect", { x: 0, y: T + i * row, width: W, height: row, fill: "transparent" });
    hit.addEventListener("pointermove", e => showTip(e, r.name, [["Good case", r.high], ["Typical", r.mid], ["Bad case", r.low]].map(([name, v]) => ({ name, value: usd(v * amount) }))));
    hit.addEventListener("pointerleave", hideTip);
    root.append(hit);
  });
  box.replaceChildren(root);
}

