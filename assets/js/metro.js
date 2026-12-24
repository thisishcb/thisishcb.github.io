/* Mini-metro style research map.
 * Reads #metro-data ({lines, pubs}) and draws one octilinear line per research
 * theme. Each publication is a station; a paper on two lines is an interchange.
 * Clicking a legend button dispatches `metro:line` so other parts of the page
 * (the publication list) can filter too.
 */
(() => {
  "use strict";
  const NS = "http://www.w3.org/2000/svg";
  const host = document.querySelector("[data-metro]");
  const dataEl = document.getElementById("metro-data");
  if (!host || !dataEl) return;

  const { lines, palette = [], pubs: allPubs } = JSON.parse(dataEl.textContent);
  // a line without an explicit colour takes the next palette colour
  lines.forEach((l, i) => { if (!l.color) l.color = palette[i % (palette.length || 1)] || "#151515"; });
  const canvas = host.querySelector(".metro__canvas");
  const legend = host.querySelector(".metro__lines");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- geometry ---------- */
  const TOP = 64;          // y of first line
  const GAP = 112;         // distance between lines
  const STEP = 60;         // min distance between consecutive stations
  const YEAR_PAD = 40;     // extra room at a year boundary
  const MARGIN = 34;       // straight run each side of a 45° bend
  const OFF = 5.5;         // half-offset for parallel tracks at interchanges
  const LEFT = 150;        // x of first station

  const lineIdx = Object.fromEntries(lines.map((l, i) => [l.id, i]));
  const color = Object.fromEntries(lines.map((l) => [l.id, l.color]));
  const pubs = allPubs
    .filter((p) => p.year && Array.isArray(p.lines) && p.lines.some((id) => id in lineIdx))
    .map((p) => ({ ...p, lines: p.lines.filter((id) => id in lineIdx).sort((a, b) => lineIdx[a] - lineIdx[b]) }));
  if (!pubs.length) return;

  const meanIdx = (p) => p.lines.reduce((s, id) => s + lineIdx[id], 0) / p.lines.length;
  const baseY = (id) => TOP + lineIdx[id] * GAP;
  // Two neighbouring lines: both bend to meet halfway (classic interchange).
  // Anything else (lines further apart, or 3+ lines): every line stays on its
  // own track and the station becomes a tall "transfer" pill spanning them.
  pubs.forEach((p) => {
    const idx = p.lines.map((id) => lineIdx[id]);
    p._pill = p.lines.length > 2 || (p.lines.length === 2 && idx[1] - idx[0] > 1);
  });
  const yOn = (p, id) => p._pill ? baseY(id)
    : p._y + (p.lines.length > 1 ? (lineIdx[id] - meanIdx(p)) * 2 * OFF : 0);

  // chronological, then top-to-bottom within a year
  pubs.sort((a, b) => a.year - b.year || meanIdx(a) - meanIdx(b) || (b.cited || 0) - (a.cited || 0));

  // x layout: march right, pushing stations so every bend can be 45°
  let cur = LEFT;
  let prevYear = null;
  const last = {};
  pubs.forEach((p) => {
    p._y = TOP + meanIdx(p) * GAP;
    if (prevYear !== null) cur += STEP + (p.year !== prevYear ? YEAR_PAD : 0);
    p.lines.forEach((id) => {
      const q = last[id];
      if (!q) return;
      const dy = Math.abs(yOn(p, id) - yOn(q, id));
      if (dy > 0.5) cur = Math.max(cur, q._x + dy + MARGIN * 2);
    });
    p._x = cur;
    prevYear = p.year;
    p.lines.forEach((id) => (last[id] = p));
  });

  const W = cur + LEFT;
  const H = TOP + GAP * (lines.length - 1) + 92;

  /* ---------- helpers ---------- */
  const el = (name, attrs = {}, parent) => {
    const n = document.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (parent) parent.appendChild(n);
    return n;
  };
  const seg = (a, b) => {
    const dx = b.x - a.x, dy = b.y - a.y, ady = Math.abs(dy);
    if (ady < 0.5 || dx <= ady) return ` L${b.x} ${b.y}`;
    const m = (a.x + b.x) / 2;
    return ` L${m - ady / 2} ${a.y} L${m + ady / 2} ${b.y} L${b.x} ${b.y}`;
  };

  const svg = el("svg", {
    viewBox: `0 0 ${W} ${H}`, width: W, height: H,
    role: "img", "aria-label": `Metro map of ${pubs.length} publications across ${lines.length} research lines`,
  });

  /* ---------- background: river + year grid ---------- */
  const bg = el("g", { "aria-hidden": "true" }, svg);
  const rx = W * 0.58;
  el("path", {
    class: "river", "stroke-width": 30,
    d: `M${rx - 40} -20 C ${rx + 60} ${H * 0.25}, ${rx - 90} ${H * 0.55}, ${rx + 10} ${H * 0.78} S ${rx + 40} ${H + 20}, ${rx + 70} ${H + 30}`,
  }, bg);

  const years = [...new Set(pubs.map((p) => p.year))];
  const span = (y) => {
    const xs = pubs.filter((p) => p.year === y).map((p) => p._x);
    return [Math.min(...xs), Math.max(...xs)];
  };
  years.forEach((y, i) => {
    const [a, b] = span(y);
    if (i > 0) {
      const prevEnd = span(years[i - 1])[1];
      const x = (prevEnd + a) / 2;
      el("line", { class: "yeargrid", x1: x, x2: x, y1: 18, y2: H - 46 }, bg);
    }
    const t = el("text", { class: "yearlabel", x: (a + b) / 2, y: H - 22, "text-anchor": "middle" }, bg);
    t.textContent = y;
  });

  /* ---------- tracks ---------- */
  const groups = {};
  lines.forEach((l, li) => {
    const stops = pubs.filter((p) => p.lines.includes(l.id));
    if (!stops.length) return;
    const g = el("g", { class: "line-group", "data-line": l.id }, svg);
    groups[l.id] = g;
    const by = baseY(l.id);
    const first = stops[0], lastStop = stops[stops.length - 1];
    const lead = (p) => Math.abs(yOn(p, l.id) - by) + 64;
    const start = { x: first._x - lead(first), y: by };
    const end = { x: lastStop._x + lead(lastStop), y: by };
    const pts = [start, ...stops.map((p) => ({ x: p._x, y: yOn(p, l.id) })), end];
    let d = `M${start.x} ${start.y}`;
    for (let i = 1; i < pts.length; i++) d += seg(pts[i - 1], pts[i]);
    const path = el("path", { class: "track", d, stroke: l.color }, g);
    path.style.setProperty("--delay", `${li * 0.18}s`);
    [start, end].forEach((t) => {
      const bar = el("line", { class: "term", x1: t.x, x2: t.x, y1: t.y - 13, y2: t.y + 13, stroke: l.color }, g);
      bar.style.setProperty("--delay", `${li * 0.18}s`);
    });
  });

  /* ---------- stations ---------- */
  const mid = TOP + (GAP * (lines.length - 1)) / 2;
  const stationLayer = el("g", { class: "stations" }, svg);
  const stations = [];
  pubs.forEach((p, i) => {
    const ix = p.lines.length > 1;
    const s = ix ? 1.45 : 1;
    const g = el("g", {
      class: `st${ix ? " ix" : ""}${p._pill ? " pill" : ""}`, tabindex: 0, role: "button",
      "aria-label": `${p.title} (${p.year})`, "data-lines": p.lines.join(" "),
      transform: `translate(${p._x} ${p._y})`,
    }, stationLayer);
    g.style.setProperty("--delay", `${0.1 + i * 0.015}s`);
    el("circle", { class: "hit", r: 20 }, g);
    if (p._pill) {
      const ys = p.lines.map((id) => baseY(id) - p._y);
      const y0 = Math.min(...ys) - 13, y1 = Math.max(...ys) + 13;
      el("rect", { class: "hit", x: -16, y: y0, width: 32, height: y1 - y0 }, g);
      el("rect", { class: "shape", x: -12, y: y0, width: 24, height: y1 - y0, rx: 12 }, g);
    } else if (p.type === "article") el("circle", { class: "shape", r: 8.5 * s }, g);
    else if (p.type === "preprint") {
      const r = 10 * s;
      el("path", { class: "shape", d: `M0 ${-r} L${r * 0.95} ${r * 0.7} L${-r * 0.95} ${r * 0.7} Z` }, g);
    } else {
      const r = 7.5 * s;
      el("rect", { class: "shape", x: -r, y: -r, width: r * 2, height: r * 2 }, g);
    }
    if (p.short) {
      const above = p._pill ? true : p._y <= mid;
      const lab = el("text", {
        class: "label", x: p._x, y: p._pill ? Math.min(...p.lines.map(baseY)) - 24 : above ? p._y - 22 * s : p._y + 30 * s, "text-anchor": "middle",
      }, svg);
      lab.textContent = p.short + (p.first_author ? " ★" : "");
      lab.style.setProperty("--delay", `${0.1 + i * 0.015}s`);
    }
    g._pub = p;
    stations.push(g);
  });

  canvas.appendChild(svg);
  const hint = document.createElement("p");
  hint.className = "metro__hint";
  hint.textContent = "← scroll the map →";
  host.querySelector(".metro__scroll").after(hint);

  // draw-on animation
  if (!reduced && "IntersectionObserver" in window) {
    svg.querySelectorAll(".track").forEach((p) => p.style.setProperty("--len", Math.ceil(p.getTotalLength())));
    host.classList.add("is-drawing");
    svg.style.visibility = "hidden";
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        svg.style.visibility = "";
        svg.querySelectorAll(".track, .st, .label, .term").forEach((n) => (n.style.animationPlayState = "running"));
        io.disconnect();
        setTimeout(() => host.classList.remove("is-drawing"), 2600);
      }
    }, { threshold: 0.25 });
    io.observe(host);
  }

  /* ---------- tooltip ---------- */
  const tip = document.createElement("div");
  tip.className = "metro__tip";
  tip.hidden = true;
  tip.setAttribute("role", "dialog");
  host.appendChild(tip);
  host.querySelector(".metro__scroll").addEventListener("scroll", () => close(), { passive: true });
  let openSt = null;

  const linkFor = (p) =>
    p.doi ? `https://doi.org/${p.doi}` : p.url ? p.url : `https://scholar.google.com/scholar?q=${encodeURIComponent(p.title)}`;
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function open(st) {
    const p = st._pub;
    if (openSt) openSt.classList.remove("is-open");
    openSt = st;
    st.classList.add("is-open");
    tip.innerHTML =
      `<div class="metro__tip-lines">${p.lines.map((id) => `<i style="background:${color[id]}"></i>`).join("")}</div>` +
      `<h4>${esc(p.title)}${p.first_author ? ' <span class="pub__first">★</span>' : ""}</h4>` +
      `<p>${esc(p.venue)} · ${p.year} · ${esc(p.type)}${p.cited ? ` · cited ${p.cited}` : ""}</p>` +
      `<a href="${esc(linkFor(p))}" target="_blank" rel="noopener">Open paper ↗</a>` +
      (p.tool ? ` &nbsp; <a href="${esc(p.tool)}" target="_blank" rel="noopener">Web tool ↗</a>` : "");
    tip.hidden = false;
    const r = st.getBoundingClientRect();
    const c = host.getBoundingClientRect();
    const x = r.left - c.left + r.width / 2;
    const y = r.top - c.top;
    const half = Math.min(tip.offsetWidth / 2, c.width / 2);
    tip.style.left = `${Math.max(half, Math.min(c.width - half, x))}px`;
    const below = r.top < tip.offsetHeight + 110;   // keep clear of the sticky header
    tip.classList.toggle("below", below);
    tip.style.top = `${below ? y + r.height : y}px`;
  }
  function close() {
    if (openSt) openSt.classList.remove("is-open");
    openSt = null;
    tip.hidden = true;
  }

  const canHover = window.matchMedia("(hover: hover)").matches;
  let hoverTimer;
  stations.forEach((st) => {
    st.addEventListener("click", (e) => { e.stopPropagation(); clearTimeout(hoverTimer); open(st); });
    st.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(st); tip.querySelector("a")?.focus(); }
    });
    st.addEventListener("focus", () => open(st));
    if (canHover) {
      st.addEventListener("mouseenter", () => { clearTimeout(hoverTimer); open(st); });
      st.addEventListener("mouseleave", () => { hoverTimer = setTimeout(() => { if (!tip.matches(":hover")) close(); }, 220); });
    }
  });
  if (canHover) tip.addEventListener("mouseleave", () => { hoverTimer = setTimeout(close, 220); });
  tip.addEventListener("click", (e) => e.stopPropagation());
  document.addEventListener("click", close);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });

  /* ---------- legend / filtering ---------- */
  let active = null;
  const counts = Object.fromEntries(lines.map((l) => [l.id, allPubs.filter((p) => (p.lines || []).includes(l.id)).length]));
  const buttons = lines.map((l) => {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("aria-pressed", "false");
    b.style.setProperty("--c", l.color);
    b.innerHTML = `<i></i>${esc(l.name)} <small>${counts[l.id]}</small>`;
    b.addEventListener("click", () => setActive(active === l.id ? null : l.id));
    legend.appendChild(b);
    return [l.id, b];
  });

  function setActive(id) {
    active = id;
    close();
    buttons.forEach(([lid, b]) => b.setAttribute("aria-pressed", String(lid === id)));
    host.classList.toggle("is-filtered", !!id);
    Object.entries(groups).forEach(([lid, g]) => g.classList.toggle("dim", !!id && lid !== id));
    stations.forEach((st) => st.classList.toggle("dim", !!id && !st._pub.lines.includes(id)));
    svg.querySelectorAll(".label").forEach((lab, i) => lab.classList.toggle("dim", !!id));
    document.dispatchEvent(new CustomEvent("metro:line", { detail: { line: id, name: id ? lines[lineIdx[id]].name : null } }));
  }
})();
