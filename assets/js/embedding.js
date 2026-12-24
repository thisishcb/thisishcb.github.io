/* Organic style: cell fields drawn from the research data.
 *
 *  - Hero ([data-field]): a few thousand "cells" gather from noise into one
 *    cluster per research theme, the way an embedding settles. The cursor
 *    nudges cells aside. Drawn once, then idle.
 *  - Plot ([data-embed]): a UMAP-like scatter where each paper is a point in
 *    its theme's cluster; papers on two themes sit between clusters, and a
 *    faint arrow runs through each theme's papers in date order.
 *
 * Data comes from #research-data ({lines, palette, pubs}). Line colours come
 * from the palette, by line order, so every style branch can share content.
 */
(() => {
  "use strict";
  const dataEl = document.getElementById("research-data");
  if (!dataEl) return;
  const DATA = JSON.parse(dataEl.textContent);
  const palette = DATA.palette && DATA.palette.length ? DATA.palette : ["#FF5C7A", "#6E8BFF", "#47DE8F"];
  const LINES = DATA.lines.map((l, i) => ({ ...l, color: palette[i % palette.length] }));
  const IDX = Object.fromEntries(LINES.map((l, i) => [l.id, i]));
  const PUBS = DATA.pubs
    .map((p) => ({ ...p, lines: (p.lines || []).filter((id) => id in IDX).sort((a, b) => IDX[a] - IDX[b]) }))
    .filter((p) => p.lines.length);
  const REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const NS = "http://www.w3.org/2000/svg";

  /* ---------- helpers ---------- */
  function rng(seed) {                       // mulberry32
    let a = seed >>> 0;
    return () => {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const gauss = (r) => {
    let u = 0, v = 0;
    while (u === 0) u = r();
    while (v === 0) v = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  const rgba = (hex, a) => {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  };
  const weightOf = (id) => {
    const n = PUBS.filter((p) => p.lines.includes(id)).length;
    const avg = PUBS.reduce((s, p) => s + p.lines.length, 0) / LINES.length || 1;
    return Math.max(0.55, Math.min(1.6, n / avg));
  };
  const pairsWithShared = () => {
    const m = new Map();
    PUBS.filter((p) => p.lines.length > 1).forEach((p) => {
      for (let i = 0; i < p.lines.length; i++)
        for (let j = i + 1; j < p.lines.length; j++) {
          const k = p.lines[i] + "|" + p.lines[j];
          m.set(k, (m.get(k) || 0) + 1);
        }
    });
    return [...m.entries()].map(([k, n]) => ({ a: k.split("|")[0], b: k.split("|")[1], n }));
  };

  /** Cells for each cluster (several anisotropic sub-blobs) plus bridges. */
  function makeCells(r, clusters, total, extra = () => null) {
    const cells = [];
    const wsum = clusters.reduce((s, c) => s + c.w, 0);
    clusters.forEach((c, ci) => {
      const count = Math.round((total * 0.88 * c.w) / wsum);
      const blobs = Array.from({ length: 3 }, () => ({
        x: c.x + gauss(r) * c.s * 0.45, y: c.y + gauss(r) * c.s * 0.45,
        a: r() * Math.PI, sx: c.s * (0.45 + r() * 0.4), sy: c.s * (0.22 + r() * 0.22),
      }));
      for (let i = 0; i < count; i++) {
        const forced = extra(c, r);
        if (forced) { cells.push({ ...forced, ci, line: c.id }); continue; }
        const b = blobs[Math.floor(r() * blobs.length)];
        const gx = gauss(r) * b.sx, gy = gauss(r) * b.sy;
        cells.push({
          x: b.x + gx * Math.cos(b.a) - gy * Math.sin(b.a),
          y: b.y + gx * Math.sin(b.a) + gy * Math.cos(b.a),
          ci, line: c.id,
        });
      }
    });
    const byId = Object.fromEntries(clusters.map((c) => [c.id, c]));
    pairsWithShared().forEach(({ a, b, n }) => {
      const A = byId[a], B = byId[b];
      if (!A || !B) return;
      const len = Math.hypot(B.x - A.x, B.y - A.y) || 1;
      const nx = -(B.y - A.y) / len, ny = (B.x - A.x) / len;
      for (let i = 0; i < Math.min(140, 30 + n * 24); i++) {
        const t = 0.15 + r() * 0.7, off = gauss(r) * Math.min(A.s, B.s) * 0.22;
        cells.push({
          x: A.x + (B.x - A.x) * t + nx * off, y: A.y + (B.y - A.y) * t + ny * off,
          ci: r() < t ? IDX[b] : IDX[a], line: r() < t ? b : a, bridge: a + "|" + b,
        });
      }
    });
    // a sprinkle of unclustered cells
    const xs = clusters.map((c) => c.x), ys = clusters.map((c) => c.y);
    const pad = Math.max(...clusters.map((c) => c.s)) * 2;
    for (let i = 0; i < total * 0.04; i++) {
      cells.push({
        x: Math.min(...xs) - pad + r() * (Math.max(...xs) - Math.min(...xs) + 2 * pad),
        y: Math.min(...ys) - pad + r() * (Math.max(...ys) - Math.min(...ys) + 2 * pad),
        ci: Math.floor(r() * clusters.length), line: null, stray: true,
      });
    }
    return cells;
  }

  function sizeCanvas(cv) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = cv.clientWidth, h = cv.clientHeight;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    const ctx = cv.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  function drawGlow(ctx, clusters, alpha = 1, dimmed = () => false) {
    ctx.globalCompositeOperation = "lighter";
    clusters.forEach((c) => {
      const a = dimmed(c.id) ? 0.04 : 0.2 * alpha;
      const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, c.s * 2.6);
      g.addColorStop(0, rgba(c.color, a));
      g.addColorStop(1, rgba(c.color, 0));
      ctx.fillStyle = g;
      ctx.fillRect(c.x - c.s * 2.6, c.y - c.s * 2.6, c.s * 5.2, c.s * 5.2);
    });
  }

  /* =====================================================================
     Hero field
     ===================================================================== */
  const heroCanvas = document.querySelector("[data-field]");
  if (heroCanvas) {
    const hero = heroCanvas.closest(".hero") || heroCanvas.parentElement;
    let state = null;
    let raf = 0;
    const pointer = { x: -1e4, y: -1e4, t: 0 };

    function build(animate) {
      const { ctx, w, h } = sizeCanvas(heroCanvas);
      const wide = w > 900;
      const region = wide
        ? { x0: w * 0.5, x1: w * 0.95, y0: h * 0.14, y1: h * 0.9 }
        : { x0: w * 0.04, x1: w * 0.96, y0: h - 285, y1: h - 16 };
      const rw = region.x1 - region.x0, rh = region.y1 - region.y0;
      const cx = (region.x0 + region.x1) / 2, cy = (region.y0 + region.y1) / 2;
      const r = rng(20261223);
      const n = LINES.length;
      const clusters = LINES.map((l, i) => {
        const ang = (-100 + (i * 360) / n) * (Math.PI / 180) + (r() - 0.5) * 0.3;
        const rad = n === 1 ? 0 : 1;
        return {
          id: l.id, name: l.name, color: l.color, w: weightOf(l.id),
          x: cx + Math.cos(ang) * rw * 0.27 * rad, y: cy + Math.sin(ang) * rh * 0.28 * rad,
          s: Math.min(rw, rh) * (n > 4 ? 0.1 : 0.135) * Math.sqrt(weightOf(l.id)),
        };
      });
      const total = Math.min(3200, Math.max(900, (rw * rh) / 140));
      const cells = makeCells(r, clusters, total).map((c) => ({
        ...c,
        sx: region.x0 + r() * rw, sy: region.y0 + r() * rh,        // start: noise
        delay: r() * 700, rad: 0.9 + r() * 1.2, ox: 0, oy: 0,
      }));
      state = { ctx, w, h, clusters, cells, region, start: performance.now(), animate, cx, cy };
    }

    function frame(now) {
      const { ctx, w, h, clusters, cells, start, animate, cx, cy } = state;
      const t = animate ? now - start : 1e9;
      let busy = false;
      ctx.globalCompositeOperation = "source-over";
      ctx.clearRect(0, 0, w, h);
      const prog = Math.min(1, t / 2600);
      drawGlow(ctx, clusters, prog);
      const near = now - pointer.t < 600;
      for (const c of cells) {
        let p = Math.min(1, Math.max(0, (t - c.delay) / 2000));
        if (p < 1) busy = true;
        p = 1 - Math.pow(1 - p, 3);
        let x = c.sx + (c.x - c.sx) * p, y = c.sy + (c.y - c.sy) * p;
        if (near && !REDUCED) {
          const dx = x - pointer.x, dy = y - pointer.y, d = Math.hypot(dx, dy);
          if (d < 90 && d > 0.01) { const f = (1 - d / 90) * 2.4; c.ox += (dx / d) * f; c.oy += (dy / d) * f; }
        }
        c.ox *= 0.88; c.oy *= 0.88;
        if (Math.abs(c.ox) + Math.abs(c.oy) > 0.05) busy = true;
        x += c.ox; y += c.oy;
        ctx.fillStyle = rgba(clusters[c.ci].color, c.stray ? 0.35 : 0.7);
        ctx.beginPath(); ctx.arc(x, y, c.rad, 0, Math.PI * 2); ctx.fill();
      }
      // theme names beside their clusters
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = Math.max(0, (prog - 0.6) / 0.4);
      ctx.font = `480 14px Geologica, system-ui, sans-serif`;
      clusters.forEach((c) => {
        let dx = c.x - cx, dy = c.y - cy;
        const d = Math.hypot(dx, dy) || 1;
        dx /= d; dy /= d;
        const lx = c.x + dx * c.s * 2.1, ly = c.y + dy * c.s * 2.1;
        // keep the whole label inside the canvas
        const tw = ctx.measureText(c.name).width;
        let left = dx > 0.3 ? lx : dx < -0.3 ? lx - tw : lx - tw / 2;
        left = Math.max(12, Math.min(w - tw - 12, left));
        ctx.textAlign = "left";
        ctx.fillStyle = c.color;
        ctx.fillText(c.name, left, Math.max(22, Math.min(h - 10, ly + 5)));
      });
      ctx.globalAlpha = 1;
      if (busy || near) raf = requestAnimationFrame(frame);
      else raf = 0;
    }
    const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };

    const go = () => { build(!REDUCED); kick(); };
    (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(go);

    if (!REDUCED) {
      hero.addEventListener("pointermove", (e) => {
        const b = heroCanvas.getBoundingClientRect();
        pointer.x = e.clientX - b.left; pointer.y = e.clientY - b.top; pointer.t = performance.now();
        kick();
      });
    }
    let rt;
    window.addEventListener("resize", () => {
      clearTimeout(rt);
      rt = setTimeout(() => { if (!state) return; cancelAnimationFrame(raf); raf = 0; build(false); kick(); }, 150);
    });
  }

  /* =====================================================================
     Research plot
     ===================================================================== */
  const host = document.querySelector("[data-embed]");
  if (host) {
    const stage = host.querySelector(".embed__stage");
    const canvas = host.querySelector(".embed__cells");
    const legend = host.querySelector(".embed__lines");
    let active = null;
    let model = null;
    let svg = null;
    let points = [];

    const tip = document.createElement("div");
    tip.className = "embed__tip";
    tip.hidden = true;
    tip.setAttribute("role", "dialog");
    host.appendChild(tip);
    let openPt = null;

    function layout() {
      const W = stage.clientWidth, H = stage.clientHeight;
      const r = rng(7);
      const n = LINES.length;
      const cx = W / 2, cy = H / 2;
      const clusters = LINES.map((l, i) => {
        const ang = ((n === 3 ? -150 : -90) + (i * 360) / n) * (Math.PI / 180);
        const rad = n === 1 ? 0 : 1;
        return {
          id: l.id, name: l.name, color: l.color, w: weightOf(l.id), ang,
          x: cx + Math.cos(ang) * W * 0.29 * rad, y: cy + Math.sin(ang) * H * 0.27 * rad,
          s: Math.min(W, H) * (n > 4 ? 0.075 : 0.105) * Math.sqrt(weightOf(l.id)),
        };
      });
      const byId = Object.fromEntries(clusters.map((c) => [c.id, c]));

      // trajectories: a gentle curve through each cluster, tangent to the ring
      clusters.forEach((c) => {
        const tx = -Math.sin(c.ang), ty = Math.cos(c.ang);           // tangent
        const ox = Math.cos(c.ang), oy = Math.sin(c.ang);            // outward
        const L = c.s * 1.35;
        c.p0 = { x: c.x - tx * L, y: c.y - ty * L };
        c.p2 = { x: c.x + tx * L, y: c.y + ty * L };
        c.p1 = { x: c.x + ox * c.s * 0.7, y: c.y + oy * c.s * 0.7 };
      });
      const bez = (c, t) => ({
        x: (1 - t) ** 2 * c.p0.x + 2 * (1 - t) * t * c.p1.x + t * t * c.p2.x,
        y: (1 - t) ** 2 * c.p0.y + 2 * (1 - t) * t * c.p1.y + t * t * c.p2.y,
      });

      const pts = PUBS.map((p) => ({ p, rad: Math.min(17, 5.5 + 2.1 * Math.sqrt(p.cited || 0)) }));
      // single-theme papers ride their cluster's curve in date order
      clusters.forEach((c) => {
        const mine = pts.filter((q) => q.p.lines.length === 1 && q.p.lines[0] === c.id)
          .sort((a, b) => (a.p.year || 9999) - (b.p.year || 9999) || (b.p.cited || 0) - (a.p.cited || 0));
        mine.forEach((q, k) => {
          const t = mine.length === 1 ? 0.5 : 0.06 + (0.88 * k) / (mine.length - 1);
          const b = bez(c, t);
          q.x = b.x + gauss(r) * c.s * 0.16; q.y = b.y + gauss(r) * c.s * 0.16;
        });
        c.traj = mine.length > 1;
      });
      // multi-theme papers sit between their clusters
      const groups = {};
      pts.filter((q) => q.p.lines.length > 1).forEach((q) => (groups[q.p.lines.join("|")] ||= []).push(q));
      Object.values(groups).forEach((g) => {
        const cs = g[0].p.lines.map((id) => byId[id]);
        const mx = cs.reduce((s, c) => s + c.x, 0) / cs.length, my = cs.reduce((s, c) => s + c.y, 0) / cs.length;
        const A = cs[0], B = cs[cs.length - 1];
        const len = Math.hypot(B.x - A.x, B.y - A.y) || 1;
        const nx = -(B.y - A.y) / len, ny = (B.x - A.x) / len;
        g.sort((a, b) => (a.p.year || 9999) - (b.p.year || 9999));
        const ux = (B.x - A.x) / len, uy = (B.y - A.y) / len;
        const step = Math.min(56, (len * 0.5) / Math.max(1, g.length - 1));
        g.forEach((q, j) => {
          const along = (j - (g.length - 1) / 2) * step;          // spread along the bridge, oldest nearer the first theme
          const side = (j % 2 ? 1 : -1) * 16;                      // zig-zag so labels have room
          q.x = mx + ux * along + nx * side + gauss(r) * 4;
          q.y = my + uy * along + ny * side + gauss(r) * 4;
        });
      });
      // relax overlaps and keep everything inside the stage
      for (let it = 0; it < 80; it++) {
        for (let i = 0; i < pts.length; i++)
          for (let j = i + 1; j < pts.length; j++) {
            const a = pts[i], b = pts[j];
            const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01;
            const min = a.rad + b.rad + 7;
            if (d < min) {
              const push = (min - d) / 2;
              a.x -= (dx / d) * push; a.y -= (dy / d) * push;
              b.x += (dx / d) * push; b.y += (dy / d) * push;
            }
          }
        pts.forEach((q) => {
          q.x = Math.max(q.rad + 12, Math.min(W - q.rad - 12, q.x));
          q.y = Math.max(q.rad + 12, Math.min(H - q.rad - 12, q.y));
        });
      }

      const area = (W * H) / (1000 * 640);
      const cells = makeCells(r, clusters, Math.round(1500 * Math.max(0.45, area)), (c, rr) => {
        if (!c.traj || rr() > 0.35) return null;                    // some cells follow the trajectory
        const b = bez(c, rr());
        return { x: b.x + gauss(rr) * c.s * 0.28, y: b.y + gauss(rr) * c.s * 0.28 };
      }).map((c) => ({ ...c, rad: 0.7 + r() * 1.0 }));
      return { W, H, clusters, byId, pts, cells, bez };
    }

    function paintCells() {
      const { ctx, w, h } = sizeCanvas(canvas);
      const { clusters, cells } = model;
      const dimmed = (id) => active && id !== active;
      ctx.clearRect(0, 0, w, h);
      drawGlow(ctx, clusters, 0.85, dimmed);
      ctx.globalCompositeOperation = "lighter";
      for (const c of cells) {
        const off = active && (c.line !== active && !(c.bridge && c.bridge.split("|").includes(active)));
        ctx.fillStyle = rgba(clusters[c.ci].color, off ? 0.06 : c.stray ? 0.22 : 0.42);
        ctx.beginPath(); ctx.arc(c.x, c.y, c.rad, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalCompositeOperation = "source-over";
    }

    const el = (name, attrs = {}, parent) => {
      const n = document.createElementNS(NS, name);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
      if (parent) parent.appendChild(n);
      return n;
    };
    const color = (id) => LINES[IDX[id]].color;

    function drawSvg() {
      if (svg) svg.remove();
      const { W, H, clusters, pts, bez } = model;
      svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `Plot of ${pts.length} papers across ${LINES.length} research themes` });
      const defs = el("defs", {}, svg);
      const f = el("filter", { id: "glow", x: "-80%", y: "-80%", width: "260%", height: "260%" }, defs);
      el("feGaussianBlur", { stdDeviation: 3.2, result: "b" }, f);
      const m = el("feMerge", {}, f);
      el("feMergeNode", { in: "b" }, m); el("feMergeNode", { in: "SourceGraphic" }, m);

      // trajectories with an arrowhead
      clusters.forEach((c) => {
        if (!c.traj) return;
        const g = el("g", { "data-line": c.id, class: "traj-group" }, svg);
        el("path", { class: "traj", stroke: c.color, d: `M${c.p0.x} ${c.p0.y} Q${c.p1.x} ${c.p1.y} ${c.p2.x} ${c.p2.y}` }, g);
        const e = bez(c, 1), b = bez(c, 0.94);
        const a = Math.atan2(e.y - b.y, e.x - b.x);
        const s = 7;
        el("path", {
          class: "traj-head", fill: c.color,
          d: `M${e.x + Math.cos(a) * s} ${e.y + Math.sin(a) * s} L${e.x + Math.cos(a + 2.5) * s} ${e.y + Math.sin(a + 2.5) * s} L${e.x + Math.cos(a - 2.5) * s} ${e.y + Math.sin(a - 2.5) * s} Z`,
        }, g);
      });
      // cluster names
      const cx = W / 2, cy = H / 2;
      clusters.forEach((c) => {
        let dx = c.x - cx, dy = c.y - cy;
        const d = Math.hypot(dx, dy) || 1;
        dx /= d; dy /= d;
        const lx = c.x + dx * c.s * 2.05, ly = c.y + dy * c.s * 2.05 + 5;
        const t = el("text", { class: "cluster-name", x: 0, y: Math.max(22, Math.min(H - 12, ly)), fill: c.color, "data-line": c.id }, svg);
        t.textContent = c.name;
        c._name = { t, lx, dx };
      });

      // points
      points = pts.map((q, i) => {
        const p = q.p;
        const g = el("g", { class: "pt", tabindex: 0, role: "button", "aria-label": `${p.title}${p.year ? ` (${p.year})` : ""}`, transform: `translate(${q.x} ${q.y})` }, svg);
        let paint = color(p.lines[0]);
        if (p.lines.length > 1) {
          const gid = `grad-${i}`;
          const lg = el("linearGradient", { id: gid, x1: 0, x2: 1, y1: 0, y2: 0 }, defs);
          p.lines.forEach((id, k) => el("stop", { offset: `${(k / (p.lines.length - 1)) * 100}%`, "stop-color": color(id) }, lg));
          paint = `url(#${gid})`;
        }
        el("circle", { class: "ring-focus", r: q.rad + 5 }, g);
        el("circle", { r: q.rad + 9, fill: "transparent" }, g);           // larger hit area
        const filled = p.type === "article";
        const dot = el("circle", {
          class: "dot", r: q.rad, filter: "url(#glow)",
          fill: filled ? paint : "#0B1020", stroke: filled ? "none" : paint, "stroke-width": filled ? 0 : 2.4,
        }, g);
        if (p.type === "preprint") dot.setAttribute("stroke-dasharray", "3 3");
        g._q = q;
        q._g = g;
        return g;
      });
      stage.appendChild(svg);

      // now that text can be measured: place theme names inside the stage
      clusters.forEach((c) => {
        const { t, lx, dx } = c._name;
        const w = t.getComputedTextLength();
        let left = dx > 0.35 ? lx : dx < -0.35 ? lx - w : lx - w / 2;
        left = Math.max(16, Math.min(W - w - 16, left));
        t.setAttribute("x", left);
      });

      // point labels: try right, left, above, below; skip spots that hit
      // another point, another label or the stage edge
      const hit = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
      const pointBoxes = pts.map((q) => [q.x - q.rad - 4, q.y - q.rad - 4, q.x + q.rad + 4, q.y + q.rad + 4, q]);
      const placed = clusters.map((c) => { const b = c._name.t.getBBox(); return [b.x - 4, b.y - 4, b.x + b.width + 4, b.y + b.height + 4]; });
      pts.filter((q) => q.p.short)
        .sort((a, b) => (b.p.cited || 0) - (a.p.cited || 0))
        .forEach((q) => {
          const t = el("text", { class: "label", x: 0, y: 0 }, svg);
          t.textContent = q.p.short;
          const w = t.getComputedTextLength(), h = 15, gap = 8;
          const opts = [
            { x: q.x + q.rad + gap, y: q.y + 4.5, a: "start", box: [q.x + q.rad + gap - 2, q.y - h / 2 - 1, q.x + q.rad + gap + w + 2, q.y + h / 2 + 1] },
            { x: q.x - q.rad - gap, y: q.y + 4.5, a: "end", box: [q.x - q.rad - gap - w - 2, q.y - h / 2 - 1, q.x - q.rad - gap + 2, q.y + h / 2 + 1] },
            { x: q.x, y: q.y - q.rad - gap, a: "middle", box: [q.x - w / 2 - 2, q.y - q.rad - gap - h, q.x + w / 2 + 2, q.y - q.rad - gap + 3] },
            { x: q.x, y: q.y + q.rad + gap + 11, a: "middle", box: [q.x - w / 2 - 2, q.y + q.rad + gap - 2, q.x + w / 2 + 2, q.y + q.rad + gap + h] },
          ];
          const inside = (b) => b[0] > 6 && b[1] > 6 && b[2] < W - 6 && b[3] < H - 6;
          const ok = opts.find((o) => inside(o.box)
            && !pointBoxes.some((pb) => pb[4] !== q && hit(o.box, pb))
            && !placed.some((pb) => hit(o.box, pb))) || opts.find((o) => inside(o.box)) || opts[0];
          t.setAttribute("x", ok.x); t.setAttribute("y", ok.y); t.setAttribute("text-anchor", ok.a);
          placed.push(ok.box);
          q._g._label = t;
        });
      bind();
      applyFilter();
    }

    /* tooltip */
    const linkFor = (p) => p.doi ? `https://doi.org/${p.doi}` : p.url ? p.url : `https://scholar.google.com/scholar?q=${encodeURIComponent(p.title)}`;
    const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    function open(g) {
      const p = g._q.p;
      if (openPt) openPt.classList.remove("is-open");
      openPt = g; g.classList.add("is-open");
      const bits = [p.venue, p.year, p.type !== "article" ? p.type : null, p.cited ? `cited ${p.cited}` : null].filter(Boolean);
      tip.innerHTML =
        `<div class="embed__tip-dots">${p.lines.map((id) => `<i style="--c:${color(id)}"></i>`).join("")}</div>` +
        `<h4>${esc(p.title)}</h4><p>${esc(bits.join(", "))}${p.first_author ? ", first author" : ""}</p>` +
        `<a href="${esc(linkFor(p))}" target="_blank" rel="noopener">Read the paper</a>` +
        (p.tool ? `<a href="${esc(p.tool)}" target="_blank" rel="noopener">Open the web tool</a>` : "");
      tip.hidden = false;
      const rb = g.getBoundingClientRect(), hb = host.getBoundingClientRect();
      const x = rb.left - hb.left + rb.width / 2, y = rb.top - hb.top;
      const half = tip.offsetWidth / 2;
      tip.style.left = `${Math.max(half, Math.min(hb.width - half, x))}px`;
      const below = rb.top < tip.offsetHeight + 90;
      tip.classList.toggle("below", below);
      tip.style.top = `${below ? y + rb.height : y}px`;
    }
    function close() { if (openPt) openPt.classList.remove("is-open"); openPt = null; tip.hidden = true; }
    const canHover = window.matchMedia("(hover: hover)").matches;
    let hoverTimer;
    function bind() {
      points.forEach((g) => {
        g.addEventListener("click", (e) => { e.stopPropagation(); clearTimeout(hoverTimer); open(g); });
        g.addEventListener("focus", () => open(g));
        g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(g); tip.querySelector("a")?.focus(); } });
        if (canHover) {
          g.addEventListener("mouseenter", () => { clearTimeout(hoverTimer); open(g); });
          g.addEventListener("mouseleave", () => { hoverTimer = setTimeout(() => { if (!tip.matches(":hover")) close(); }, 220); });
        }
      });
    }
    if (canHover) tip.addEventListener("mouseleave", () => { hoverTimer = setTimeout(close, 220); });
    tip.addEventListener("click", (e) => e.stopPropagation());
    document.addEventListener("click", close);
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });

    /* legend + filter */
    const counts = Object.fromEntries(LINES.map((l) => [l.id, DATA.pubs.filter((p) => (p.lines || []).includes(l.id)).length]));
    const buttons = LINES.map((l) => {
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("aria-pressed", "false");
      b.style.setProperty("--c", l.color);
      b.innerHTML = `<i></i>${esc(l.name)} <span>${counts[l.id]}</span>`;
      b.addEventListener("click", () => setActive(active === l.id ? null : l.id));
      legend.appendChild(b);
      return [l.id, b];
    });
    function applyFilter() {
      if (!svg) return;
      points.forEach((g) => {
        const off = active && !g._q.p.lines.includes(active);
        g.classList.toggle("dim", !!off);
        if (g._label) g._label.classList.toggle("dim", !!off);
      });
      svg.querySelectorAll("[data-line]").forEach((n) => n.classList.toggle("dim", !!active && n.dataset.line !== active));
    }
    function setActive(id) {
      active = id;
      close();
      buttons.forEach(([lid, b]) => b.setAttribute("aria-pressed", String(lid === id)));
      paintCells();
      applyFilter();
      document.dispatchEvent(new CustomEvent("research:line", { detail: { line: id, name: id ? LINES[IDX[id]].name : null } }));
    }

    function render() { model = layout(); paintCells(); drawSvg(); }
    (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(render);
    let lastW = 0, rt;
    new ResizeObserver(() => {
      clearTimeout(rt);
      rt = setTimeout(() => {
        if (Math.abs(stage.clientWidth - lastW) < 4) return;
        lastW = stage.clientWidth; close(); render();
      }, 120);
    }).observe(stage);
  }
})();
