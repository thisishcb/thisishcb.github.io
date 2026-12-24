/* Home page painting: a pointillist field (after Seurat) shaped like a UMAP.
 *
 * - The whole screen is covered in small dabs. A pale, slowly shifting field
 *   forms the ground; each research theme is a denser island built from a
 *   family of nearby hues plus a sprinkle of the complement, so colours mix
 *   in the eye the way Seurat's do.
 * - Papers are slightly larger, deeper dots inside their island; papers on two
 *   themes sit on a bridge of dabs between islands.
 * - Hovering an island shows its theme; hovering or focusing a paper shows its
 *   caption. On load the dabs are painted in over about two seconds.
 *
 * Data: #research-data ({lines, palette, pubs}). Colours come from the palette
 * by line order, so content files stay shared with the other style branches.
 */
(() => {
  "use strict";
  const canvas = document.querySelector("[data-painting]");
  const overlay = document.querySelector("[data-overlay]");
  const dataEl = document.getElementById("research-data");
  if (!canvas || !dataEl) return;

  const DATA = JSON.parse(dataEl.textContent);
  const palette = DATA.palette && DATA.palette.length ? DATA.palette : ["#D9472B", "#2F4FA8", "#2E8B57"];
  const LINES = DATA.lines.map((l, i) => ({ ...l, base: palette[i % palette.length] }));
  const IDX = Object.fromEntries(LINES.map((l, i) => [l.id, i]));
  const PUBS = DATA.pubs
    .map((p) => ({ ...p, lines: (p.lines || []).filter((id) => id in IDX).sort((a, b) => IDX[a] - IDX[b]) }))
    .filter((p) => p.lines.length);
  const REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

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
  // smooth value noise in [0,1]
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
  function hexToHsl(hex) {
    const n = parseInt(hex.slice(1), 16);
    let r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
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

  /** A Seurat-style colour family: neighbours of the base hue, plus complement. */
  function family(base) {
    const { h, s, l } = hexToHsl(base);
    return {
      main: [-18, -9, 0, 0, 9, 18].map((dh, i) => hsl(h + dh, s * (0.9 + (i % 3) * 0.08), l + (i % 2 ? 6 : -4))),
      light: [hsl(h - 10, s * 0.7, l + 22), hsl(h + 12, s * 0.75, l + 18)],
      deep: hsl(h, Math.min(100, s * 1.1), l - 9),
      comp: [hsl(h + 180, s * 0.7, 58), hsl(h + 165, s * 0.6, 64)],
    };
  }
  // the pale ground: linen, light ochre, sky, lilac, pale leaf
  // ordered warm -> cool so the noise makes broad zones of sun and shade,
  // with neighbours mixed in for shimmer
  const GROUND = ["#EFD9A2", "#F2C9A4", "#EBB9A6", "#E4C9DA", "#CDC6E6", "#BCD3E6", "#C6E0D2", "#D7E5B4"]
    .map((hex) => {                                  // lift toward the linen so the islands carry the colour
      const n = parseInt(hex.slice(1), 16), k = 0.28, c = [0xF4, 0xEE, 0xE0];
      const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v, i) => Math.round(v + (c[i] - v) * k));
      return "#" + ch.map((v) => v.toString(16).padStart(2, "0")).join("");
    });

  const weightOf = (id) => {
    const n = PUBS.filter((p) => p.lines.includes(id)).length;
    const avg = PUBS.reduce((s, p) => s + p.lines.length, 0) / LINES.length || 1;
    return Math.max(0.6, Math.min(1.6, n / avg));
  };
  const bez = (p0, p1, p2, t) => ({
    x: (1 - t) ** 2 * p0.x + 2 * (1 - t) * t * p1.x + t * t * p2.x,
    y: (1 - t) ** 2 * p0.y + 2 * (1 - t) * t * p1.y + t * t * p2.y,
  });

  /* ---------- composition ---------- */
  function compose(W, H) {
    const r = rng(1884);                       // the year La Grande Jatte was begun
    const narrow = W < 700;
    const n = LINES.length;
    const cx = W * (narrow ? 0.5 : 0.56), cy = H * (narrow ? 0.34 : 0.45);
    const rx = W * (narrow ? 0.3 : 0.25), ry = H * (narrow ? 0.2 : 0.26);
    const unit = Math.min(W, H * (narrow ? 0.75 : 1));

    const islands = LINES.map((l, i) => {
      const ang = ((-150 + (i * 360) / n) * Math.PI) / 180 + (r() - 0.5) * 0.25;
      const c = n === 1 ? { x: cx, y: cy } : { x: cx + Math.cos(ang) * rx, y: cy + Math.sin(ang) * ry };
      const w = weightOf(l.id);
      const s = unit * (n > 4 ? 0.085 : narrow ? 0.085 : 0.11) * Math.sqrt(w);
      const dir = r() * Math.PI;
      const dx = Math.cos(dir), dy = Math.sin(dir);
      const L = s * 2.3, bend = s * (0.5 + r() * 0.4) * (r() < 0.5 ? -1 : 1);
      const p0 = { x: c.x - (dx * L) / 2, y: c.y - (dy * L) / 2 };
      const p2 = { x: c.x + (dx * L) / 2, y: c.y + (dy * L) / 2 };
      const p1 = { x: c.x - dy * bend, y: c.y + dx * bend };
      const blobs = [];
      for (let k = 0; k <= 6; k++) {
        const t = k / 6, b = bez(p0, p1, p2, t);
        blobs.push({ x: b.x, y: b.y, sd: s * (0.2 + 0.24 * Math.sin(Math.PI * t)), wgt: 1 });
      }
      for (let k = 0; k < 2; k++) {                                     // small satellites, as in a real UMAP
        const a = r() * Math.PI * 2, d = s * (1.35 + r() * 0.5);
        blobs.push({ x: c.x + Math.cos(a) * d, y: c.y + Math.sin(a) * d, sd: s * (0.12 + r() * 0.06), wgt: 0.35 });
      }
      return { ...l, c, s, w, p0, p1, p2, blobs, fam: family(l.base) };
    });
    const byId = Object.fromEntries(islands.map((d) => [d.id, d]));

    // bridges between islands that share papers
    const pairCount = new Map();
    PUBS.filter((p) => p.lines.length > 1).forEach((p) => {
      const a = p.lines[0], b = p.lines[p.lines.length - 1];
      const k = a + "|" + b;
      pairCount.set(k, (pairCount.get(k) || 0) + 1);
    });
    const bridges = [...pairCount.entries()].map(([k, cnt]) => {
      const [a, b] = k.split("|"), A = byId[a], B = byId[b];
      const mx = (A.c.x + B.c.x) / 2, my = (A.c.y + B.c.y) / 2;
      const len = Math.hypot(B.c.x - A.c.x, B.c.y - A.c.y) || 1;
      const nx = -(B.c.y - A.c.y) / len, ny = (B.c.x - A.c.x) / len;
      const bend = len * 0.12 * (r() < 0.5 ? -1 : 1);
      return { a, b, cnt, A, B, p0: A.c, p1: { x: mx + nx * bend, y: my + ny * bend }, p2: B.c };
    });

    /* dabs */
    const dabs = [];
    const flow = noise2(7), tint = noise2(11), tint2 = noise2(23);
    const step = narrow ? 4.2 : 4.6;
    for (let y = -step; y < H + step; y += step) {
      for (let x = -step; x < W + step; x += step) {
        const px = x + (r() - 0.5) * step * 1.1, py = y + (r() - 0.5) * step * 1.1;
        const t = tint(px / 260, py / 260), t2 = tint2(px / 90, py / 90);
        let gi = Math.floor((t * 0.75 + t2 * 0.25) * GROUND.length * 0.999);
        if (r() < 0.3) gi = (gi + (r() < 0.5 ? 1 : GROUND.length - 1)) % GROUND.length;   // shimmer
        dabs.push({
          x: px, y: py, rx: 2.1 + r() * 1.4, ry: 1.4 + r() * 0.8,
          rot: flow(px / 180, py / 180) * Math.PI * 2,
          col: r() < 0.04 ? "#FBF6E9" : GROUND[gi], a: 0.95, layer: 0,
        });
      }
    }
    const area = (W * H) / (1440 * 900);
    islands.forEach((d) => {
      const count = Math.round(4600 * d.w * Math.max(0.45, area));
      const wsum = d.blobs.reduce((s, b) => s + b.wgt, 0);
      d.blobs.forEach((b) => {
        const m = Math.round((count * b.wgt) / wsum);
        for (let i = 0; i < m; i++) {
          const x = b.x + gauss(r) * b.sd, y = b.y + gauss(r) * b.sd;
          const roll = r();
          const col = roll < 0.07 ? d.fam.comp[Math.floor(r() * 2)]
            : roll < 0.2 ? d.fam.light[Math.floor(r() * 2)]
            : roll < 0.26 ? GROUND[Math.floor(r() * GROUND.length)]
            : d.fam.main[Math.floor(r() * d.fam.main.length)];
          dabs.push({ x, y, rx: 1.9 + r() * 1.3, ry: 1.3 + r() * 0.7, rot: flow(x / 180, y / 180) * Math.PI * 2, col, a: 0.95, layer: 1 });
        }
      });
    });
    bridges.forEach((br) => {
      const m = Math.min(800, 220 + br.cnt * 90) * Math.max(0.5, area);
      const sd = Math.min(br.A.s, br.B.s) * 0.16;
      for (let i = 0; i < m; i++) {
        const t = 0.12 + r() * 0.76, b = bez(br.p0, br.p1, br.p2, t);
        const x = b.x + gauss(r) * sd, y = b.y + gauss(r) * sd;
        const fam = r() < t ? br.B.fam : br.A.fam;
        const col = r() < 0.15 ? fam.light[Math.floor(r() * 2)] : fam.main[Math.floor(r() * fam.main.length)];
        dabs.push({ x, y, rx: 1.5 + r() * 1.1, ry: 1.1 + r() * 0.6, rot: flow(x / 180, y / 180) * Math.PI * 2, col, a: 0.9, layer: 1 });
      }
    });

    /* papers */
    const papers = PUBS.map((p) => ({ p, rad: Math.min(8.5, 3.3 + 1.05 * Math.sqrt(p.cited || 0)) }));
    islands.forEach((d) => {
      const mine = papers.filter((q) => q.p.lines.length === 1 && q.p.lines[0] === d.id)
        .sort((a, b) => (a.p.year || 9999) - (b.p.year || 9999) || (b.p.cited || 0) - (a.p.cited || 0));
      mine.forEach((q, k) => {
        const t = mine.length === 1 ? 0.5 : 0.1 + (0.8 * k) / (mine.length - 1);
        const b = bez(d.p0, d.p1, d.p2, t);
        const sd = d.s * (0.18 + 0.22 * Math.sin(Math.PI * t));     // follow the island's own thickness
        q.x = b.x + gauss(r) * sd; q.y = b.y + gauss(r) * sd;
        q.fam = d.fam;
      });
    });
    bridges.forEach((br) => {
      const mine = papers.filter((q) => q.p.lines.length > 1 && q.p.lines[0] === br.a && q.p.lines[q.p.lines.length - 1] === br.b)
        .sort((a, b) => (a.p.year || 9999) - (b.p.year || 9999));
      mine.forEach((q, k) => {
        const t = mine.length === 1 ? 0.5 : 0.3 + (0.4 * k) / (mine.length - 1);
        const b = bez(br.p0, br.p1, br.p2, t);
        q.x = b.x + gauss(r) * 5; q.y = b.y + gauss(r) * 5;
        q.fam = k % 2 ? br.B.fam : br.A.fam;
        q.fam2 = k % 2 ? br.A.fam : br.B.fam;
      });
    });
    for (let it = 0; it < 60; it++) {                                   // keep papers from touching
      for (let i = 0; i < papers.length; i++)
        for (let j = i + 1; j < papers.length; j++) {
          const a = papers[i], b = papers[j];
          const dx = b.x - a.x, dy = b.y - a.y, dist = Math.hypot(dx, dy) || 0.01, min = a.rad + b.rad + 12;
          if (dist < min) { const k = (min - dist) / 2; a.x -= (dx / dist) * k; a.y -= (dy / dist) * k; b.x += (dx / dist) * k; b.y += (dy / dist) * k; }
        }
    }
    return { islands, bridges, dabs, papers };
  }

  /* ---------- painting ---------- */
  let comp = null, W = 0, H = 0, ctx = null, raf = 0;

  function setup() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#E6DCC6";
    ctx.fillRect(0, 0, W, H);
  }
  function dab(d) {
    ctx.globalAlpha = d.a;
    ctx.fillStyle = d.col;
    ctx.beginPath();
    ctx.ellipse(d.x, d.y, d.rx, d.ry, d.rot, 0, Math.PI * 2);
    ctx.fill();
  }
  function paintPaper(q) {
    // a tight rosette: a deep centre with a ring of family colours
    const r = rng(Math.round(q.x * 31 + q.y * 17));
    // a halo of pale dabs clears a little light around the paper
    ctx.globalAlpha = 0.97;
    const ring = Math.round(10 + q.rad * 2.2);
    for (let k = 0; k < ring; k++) {
      const a = (k / ring) * Math.PI * 2 + r() * 0.3, d = q.rad + 3.2 + r() * 1.2;
      ctx.fillStyle = r() < 0.75 ? "#FBF6E9" : q.fam.light[Math.floor(r() * 2)];
      ctx.beginPath(); ctx.ellipse(q.x + Math.cos(a) * d, q.y + Math.sin(a) * d, 2.4, 1.6, a + Math.PI / 2, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = q.fam.deep;
    ctx.beginPath(); ctx.arc(q.x, q.y, q.rad, 0, Math.PI * 2); ctx.fill();
    if (q.fam2) {                                                       // half of the second theme's colour
      ctx.fillStyle = q.fam2.deep;
      ctx.beginPath(); ctx.arc(q.x, q.y, q.rad, -Math.PI / 2, Math.PI / 2); ctx.fill();
    }
  }

  function paint(animate) {
    cancelAnimationFrame(raf);
    setup();
    comp = compose(W, H);
    buildOverlay();
    const order = comp.dabs.slice();
    if (!animate) {
      order.sort((a, b) => a.layer - b.layer).forEach(dab);
      comp.papers.forEach(paintPaper);
      ctx.globalAlpha = 1;
      overlay.classList.add("is-ready");
      return;
    }
    // ground first, islands over it, each in shuffled order, about 2.2 s in all
    const r = rng(3);
    const ground = order.filter((d) => d.layer === 0), isl = order.filter((d) => d.layer === 1);
    [ground, isl].forEach((arr) => { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } });
    const queue = ground.concat(isl);
    const per = Math.ceil(queue.length / 130);
    let i = 0;
    const step = () => {
      const end = Math.min(queue.length, i + per);
      for (; i < end; i++) dab(queue[i]);
      if (i < queue.length) raf = requestAnimationFrame(step);
      else { comp.papers.forEach(paintPaper); ctx.globalAlpha = 1; overlay.classList.add("is-ready"); }
    };
    raf = requestAnimationFrame(step);
  }

  /* ---------- overlay: island names, paper targets, caption ---------- */
  const caption = document.createElement("div");
  caption.className = "caption";
  caption.hidden = true;
  caption.setAttribute("role", "status");
  let names = {}, hideTimer, pinned = null;

  const linkFor = (p) => p.doi ? `https://doi.org/${p.doi}` : p.url ? p.url : `https://scholar.google.com/scholar?q=${encodeURIComponent(p.title)}`;
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function buildOverlay() {
    overlay.innerHTML = "";
    overlay.appendChild(caption);
    names = {};
    comp.islands.forEach((d) => {
      const el = document.createElement("span");
      el.className = "island-name";
      el.textContent = d.name;
      // put the name just outside the island, on the side away from the centre
      const ox = d.c.x - W * 0.55, oy = d.c.y - H * 0.45, len = Math.hypot(ox, oy) || 1;
      overlay.appendChild(el);
      const half = el.offsetWidth / 2 + 12;
      el.style.left = `${Math.max(half, Math.min(W - half, d.c.x + (ox / len) * d.s * 1.9))}px`;
      el.style.top = `${Math.max(24, Math.min(H - 24, d.c.y + (oy / len) * d.s * 1.9))}px`;
      names[d.id] = el;
    });
    comp.papers.forEach((q) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "paper-hit";
      b.style.left = `${q.x}px`; b.style.top = `${q.y}px`;
      b.setAttribute("aria-label", `${q.p.title}${q.p.year ? `, ${q.p.year}` : ""}`);
      b.addEventListener("mouseenter", () => show(q, b));
      b.addEventListener("focus", () => show(q, b));
      b.addEventListener("mouseleave", () => { if (pinned !== q) hideSoon(); });
      b.addEventListener("blur", () => { if (pinned !== q) hideSoon(); });
      b.addEventListener("click", (e) => { e.stopPropagation(); pinned = q; show(q, b); });
      overlay.appendChild(b);
    });
  }

  function show(q, anchor) {
    clearTimeout(hideTimer);
    const p = q.p;
    const bits = [p.venue, p.year].filter(Boolean).join(", ");
    caption.innerHTML =
      `<p>${esc(p.title)}</p><p class="caption__meta">${esc(bits)}${p.cited ? `, cited ${p.cited}` : ""}</p>` +
      `<a href="${esc(linkFor(p))}" target="_blank" rel="noopener">Read the paper</a>` +
      (p.tool ? `<a href="${esc(p.tool)}" target="_blank" rel="noopener">Open the web tool</a>` : "");
    caption.hidden = false;
    const half = caption.offsetWidth / 2;
    caption.style.left = `${Math.max(half + 10, Math.min(W - half - 10, q.x))}px`;
    const below = q.y < caption.offsetHeight + 30;
    caption.classList.toggle("below", below);
    caption.style.top = `${below ? q.y + q.rad : q.y - q.rad}px`;
    highlight(p.lines);
  }
  function hideSoon() {
    hideTimer = setTimeout(() => { if (!caption.matches(":hover")) { caption.hidden = true; pinned = null; highlight([]); islandAt(px, py); } }, 260);
  }
  caption.addEventListener("mouseleave", () => { if (!pinned) hideSoon(); });
  caption.addEventListener("click", (e) => e.stopPropagation());
  document.addEventListener("click", () => { pinned = null; caption.hidden = true; highlight([]); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { pinned = null; caption.hidden = true; highlight([]); } });

  let lit = [];
  function highlight(ids) {
    lit = ids;
    Object.entries(names).forEach(([id, el]) => el.classList.toggle("is-on", ids.includes(id)));
  }
  // pointer over an island shows its name
  let px = -1, py = -1;
  function islandAt(x, y) {
    if (!comp || !caption.hidden) return;
    const hits = comp.islands.filter((d) => d.blobs.some((b) => b.wgt === 1 && Math.hypot(x - b.x, y - b.y) < b.sd * 2.2));
    const ids = hits.map((d) => d.id);
    if (ids.join() !== lit.join()) highlight(ids);
  }
  window.addEventListener("pointermove", (e) => { px = e.clientX; py = e.clientY; islandAt(px, py); }, { passive: true });

  /* ---------- go ---------- */
  const start = () => paint(!REDUCED);
  (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(start);
  let rt, lastW = window.innerWidth, lastH = window.innerHeight;
  window.addEventListener("resize", () => {
    clearTimeout(rt);
    rt = setTimeout(() => {
      // ignore tiny height changes from mobile browser toolbars
      if (Math.abs(window.innerWidth - lastW) < 2 && Math.abs(window.innerHeight - lastH) < 120) return;
      lastW = window.innerWidth; lastH = window.innerHeight;
      caption.hidden = true; paint(false);
    }, 150);
  });
})();
