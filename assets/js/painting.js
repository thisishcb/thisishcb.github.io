/* Pointillist painting for the whole site (after Seurat), shaped like a UMAP.
 *
 *  <canvas data-painting="full">   home page: the whole screen is the painting,
 *                                  painted in dab by dab when the page opens
 *  <canvas data-painting="strip">  research page: a thin, still strip of the same
 *                                  painting; theme buttons filter the list below
 *  <canvas data-dabs>              a painted band used as a divider on inner pages
 *  <ol data-trail>                 the CV education path, painted as a trail
 *
 * Layout. Each research line in _data/lines.yml becomes an island. Islands
 * are placed by a small force layout, like a real embedding: lines that share
 * papers are pulled together and joined by a bridge of dabs; unrelated lines
 * drift apart. A paper on three or more lines sits at a junction where streams
 * from each of its islands meet. Colours come from _data/palette.yml in line
 * order, so a new line gets a colour, a place and bridges with no extra work.
 *
 * Layers. Ground, islands and papers are painted on three layers, so the
 * entrance can paint all of them at once, in shuffled order like a painter,
 * while papers always stay on top.
 *
 * Data: #research-data ({lines, palette, pubs}).
 */
(() => {
  "use strict";
  const dataEl = document.getElementById("research-data");
  const DATA = dataEl ? JSON.parse(dataEl.textContent) : { lines: [], palette: [], pubs: [] };
  const SHOW_CITED = DATA.showCited === true;                     // show_citations in _config.yml
  const palette = DATA.palette && DATA.palette.length ? DATA.palette : ["#D9472B", "#2F4FA8", "#2E8B57"];
  const LINES = (DATA.lines || []).map((l, i) => ({ ...l, base: palette[i % palette.length] }));
  const IDX = Object.fromEntries(LINES.map((l, i) => [l.id, i]));
  const PUBS = (DATA.pubs || [])
    .map((p) => ({ ...p, lines: (p.lines || []).filter((id) => id in IDX).sort((a, b) => IDX[a] - IDX[b]) }))
    .filter((p) => p.lines.length);
  const REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const LINEN = "#EFEBE1";
  let ENTRANCE_MS = 800;                          // how long the home painting takes to paint in (ms)
  // local preview only: try another speed with ?entrance=800 in the address bar,
  // or replayPainting(800) in the browser console
  const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  if (LOCAL) { const q = +new URLSearchParams(location.search).get("entrance"); if (q > 0) ENTRANCE_MS = q; }
  // How papers (and CV degrees) are marked: "disc" = solid discs on top of every dot,
  // "brush" = small dark brushstrokes, as before. Change this one word to switch back.
  const PAPER_MARK = "disc";

  /* ---------- small maths ---------- */
  function rng(seed) {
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
  function noise2(seed) {
    const hash = (x, y) => {
      let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    };
    const sm = (t) => t * t * (3 - 2 * t);
    return (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y), xf = sm(x - xi), yf = sm(y - yi);
      const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
      return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
    };
  }
  const clamp01 = (t) => Math.max(0, Math.min(1, t));
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const strHash = (s) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };
  function hexToHsl(hex) {
    const n = parseInt(hex.slice(1), 16);
    const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (mx + mn) / 2;
    if (mx !== mn) {
      const d = mx - mn;
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h *= 60;
    }
    return { h, s: s * 100, l: l * 100 };
  }
  const hsl = (h, s, l) => `hsl(${((h % 360) + 360) % 360} ${Math.max(0, Math.min(100, s))}% ${Math.max(0, Math.min(100, l))}%)`;
  const bez = (p0, p1, p2, t) => ({
    x: (1 - t) ** 2 * p0.x + 2 * (1 - t) * t * p1.x + t * t * p2.x,
    y: (1 - t) ** 2 * p0.y + 2 * (1 - t) * t * p1.y + t * t * p2.y,
  });

  /** A Seurat-style colour family: neighbours of the base hue, plus complement. */
  const famCache = {};
  function family(base) {
    if (famCache[base]) return famCache[base];
    const { h, s, l } = hexToHsl(base);
    return (famCache[base] = {
      main: [-18, -9, 0, 0, 9, 18].map((dh, i) => hsl(h + dh, s * (0.9 + (i % 3) * 0.08), l + (i % 2 ? 6 : -4))),
      light: [hsl(h - 10, s * 0.7, l + 22), hsl(h + 12, s * 0.75, l + 18)],
      deep: [hsl(h - 6, Math.min(100, s * 0.95), l - 21), hsl(h + 8, Math.min(100, s * 0.85), l - 31)],
      comp: [hsl(h + 180, s * 0.7, 58), hsl(h + 165, s * 0.6, 64)],
      white: hsl(h, s * 0.45, 93),                                   // for the light marks in soften mode
    });
  }
  // the pale ground, warm to cool so the noise makes broad zones of sun and shade
  const GROUND = ["#EFD9A2", "#F2C9A4", "#EBB9A6", "#E4C9DA", "#CDC6E6", "#BCD3E6", "#C6E0D2", "#D7E5B4"].map((hex) => {
    const n = parseInt(hex.slice(1), 16), k = 0.28, c = [0xf4, 0xee, 0xe0];
    const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v, i) => Math.round(v + (c[i] - v) * k));
    return "#" + ch.map((v) => v.toString(16).padStart(2, "0")).join("");
  });
  const HIGHLIGHT = "#FBF6E9";
  const flow = noise2(7), tintA = noise2(11), tintB = noise2(23);
  const strokeAngle = (x, y) => flow(x / 180, y / 180) * Math.PI * 2;

  function dab(ctx, d) {
    ctx.globalAlpha = d.a;
    ctx.fillStyle = d.col;
    ctx.beginPath();
    ctx.ellipse(d.x, d.y, d.rx, d.ry, d.rot, 0, Math.PI * 2);
    ctx.fill();
  }
  /** Ground dabs over W x H. keep(x, y) in [0, 1] thins them out (for bands). */
  function groundDabs(W, H, r, step, keep) {
    const out = [];
    for (let y = -step; y < H + step; y += step) {
      for (let x = -step; x < W + step; x += step) {
        const px = x + (r() - 0.5) * step * 1.1, py = y + (r() - 0.5) * step * 1.1;
        const roll = r(), shimmer = r(), dir = r(), big = r(), white = r();
        if (keep && roll > keep(px, py)) continue;
        const t = tintA(px / 260, py / 260), t2 = tintB(px / 90, py / 90);
        let gi = Math.floor((t * 0.75 + t2 * 0.25) * GROUND.length * 0.999);
        if (shimmer < 0.3) gi = (gi + (dir < 0.5 ? 1 : GROUND.length - 1)) % GROUND.length;
        out.push({ x: px, y: py, rx: 1.55 + big * 1.0, ry: 1.0 + big * 0.6, rot: strokeAngle(px, py), col: white < 0.04 ? HIGHLIGHT : GROUND[gi], a: 0.95 });
      }
    }
    return out;
  }
  const lineStats = (() => {
    const avg = PUBS.reduce((s, p) => s + p.lines.length, 0) / (LINES.length || 1) || 1;
    return Object.fromEntries(LINES.map((l) => {
      const n = PUBS.filter((p) => p.lines.includes(l.id)).length;
      return [l.id, { n, w: Math.max(0.6, Math.min(1.6, n / avg)) }];
    }));
  })();

  /* papers: a pale clearing, then a tight knot of small dark strokes, painted
     on top of everything so each paper reads clearly */
  function paperDabs(q) {
    const r = rng(Math.round(q.x * 31 + q.y * 17) + 5);
    const type = (q.p && q.p.type) || "article";
    const out = [];
    const nHalo = Math.round(14 + q.rad * 2.8);
    for (let k = 0; k < nHalo; k++) {
      const a = (k / nHalo) * Math.PI * 2 + r() * 0.5, d = q.rad + 0.3 + r() * 2.2, f = q.fams[Math.floor(r() * q.fams.length)];
      out.push({ x: q.x + Math.cos(a) * d, y: q.y + Math.sin(a) * d, rx: 1.6 + r() * 0.7, ry: 1.1 + r() * 0.4, rot: a + Math.PI / 2 + (r() - 0.5) * 0.6, col: r() < 0.55 ? HIGHLIGHT : f.light[Math.floor(r() * 2)], a: 0.95 });
    }
    const n = Math.round(28 + q.rad * 6.5), k0 = Math.max(0.85, Math.min(1.25, q.rad / 7));
    for (let k = 0; k < n; k++) {
      const f = q.fams[Math.floor(r() * q.fams.length)], roll = r();
      let col;
      if (type === "article") col = roll < 0.74 ? f.deep[Math.floor(r() * 2)] : roll < 0.95 ? f.main[Math.floor(r() * f.main.length)] : f.comp[0];
      else col = roll < 0.45 ? f.deep[0] : roll < 0.9 ? f.main[Math.floor(r() * f.main.length)] : f.light[0];
      const ang = r() * Math.PI * 2;
      const dist = (type === "preprint" ? 0.5 + 0.5 * r() : Math.sqrt(r())) * q.rad * 0.85;
      out.push({ x: q.x + Math.cos(ang) * dist, y: q.y + Math.sin(ang) * dist, rx: (1.5 + r() * 0.9) * k0, ry: (0.95 + r() * 0.5) * k0, rot: q.rot + (r() - 0.5) * 0.9, col, a: 1 });
    }
    return out;
  }

  /* ---------- composition ---------- */
  function compose(W, H, mode, avoidW = 0) {
    const r = rng(1884);                       // the year La Grande Jatte was begun
    const narrow = W < 700;
    const strip = mode === "strip";
    const unit = strip ? Math.min(W, H) : Math.min(W, H * (narrow ? 0.75 : 1));
    const n = LINES.length;
    const box = strip ? { x0: W * 0.03, x1: W * 0.97, y0: H * 0.08, y1: H * 0.92 }
      : narrow ? { x0: W * 0.06, x1: W * 0.94, y0: H * 0.05, y1: Math.max(H * 0.4, H - 300) }
      : { x0: Math.max(W * 0.3, avoidW * 0.95, 400), x1: W * 0.96, y0: H * 0.07, y1: H * 0.93 };
    const cap = unit * (strip ? 0.16 : narrow ? 0.085 : 0.11);

    /* force layout in island units: shared papers pull lines together */
    const rho = LINES.map((l) => Math.sqrt(lineStats[l.id].w));
    const S = LINES.map((a) => LINES.map((b) => (a === b ? 0 : PUBS.filter((p) => p.lines.includes(a.id) && p.lines.includes(b.id)).length)));
    const P = LINES.map((_, i) => {
      const ang = ((-150 + (i * 360) / Math.max(1, n)) * Math.PI) / 180;
      return n === 1 ? { x: 0, y: 0 } : { x: Math.cos(ang) * 3.4, y: Math.sin(ang) * 3.4 };
    });
    for (let it = 0; it < 600; it++) {
      for (let i = 0; i < n; i++)
        for (let j = i + 1; j < n; j++) {
          const dx = P[j].x - P[i].x, dy = P[j].y - P[i].y, d = Math.hypot(dx, dy) || 0.01;
          const sum = rho[i] + rho[j], w = S[i][j];
          const minD = sum * 2.35;
          const target = w > 0 ? sum * (2.35 + 0.9 / w) : sum * 3.2;
          let f = 0;
          if (w > 0 || d < target) f = (d - target) * 0.06;
          if (d < minD) f += (d - minD) * 0.25;
          P[i].x += ((dx / d) * f) / 2; P[i].y += ((dy / d) * f) / 2;
          P[j].x -= ((dx / d) * f) / 2; P[j].y -= ((dy / d) * f) / 2;
        }
      const cx = P.reduce((s, p) => s + p.x, 0) / n, cy = P.reduce((s, p) => s + p.y, 0) / n;
      P.forEach((p) => { p.x -= cx * 0.02; p.y -= cy * 0.02; });
    }
    /* rotate the layout to the angle that fits the space best, then fit */
    const ext = rho.map((x) => x * (strip ? 2.0 : 2.6)); // island + satellites + room for its name
    let best = null;
    for (let deg = 0; deg < 180; deg += 10) {
      const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
      const Q = P.map((p) => ({ x: p.x * c - p.y * s, y: p.x * s + p.y * c }));
      const bb = {
        x0: Math.min(...Q.map((q, i) => q.x - ext[i])), x1: Math.max(...Q.map((q, i) => q.x + ext[i])),
        y0: Math.min(...Q.map((q, i) => q.y - ext[i])), y1: Math.max(...Q.map((q, i) => q.y + ext[i])),
      };
      const sc = Math.min((box.x1 - box.x0) / (bb.x1 - bb.x0), (box.y1 - box.y0) / (bb.y1 - bb.y0));
      if (!best || sc > best.sc * 1.03) best = { sc, Q, bb };
    }
    const scale = Math.min(best.sc, cap);
    const tx = (box.x0 + box.x1) / 2 - ((best.bb.x0 + best.bb.x1) / 2) * scale;
    const ty = (box.y0 + box.y1) / 2 - ((best.bb.y0 + best.bb.y1) / 2) * scale;
    let centers = best.Q.map((q) => ({ x: q.x * scale + tx, y: q.y * scale + ty }));
    if (strip && n > 1) {
      // a strip is much wider than it is tall: spread the islands along it
      const mx = (box.x0 + box.x1) / 2, xs = centers.map((c) => c.x);
      const half = Math.max(...xs.map((x) => Math.abs(x - mx))) || 1;
      const room = (box.x1 - box.x0) / 2 - Math.max(...ext) * scale;
      const k = Math.max(1, Math.min(1.8, (room / half) * 0.9));
      centers = centers.map((c) => ({ x: mx + (c.x - mx) * k, y: c.y }));
    }
    const gx = centers.reduce((s, c) => s + c.x, 0) / (n || 1);
    const gy = centers.reduce((s, c) => s + c.y, 0) / (n || 1);

    const islands = LINES.map((l, i) => {
      const c = centers[i];
      const s = rho[i] * scale;
      const dir = r() * Math.PI, dx = Math.cos(dir), dy = Math.sin(dir);
      const L = s * 2.3, bend = s * (0.5 + r() * 0.4) * (r() < 0.5 ? -1 : 1);
      const p0 = { x: c.x - (dx * L) / 2, y: c.y - (dy * L) / 2 };
      const p2 = { x: c.x + (dx * L) / 2, y: c.y + (dy * L) / 2 };
      const p1 = { x: c.x - dy * bend, y: c.y + dx * bend };
      const blobs = [];
      for (let k = 0; k <= 6; k++) {
        const t = k / 6, b = bez(p0, p1, p2, t);
        blobs.push({ x: b.x, y: b.y, sd: s * (0.2 + 0.24 * Math.sin(Math.PI * t)), wgt: 1 });
      }
      // small satellites, as in a real UMAP, on the side away from the other islands
      const away = n > 1 ? Math.atan2(c.y - gy, c.x - gx) : r() * Math.PI * 2;
      for (let k = 0; k < 2; k++) {
        const a = away + (r() - 0.5) * 1.6, d = s * (1.35 + r() * 0.45);
        blobs.push({ x: c.x + Math.cos(a) * d, y: c.y + Math.sin(a) * d, sd: s * (0.12 + r() * 0.06), wgt: 0.35 });
      }
      return { ...l, key: "i:" + l.id, c, s, w: rho[i] ** 2, p0, p1, p2, blobs, fam: family(l.base) };
    });
    const byId = Object.fromEntries(islands.map((d) => [d.id, d]));

    /* links: a bridge for papers on two lines, a junction for three or more */
    const groups = {};
    PUBS.filter((p) => p.lines.length > 1).forEach((p) => (groups[p.lines.join("|")] ||= []).push(p));
    const links = Object.entries(groups).map(([k, ps]) => {
      const ids = k.split("|"), members = ids.map((id) => byId[id]);
      const link = { key: "l:" + k, lines: ids, cnt: ps.length, members, streams: [], path: [], sd: Math.min(...members.map((d) => d.s)) * 0.16 };
      if (ids.length === 2) {
        const [A, B] = members;
        const mx = (A.c.x + B.c.x) / 2, my = (A.c.y + B.c.y) / 2;
        const len = Math.hypot(B.c.x - A.c.x, B.c.y - A.c.y) || 1;
        const bend = len * 0.12 * (r() < 0.5 ? -1 : 1);
        link.streams.push({ p0: A.c, p1: { x: mx - ((B.c.y - A.c.y) / len) * bend, y: my + ((B.c.x - A.c.x) / len) * bend }, p2: B.c, A, B });
      } else {
        const hub = {
          x: members.reduce((s, d) => s + d.c.x, 0) / members.length + gauss(r) * 8,
          y: members.reduce((s, d) => s + d.c.y, 0) / members.length + gauss(r) * 8,
        };
        link.hub = hub;
        members.forEach((A) => {
          const mx = (A.c.x + hub.x) / 2, my = (A.c.y + hub.y) / 2, len = Math.hypot(hub.x - A.c.x, hub.y - A.c.y) || 1;
          const bend = len * 0.1 * (r() < 0.5 ? -1 : 1);
          link.streams.push({ p0: A.c, p1: { x: mx - ((hub.y - A.c.y) / len) * bend, y: my + ((hub.x - A.c.x) / len) * bend }, p2: hub, A });
        });
      }
      link.streams.forEach((st) => {                                 // points for the filter mask
        for (let q = 0; q <= 28; q++) { const b = bez(st.p0, st.p1, st.p2, q / 28); link.path.push(b); }
      });
      return link;
    });

    /* dabs: small, many, each laid along the flow of the brush */
    const ground = groundDabs(W, H, r, narrow ? 3.4 : 3.6);
    const dabs = [];
    const push = (x, y, col) => dabs.push({ x, y, rx: 1.35 + r() * 0.95, ry: 0.9 + r() * 0.55, rot: strokeAngle(x, y), col, a: 0.95 });
    const anyFam = (link) => link.members[Math.floor(r() * link.members.length)].fam;
    islands.forEach((d) => {
      const count = Math.round(0.85 * d.s * d.s);
      const wsum = d.blobs.reduce((s, b) => s + b.wgt, 0);
      d.blobs.forEach((b) => {
        const m = Math.round((count * b.wgt) / wsum);
        for (let i = 0; i < m; i++) {
          const x = b.x + gauss(r) * b.sd, y = b.y + gauss(r) * b.sd, roll = r();
          const col = roll < 0.07 ? d.fam.comp[Math.floor(r() * 2)]
            : roll < 0.2 ? d.fam.light[Math.floor(r() * 2)]
            : roll < 0.26 ? GROUND[Math.floor(r() * GROUND.length)]
            : d.fam.main[Math.floor(r() * d.fam.main.length)];
          push(x, y, col);
        }
      });
    });
    links.forEach((link) => {
      link.streams.forEach((st) => {
        const len = Math.hypot(st.p2.x - st.p0.x, st.p2.y - st.p0.y);
        const m = Math.min(1600, len * (1.2 + 0.38 * link.cnt));
        for (let i = 0; i < m; i++) {
          const t = link.hub ? 0.08 + r() * 0.92 : 0.04 + r() * 0.92;
          const b = bez(st.p0, st.p1, st.p2, t), sd = link.sd * (link.hub ? 0.8 + 0.4 * t : 1);
          const fam = link.hub ? (r() < t * 0.6 ? anyFam(link) : st.A.fam) : r() < t ? st.B.fam : st.A.fam;
          push(b.x + gauss(r) * sd, b.y + gauss(r) * sd, r() < 0.15 ? fam.light[Math.floor(r() * 2)] : fam.main[Math.floor(r() * fam.main.length)]);
        }
      });
      if (link.hub) {
        for (let i = 0; i < 160 + link.cnt * 70; i++) {
          const fam = anyFam(link);
          push(link.hub.x + gauss(r) * link.sd * 1.8, link.hub.y + gauss(r) * link.sd * 1.8, fam.main[Math.floor(r() * fam.main.length)]);
        }
      }
    });

    /* papers */
    const pk = Math.max(0.6, Math.min(1, scale / 80));               // smaller marks on smaller paintings
    // mark size: a floor so new papers still read, and a gentle log growth with a
    // low cap so citations never dwarf the rest (0 cites 6.2, 4 ≈ 7.3, 30 ≈ 8.6, cap 9)
    const MARK_MIN = 6.2, MARK_MAX = 9, MARK_GROW = 0.7;
    const papers = PUBS.map((p) => ({ p, rad: pk * (p.featured ? 1.08 : 1) * Math.min(MARK_MAX, MARK_MIN + MARK_GROW * Math.log1p(p.cited || 0)) }));
    islands.forEach((d) => {
      const mine = papers.filter((q) => q.p.lines.length === 1 && q.p.lines[0] === d.id)
        .sort((a, b) => (a.p.year || 9999) - (b.p.year || 9999) || (b.p.cited || 0) - (a.p.cited || 0));
      mine.forEach((q, k) => {
        const t = mine.length === 1 ? 0.5 : 0.1 + (0.8 * k) / (mine.length - 1);
        const b = bez(d.p0, d.p1, d.p2, t), sd = d.s * (0.18 + 0.22 * Math.sin(Math.PI * t));
        q.x = b.x + gauss(r) * sd; q.y = b.y + gauss(r) * sd;
        q.fams = [d.fam];
      });
    });
    links.forEach((link) => {
      const mine = papers.filter((q) => q.p.lines.join("|") === link.lines.join("|"))
        .sort((a, b) => (a.p.year || 9999) - (b.p.year || 9999));
      mine.forEach((q, k) => {
        if (link.hub) {
          const a = k * 2.4, rr = 6 + 10 * Math.sqrt(k);
          q.x = link.hub.x + Math.cos(a) * rr; q.y = link.hub.y + Math.sin(a) * rr;
        } else {
          const st = link.streams[0], t = mine.length === 1 ? 0.5 : 0.3 + (0.4 * k) / (mine.length - 1);
          const b = bez(st.p0, st.p1, st.p2, t);
          q.x = b.x + gauss(r) * 5; q.y = b.y + gauss(r) * 5;
        }
        q.fams = link.members.map((d) => d.fam);
      });
    });
    for (let it = 0; it < 60; it++) {                                   // keep papers from touching
      for (let i = 0; i < papers.length; i++)
        for (let j = i + 1; j < papers.length; j++) {
          const a = papers[i], b = papers[j];
          const dx = b.x - a.x, dy = b.y - a.y, dist = Math.hypot(dx, dy) || 0.01, min = a.rad + b.rad + 10;
          if (dist < min) { const k = (min - dist) / 2; a.x -= (dx / dist) * k; a.y -= (dy / dist) * k; b.x += (dx / dist) * k; b.y += (dy / dist) * k; }
        }
      papers.forEach((q) => { q.x = Math.max(q.rad + 8, Math.min(W - q.rad - 8, q.x)); q.y = Math.max(q.rad + 8, Math.min(H - q.rad - 8, q.y)); });
    }
    papers.forEach((q) => (q.rot = strokeAngle(q.x, q.y)));
    return { islands, links, ground, dabs, papers };
  }

  /* ---------- "Soften dots": dots of one colour merge into one blob ----------
     The metaball trick: shrink the layer (which averages neighbouring dabs),
     blur it so dabs overlap, then cut its alpha back to a hard-ish edge.
     Colours are blurred weighted by alpha, so a blob keeps the hues of the
     dabs it grew from. Done at low resolution, so it is quick. */
  const isSoft = () => document.documentElement.classList.contains("is-soft");
  const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  function boxBlur(ch, w, h, r) {
    const tmp = new Float32Array(ch.length), k = 1 / (2 * r + 1);
    for (let y = 0; y < h; y++) {
      const o = y * w;
      let acc = 0;
      for (let x = -r; x <= r; x++) acc += ch[o + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) {
        tmp[o + x] = acc * k;
        acc += ch[o + Math.min(w - 1, x + r + 1)] - ch[o + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let y = -r; y <= r; y++) acc += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) {
        ch[y * w + x] = acc * k;
        acc += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
      }
    }
  }
  /* ---------- watercolour (soften mode) ----------
     Built on the same idea as goo(), plus what real watercolour does on paper:
     - a ragged edge: the alpha cut is nudged by noise, so washes stop unevenly
     - pigment pooling: a darker line just inside each edge, where it dried
     - bleeding: a wider, fainter copy feathers out past the edge into the paper,
       in fingers rather than a smooth halo
     - blotches: pigment density drifts across a wash
     - granulation: specks where the paper shows through
     - transparency: a wash never quite covers the paper (body < 1)
     - colorRad (optional): blend colour over a wider radius than the shape, so a
       wash reads as one steady colour while keeping its outline
     o: { cell, rad, lo, hi, bleed, rim, blotch, wobble, grain, body, lift, fade, colorRad, seed } */
  const HOME_COLOR_BLEND = 7;                     // home page, soften mode: how evenly each island's colour is blended (0 = off)
  const WC = { bleed: 0.3, rim: 0.24, blotch: 0.02, wobble: 0.25, grain: 0, body: 0.8, lift: 0, fade: 0, seed: 7 };   // wobble: relative; grain 0 = clean, not realistic
  function shrink(src, f) {
    const w = Math.max(2, Math.round(src.width / f)), h = Math.max(2, Math.round(src.height / f));
    let from = src;
    if (f > 3) {
      const mid = document.createElement("canvas");
      mid.width = w * 2; mid.height = h * 2;
      const mx = mid.getContext("2d"); mx.imageSmoothingQuality = "high"; mx.drawImage(src, 0, 0, mid.width, mid.height);
      from = mid;
    }
    const sm = document.createElement("canvas"); sm.width = w; sm.height = h;
    const sx = sm.getContext("2d", { willReadFrequently: true });
    sx.imageSmoothingQuality = "high";
    sx.drawImage(from, 0, 0, w, h);
    return { sm, sx, w, h, img: sx.getImageData(0, 0, w, h) };
  }
  const grainCache = {};
  function grainTile(dpr) {
    if (grainCache[dpr]) return grainCache[dpr];
    const n = 96, base = document.createElement("canvas");
    base.width = base.height = n;
    const bx = base.getContext("2d"), img = bx.createImageData(n, n), r = rng(61);
    for (let i = 0; i < n * n; i++) { const v = r(); img.data[i * 4 + 3] = Math.round(255 * v * v * v); }
    bx.putImageData(img, 0, 0);
    const t = document.createElement("canvas");
    t.width = t.height = Math.round(n * 1.3 * dpr);                // specks about 1.3 CSS px, soft-edged
    const tx = t.getContext("2d"); tx.imageSmoothingQuality = "high"; tx.drawImage(base, 0, 0, t.width, t.height);
    return (grainCache[dpr] = t);
  }
  const paperCache = {};
  function paperTile(dpr) {                                         // cold-press paper: soft bumps and fibres
    if (paperCache[dpr]) return paperCache[dpr];
    const n = Math.round(180 * dpr), t = document.createElement("canvas");
    t.width = t.height = n;
    const tx = t.getContext("2d"), img = tx.createImageData(n, n), r = rng(92);
    // value noise on a lattice that wraps, so the tile repeats without seams
    const grid = (L) => { const g = new Float32Array(L * L); for (let i = 0; i < g.length; i++) g[i] = r(); return g; };
    const L1 = 40, L2 = 90, g1 = grid(L1), g2 = grid(L2);
    const sm = (q) => q * q * (3 - 2 * q);
    const at = (g, L, u, v) => {
      const xi = Math.floor(u), yi = Math.floor(v), xf = sm(u - xi), yf = sm(v - yi);
      const x0 = xi % L, y0 = yi % L, x1 = (x0 + 1) % L, y1 = (y0 + 1) % L;
      const A = g[y0 * L + x0], B = g[y0 * L + x1], C = g[y1 * L + x0], D = g[y1 * L + x1];
      return A + (B - A) * xf + (C - A) * yf + (A - B - C + D) * xf * yf;
    };
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const bump = at(g1, L1, (x / n) * L1, (y / n) * L1) * 0.7 + at(g2, L2, (x / n) * L2, (y / n) * L2) * 0.3;
      const g = 255 - 10 * bump - 5 * r();
      const i = (y * n + x) * 4;
      img.data[i] = g; img.data[i + 1] = g - 1; img.data[i + 2] = g - 3; img.data[i + 3] = 255;
    }
    tx.putImageData(img, 0, 0);
    return (paperCache[dpr] = t);
  }
  function watercolor(src, dpr, opts) {
    const o = { ...WC, ...opts };
    const f = o.cell * dpr;
    const { sm, sx, w, h, img } = shrink(src, f);
    const d = img.data, n = w * h;
    const ch = () => new Float32Array(n);
    const R = ch(), G = ch(), B = ch(), A = ch();
    for (let i = 0; i < n; i++) {
      const a = d[i * 4 + 3] / 255;
      A[i] = a; R[i] = d[i * 4] * a; G[i] = d[i * 4 + 1] * a; B[i] = d[i * 4 + 2] * a;
    }
    const bleedOn = o.bleed > 0 && o.lo != null;
    const Rb = bleedOn ? R.slice() : null, Gb = bleedOn ? G.slice() : null, Bb = bleedOn ? B.slice() : null, Ab = bleedOn ? A.slice() : null;
    const wide = o.colorRad ? [R.slice(), G.slice(), B.slice(), A.slice()] : null;
    [R, G, B, A].forEach((c) => { boxBlur(c, w, h, o.rad); boxBlur(c, w, h, o.rad); });
    if (wide) wide.forEach((c) => { boxBlur(c, w, h, o.colorRad); boxBlur(c, w, h, o.colorRad); });
    if (bleedOn) [Rb, Gb, Bb, Ab].forEach((c) => { boxBlur(c, w, h, o.rad * 3); boxBlur(c, w, h, o.rad * 3); });
    const n1 = noise2(o.seed), n2 = noise2(o.seed + 1), c = o.cell;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, a = A[i];
      const X = x * c, Y = y * c;                                     // CSS px, so the texture scale is fixed
      const N = (n1(X / 16, Y / 16) - 0.5) * 2 + (n1(X / 6 + 50, Y / 6) - 0.5);
      let core = a, rimBand = 0;
      if (o.lo != null) {
        const aT = a < 1e-3 ? 0 : a * (1 + o.wobble * N);          // relative, so bare paper stays bare
        core = smooth(o.lo, o.hi, aT);
        rimBand = core * (1 - smooth(o.hi, o.hi + 0.22, aT + 0.04 * N));
      }
      let pr, pg, pb, al = core;
      if (wide && wide[3][i] > 1e-4) { const wa = wide[3][i]; pr = wide[0][i] / wa * core; pg = wide[1][i] / wa * core; pb = wide[2][i] / wa * core; }
      else { pr = R[i] / (a || 1) * core; pg = G[i] / (a || 1) * core; pb = B[i] / (a || 1) * core; }
      if (bleedOn) {
        const ab = Ab[i];
        if (ab > 1e-4) {
          const fingers = 0.45 + 0.55 * n2(X / 8, Y / 8);
          const ba = o.bleed * ab * fingers * (1 - core);
          pr += (Rb[i] / ab) * ba; pg += (Gb[i] / ab) * ba; pb += (Bb[i] / ab) * ba; al += ba;
        }
      }
      if (al > 1e-4) {
        let m = (1 - o.rim * rimBand) * (1 + o.blotch * (n2(X / 42 + 9, Y / 42) - 0.5) * 2);
        const L = o.lift, hl = [251, 246, 233];                         // lift: thin the wash toward white paper
        d[i * 4] = Math.min(255, (pr / al) * m * (1 - L) + hl[0] * L);
        d[i * 4 + 1] = Math.min(255, (pg / al) * m * (1 - L) + hl[1] * L);
        d[i * 4 + 2] = Math.min(255, (pb / al) * m * (1 - L) + hl[2] * L);
      }
      if (o.lo != null) al *= o.body;
      if (o.fade) al *= smooth(0, 1, (Math.min(x, y, w - 1 - x, h - 1 - y) / o.fade) * (1 + 0.35 * N));
      d[i * 4 + 3] = 255 * Math.min(1, al);
    }
    sx.putImageData(img, 0, 0);
    const out = document.createElement("canvas");
    out.width = src.width; out.height = src.height;
    const ox = out.getContext("2d"); ox.imageSmoothingQuality = "high";
    ox.drawImage(sm, 0, 0, out.width, out.height);
    if (o.grain) {                                                    // granulation: lift specks of paint
      ox.globalCompositeOperation = "destination-out";
      ox.globalAlpha = o.grain;
      ox.fillStyle = ox.createPattern(grainTile(dpr), "repeat");
      ox.fillRect(0, 0, out.width, out.height);
      ox.globalCompositeOperation = "source-over"; ox.globalAlpha = 1;
    }
    return out;
  }
  /** src: a canvas in device pixels. cell: CSS px per low-res pixel. lo/hi: alpha cut (null = keep). */
  function goo(src, dpr, cell, rad, lo, hi) {
    const f = cell * dpr;
    const w = Math.max(2, Math.round(src.width / f)), h = Math.max(2, Math.round(src.height / f));
    let from = src;
    if (f > 3) {                                                     // two steps average better than one jump
      const mid = document.createElement("canvas");
      mid.width = w * 2; mid.height = h * 2;
      const mx = mid.getContext("2d"); mx.imageSmoothingQuality = "high"; mx.drawImage(src, 0, 0, mid.width, mid.height);
      from = mid;
    }
    const sm = document.createElement("canvas"); sm.width = w; sm.height = h;
    const sx = sm.getContext("2d", { willReadFrequently: true });
    sx.imageSmoothingQuality = "high";
    sx.drawImage(from, 0, 0, w, h);
    const img = sx.getImageData(0, 0, w, h), d = img.data, n = w * h;
    const R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n), A = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = d[i * 4 + 3] / 255;
      A[i] = a; R[i] = d[i * 4] * a; G[i] = d[i * 4 + 1] * a; B[i] = d[i * 4 + 2] * a;
    }
    [R, G, B, A].forEach((ch) => { boxBlur(ch, w, h, rad); boxBlur(ch, w, h, rad); });
    for (let i = 0; i < n; i++) {
      const a = A[i];
      if (a > 1e-4) { d[i * 4] = R[i] / a; d[i * 4 + 1] = G[i] / a; d[i * 4 + 2] = B[i] / a; }
      d[i * 4 + 3] = 255 * (lo == null ? a : smooth(lo, hi, a));
    }
    sx.putImageData(img, 0, 0);
    const out = document.createElement("canvas");
    out.width = src.width; out.height = src.height;
    const ox = out.getContext("2d"); ox.imageSmoothingQuality = "high";
    ox.drawImage(sm, 0, 0, out.width, out.height);
    return out;
  }
  /* a paper's mark: one big brush dab painted on top. Not a smooth oval: the
     end where the brush lands is broad and round, the other end tapers where it
     lifts off, the sides bow a little and the edge is slightly uneven. It is
     stretched MARK_LONG : MARK_SHORT and turned with the brushwork. */
  const MARK_LONG = 1.45, MARK_SHORT = 0.7;
  const MARK_HALO = 2.2;                                        // width of the pale rim, px (was 5)
  const MARK_TAPER = 0.3;                                       // 0 = oval; higher = more teardrop
  const MARK_WOBBLE = 0.05;                                     // unevenness of the edge
  function dabPath(x, R, seed) {
    const r = rng(seed);
    const h = [2, 3, 4].map((n) => ({ n, a: MARK_WOBBLE * (0.5 + r()) / (n - 1), ph: r() * Math.PI * 2 }));
    const bow = (r() - 0.5) * 0.18;                                   // a slight curve along the stroke
    const P = 2.7;                                                     // >2 = squarer, like a flat brush
    const pw = (v) => Math.sign(v) * Math.pow(Math.abs(v), 2 / P);
    x.beginPath();
    for (let i = 0; i <= 64; i++) {
      const t = (i / 64) * Math.PI * 2;
      const cx = pw(Math.cos(t)), sy = pw(Math.sin(t));
      let k = 1;
      h.forEach((o) => { k += o.a * Math.cos(o.n * t + o.ph); });
      const narrow = 1 - MARK_TAPER * 1.5 * (1 - cx) / 2;              // full width at the head (+x), narrower tail
      const px = cx * R * k * (cx < 0 ? 1.12 : 1);
      const py = sy * R * k * narrow + bow * R * (1 - cx * cx);
      i ? x.lineTo(px, py) : x.moveTo(px, py);
    }
    x.closePath();
  }
  // bristle streaks along the stroke, so the mark reads as paint, not a solid pill
  function bristles(x, R, seed, col, accent = "rgba(20,18,16,1)") {
    const r = rng(seed + 7);
    x.save(); x.clip();
    for (let i = 0; i < 7; i++) {
      const y = (r() - 0.5) * R * 1.5, len = R * (0.9 + r() * 0.9), off = (r() - 0.6) * R * 0.6;
      x.globalAlpha = 0.16 + r() * 0.2;
      x.fillStyle = i % 3 === 2 ? accent : col;
      x.beginPath(); x.ellipse(off, y, len, R * (0.05 + r() * 0.06), 0, 0, Math.PI * 2); x.fill();
    }
    x.restore();
  }
  /** light = the reversed mark used in soften mode: a white brushstroke laid
      over the watercolour, edged and streaked in the theme colour */
  function softPaper(x, q, alpha = 1, light = false) {
    const ang = q.ang ?? strokeAngle(q.x, q.y);
    const seed = Math.round(q.x * 13 + q.y * 7) + 11;
    const art = q.p.type === "article";
    const f0 = q.fams[0];
    // paint colours: dark marks normally; warm white (articles) or a pale tint when light
    const paint = (f) => light ? (art ? HIGHLIGHT : f.white) : art ? f.deep[0] : f.main[2];
    const pale = "rgb(251,246,233)";
    x.save();
    x.translate(q.x, q.y); x.rotate(ang); x.scale(MARK_LONG, MARK_SHORT);
    // rim: the same dab a little larger, in two soft steps (pale normally, the theme's deep colour when light)
    x.fillStyle = light ? f0.deep[0] : pale;
    x.globalAlpha = alpha * (light ? 0.1 : 0.45); dabPath(x, q.rad + MARK_HALO / MARK_SHORT, seed); x.fill();
    x.globalAlpha = alpha * (light ? 0.22 : 0.8); dabPath(x, q.rad + (MARK_HALO * 0.45) / MARK_SHORT, seed); x.fill();
    x.globalAlpha = alpha;
    // the paint; two themes split it across the stroke
    dabPath(x, q.rad * 0.92, seed);
    const k = q.fams.length;
    if (k === 1) { x.fillStyle = paint(f0); x.fill(); }
    else {
      x.save(); x.clip();
      q.fams.forEach((f, i) => {
        x.fillStyle = paint(f);
        x.beginPath(); x.moveTo(0, 0);
        x.arc(0, 0, q.rad * 2, Math.PI / 2 + (i * 2 * Math.PI) / k, Math.PI / 2 + ((i + 1) * 2 * Math.PI) / k);
        x.closePath(); x.fill();
      });
      x.restore();
      dabPath(x, q.rad * 0.92, seed);
    }
    if (light) bristles(x, q.rad * 0.92, seed, f0.light[0], f0.main[2]);
    else bristles(x, q.rad * 0.92, seed, f0.light[0]);
    // preprints: a dry-brush streak along the stroke (pale on dark, colour on white)
    if (q.p.type === "preprint") {
      x.globalAlpha = alpha * (light ? 0.55 : 0.9); x.fillStyle = light ? f0.main[2] : pale;
      x.beginPath(); x.ellipse(q.rad * 0.08, 0, q.rad * 0.6, q.rad * 0.17, 0, 0, Math.PI * 2); x.fill();
    }
    x.restore();
    x.globalAlpha = 1;
  }
  /* ---------- papers in soften mode: a salt bloom ----------
     Salt dropped on a wet wash soaks up pigment: a pale, starry bloom with a
     slightly darker crisp edge where the pigment was pushed, fine crystal
     streaks, and a few loose grains nearby. Sized like the marks (citations).
     SOFT_MARK = "salt" for this, "stroke" for the white brushstrokes. */
  const SOFT_MARK = "salt";
  const SALT_SIZE = 1.7;                                        // bloom radius vs. the mark's radius
  function softMark(x, q) { if (SOFT_MARK === "salt") saltMark(x, q); else softPaper(x, q, 1, true); }
  function saltMark(x, q) {
    const r = rng(Math.round(q.x * 13 + q.y * 7) + 29);
    const f0 = q.fams[0], type = q.p.type;
    const R = q.rad * SALT_SIZE * (type === "preprint" ? 0.85 : 1);
    const k = 13 + Math.floor(r() * 7), ph = r() * Math.PI * 2;     // many small, soft lobes (feathery, not spiky)
    const w = [r() * 6.3, r() * 6.3, r() * 6.3];
    const radius = (t) => R * (0.82 + 0.14 * Math.pow(Math.max(0, Math.cos(k * t + ph)), 2)
      + 0.06 * Math.sin(2 * t + w[0]) + 0.05 * Math.sin(3 * t + w[1]) + 0.04 * Math.sin(7 * t + w[2]));
    const path = (s) => {
      x.beginPath();
      for (let i = 0; i <= 120; i++) {
        const t = (i / 120) * Math.PI * 2, rr = radius(t) * s;
        i ? x.lineTo(Math.cos(t) * rr, Math.sin(t) * rr) : x.moveTo(Math.cos(t) * rr, Math.sin(t) * rr);
      }
      x.closePath();
    };
    const pale = (a) => `rgba(251,246,233,${a})`;
    const lift = type === "article" ? 1 : 0.8;                       // abstracts and posters lift a little less
    x.save();
    x.translate(q.x, q.y);
    // pigment pushed outward: a faint, fuzzy darker ring at the bloom's edge
    x.strokeStyle = f0.deep[0];
    x.globalAlpha = 0.07; x.lineWidth = 3; path(1.12); x.stroke();
    x.globalAlpha = 0.1; x.lineWidth = 1.2; path(1.06); x.stroke();
    // pigment soaked up: a pale bloom built from soft layers, so the edge feathers out
    [[1.16, 0.1], [1.07, 0.18], [1, 0.3], [0.86, 0.3], [0.6, type === "preprint" ? 0.05 : 0.25]].forEach(([sc, a]) => {
      x.globalAlpha = a * lift; x.fillStyle = pale(1); path(sc); x.fill();
    });
    // fine crystal streaks
    x.lineCap = "round";
    for (let j = 0; j < k * 3; j++) {
      const a = (j / (k * 3)) * Math.PI * 2 + (r() - 0.5) * 0.3, len = radius(a) * (0.4 + r() * 0.5), st = R * (0.1 + r() * 0.2);
      x.globalAlpha = (0.22 + r() * 0.2) * lift; x.strokeStyle = pale(1); x.lineWidth = 0.4 + r() * 0.4;
      x.beginPath(); x.moveTo(Math.cos(a) * st, Math.sin(a) * st); x.lineTo(Math.cos(a) * len, Math.sin(a) * len); x.stroke();
    }
    // one to three loose grains nearby
    const grains = 1 + Math.floor(r() * 3);
    for (let j = 0; j < grains; j++) {
      const a = r() * Math.PI * 2, d = R * (1.2 + r() * 0.5), gr = 0.6 + r() * 0.8;
      const gx = Math.cos(a) * d, gy = Math.sin(a) * d;
      x.globalAlpha = 0.25 * lift; x.fillStyle = pale(1);
      x.beginPath(); x.arc(gx, gy, gr * 1.8, 0, Math.PI * 2); x.fill();
      x.globalAlpha = 0.55 * lift;
      x.beginPath(); x.arc(gx, gy, gr, 0, Math.PI * 2); x.fill();
    }
    x.restore();
    x.globalAlpha = 1;
  }
  // small canvases (bands, trail, error glyph) keep a copy of their dots and swap
  const SOFT_GROUND = 0.95;                      // strength of the pale haze behind bands and the CV trail when softened
  /** a blank layer the size of canvas c, drawn in CSS px */
  function layerFor(c, W, H) {
    const o = document.createElement("canvas");
    o.width = c.width; o.height = c.height;
    const x = o.getContext("2d"); x.setTransform(c.width / W, 0, 0, c.height / H, 0, 0);
    return [o, x];
  }
  function stack(ctx, layers) {
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
    layers.forEach((l) => ctx.drawImage(l, 0, 0));
    ctx.restore();
  }
  const snaps = new WeakMap();
  /** after(ctx, soft): marks drawn on top of either version (the CV degrees) */
  function settle(c, after, opts, layers) {
    const dots = document.createElement("canvas");
    dots.width = c.width; dots.height = c.height;
    dots.getContext("2d").drawImage(c, 0, 0);
    snaps.set(c, { dots, soft: null, after, opts: opts || [3, 2, 0.1, 0.26], layers });
    applySoft(c, isSoft());
  }
  function applySoft(c, animate) {
    const rec = snaps.get(c);
    if (!rec) return;
    const on = isSoft();
    const dpr = c.width / (c.clientWidth || c.width);
    if (on && !rec.soft) {
      const [cell, rad, lo, hi, colorRad = 0] = rec.opts, seed = c.width % 97;
      if (rec.layers) {
        // bands and the CV trail: the background dots become a faint, smooth haze that
        // fades to nothing; the coloured stroke stays a clean, full-strength wash
        const g = watercolor(rec.layers.ground, dpr, { cell: 4, rad: 2, lo: 0.12, hi: 0.32, rim: 0.05, bleed: 0, blotch: 0, wobble: 0.12, grain: 0, body: 1, fade: 3, seed });
        const k = watercolor(rec.layers.color, dpr, { cell, rad, lo, hi, body: 1, rim: 0.14, bleed: 0.22, blotch: colorRad ? 0 : 0.02, grain: 0, fade: 2, colorRad, seed });
        rec.soft = document.createElement("canvas");
        rec.soft.width = c.width; rec.soft.height = c.height;
        const sx = rec.soft.getContext("2d");
        sx.globalAlpha = SOFT_GROUND; sx.drawImage(g, 0, 0);
        sx.globalAlpha = 1; sx.drawImage(k, 0, 0);
      } else {
        rec.soft = watercolor(rec.dots, dpr, { cell, rad, lo, hi, bleed: 0.45, rim: 0.18, fade: 3, seed });
      }
    }
    const [a, b] = on ? [rec.dots, rec.soft] : [rec.soft || rec.dots, rec.dots];
    const x = c.getContext("2d");
    const paint = (t) => {
      x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height);
      x.globalAlpha = 1 - t; x.drawImage(a, 0, 0);
      x.globalAlpha = t; x.drawImage(b, 0, 0);
      x.restore();
      if (rec.after) { x.save(); x.setTransform(dpr, 0, 0, dpr, 0, 0); rec.after(x, on); x.restore(); x.globalAlpha = 1; }
    };
    if (!animate || REDUCED) return paint(1);
    const t0 = performance.now();
    const step = (now) => { const t = clamp01((now - t0) / 450); paint(ease(t)); if (t < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }

  /* ---------- a painting on a canvas ---------- */
  function Painting(canvas) {
    const mode = canvas.dataset.painting === "strip" ? "strip" : "full";
    const host = canvas.parentElement;
    const overlay = host.querySelector("[data-overlay]") || host.appendChild(Object.assign(document.createElement("div"), { className: "painting__overlay" }));
    const linesBox = mode === "strip" ? host.closest("figure")?.querySelector("[data-painting-lines]") : null;
    // strip mode: the paper's details go in a fixed box beside the strip, not a pop-up
    const side = mode === "strip" ? host.closest("figure")?.querySelector("[data-painting-side]") : null;
    const sideKey = side?.querySelector(".framed__key");
    let W = 0, H = 0, dpr = 1, ctx, comp, layers, final, maskC, maskX, tmpC, tmpX, queue, raf = 0;
    let filter = null, veil = 0, softFinal = null, sctx, discT = [];
    const softEl = document.createElement("canvas");
    softEl.className = "painting__canvas painting__soft";
    softEl.setAttribute("aria-hidden", "true");
    canvas.after(softEl);

    const off = () => {
      const c = document.createElement("canvas");
      c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
      const x = c.getContext("2d"); x.setTransform(dpr, 0, 0, dpr, 0, 0);
      return [c, x];
    };
    function build() {
      cancelAnimationFrame(raf);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = host.clientWidth; H = host.clientHeight;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      ctx = canvas.getContext("2d"); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // memory: full-size canvases are made only when needed and released after use
      // (the soft canvas when soften is on, the filter veil when a theme is picked)
      softEl.width = softEl.height = 0; sctx = null;
      softFinal = null; softEl.classList.remove("is-ready");
      const label = mode === "full" ? document.querySelector(".label") : null;
      comp = compose(W, H, mode, label && W >= 700 ? label.offsetWidth : 0);
      layers = [off(), off(), off()];                      // ground, islands, papers
      layers[0][1].fillStyle = LINEN; layers[0][1].fillRect(0, 0, W, H);
      // every dab gets a moment: ground and islands are painted together,
      // islands a touch later on average, papers stroke by stroke at the end
      const r = rng(3);
      queue = [];
      comp.ground.forEach((d) => queue.push({ d, L: 0, t: r() * 0.82 }));
      comp.dabs.forEach((d) => queue.push({ d, L: 1, t: 0.06 + Math.pow(r(), 0.85) * 0.8 }));
      if (PAPER_MARK === "brush") comp.papers.forEach((q) => paperDabs(q).forEach((d, k, all) => queue.push({ d, L: 2, t: 0.8 + 0.2 * r() * (0.5 + (0.5 * k) / all.length) })));
      discT = comp.papers.map(() => 0.74 + 0.14 * r());
      queue.sort((a, b) => a.t - b.t);
      final = null;
      maskC = maskX = tmpC = tmpX = null;
      buildOverlay();
    }
    function compositeTo(x) {
      x.globalAlpha = 1;
      layers.forEach(([c]) => x.drawImage(c, 0, 0, W, H));
    }
    // papers as discs: each grows in at its moment near the end of the entrance
    function drawDiscs(k) {
      if (PAPER_MARK !== "disc") return;
      const [c, x] = layers[2];
      x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height); x.restore();
      comp.papers.forEach((q, j) => {
        const s = ease(clamp01((k - discT[j]) / 0.12));
        if (s > 0) softPaper(x, { ...q, rad: q.rad * (0.55 + 0.45 * s) }, s);
      });
      x.globalAlpha = 1;
    }
    function paintAll() {
      queue.forEach((e) => dab(layers[e.L][1], e.d));
      drawDiscs(1);
      finish();
    }
    function entrance() {
      let i = 0;
      const t0 = performance.now();
      ctx.fillStyle = LINEN; ctx.fillRect(0, 0, W, H);
      const frame = (now) => {
        const k = clamp01((now - t0) / ENTRANCE_MS);
        while (i < queue.length && queue[i].t <= k) { const e = queue[i++]; dab(layers[e.L][1], e.d); }
        drawDiscs(k);
        compositeTo(ctx);
        if (i < queue.length || k < 1) raf = requestAnimationFrame(frame);
        else finish();
      };
      raf = requestAnimationFrame(frame);
    }
    function finish() {
      let fx; [final, fx] = off();
      fx.save(); fx.setTransform(1, 0, 0, 1, 0, 0); layers.forEach(([c]) => fx.drawImage(c, 0, 0)); fx.restore();
      layers.forEach(([, x]) => (x.globalAlpha = 1));
      free(layers[2]);                                     // papers are in the finished image now
      if (isSoft()) buildSoft();
      draw();
      host.classList.add("is-ready");
    }
    // release a canvas's pixels (a 0×0 canvas holds no memory)
    function free(L) { if (L && L[0]) L[0].width = L[0].height = 0; }
    function buildSoft() {
      // ground into broad zones, islands and bridges into blobs, papers into solid marks
      // ground: a broad wash with drifting density; islands: washes that bleed into it
      const parts = [
        // background: the clean, smooth pastel zones (no blotches, specks or lift)
        watercolor(layers[0][0], dpr, { cell: 8, rad: 2, lo: null, blotch: 0, grain: 0, lift: 0, seed: 3, fade: mode === "strip" ? 3.5 : 0 }),
        // islands: clean edges (little rim, little bleed, gently uneven)
        // home page only: colour blended widely, so each island is one steady colour
        watercolor(layers[1][0], dpr, { cell: 3, rad: 2, lo: 0.06, hi: 0.18, rim: 0.1, bleed: 0.1, wobble: 0.14, blotch: mode === "full" ? 0 : 0.02, colorRad: mode === "full" ? HOME_COLOR_BLEND : 0, seed: 5 }),
      ];
      free(layers[0]); free(layers[1]);                      // only needed to make the soft version
      softEl.width = canvas.width; softEl.height = canvas.height;
      sctx = softEl.getContext("2d"); sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      let fx; [softFinal, fx] = off();
      fx.save(); fx.setTransform(1, 0, 0, 1, 0, 0);
      fx.fillStyle = LINEN; fx.fillRect(0, 0, softFinal.width, softFinal.height);
      parts.forEach((c) => fx.drawImage(c, 0, 0));
      // the paper itself, pressed into the wash (only where there is wash, so the
      // strip's ragged edge melts into the page with no rectangle).
      // Off (0) for the clean look; try 0.7 for a realistic paper grain.
      const PAPER_TEXTURE = 0;
      if (PAPER_TEXTURE > 0) {
      const [pc, px2] = off();
      px2.setTransform(1, 0, 0, 1, 0, 0);
      px2.fillStyle = px2.createPattern(paperTile(dpr), "repeat");
      px2.fillRect(0, 0, pc.width, pc.height);
      px2.globalCompositeOperation = "destination-in";
      px2.drawImage(parts[0], 0, 0);
      fx.globalCompositeOperation = "multiply";
      fx.globalAlpha = PAPER_TEXTURE;
      fx.drawImage(pc, 0, 0);
      fx.globalCompositeOperation = "source-over"; fx.globalAlpha = 1;
      }
      fx.restore();
      comp.papers.forEach((q) => softMark(fx, q));                // salt blooms, or white brushstrokes (SOFT_MARK)
      requestAnimationFrame(() => softEl.classList.add("is-ready"));
    }
    document.addEventListener("soften:change", () => {
      if (isSoft() && final && !softFinal) buildSoft();
      draw();
    });

    /* the filter: a linen veil over everything except the chosen theme */
    function drawMask(only) {
      maskX.save(); maskX.setTransform(1, 0, 0, 1, 0, 0); maskX.clearRect(0, 0, maskC.width, maskC.height); maskX.restore();
      const blot = (x, y, R) => {
        if (R < 0.5) return;
        const g = maskX.createRadialGradient(x, y, R * 0.4, x, y, R);
        g.addColorStop(0, "rgba(0,0,0,1)"); g.addColorStop(1, "rgba(0,0,0,0)");
        maskX.fillStyle = g; maskX.beginPath(); maskX.arc(x, y, R, 0, Math.PI * 2); maskX.fill();
      };
      comp.islands.forEach((d) => { if (d.id === only) d.blobs.forEach((b) => blot(b.x, b.y, b.sd * 3.4)); });
      comp.links.forEach((L) => {
        if (!L.lines.includes(only)) return;
        const others = L.members.filter((d) => d.id !== only);            // stop at the other islands' shores
        L.path.forEach((pt) => { if (!others.some((d) => Math.hypot(pt.x - d.c.x, pt.y - d.c.y) < d.s * 1.1)) blot(pt.x, pt.y, L.sd * 3.6 + 8); });
        if (L.hub) blot(L.hub.x, L.hub.y, L.sd * 6 + 20);
      });
      comp.papers.forEach((q) => { if (q.p.lines.includes(only)) blot(q.x, q.y, q.rad + 14); });
    }
    function draw() {
      if (!final) return;
      const veiled = veil > 0 && filter;
      if (veiled) {
        if (!maskC) { [maskC, maskX] = off(); [tmpC, tmpX] = off(); }
        drawMask(filter);
        tmpX.save(); tmpX.setTransform(1, 0, 0, 1, 0, 0);
        tmpX.globalCompositeOperation = "copy";
        tmpX.fillStyle = `rgba(239,235,225,${0.8 * veil})`; tmpX.fillRect(0, 0, tmpC.width, tmpC.height);
        tmpX.globalCompositeOperation = "destination-out";
        tmpX.drawImage(maskC, 0, 0);
        tmpX.restore();
      }
      [[ctx, final], [sctx, softFinal]].forEach(([x, img]) => {
        if (!img) return;
        x.globalAlpha = 1;
        x.drawImage(img, 0, 0, W, H);
        if (veiled) x.drawImage(tmpC, 0, 0, W, H);
      });
    }
    function setFilter(id) {
      const from = veil, to = id ? 1 : 0;
      if (id) filter = id;
      cancelAnimationFrame(raf);
      const t0 = performance.now(), dur = REDUCED ? 0 : 320;
      const step = (now) => {
        const k = dur ? clamp01((now - t0) / dur) : 1;
        veil = from + (to - from) * ease(k);
        draw();
        if (k < 1) raf = requestAnimationFrame(step);
        else if (!id) filter = null;
      };
      raf = requestAnimationFrame(step);
      overlay.querySelectorAll(".paper-hit").forEach((b) => { b.hidden = !!id && !b.dataset.lines.split(" ").includes(id); });
    }

    /* ---------- overlay: names, paper targets, caption ---------- */
    const caption = document.createElement("div");
    caption.className = "caption";
    caption.hidden = true;
    caption.setAttribute("role", "status");
    if (side) { caption.classList.add("caption--side"); side.appendChild(caption); }
    let names = {}, hideTimer, pinned = null, lit = [], px = -1, py = -1, current = null;
    const linkFor = (p) => p.doi ? `https://doi.org/${p.doi}` : p.url ? p.url : `https://scholar.google.com/scholar?q=${encodeURIComponent(p.title)}`;
    const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

    function buildOverlay() {
      overlay.innerHTML = "";
      if (!side) overlay.appendChild(caption);
      current = null;
      names = {};
      const gx = comp.islands.reduce((s, d) => s + d.c.x, 0) / (comp.islands.length || 1);
      const gy = comp.islands.reduce((s, d) => s + d.c.y, 0) / (comp.islands.length || 1);
      comp.islands.forEach((d) => {
        const el = document.createElement("span");
        el.className = "island-name";
        el.dataset.line = d.id;
        el.textContent = d.name;
        overlay.appendChild(el);
        let ox = d.c.x - gx, oy = d.c.y - gy;
        if (comp.islands.length === 1 || mode === "strip") { ox = 0; oy = d.c.y > H / 2 ? 1 : -1; }
        const len = Math.hypot(ox, oy) || 1, half = el.offsetWidth / 2 + 14;
        const reach = mode === "strip" ? d.s * 1.2 : d.s * 2.1;
        el.style.left = `${Math.max(half, Math.min(W - half, d.c.x + (ox / len) * reach))}px`;
        el.style.top = `${Math.max(18, Math.min(H - 18, d.c.y + (oy / len) * reach))}px`;
        names[d.id] = el;
      });
      comp.papers.forEach((q) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "paper-hit";
        b.dataset.lines = q.p.lines.join(" ");
        b.style.left = `${q.x}px`; b.style.top = `${q.y}px`;
        b.setAttribute("aria-label", `${q.p.title}${q.p.year ? `, ${q.p.year}` : ""}`);
        b.addEventListener("mouseenter", () => show(q));
        b.addEventListener("focus", () => show(q));
        b.addEventListener("mouseleave", () => { if (!side && pinned !== q) hideSoon(); });
        b.addEventListener("blur", () => { if (!side && pinned !== q) hideSoon(); });
        q.hit = b;
        b.addEventListener("click", (e) => { e.stopPropagation(); pinned = q; show(q); });
        overlay.appendChild(b);
      });
    }
    function show(q) {
      clearTimeout(hideTimer);
      const p = q.p;
      const bits = [p.venue, p.year].filter(Boolean).join(", ");
      caption.innerHTML =
        `<p class="caption__title">${esc(p.title)}</p><p class="caption__meta">${esc(bits)}${SHOW_CITED && p.cited ? `, cited by ${p.cited}` : ""}</p>` +
        `<p class="caption__lines">${p.lines.map((id) => `<span><i style="--c:${LINES[IDX[id]].base}"></i>${esc(LINES[IDX[id]].name)}</span>`).join("")}</p>` +
        `<a href="${esc(linkFor(p))}" target="_blank" rel="noopener">${p.type === "software" ? "View the package" : "Read the paper"}</a>` +
        (p.tool ? `<a href="${esc(p.tool)}" target="_blank" rel="noopener">Open the web tool</a>` : "") +
        (p.code ? `<a href="${esc(p.code)}" target="_blank" rel="noopener">Source code</a>` : "");
      caption.hidden = false;
      if (current) current.classList.remove("is-current");
      current = q.hit || null;
      if (current) current.classList.add("is-current");
      if (side) { if (sideKey) sideKey.hidden = true; side.scrollTop = 0; highlight(p.lines); return; }
      const half = caption.offsetWidth / 2;
      caption.style.left = `${Math.max(half + 10, Math.min(W - half - 10, q.x))}px`;
      const below = q.y < caption.offsetHeight + 30 && (mode === "full" || q.y < H / 2);
      caption.classList.toggle("below", below);
      caption.style.top = `${below ? q.y + q.rad : q.y - q.rad}px`;
      highlight(p.lines);
    }
    function hide() {
      caption.hidden = true; pinned = null; highlight([]);
      if (sideKey) sideKey.hidden = false;
      if (current) { current.classList.remove("is-current"); current = null; }
    }
    function hideSoon() {
      hideTimer = setTimeout(() => { if (!caption.matches(":hover")) { hide(); islandAt(px, py); } }, 260);
    }
    if (side) {
      // the details stay while the pointer travels from the strip to the box
      const fig = host.closest("figure");
      fig.addEventListener("pointerleave", () => { if (!pinned) hideSoon(); });
      fig.addEventListener("pointerenter", () => clearTimeout(hideTimer));
    } else caption.addEventListener("mouseleave", () => { if (!pinned) hideSoon(); });
    caption.addEventListener("click", (e) => e.stopPropagation());
    document.addEventListener("click", hide);
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") hide(); });
    function highlight(ids) {
      lit = ids;
      Object.entries(names).forEach(([id, el]) => el.classList.toggle("is-on", ids.includes(id)));
    }
    function islandAt(x, y) {
      if (!comp || (!caption.hidden && !side)) return;
      const ids = comp.islands.filter((d) => d.blobs.some((b) => b.wgt === 1 && Math.hypot(x - b.x, y - b.y) < b.sd * 2.2)).map((d) => d.id);
      if (ids.join() !== lit.join()) highlight(ids);
    }
    host.addEventListener("pointermove", (e) => {
      const rect = host.getBoundingClientRect();
      px = e.clientX - rect.left; py = e.clientY - rect.top;
      islandAt(px, py);
    }, { passive: true });
    host.addEventListener("pointerleave", () => { px = py = -1; if (caption.hidden) highlight([]); });

    /* strip mode: theme buttons under the painting filter the paper list */
    if (linesBox) {
      linesBox.innerHTML = "";
      LINES.forEach((l) => {
        const b = document.createElement("button");
        b.type = "button";
        b.setAttribute("aria-pressed", "false");
        b.dataset.line = l.id;
        b.innerHTML = `<i style="--c:${l.base}" aria-hidden="true"></i>${esc(l.name)} <span>${lineStats[l.id].n}</span>`;
        b.addEventListener("click", (e) => {
          e.stopPropagation();
          const on = b.getAttribute("aria-pressed") !== "true";
          linesBox.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", "false"));
          b.setAttribute("aria-pressed", String(on));
          hide();
          setFilter(on ? l.id : null);
          document.dispatchEvent(new CustomEvent("research:line", { detail: { line: on ? l.id : null, name: l.name } }));
        });
        linesBox.appendChild(b);
      });
    }

    /* go: the home page paints itself in; the research strip is simply there */
    build();
    if (mode === "full" && !REDUCED) entrance(); else paintAll();
    if (LOCAL && mode === "full") {
      window.replayPainting = (ms) => {
        if (ms > 0) ENTRANCE_MS = ms;
        build(); entrance();
        return `painting in over ${ENTRANCE_MS} ms`;
      };
    }

    let lastW = W, lastH = H, rt;
    new ResizeObserver(() => {
      clearTimeout(rt);
      rt = setTimeout(() => {
        const w = host.clientWidth, h = host.clientHeight;
        // ignore small height changes from mobile browser toolbars
        if (Math.abs(w - lastW) < 2 && Math.abs(h - lastH) < (mode === "full" ? 120 : 2)) return;
        lastW = w; lastH = h;
        build();
        veil = filter ? 1 : 0;
        paintAll();
      }, 150);
    }).observe(host);
  }

  /* ---------- painted bands and the CV trail ---------- */
  function hiDPI(c, W, H) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
    const ctx = c.getContext("2d"); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    return ctx;
  }
  function paintBand(c) {
    const W = c.clientWidth, H = c.clientHeight;
    if (!W || !H) return;
    const ctx = hiDPI(c, W, H);
    const r = rng(strHash(c.dataset.seed || location.pathname));
    const fadeX = Math.min(120, W * 0.15);
    const BH = Math.max(10, H - 24);                     // the painted band; 12px of room above and below (see main.css)
    const keep = (x, y) => Math.max(0, Math.min(1, x / fadeX, (W - x) / fadeX) * Math.min(1, (1 - Math.abs((y - H / 2) / BH) * 2) * 1.7));
    const [gc, gx] = layerFor(c, W, H), [kc, kx] = layerFor(c, W, H);
    groundDabs(W, H, r, 3.5, keep).forEach((d) => dab(gx, d));
    const tones = (c.dataset.tones || "").split(",").map((s) => s.trim()).filter((s) => /^#[0-9a-f]{6}$/i.test(s));
    tones.forEach((tone, k) => {
      const fam = family(tone);
      const cx = tones.length === 1 ? W * 0.16 : W * (0.12 + (0.76 * k) / (tones.length - 1));
      const sx = Math.min(W * 0.12, 160);
      const m = Math.round(sx * H * 0.1);
      for (let i = 0; i < m; i++) {
        const x = cx + gauss(r) * sx, y = H / 2 + gauss(r) * BH * 0.16, roll = r(), pick = r(), big = r();
        if (r() > keep(x, y)) continue;
        dab(kx, { x, y, rx: 1.35 + big * 0.95, ry: 0.9 + big * 0.55, rot: strokeAngle(x, y), col: roll < 0.08 ? fam.comp[0] : roll < 0.22 ? fam.light[0] : fam.main[Math.floor(pick * fam.main.length)], a: 0.95 });
      }
    });
    stack(ctx, [gc, kc]);
    settle(c, null, [3, 3, 0.05, 0.2], { ground: gc, color: kc });   // sparser dabs: blend wider so the patch holds together
  }

  function paintTrail(list) {
    let c = list.querySelector("canvas.trail");
    if (!c) { c = document.createElement("canvas"); c.className = "trail"; c.setAttribute("aria-hidden", "true"); list.prepend(c); }
    const W = list.clientWidth, H = 64;
    c.style.height = `${H}px`;
    const ctx = hiDPI(c, W, H);
    const lr = list.getBoundingClientRect();
    const stops = [...list.querySelectorAll("[data-stop]")].map((el, i) => {
      const b = el.getBoundingClientRect();
      return { x: b.left + b.width / 2 - lr.left, y: H / 2, next: el.closest("li")?.dataset.next === "true", fam: family(palette[i % palette.length]) };
    });
    if (!stops.length) return;
    const r = rng(2028);
    const last = stops[stops.length - 1];
    const keep = (x, y) => Math.max(0, Math.min(1, x / 60, (last.x + 40 - x) / 60) * Math.min(1, (1 - Math.abs(y / H - 0.5) * 2) * 1.6));
    const [gc, gx] = layerFor(c, W, H), [kc, kx] = layerFor(c, W, H);
    groundDabs(W, H, r, 3.4, keep).forEach((d) => dab(gx, d));
    for (let i = 0; i < stops.length - 1; i++) {
      const A = stops[i], B = stops[i + 1], len = B.x - A.x;
      const m = Math.round(len * 5);
      for (let k = 0; k < m; k++) {
        const t = r(), y = H / 2 + Math.sin(t * Math.PI * 2) * 4 + gauss(r) * 3.2, skip = r(), pick = r(), roll = r(), rot = (r() - 0.5) * 0.7;
        if (B.next && skip < t * 0.7) continue;                 // the road ahead is still being painted
        const fam = pick < t ? B.fam : A.fam;
        dab(kx, { x: A.x + len * t, y, rx: 1.35 + roll * 0.95, ry: 0.9 + roll * 0.55, rot, col: roll < 0.15 ? fam.light[0] : fam.main[Math.floor(roll * fam.main.length)], a: 0.95 });
      }
    }
    stack(ctx, [gc, kc]);
    // degrees as clear marks on top of the trail: brushwork, or solid discs when softened
    settle(c, (x, soft) => stops.forEach((s) => {
      const q = { x: s.x, y: s.y, rad: 9, rot: 0, ang: -Math.PI / 4, fams: [s.fam], p: { type: s.next ? "preprint" : "article" } };
      // smaller salt blooms, so they fit the thin trail
      if (soft) softMark(x, SOFT_MARK === "salt" ? { ...q, rad: 6 } : q); else if (PAPER_MARK === "disc") softPaper(x, q); else paperDabs(q).forEach((d) => dab(x, d));
    }), [3, 2, 0.04, 0.16], { ground: gc, color: kc });   // low cut so the thinning road still reaches the last stop
  }

  /* ---------- a word painted in dots (the 404 page) ---------- */
  function paintGlyph(c) {
    const text = c.dataset.glyph || "404";
    const W = c.clientWidth, H = c.clientHeight;
    if (!W || !H) return;
    const ctx = hiDPI(c, W, H);
    // draw the text once, off screen, and read back where its ink is
    const m = document.createElement("canvas");
    m.width = Math.ceil(W); m.height = Math.ceil(H);
    const mx = m.getContext("2d");
    let size = H * 0.98;
    const font = (px) => `600 ${px}px Newsreader, Georgia, serif`;
    mx.font = font(size);
    const fit = (W * 0.9) / mx.measureText(text).width;
    if (fit < 1) { size *= fit; mx.font = font(size); }
    const total = mx.measureText(text).width;
    let x0 = (W - total) / 2;
    const chars = [...text].map((ch, i) => {
      const w = mx.measureText(ch).width, box = { x0, x1: x0 + w, i };
      x0 += w; return box;
    });
    mx.textBaseline = "alphabetic";
    mx.fillStyle = "#000";
    mx.fillText(text, (W - total) / 2, H / 2 + size * 0.34);
    const ink = mx.getImageData(0, 0, m.width, m.height).data;
    const inkAt = (x, y) => {
      const xi = Math.round(x), yi = Math.round(y);
      return xi < 0 || yi < 0 || xi >= m.width || yi >= m.height ? 0 : ink[(yi * m.width + xi) * 4 + 3] / 255;
    };
    const famAt = (x) => {
      const ch = chars.find((b) => x >= b.x0 && x < b.x1) || chars[x < W / 2 ? 0 : chars.length - 1];
      return family(palette[ch.i % palette.length]);
    };
    const r = rng(404);
    // a soft oval of ground, fading out at the edges
    const keep = (x, y) => {
      const dx = (x - W / 2) / (W / 2), dy = (y - H / 2) / (H / 2);
      return clamp01((1 - Math.hypot(dx, dy * 0.9)) * 2.4);
    };
    const queue = [];
    groundDabs(W, H, r, 3.5, keep).forEach((d) => { if (inkAt(d.x, d.y) < 0.5) queue.push({ d, L: 0, t: r() * 0.75 }); });
    // the digits: dense dabs in each digit's colour family, flecked with the complement
    const n = Math.round((W * H) / 7);
    for (let i = 0; i < n; i++) {
      const x = r() * W, y = r() * H, a = inkAt(x, y), roll = r(), pick = r(), big = r();
      if (a < 0.35 || r() > a) continue;
      const f = famAt(x);
      const col = roll < 0.07 ? f.comp[0] : roll < 0.18 ? f.light[Math.floor(pick * 2)] : roll < 0.3 ? f.deep[0] : f.main[Math.floor(pick * f.main.length)];
      queue.push({ d: { x, y, rx: 1.4 + big * 1.0, ry: 0.95 + big * 0.55, rot: strokeAngle(x, y), col, a: 0.95 }, L: 1, t: 0.1 + r() * 0.85 });
    }
    queue.sort((a, b) => a.t - b.t);
    const layers = [0, 1].map(() => { const o = document.createElement("canvas"); o.width = c.width; o.height = c.height; const x = o.getContext("2d"); x.setTransform(c.width / W, 0, 0, c.height / H, 0, 0); return [o, x]; });
    const show = () => { ctx.clearRect(0, 0, W, H); ctx.globalAlpha = 1; layers.forEach(([o]) => ctx.drawImage(o, 0, 0, W, H)); };
    // softened: digits as clean washes, each one steady colour (5th value = colour blend);
    // the oval of dots behind them as a pale wash
    const glyphGoo = [3, 2, 0.14, 0.3, 6];
    const glyphLayers = { ground: layers[0][0], color: layers[1][0] };
    if (REDUCED) { queue.forEach((e) => dab(layers[e.L][1], e.d)); show(); settle(c, null, glyphGoo, glyphLayers); return; }
    let i = 0;
    const t0 = performance.now();
    const frame = (now) => {
      const k = clamp01((now - t0) / (ENTRANCE_MS * 0.7));
      while (i < queue.length && queue[i].t <= k) { const e = queue[i++]; dab(layers[e.L][1], e.d); }
      show();
      if (i < queue.length) requestAnimationFrame(frame);
      else settle(c, null, glyphGoo, glyphLayers);
    };
    requestAnimationFrame(frame);
  }

  /* ---------- the "Soften dots" switch ---------- */
  function soften() {
    const btn = document.querySelector("[data-soften]");
    if (!btn) return;
    const root = document.documentElement;
    const set = (on) => {
      root.classList.toggle("is-soft", on);
      btn.setAttribute("aria-pressed", String(on));
      try { localStorage.setItem("soften", on ? "1" : "0"); } catch (e) { /* private mode */ }
      document.dispatchEvent(new CustomEvent("soften:change", { detail: { on } }));
    };
    btn.setAttribute("aria-pressed", String(root.classList.contains("is-soft")));
    btn.addEventListener("click", (e) => { e.stopPropagation(); set(!root.classList.contains("is-soft")); });
  }

  /* ---------- start ---------- */
  const go = () => {
    soften();
    document.querySelectorAll("[data-painting]").forEach((c) => Painting(c));
    const bands = [...document.querySelectorAll("canvas[data-dabs]")];
    const trails = [...document.querySelectorAll("[data-trail]")];
    const paintSmall = () => { bands.forEach(paintBand); trails.forEach(paintTrail); };
    paintSmall();
    const glyphs = [...document.querySelectorAll("canvas[data-glyph]")];
    glyphs.forEach(paintGlyph);
    document.addEventListener("soften:change", () => [...bands, ...trails.map((l) => l.querySelector("canvas.trail")), ...glyphs].forEach((c) => c && applySoft(c, true)));
    let lastW = window.innerWidth, rt;
    window.addEventListener("resize", () => {
      clearTimeout(rt);
      rt = setTimeout(() => { if (Math.abs(window.innerWidth - lastW) > 1) { lastW = window.innerWidth; paintSmall(); glyphs.forEach(paintGlyph); } }, 150);
    });
  };
  (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(go);
})();
