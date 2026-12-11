"use strict";
const COLOR = { high: "var(--high)", medium: "var(--medium)", low: "var(--low)", now: "var(--now)", later: "var(--later)" };

/** Round axis values that cover lo to hi. */
function ticks(lo, hi, count) {
  const raw = (hi - lo) / count, power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(n => n * power).find(n => n >= raw);
  const out = [];
  for (let v = Math.floor(lo / step) * step; v < hi + step * .999; v += step) out.push(+v.toFixed(6));
  return out;
}

const points = (values, x, y) => values.map((v, i) => x(i).toFixed(1) + " " + y(v).toFixed(1)).join("L");
const linePath = (values, x, y) => "M" + points(values, x, y);

/** Scales, sized svg and horizontal grid lines shared by the charts with a value axis. */
function chartFrame({ width, height, left, right, top, bottom, count, yTicks, label, format }) {
  const lo = yTicks[0], hi = yTicks.at(-1), plotWidth = width - left - right, plotHeight = height - top - bottom;
  const x = i => left + plotWidth * i / (count - 1), y = v => top + plotHeight * (1 - (v - lo) / (hi - lo));
  const root = svg("svg", { viewBox: `0 0 ${width} ${height}`, height, role: "img", "aria-label": label });
  for (const v of yTicks) root.append(
    svg("line", { x1: left, x2: width - right, y1: y(v), y2: y(v), style: "stroke:var(--line)" }),
    svg("text", { x: left - 8, y: y(v) + 5, "text-anchor": "end" }, format(v)));
  return { root, x, y, width, height, left, right, top, bottom, plotWidth, plotHeight, count };
}

/** A vertical line that follows the pointer and reports the nearest point. */
function hoverLine(parent, frame, { onMove, onLeave = () => {}, color = "var(--soft)" }) {
  const { x, left, top, plotWidth, plotHeight, count } = frame;
  const hair = svg("line", { y1: top, y2: top + plotHeight, style: `stroke:${color};visibility:hidden` });
  const hit = svg("rect", { x: left, y: top, width: plotWidth, height: plotHeight, fill: "transparent" });
  hit.addEventListener("pointermove", e => {
    const box = hit.ownerSVGElement.getBoundingClientRect();
    const i = Math.max(0, Math.min(count - 1, Math.round((e.clientX - box.left - left) / plotWidth * (count - 1))));
    hair.setAttribute("x1", x(i)); hair.setAttribute("x2", x(i)); hair.style.visibility = "visible";
    onMove(e, i, e.clientY - box.top);
  });
  hit.addEventListener("pointerleave", () => { hair.style.visibility = "hidden"; hideTip(); onLeave(); });
  parent.append(hair, hit);
}

/** near(i) is called with the line closest to the pointer, or -1. */
function lineChart(box, { series, xTicks, head, format, formatFull = format, label, near = () => {} }) {
  const width = box.clientWidth, count = series[0].values.length, all = series.flatMap(s => s.values);
  const frame = chartFrame({
    width, height: Math.max(330, Math.min(640, innerHeight - 400)), left: 58, right: 14, top: 16, bottom: 34,
    count, yTicks: ticks(Math.min(...all), Math.max(...all), 5), label, format,
  });
  const { root, x, y, height } = frame;
  const every = Math.ceil(xTicks.length / Math.max(2, Math.floor((width - frame.left) / 76)));
  xTicks.forEach(([i, text], k) => { if (k % every === 0) root.append(svg("text", { x: x(i), y: height - 8, "text-anchor": i === count - 1 ? "end" : "middle" }, text)); });
  for (const s of series) root.append(svg("path", { class: "series", d: linePath(s.values, x, y),
    style: `fill:none;stroke:${s.color};stroke-linejoin:round;stroke-linecap:round;${s.dash ? "stroke-dasharray:7 6" : ""}` }));
  hoverLine(root, frame, {
    onMove(e, i, pointerY) {
      const gaps = series.map(s => Math.abs(y(s.values[i]) - pointerY)), best = Math.min(...gaps);
      near(best < 24 ? gaps.indexOf(best) : -1);
      showTip(e, head(i), series.map(s => ({ ...s, value: formatFull(s.values[i]) })));
    },
    onLeave: () => near(-1),
  });
  box.replaceChildren(root);
}

/** One bar per portfolio, from its bad case to its good case, with a dot on the typical result. */
function rangeChart(box, rows, amount, label) {
  const W = box.clientWidth, row = 76, T = 8, H = T + rows.length * row + 34, small = W < 600, L = small ? 0 : 170, R = 30;
  const xs = ticks(0, Math.max(...rows.map(r => r.high)) * amount, small ? 3 : 5), x = v => L + (W - L - R) * v / xs.at(-1);
  const root = svg("svg", { viewBox: `0 0 ${W} ${H}`, height: H, role: "img", "aria-label": label });
  for (const v of xs) root.append(svg("line", { x1: x(v), x2: x(v), y1: T, y2: H - 30, style: "stroke:var(--line)" }),
    svg("text", { x: x(v), y: H - 8, "text-anchor": v || !small ? "middle" : "start" }, short(v)));
  root.append(svg("line", { x1: x(amount), x2: x(amount), y1: T, y2: H - 30, style: "stroke:var(--soft);stroke-width:1.5" }));
  rows.forEach((r, i) => {
    const cy = T + i * row + 46, mid = x(r.mid * amount), low = x(r.low * amount);
    const hit = svg("rect", { x: 0, y: T + i * row, width: W, height: row, fill: "transparent" });
    hit.addEventListener("pointermove", e => showTip(e, r.name, [["Good case", r.high], ["Typical", r.mid], ["Bad case", r.low]].map(([name, v]) => ({ name, value: usd(v * amount) }))));
    hit.addEventListener("pointerleave", hideTip);
    root.append(svg("text", { x: 0, y: small ? cy - 26 : cy + 5, class: "strong" }, r.name),
      svg("rect", { x: low, y: cy - 7, width: x(r.high * amount) - low, height: 14, rx: 4, style: "fill:var(--range)" }),
      svg("circle", { cx: mid, cy, r: 8, style: "fill:var(--accent);stroke:var(--back);stroke-width:2" }),
      svg("text", { x: mid, y: cy - 16, "text-anchor": "middle", class: "strong" }, small ? "" : usd(r.mid * amount)),
      hit);
  });
  box.replaceChildren(root);
}
