"use strict";
const PAGES = [["home", "index.html", "Home"], ["explore", "dashboards.html", "Explore"], ["forecast", "forecast.html", "Forecast"], ["ask", "ask.html", "Ask AI"]];

function siteHeader() {
  const bar = document.querySelector("header.bar");
  const logo = svg("svg", { class: "logo", viewBox: "0 0 32 32", "aria-hidden": "true" });
  logo.append(svg("path", { d: "M2 21h6l4-7 4 11 5-21 4 17h5", fill: "none", stroke: "currentColor", "stroke-width": 2.5, "stroke-linecap": "round", "stroke-linejoin": "round" }));
  const nav = el("nav", { ariaLabel: "Pages" }, ...PAGES.map(([id, href, text]) => {
    const link = el("a", { href }, text);
    if (id === bar.dataset.page) link.setAttribute("aria-current", "page");
    return link;
  }));
  bar.replaceChildren(el("div", { className: "wrap" }, el("a", { className: "brand", href: "index.html" }, logo, "Buy the Fear?"), nav));
}

function segmented(label, options, value, onPick) {
  return el("label", {}, label, el("div", { role: "group", ariaLabel: label, className: "seg" }, ...options.map(([v, text]) => {
    const button = el("button", { type: "button", onclick: () => onPick(v) }, text);
    button.setAttribute("aria-pressed", v === value);
    return button;
  })));
}

function amountInput(value, onSet, { live = false } = {}) {
  const box = el("input", { type: "text", inputMode: "numeric", value: usd(value), ariaLabel: "Amount" });
  const typed = () => +box.value.replace(/[^\d.]/g, "");
  box.addEventListener(live ? "input" : "change", () => { const v = typed(); if (v > 0 && v <= 1e8) onSet(v); });
  box.addEventListener("blur", () => { box.value = usd(typed() || value); });
  return el("label", {}, "Amount", box);
}

function statList(node, items) {
  node.replaceChildren(...items.map(([name, value, note]) => el("div", {}, el("dt", {}, name), el("dd", {}, value), ...(note ? [el("small", {}, note)] : []))));
}

/** Turn a Tableau Public page address into one that can be embedded. */
function embedUrl(link) {
  let u;
  try { u = new URL(link); } catch { return null; }
  if (u.protocol !== "https:" || !/(^|\.)tableau(usercontent)?\.com$/.test(u.hostname)) return null;
  const page = u.pathname.match(/\/viz\/([^/]+)\/([^/]+)/);
  if (page) u.pathname = `/views/${page[1]}/${page[2]}`;
  return `${u.origin}${u.pathname}?:embed=y&:showVizHome=no&:tabs=no&:toolbar=bottom`;
}

const tableauFrame = (src, title) => el("div", { className: "frame" }, el("iframe", { src, title, allowFullscreen: true }));

/** Tableau shows "####" for text that does not fit, so load it wide and shrink it to the page. */
function fitTableau() {
  const frame = document.querySelector(".frame");
  if (!frame) return;
  const wide = 1440, scale = Math.min(1, frame.clientWidth / wide), h = Math.max(520, innerHeight - 120, 860 * scale);
  Object.assign(frame.firstChild.style, { width: Math.max(wide, frame.clientWidth) + "px", height: h / scale + "px", transform: `scale(${scale})` });
  frame.style.height = h + "px";
}

siteHeader();
