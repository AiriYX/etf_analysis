"use strict";
const $ = id => document.getElementById(id);

const usd = v => "$" + Math.round(v).toLocaleString("en-US");
const short = v => v >= 1e6 ? "$" + +(v / 1e6).toFixed(2) + "M" : v >= 1e4 ? "$" + +(v / 1e3).toFixed(1) + "K" : usd(v);
const pct = v => Math.round(v * 100) + "%";
const signedPct = v => (v >= 0 ? "+" : "−") + Math.abs(Math.round(v * 100)) + "%";
const change = growth => signedPct(growth - 1);
const span = m => m < 12 ? m + " months" : m === 12 ? "1 year" : m / 12 + " years";
// Noon keeps the date from moving a day in other time zones.
const monthName = d => new Date(d.slice(0, 7) + "-15T12:00").toLocaleDateString("en-US", { month: "long", year: "numeric" });
const dayName = (d, month = "long") => new Date(d + "T12:00").toLocaleDateString("en-US", { month, day: "numeric", year: "numeric" });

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

/** Show text with **bold** parts, without using innerHTML. */
const rich = (node, str) => node.replaceChildren(...str.split("**").map((t, i) => i % 2 ? el("b", {}, t) : t));

const key = s => el("span", { className: "key" + (s.dash ? " dash" : ""), style: `border-color:${s.color}` });

function fillTable(node, head, rows) {
  node.replaceChildren(
    el("thead", {}, el("tr", {}, ...head.map(h => el("th", { scope: "col" }, h)))),
    el("tbody", {}, ...rows.map(r => el("tr", {}, ...r.map(c => el("td", {}, c))))));
}

const tipBox = () => $("tip") || document.body.appendChild(el("div", { id: "tip", hidden: true }));
const hideTip = () => { tipBox().hidden = true; };
function showTip(e, head, rows) {
  const tip = tipBox();
  tip.replaceChildren(el("div", {}, head), ...rows.map(r => el("div", {}, ...(r.color ? [key(r)] : []), el("b", {}, r.value), r.name)));
  tip.hidden = false;
  const w = tip.offsetWidth, x = e.clientX + 18 + w > innerWidth ? e.clientX - w - 18 : e.clientX + 18;
  tip.style.left = Math.max(8, x) + "px";
  tip.style.top = Math.max(8, e.clientY - tip.offsetHeight - 14) + "px";
}

/** Run fn when the width changes. Phones also fire resize when their toolbar hides. */
function onWidthChange(fn) {
  let width = innerWidth;
  addEventListener("resize", () => { if (innerWidth !== width) { width = innerWidth; fn(); } });
}
