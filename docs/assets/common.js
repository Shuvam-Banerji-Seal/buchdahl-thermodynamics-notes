/* Study notes on Buchdahl -- shared helpers for every page.
 * No build step, no dependencies except KaTeX (loaded from jsDelivr).
 *
 * Page contract: <body data-lecture="N"> (0 for the index page).
 * Math: write $...$ inline and $$...$$ display; KaTeX auto-render runs on load.
 */
(function () {
  "use strict";

  const LECTURES = [
    [1, "Preliminary Remarks"],
    [2, "Thermodynamic Systems"],
    [3, "States and Transitions. Adiabatic Isolation. Irreversibility"],
    [4, "The Second Law. Entropy and the Entropy Principle"],
    [5, "The First Law. Energy and Heat"],
    [6, "The Zeroth Law"],
    [7, "Entropy Revisited: Metrical Entropy and Absolute Temperature"],
    [8, "Constitutive Coordinates. Characteristic Functions"],
    [9, "The Sign of T. The Third Law"],
    [10, "Pseudo-States. Equilibrium Conditions. The Phase Rule"],
    [11, "The Idea of ‘Applications of Thermodynamics’"],
    [12, "Pseudo-States Revisited: Phenomenological Theory of Fluctuations. Ensembles"],
    [13, "Microscopic Structure and Statistical Thermodynamics"],
    [14, "The Canonical Ensemble"],
    [15, "The Grand Canonical Ensemble. The Constant a. The Constant-Pressure Ensemble"],
    [16, "The Entropy Principle. Implications of the Third Law"],
    [17, "The Quantum-Statistical Canonical and Grand Canonical Ensembles"],
    [18, "Semi-Classical Gaseous Systems"],
    [19, "Ideal Fermion and Boson Gases"],
    [20, "Historical Remarks. Negative Absolute Temperatures"],
  ];

  const SVGNS = "http://www.w3.org/2000/svg";
  const pad2 = (n) => String(n).padStart(2, "0");

  /* ---------- page chrome ---------- */
  function rootPrefix() {
    const n = Number(document.body.dataset.lecture || 0);
    return n > 0 ? "../" : "";
  }
  function lecHref(n) {
    return rootPrefix() + "lectures/lec" + pad2(n) + ".html";
  }

  function buildTopbar() {
    const n = Number(document.body.dataset.lecture || 0);
    const bar = document.createElement("nav");
    bar.className = "topbar";
    const opts = LECTURES.map(([k, t]) =>
      `<option value="${k}" ${k === n ? "selected" : ""}>${k}. ${t}</option>`).join("");
    bar.innerHTML = `<div class="wrap">
      <a class="brand" href="${rootPrefix()}index.html">Buchdahl · study notes</a>
      <span class="spacer"></span>
      <label><span class="sr" style="position:absolute;left:-9999px">Go to lecture</span>
      <select aria-label="Go to lecture">
        <option value="0" ${n === 0 ? "selected" : ""}>All lectures</option>${opts}
      </select></label></div>`;
    bar.querySelector("select").addEventListener("change", (e) => {
      const k = Number(e.target.value);
      location.href = k === 0 ? rootPrefix() + "index.html" : lecHref(k);
    });
    document.body.prepend(bar);
  }

  function buildPager() {
    const n = Number(document.body.dataset.lecture || 0);
    if (!n) return;
    const host = document.querySelector("main") || document.body;
    const p = document.createElement("div");
    p.className = "pager";
    const prev = LECTURES.find(([k]) => k === n - 1);
    const next = LECTURES.find(([k]) => k === n + 1);
    p.innerHTML =
      (prev ? `<a class="prev" href="${lecHref(prev[0])}"><small>← Lecture ${prev[0]}</small>${prev[1]}</a>` : "<span></span>") +
      (next ? `<a class="next" href="${lecHref(next[0])}"><small>Lecture ${next[0]} →</small>${next[1]}</a>` : "<span></span>");
    host.appendChild(p);
    const f = document.createElement("footer");
    f.className = "site";
    f.innerHTML = `<div class="wrap">Personal study notes based on H. A. Buchdahl,
      <em>Twenty Lectures on Thermodynamics</em> (Pergamon, 1975). Explanations and
      diagrams are our own; short formal statements quoted from the book are marked as such.
      The full worked notes are in the accompanying PDF.</div>`;
    document.body.appendChild(f);
  }

  function loadKatex() {
    const base = "https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/";
    const css = document.createElement("link");
    css.rel = "stylesheet"; css.href = base + "katex.min.css";
    document.head.appendChild(css);
    const s1 = document.createElement("script");
    s1.src = base + "katex.min.js"; s1.defer = true;
    s1.onload = () => {
      const s2 = document.createElement("script");
      s2.src = base + "contrib/auto-render.min.js";
      s2.onload = () => renderMath(document.body);
      document.head.appendChild(s2);
    };
    document.head.appendChild(s1);
  }
  function renderMath(node) {
    if (!window.renderMathInElement) return;
    window.renderMathInElement(node, {
      delimiters: [
        { left: "$$", right: "$$", display: true },
        { left: "$", right: "$", display: false },
      ],
      throwOnError: false,
    });
  }

  /* ---------- SVG helpers ---------- */
  function el(tag, attrs, parent) {
    const e = document.createElementNS(SVGNS, tag);
    if (attrs) for (const k in attrs) {
      if (k === "text") e.textContent = attrs[k];
      else e.setAttribute(k, attrs[k]);
    }
    if (parent) parent.appendChild(e);
    return e;
  }
  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

  /** Linear scale [d0,d1] -> [r0,r1] with .invert */
  function scale(d0, d1, r0, r1) {
    const f = (x) => r0 + ((x - d0) / (d1 - d0)) * (r1 - r0);
    f.invert = (y) => d0 + ((y - r0) / (r1 - r0)) * (d1 - d0);
    f.domain = [d0, d1]; f.range = [r0, r1];
    return f;
  }

  /**
   * A plotting frame inside an <svg viewBox="0 0 W H">.
   * opts: {x:[min,max], y:[min,max], margin:{l,r,t,b}, xlabel, ylabel, xticks, yticks, grid}
   * returns {g, sx, sy, plot(fn, cls, [a,b], n), path(points, cls), clipId}
   */
  let clipCounter = 0;
  function frame(svg, opts) {
    const vb = svg.viewBox.baseVal;
    const W = vb.width, H = vb.height;
    const m = Object.assign({ l: 52, r: 18, t: 16, b: 40 }, opts.margin || {});
    const sx = scale(opts.x[0], opts.x[1], m.l, W - m.r);
    const sy = scale(opts.y[0], opts.y[1], H - m.b, m.t);
    const g = el("g", {}, svg);
    const id = "clip" + (++clipCounter);
    const defs = el("defs", {}, g);
    const cp = el("clipPath", { id }, defs);
    el("rect", { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b }, cp);

    const ticks = (lo, hi, given) => {
      if (given) return given;
      const span = hi - lo, raw = span / 5;
      const p = Math.pow(10, Math.floor(Math.log10(raw)));
      const step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= raw);
      const out = [];
      for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10));
      return out;
    };
    const fmt = opts.fmt || ((v) => (Math.abs(v) >= 1000 || (Math.abs(v) < 0.01 && v !== 0)) ? v.toExponential(0) : +v.toFixed(3));
    const xt = opts.xticks === false ? [] : ticks(opts.x[0], opts.x[1], opts.xticks);
    const yt = opts.yticks === false ? [] : ticks(opts.y[0], opts.y[1], opts.yticks);
    if (opts.grid !== false) {
      xt.forEach((v) => el("line", { x1: sx(v), x2: sx(v), y1: sy(opts.y[0]), y2: sy(opts.y[1]), class: "grid" }, g));
      yt.forEach((v) => el("line", { x1: sx(opts.x[0]), x2: sx(opts.x[1]), y1: sy(v), y2: sy(v), class: "grid" }, g));
    }
    const x0 = opts.y[0] <= 0 && opts.y[1] >= 0 && opts.axisAtZero ? sy(0) : sy(opts.y[0]);
    const y0 = opts.x[0] <= 0 && opts.x[1] >= 0 && opts.axisAtZero ? sx(0) : sx(opts.x[0]);
    el("line", { x1: sx(opts.x[0]), x2: sx(opts.x[1]), y1: x0, y2: x0, class: "axis" }, g);
    el("line", { x1: y0, x2: y0, y1: sy(opts.y[0]), y2: sy(opts.y[1]), class: "axis" }, g);
    xt.forEach((v) => {
      el("line", { x1: sx(v), x2: sx(v), y1: x0, y2: x0 + 4, class: "axis" }, g);
      if (opts.xticklabels !== false) el("text", { x: sx(v), y: x0 + 17, "text-anchor": "middle", class: "muted", "font-size": 11, text: fmt(v) }, g);
    });
    yt.forEach((v) => {
      el("line", { x1: y0 - 4, x2: y0, y1: sy(v), y2: sy(v), class: "axis" }, g);
      if (opts.yticklabels !== false) el("text", { x: y0 - 7, y: sy(v) + 4, "text-anchor": "end", class: "muted", "font-size": 11, text: fmt(v) }, g);
    });
    if (opts.xlabel) el("text", { x: W - m.r, y: H - 6, "text-anchor": "end", "font-style": "italic", text: opts.xlabel }, g);
    if (opts.ylabel) el("text", { x: m.l + 6, y: m.t + 4, "font-style": "italic", text: opts.ylabel }, g);

    const layer = el("g", { "clip-path": `url(#${id})` }, g);
    return {
      g, layer, sx, sy, clipId: id,
      /** plot y=fn(x); returns the <path> */
      plot(fn, cls, range, n) {
        const [a, b] = range || opts.x;
        n = n || 300;
        let d = "", pen = false;
        for (let i = 0; i <= n; i++) {
          const x = a + ((b - a) * i) / n;
          const y = fn(x);
          if (!isFinite(y)) { pen = false; continue; }
          const py = Math.max(-1e4, Math.min(1e4, sy(y)));
          d += (pen ? "L" : "M") + sx(x).toFixed(2) + "," + py.toFixed(2);
          pen = true;
        }
        return el("path", { d, class: "curve " + (cls || "c-blue") }, layer);
      },
      /** polyline through [[x,y],...] in data coords */
      path(pts, cls, closed) {
        const d = pts.map((p, i) => (i ? "L" : "M") + sx(p[0]).toFixed(2) + "," + sy(p[1]).toFixed(2)).join("") + (closed ? "Z" : "");
        return el("path", { d, class: cls || "curve c-blue" }, layer);
      },
    };
  }

  /** Bind a range input to a callback; shows formatted value in a sibling .val */
  function slider(id, onChange, fmt) {
    const inp = document.getElementById(id);
    if (!inp) return null;
    const out = inp.parentElement.querySelector(".val");
    const f = fmt || ((v) => (+v).toFixed(2));
    const run = () => { const v = parseFloat(inp.value); if (out) out.textContent = f(v); onChange(v); };
    inp.addEventListener("input", run);
    run();
    return inp;
  }

  /** Make an SVG element draggable in data coords of frame F.
   * onMove(x,y) gets data coords; return false to reject. */
  function draggable(node, svg, F, onMove) {
    let active = false;
    const toData = (evt) => {
      const pt = svg.createSVGPoint();
      const t = evt.touches ? evt.touches[0] : evt;
      pt.x = t.clientX; pt.y = t.clientY;
      const p = pt.matrixTransform(svg.getScreenCTM().inverse());
      return [F.sx.invert(p.x), F.sy.invert(p.y)];
    };
    node.classList.add("handle");
    node.addEventListener("pointerdown", (e) => { active = true; node.setPointerCapture(e.pointerId); e.preventDefault(); });
    node.addEventListener("pointermove", (e) => { if (active) { const [x, y] = toData(e); onMove(x, y); } });
    const stop = () => { active = false; };
    node.addEventListener("pointerup", stop);
    node.addEventListener("pointercancel", stop);
  }

  /** Numerical helpers */
  const num = {
    linspace(a, b, n) { const o = []; for (let i = 0; i < n; i++) o.push(a + ((b - a) * i) / (n - 1)); return o; },
    /** Simpson integral of f on [a,b] with n (even) panels */
    integrate(f, a, b, n) {
      n = n || 400; if (n % 2) n++;
      const h = (b - a) / n; let s = f(a) + f(b);
      for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
      return (s * h) / 3;
    },
    /** bisection root of f on [a,b] */
    root(f, a, b, tol) {
      tol = tol || 1e-10; let fa = f(a);
      for (let i = 0; i < 200; i++) {
        const m = 0.5 * (a + b), fm = f(m);
        if (Math.abs(b - a) < tol) return m;
        if ((fm > 0) === (fa > 0)) { a = m; fa = fm; } else b = m;
      }
      return 0.5 * (a + b);
    },
    clamp(x, a, b) { return Math.max(a, Math.min(b, x)); },
  };

  /** Animation loop helper: returns {start, stop, running} */
  function animator(step) {
    let id = null, last = 0;
    const loop = (t) => { const dt = last ? (t - last) / 1000 : 0; last = t; step(dt); id = requestAnimationFrame(loop); };
    return {
      start() { if (id === null) { last = 0; id = requestAnimationFrame(loop); } },
      stop() { if (id !== null) cancelAnimationFrame(id); id = null; },
      get running() { return id !== null; },
    };
  }

  window.BK = { LECTURES, el, clear, scale, frame, slider, draggable, num, animator, renderMath, lecHref, pad2 };

  document.addEventListener("DOMContentLoaded", () => {
    buildTopbar();
    buildPager();
    loadKatex();
  });
})();
