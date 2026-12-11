"use strict";
// Plays out simulated futures. Each one joins five real 12-month pieces, and the piece for year y comes from
// year y after a random look-alike month. So every future starts the way markets did after days like today.
const SIMS = 1000, MONTHS = 60, RUN_TIME = 5200;

function randomFrom(seed) {
  return () => {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let x = Math.imul(seed ^ seed >>> 15, 1 | seed);
    x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x;
    return ((x ^ x >>> 14) >>> 0) / 4294967296;
  };
}

function simulate(realPaths, seed) {
  const random = randomFrom(seed);
  return Array.from({ length: SIMS }, () => {
    const path = new Float32Array(MONTHS + 1);
    path[0] = 1;
    for (let start = 0; start < MONTHS; start += 12) {
      const real = realPaths[Math.floor(random() * realPaths.length)];
      for (let m = 1; m <= 12; m++) path[start + m] = path[start] * real[start + m] / real[start];
    }
    return path;
  });
}

function percentile(values, q) {
  const sorted = Float64Array.from(values).sort();
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
}

const simulator = {
  forecast: null, fund: "SPY", amount: 50000, runs: 0, paths: null, frame: 0,

  /** Show a fund and amount. Runs again if a simulation is already on screen. */
  show(forecast, fund, amount) {
    Object.assign(this, { forecast, fund, amount });
    this.paths ? this.run() : this.drawIdle();
  },

  monthLabel(m) {
    const d = new Date(this.forecast.through + "T12:00");
    d.setMonth(d.getMonth() + m);
    return d.toLocaleDateString("en-US", { month: "short", year: "numeric" });
  },

  modelRange(years) { return this.forecast.today[years].range[this.fund]; },

  drawIdle() {
    cancelAnimationFrame(this.frame);
    this.drawFrame();
    this.drawStats(0);
    this.setButton(`▶ Run ${SIMS.toLocaleString()} futures`);
    rich($("today-result"), `Model's typical by ${this.forecast.year[5]}: **${usd(this.modelRange(5)[1] * this.amount)}**. Press run to watch it play out.`);
  },

  run() {
    cancelAnimationFrame(this.frame);
    this.runs++;
    this.paths = simulate(this.forecast.sim[this.fund], 20261207 + this.runs * 7919);
    const { x, y, ctx, overlay, chart } = this.drawFrame(), start = performance.now();
    const time = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : RUN_TIME;
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(91, 67, 214, 0.07)";
    this.setButton("Simulating…", true);
    let drawn = 0;
    const step = now => {
      const t = time ? Math.min(MONTHS, Math.floor((now - start) / time * MONTHS)) : MONTHS;
      if (t > drawn) {
        ctx.beginPath();
        for (const path of this.paths) {
          ctx.moveTo(x(drawn), y(path[drawn] * this.amount));
          for (let m = drawn + 1; m <= t; m++) ctx.lineTo(x(m), y(path[m] * this.amount));
        }
        ctx.stroke();
        drawn = t;
        this.drawStats(t);
      }
      if (t < MONTHS) this.frame = requestAnimationFrame(step); else this.finish(chart, overlay);
    };
    this.frame = requestAnimationFrame(step);
  },

  setButton(text, busy = false) {
    $("run").textContent = text;
    $("run").disabled = busy;
  },

  statsAt(month) {
    const values = this.paths.map(p => p[month]);
    return { low: percentile(values, .1) * this.amount, middle: percentile(values, .5) * this.amount, ahead: values.filter(v => v > 1).length / SIMS };
  },

  drawStats(month) {
    const s = this.paths && this.statsAt(month);
    $("clock").textContent = this.monthLabel(month);
    statList($("simstats"), [
      ["Futures running", s ? SIMS.toLocaleString() : "0"],
      ["Typical so far", usd(s ? s.middle : this.amount)],
      ["1 in 10 below", s ? usd(s.low) : "–"],
      ["Ahead of what you put in", s ? pct(s.ahead) : "–"],
    ]);
  },

  /** Axes and the model's range. The 1,000 lines go on a canvas behind the svg, which is much faster. */
  drawFrame() {
    const box = $("today-chart"), a = this.amount, width = box.clientWidth, small = width < 600, height = small ? 320 : 420;
    const top = this.modelRange(5)[2];
    const highest = this.paths ? percentile(this.paths.map(p => Math.max(...p)), .99) : top * 1.3;
    const chart = chartFrame({
      width, height, left: 70, right: small ? 16 : 120, top: 18, bottom: 34, count: MONTHS + 1, format: short,
      yTicks: ticks(0, Math.max(highest, top * 1.1) * a, 5),
      label: `Simulated futures for ${usd(a)} in ${this.fund}, from today to ${this.forecast.year[5]}`,
    });
    const { root, x, y, left, right, plotWidth, plotHeight } = chart, years = Object.keys(this.forecast.year);

    root.append(svg("line", { x1: left, x2: width - right, y1: y(a), y2: y(a), style: "stroke:var(--edge);stroke-dasharray:4 5" }),
      svg("text", { x: left + 6, y: y(a) + 20 }, "What you put in"));
    for (const yr of [0, ...years]) root.append(svg("text", { x: x(12 * yr), y: height - 8, "text-anchor": "middle", style: yr ? "" : "font-weight:700" }, yr ? this.forecast.year[yr] : "Today"));

    const edge = i => [[0, 1], ...years.map(yr => [12 * yr, this.modelRange(yr)[i]])].map(([m, v]) => `${x(m)} ${y(v * a)}`);
    root.append(svg("path", { d: "M" + [...edge(0), ...edge(2).reverse()].join("L") + "Z", style: "fill:#5b43d61a;stroke:#5b43d655;stroke-dasharray:3 4" }));
    const overlay = svg("g");
    root.append(overlay);

    const canvas = el("canvas", { width: width * devicePixelRatio, height: height * devicePixelRatio, ariaHidden: "true" });
    Object.assign(canvas.style, { width: width + "px", height: height + "px" });
    box.replaceChildren(el("div", { className: "simcanvas" }, canvas, root));
    const ctx = canvas.getContext("2d");
    ctx.scale(devicePixelRatio, devicePixelRatio);
    ctx.beginPath();
    ctx.rect(left, chart.top, plotWidth, plotHeight);
    ctx.clip();
    return { x, y, ctx, overlay, chart };
  },

  finish(chart, overlay) {
    const { x, y, right } = chart, [bad, typical, good] = [.1, .5, .9].map(q =>
      Array.from({ length: MONTHS + 1 }, (_, m) => percentile(this.paths.map(p => p[m]), q) * this.amount));
    const outer = "stroke:var(--night);stroke-width:1.75;stroke-dasharray:6 5", middle = "stroke:var(--violet);stroke-width:3.5";
    for (const [line, style] of [[bad, outer], [typical, middle], [good, outer]]) overlay.append(svg("path", { d: linePath(line, x, y), style: "fill:none;" + style }));
    if (right > 60) this.drawEndings(chart, overlay);
    for (const [line, name] of [[bad, "Bad case"], [typical, "Typical"], [good, "Good case"]])
      overlay.append(svg("text", { x: x(MONTHS) - 6, y: y(line[MONTHS]) - 8, "text-anchor": "end", style: "font-weight:700;fill:var(--ink)" }, `${name} ${short(line[MONTHS])}`));
    hoverLine(overlay, chart, { onMove: (e, m) => showTip(e, this.monthLabel(m), [
      { name: "Good case (top 10%)", value: usd(good[m]) },
      { name: "Typical", value: usd(typical[m]), color: "var(--violet)" },
      { name: "Bad case (bottom 10%)", value: usd(bad[m]) },
    ]) });

    const end = this.statsAt(MONTHS);
    rich($("today-result"), `${usd(this.amount)} → typically **${usd(end.middle)}** by ${this.forecast.year[5]}. **${pct(end.ahead)}** of futures ended ahead.`);
    this.setButton("↻ Run again");
  },

  /** A sideways histogram of where the futures ended. */
  drawEndings({ y, width, right, top, plotHeight }, overlay) {
    const bins = 24, size = plotHeight / bins, floor = y(0), left = width - right + 10, counts = new Array(bins).fill(0);
    for (const path of this.paths) counts[Math.max(0, Math.min(bins - 1, Math.floor((floor - y(path[MONTHS] * this.amount)) / size)))]++;
    const most = Math.max(...counts);
    counts.forEach((c, k) => c && overlay.append(svg("rect", { x: left, y: floor - (k + 1) * size + 1, width: (right - 50) * c / most, height: Math.max(1, size - 2), rx: 2, style: "fill:#5b43d6aa" })));
    overlay.append(svg("text", { x: left, y: top + 4 }, "Where they ended"));
  },
};
