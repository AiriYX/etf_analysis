"use strict";
// Core helpers used by every page: DOM builders, number formats and the hover tooltip.
const $ = id => document.getElementById(id);
const D = window.DATA;   // market data (data/market.js), only on pages that load it

// Formats
const usd = v => "$" + Math.round(v).toLocaleString("en-US");
const short = v => v >= 1e6 ? "$" + +(v / 1e6).toFixed(2) + "M" : v >= 1e4 ? "$" + +(v / 1e3).toFixed(1) + "K" : usd(v);
const pct = v => Math.round(v * 100) + "%";
const change = g => (g >= 1 ? "+" : "−") + Math.abs(Math.round((g - 1) * 100)) + "%";
const span = m => m < 12 ? m + " months" : m === 12 ? "1 year" : m / 12 + " years";
const monthName = d => new Date(d.slice(0, 7) + "-15T12:00").toLocaleDateString("en-US", { month: "long", year: "numeric" });
const dayName = (d, month = "long") => new Date(d + "T12:00").toLocaleDateString("en-US", { month, day: "numeric", year: "numeric" });

// DOM builders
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
// "Plain **bold** plain" to text and <b>, without innerHTML
const rich = (node, str) => node.replaceChildren(...str.split("**").map((t, i) => i % 2 ? el("b", {}, t) : t));
const key = s => el("span", { className: "key" + (s.dash ? " dash" : ""), style: `border-color:${s.color}` });

// Nice round axis ticks between lo and hi
function ticks(lo, hi, count) {
  const raw = (hi - lo) / count, p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(n => n * p).find(n => n >= raw);
  const out = [];
  for (let v = Math.floor(lo / step) * step; v < hi + step * .999; v += step) out.push(+v.toFixed(6));
  return out;
}

// Hover tooltip (one shared box, created on first use)
function tipBox() { return $("tip") || document.body.appendChild(el("div", { id: "tip", hidden: true })); }
function showTip(e, head, rows) {
  const tip = tipBox();
  tip.replaceChildren(el("div", {}, head), ...rows.map(r => el("div", {}, ...(r.color ? [key(r)] : []), el("b", {}, r.value), r.name)));
  tip.hidden = false;
  const w = tip.offsetWidth, x = e.clientX + 18 + w > innerWidth ? e.clientX - w - 18 : e.clientX + 18;
  tip.style.left = Math.max(8, x) + "px";
  tip.style.top = Math.max(8, e.clientY - tip.offsetHeight - 14) + "px";
}
const hideTip = () => { tipBox().hidden = true; };

// Redraw on width changes only (phones fire resize when the toolbar hides)
function onWidthChange(fn) {
  let width = innerWidth;
  addEventListener("resize", () => { if (innerWidth !== width) { width = innerWidth; fn(); } });
}
