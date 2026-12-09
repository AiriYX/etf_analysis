"use strict";
// Reusable UI components. Need core.js.

// Site header with the page nav. Put <header class="bar" data-page="home|explore|forecast"></header> in the page.
const PAGES = [["home", "index.html", "Home"], ["explore", "dashboards.html", "Explore"], ["forecast", "forecast.html", "AI forecast"]];
function siteHeader() {
  const bar = document.querySelector("header.bar"), page = bar.dataset.page;
  const logo = svg("svg", { class: "logo", viewBox: "0 0 32 32", "aria-hidden": "true" });
  logo.append(svg("path", { d: "M2 21h6l4-7 4 11 5-21 4 17h5", fill: "none", stroke: "currentColor", "stroke-width": 2.5, "stroke-linecap": "round", "stroke-linejoin": "round" }));
  const nav = el("nav", { ariaLabel: "Pages" }, ...PAGES.map(([id, href, text]) => {
    const a = el("a", { href }, text);
    if (id === page) a.setAttribute("aria-current", "page");
    return a;
  }));
  bar.replaceChildren(el("div", { className: "wrap" }, el("a", { className: "brand", href: "index.html" }, logo, "Buy the Fear?"), nav));
}

// Segmented buttons: segmented("Fund", [["SPY","SPY"],["QQQ","QQQ"]], "SPY", v => ...)
function segmented(label, options, value, onPick) {
  return el("label", {}, label, el("div", { role: "group", ariaLabel: label, className: "seg" }, ...options.map(([v, text]) => {
    const b = el("button", { type: "button" }, text);
    b.setAttribute("aria-pressed", v === value);
    b.onclick = () => onPick(v);
    return b;
  })));
}

// Dollar amount box. live: update while typing (true) or on change (false).
function amountInput(value, onSet, live = false) {
  const box = el("input", { type: "text", inputMode: "numeric", value: usd(value), ariaLabel: "Amount" });
  box.addEventListener(live ? "input" : "change", () => { const v = +box.value.replace(/[^\d.]/g, ""); if (v > 0 && v <= 1e8) onSet(v); });
  box.addEventListener("blur", () => { box.value = usd(+box.value.replace(/[^\d.]/g, "") || value); });
  return el("label", {}, "Amount", box);
}

// Stat cards: statList(node, [[label, value, note?], ...]) into a <dl>
function statList(node, items) {
  node.replaceChildren(...items.map(([dt, dd, note]) => el("div", {}, el("dt", {}, dt), el("dd", {}, dd), ...(note ? [el("small", {}, note)] : []))));
}

// Tableau Public embed: turns a normal page address into an embeddable one.
function embedUrl(link) {
  let u;
  try { u = new URL(link); } catch { return null; }
  if (u.protocol !== "https:" || !/(^|\.)tableau(usercontent)?\.com$/.test(u.hostname)) return null;
  const page = u.pathname.match(/\/viz\/([^/]+)\/([^/]+)/);
  if (page) u.pathname = `/views/${page[1]}/${page[2]}`;
  return `${u.origin}${u.pathname}?:embed=y&:showVizHome=no&:tabs=no&:toolbar=bottom`;
}
function tableauFrame(src, title) {
  return el("div", { className: "frame" }, el("iframe", { src, title, allowFullscreen: true }));
}
// Tableau hides text that does not fit ("####"), so give it a wide page, shrink it to fit, and fill the screen height.
function fitTableau() {
  const frame = document.querySelector(".frame");
  if (!frame) return;
  const wide = 1440, scale = Math.min(1, frame.clientWidth / wide), h = Math.max(520, innerHeight - 120, 860 * scale);
  Object.assign(frame.firstChild.style, { width: Math.max(wide, frame.clientWidth) + "px", height: h / scale + "px", transform: `scale(${scale})` });
  frame.style.height = h + "px";
}

siteHeader();
