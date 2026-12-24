# Site notebook

My own notes on changing this site (work on `main`; `git push` publishes). Not published:
it is in `exclude:` in `_config.yml`. How the site is put together (style
branches, where files live, blogging, PubMed check, local preview) is in
`GUIDE.md`.

Numbers below are the current values. Line numbers drift, so search for the
**name** (e.g. `MARK_MIN`) rather than going by line.

---

## 0. Before and after any change

```bash
scripts/serve.sh                            # preview at http://localhost:4000 (Ctrl-C to stop)
git add -A && git commit -m "what I changed"
git push                                    # GitHub Pages rebuilds in ~1 min
```

The preview is a test env that matches GitHub Pages (Jekyll 3.10). It lives
in the conda env `~/.conda/envs/jekyll`; make or repair it with
`scripts/setup_jekyll_env.sh` (also after editing `Gemfile`). While
`serve.sh` runs, every save rebuilds and the open browser tab reloads itself.
Edits to `_config.yml` are the exception: stop and start `serve.sh` again.

Hard-refresh the browser (Cmd-Shift-R) if a change doesn't show; the JS and
CSS are cache-busted on each build, but the browser can still hold the page.

To undo a commit: `git log --oneline`, then `git revert <hash>`.

---

## 1. Content

### Add a new study / paper

Edit `_data/publications.yml`. Put it in the right year block, **newest first**.

```yaml
- title: "Full title"
  authors: "A Author, C Huang, B Author"
  venue: "Journal 12 (3), 45–67"
  year: 2027
  cited: 0
  doi: "10.xxxx/yyyy"         # link target; or url: "https://..."; neither = Scholar search
  pmid: "12345678"            # lets the PubMed script recognise it
  tool: "https://..."         # optional: adds "Open the web tool"
  lines: [blue]               # research categories, see §1.2 (one or more ids)
  type: article               # article | abstract | poster | preprint
  first_author: true          # optional; not shown (your name is bold)
  featured: true              # optional: slightly bigger mark (8%)
```

What the painting does with it, automatically:

| `lines:` | Where the mark goes |
|---|---|
| one id | inside that island |
| two ids | on the bridge between the two islands |
| three or more | at a junction where streams from each island meet |

| `type:` | Mark looks like |
|---|---|
| `article` | solid, darkest shade of the theme colour |
| `abstract`, `poster` | solid, mid shade |
| `preprint` | mid shade with a pale streak down the middle |

Mark size comes from `cited:` (see §2.2).

Not in the published site: in-submission work. Leave it out until it's out.

**Faster way for journal papers:** `python3 scripts/pubmed_check.py --dry-run`
lists PubMed papers not on the site yet; without `--dry-run` it walks through
each one (y = add and type its lines, s = skip for now, n = never). Conference
abstracts usually aren't in PubMed, so add those by hand.

### Add a new research category (a "line")

Append to `_data/lines.yml`:

```yaml
- id: spatial                 # short id used in publications.yml
  name: Spatial omics         # shown on hover, on the research buttons
  blurb: >-
    One or two sentences about the direction.
```

Then give papers `lines: [spatial]` (or `[spatial, blue]` to bridge it to
an existing island). That's all: it gets its own island, colour, research
button and bridges, and its name joins the themes sentence on the home page.

- **Colour** = its position in `lines.yml`: 1st line gets the 1st colour in
  `_data/palette.yml`, 2nd the 2nd, and so on (8 colours, then they repeat).
  Now: `red` = vermilion, `blue` = ultramarine, `green` = viridian; the ids
  are just names chosen to match (there is no `color:` field on this branch).
  A 4th theme would be violet, then orange, teal, rose, ochre.
- **Careful:** reordering `lines.yml` recolours everything. Add new lines at
  the end.
- To change a category's colour, change the hex at its position in
  `palette.yml`. Note the first three colours also feed the page bands
  (`line: red | blue | green` = palette 1 / 2 / 3).
- A line with no papers yet still gets a small island (and a button showing
  0), so you can add a future direction before its first paper.
- Island size grows with its number of papers, within limits.
- To retire a line, remove it from `lines.yml` **and** from every paper's
  `lines:`; lines after it shift up one colour.

### Update citation numbers

Citation numbers are hidden on the site (`show_citations: false` in
`_config.yml`; set `true` to show them in the research list and paper popups).
`cited:` still sets how big each paper's mark is, so updating it now and then
is optional.

- Per paper: `cited:` in `_data/publications.yml` (changes mark size).
- Total: `scholar_stats.citations` in `_data/profile.yml` (not shown right now;
  the "N works, N citations" line was taken off the home label. To bring it
  back, add to `index.html` under the themes line:
  `<p class="label__size">{{ site.data.publications.size }} works, {{ site.data.profile.scholar_stats.citations }} citations</p>`).

Copy both from Google Scholar now and then; nothing syncs automatically.

### Blog post

New file `_posts/YYYY-MM-DD-short-title.md`:

```markdown
---
title: "Post title"
summary: "One-line teaser for the list."
line: blue        # colour of the band under the title: red | blue | green | all; leave out for a general post
tags: [notes]
math: true        # optional, turns on KaTeX ($x^2$)
---

Markdown here. Images go in assets/img/ and are linked as /assets/img/name.png
```

### CV

`_data/cv.yml`. Education entries are the stops on the painted trail; give the
one in progress `status: expected` and it gets the hollow mark and the fading
road. Experience entries take `line: red | blue | green` for the colour of
their brushmark.

**PDF download:** save the PDF as `assets/cv.pdf` and set
`cv_pdf: "/assets/cv.pdf"` under `links:` in `_config.yml` (restart the preview
server after editing `_config.yml`). That shows "Download the CV (PDF)" under
the heading and "Download the PDF" at the bottom of the CV page (not in the
footer). To update it, replace the file under the same name. Empty `""`
hides both. The PDF is public once pushed, so keep contact details out of it.
`cv_pdf_updated:` (next to `cv_pdf`) is the date shown as "updated ..." beside
the top link: change it by hand whenever you replace the PDF. Right now
`assets/cv.pdf` is a blank placeholder page.

### About page

`about/index.html`. It's empty on purpose: write in Markdown between
`{% capture about %}` and `{% endcapture %}` (blank lines between paragraphs,
`## ` for headings). While it's empty, the published page shows just the
heading and the contact list; the local preview shows a reminder.

**Contact list:** under the text, filled from `links:` in `_config.yml`
(email, LinkedIn, Scholar, GitHub, ORCID, lab); empty ones are left out. The
local preview shows a hint for empty email/LinkedIn. Edit `_includes/contact.html`
to change labels or order.

**Photo:** put the image in `assets/` and set `photo: "/assets/photo.jpg"` in
`_data/profile.yml` (portrait, shown at 4:5, cropped to fill; ~800×1000 px is
plenty). It sits to the right of the text, above it on phones. Until then the
local preview shows a dashed "Photo goes here" box; the published site shows
nothing.

### Bio, role, name, profile links

- Bio, role, lab: `_data/profile.yml`. The home label shows `role`,
  `institution` and `program` (one line each); the themes sentence under
  "Research themes" is built from the `name:`s in `_data/lines.yml`.
- Name, tagline and links under `links:` in `_config.yml`: Scholar, GitHub,
  LinkedIn (`linkedin:` full profile URL), Email (`email:` address only, no
  "mailto:"). Empty `""` hides a link. They show in the footer of every page
  and in the home label (Scholar, GitHub, LinkedIn, Email).
- The email address is written with its characters encoded so simple spam bots
  don't read it; it still works as a normal link. Use a work or site-only
  address rather than a personal one. No phone or address on the site.

---

## 2. Look: the paper marks (clickable dabs)

All in `assets/js/painting.js`.

### 2.1 Style

`PAPER_MARK = "disc"`: solid marks drawn on top of everything.
Set to `"brush"` for the older knot of small dark strokes. (Soften mode always
uses the solid marks.)

### 2.2 Size

```js
const MARK_MIN = 6.2, MARK_MAX = 9, MARK_GROW = 0.7;
// size = min(MARK_MAX, MARK_MIN + MARK_GROW * ln(1 + citations))
```

| Want | Change |
|---|---|
| New papers bigger | raise `MARK_MIN` |
| Highly cited papers smaller | lower `MARK_MAX` |
| Sizes more alike / more different | lower / raise `MARK_GROW` |
| Featured papers no bigger than others | `p.featured ? 1.08 : 1` → `1 : 1` |

Today: 0 cites = 6.2, 4 = 7.3, 30 = 8.6, 59 = 9 (cap).

### 2.3 Shape

Each mark is one big brush dab: a broad, squarish head where the brush lands,
a narrower tail, a slight curve, an uneven edge and bristle streaks.

| Setting | Now | Does |
|---|---|---|
| `MARK_LONG, MARK_SHORT` | `1.45, 0.7` | length vs width; closer together = rounder (`1.25, 0.8` was the egg-like version) |
| `MARK_TAPER` | `0.3` | how much narrower the tail is; `0` = no taper |
| `MARK_WOBBLE` | `0.05` | unevenness of the edge; `0` = perfectly smooth |
| `const P = 2.7` (in `dabPath`) | `2.7` | squareness of the head; `2` = round ends |
| `bristles(...)` loop `i < 7` | 7 | number of bristle streaks; delete the `bristles(...)` calls for flat colour |

Each mark's wobble and curve are seeded from its position, so they stay the
same on every visit. The small bullets in the lists use a CSS version of the
same shape: `border-radius: 62% 38% 34% 66% / 58% 46% 54% 42%` in
`assets/css/main.css` (`50%` = plain oval).

### 2.4 White halo

`MARK_HALO = 2.2`: width of the pale rim in px. `0` = none, `5` = the
original wide glow.

### 2.5 Angle

- Home + research: each mark follows the local brush direction automatically.
- CV trail only: search for `ang: -Math.PI / 4` (45°, leaning up-right).
  Angles are in radians: `Math.PI / 4` = 45° the other way, `0` = flat,
  `-Math.PI / 6` = 30°.
- To force one fixed angle everywhere, in `softPaper` change
  `q.ang ?? strokeAngle(q.x, q.y)` to e.g. `-Math.PI / 4`.

---

## 3. Look: the painting

### Dot (dab) size and density, `painting.js`

- Background dabs: in `groundDabs`, `rx: 1.55 + big * 1.0, ry: 1.0 + big * 0.6`
  (half-length / half-width in px). Spacing: `groundDabs(W, H, r, narrow ? 3.4 : 3.6)`.
  Smaller step = denser (and slower).
- Island dabs: `rx: 1.35 + r() * 0.95, ry: 0.9 + r() * 0.55`; how many:
  `0.85 * d.s * d.s`.

### Browser cost (checked Dec 2026)

Light: ~21 KB of script, 60 fps entrance, nothing runs once painted. The main
cost is memory for full-screen canvases, so `painting.js` makes them only when
needed and releases them after use (`free()`): the soft canvas only when
soften is on, the research filter veil only when a theme button is pressed,
the paint layers once they are merged. If you add a new full-size canvas,
do the same.

### Entrance animation

`ENTRANCE_MS` in `assets/js/painting.js` (ms; now 1500). The 404 numbers use 70% of it. People with
"reduce motion" on get the finished painting immediately.

To try speeds in the local preview (`scripts/serve.sh`) without editing:
add `?entrance=800` to the address (`http://localhost:4000/?entrance=800`), or
type `replayPainting(800)` in the browser console (`replayPainting()` replays
at the current speed). Both work only on localhost, not on the live site.

### Layout

- The painting is seeded, so it looks the same every visit until the data
  changes. For a different arrangement, change `rng(1884)` in `compose` to
  any other number.
- Islands that share papers pull together; others drift apart. That comes
  from the data, so adding bridging papers moves islands closer.
- Research strip spacing: `cap` (`strip ? 0.16`) and `ext` (`strip ? 2.0`)
  in `compose`.

### Soften dots (the glass switch, bottom right)

Soften mode is a clean, stylised watercolour (not realistic paint on paper):
smooth pastel background, islands as soft washes with gently uneven edges.
It's made by `watercolor(layer, dpr, { ...options })`. Defaults are in
`const WC = {...}`; each call can override them.

| Option | Default | Does |
|---|---|---|
| `cell`, `rad` | per call | how coarse / how blurred the wash is (bigger = smoother, broader) |
| `lo`, `hi` | per call | where the wash's edge falls; lower = fatter, more merged shapes. `lo: null` = no edge (the background) |
| `wobble` | `0.25` | how ragged the edges are; `0` = smooth |
| `rim` | `0.24` | darker pigment pooled just inside each edge; `0` = none |
| `bleed` | `0.3` | faint colour feathering past the edge; `0` = none |
| `blotch` | `0.02` | uneven pigment density across a wash |
| `grain` | `0` | specks of paper showing through (realistic; off) |
| `body` | `0.8` | wash opacity; lower = more transparent |
| `lift` | `0` | thins colour toward white paper |
| `fade` | `0` | uneven fade to nothing at the canvas edges (research strip, bands) |
| `colorRad` | off | blends colour wider than the shape, so a wash is one steady colour |

Where it's called (all in `assets/js/painting.js`):

- Islands, in `buildSoft()`: `{ cell: 3, rad: 2, lo: 0.06, hi: 0.18, rim: 0.1,
  bleed: 0.1, wobble: 0.14, ... }`. These override `WC` for cleaner edges.
- Home page only: `HOME_COLOR_BLEND = 7` makes each island one steady colour
  (higher = more even, `0` = off); the research strip keeps some variation.
- Background, in `buildSoft()`: smooth, no edge, no blotches
  (`lo: null, blotch: 0, grain: 0`); the research strip also gets `fade: 3.5`
  so it melts into the page instead of ending in a rectangle.
- Paper texture: `PAPER_TEXTURE = 0` in `buildSoft()` (off; `0.7` = realistic grain).
- Bands and CV trail keep the background dots and the coloured stroke on
  separate layers. Softened, the dots become a pale wash stroke
  (`SOFT_GROUND = 0.95` = its strength) and the colour a clean stroke.
  Blend settings: bands `[3, 3, 0.05, 0.2]` in `paintBand`, CV trail
  `[3, 2, 0.04, 0.16]` in `paintTrail` (cell, rad, lo, hi; lower the last two if
  a stroke breaks into pieces or stops short).
- Bands have 12px of empty room above and below so the softened colour can
  fade out (`.band` / `.band--footer` in `main.css`, `BH` in `paintBand`).
- Error page numbers: like the bands, the digits and the oval of dots behind
  them are separate layers. Softened, the oval is a pale wash and each digit a
  clean wash of one steady colour: `glyphGoo = [3, 2, 0.14, 0.3, 6]` in
  `paintGlyph` (cell, rad, lo, hi, colour blend; `0` as the last value lets the
  colour vary inside each digit).
- The old plain-blob version, `goo(...)`, is still in the file if wanted.
- Paper marks in soften mode are **salt blooms**: a pale, feathery spot where
  salt soaked up the colour, with a faint darker ring, fine crystal streaks and
  a few loose grains. Size follows citations; articles lift the most colour,
  abstracts/posters a little less, preprints keep some colour at the centre.
  - `SOFT_MARK = "salt"`; set it to `"stroke"` for white brushstrokes instead
    (warm white for articles, edged and streaked in the theme colour).
  - `SALT_SIZE = 1.7`: bloom radius compared with the mark's size.
  - In `saltMark()`: the layered `[[1.16, 0.1], ...]` list is how soft the edge
    is; `k = 13 + ...` is how many lobes; `grains = 1 + ...` the loose grains.
  - CV trail blooms are smaller (`rad: 6` in `paintTrail`) to fit the thin trail.
- To remove the switch: delete the two `{% include soften... %}` lines from
  `_layouts/default.html` and `_layouts/canvas.html`.

### Research page strip and side box, `assets/css/main.css`

- Strip height: `.framed__stage { height: clamp(150px, 17vw, 210px) }`
  (and the same in `.framed__side`, keep them equal). Phones: `170px`.
- Side box width: `.framed__row { grid-template-columns: minmax(0, 1fr) 320px }`.

### Home page wall label, `assets/css/painting.css`

`.label { font-size: clamp(14px, calc(3.5px + 1.55vh), 28px) }`: grows with
window height, between 14 and 28 px.

### Colours

`_data/palette.yml` (see §1.2). Background linen and text colours: `--canvas`,
`--ink`, `--muted` at the top of `assets/css/painting.css`.

### Favicon (the tab icon)

`assets/favicon.svg` is a little patch of the painting, made by a script:

```bash
python3 scripts/make_favicon.py assets/favicon.svg 7
```

Change the last number (the seed) for a different arrangement. Island
positions, sizes and dab counts are in the `islands = [...]` line of the
script; the dark brushstroke is the `stroke(33, 23, ...)` lines.

---

## 4. Branches

| Branch | Style |
|---|---|
| `main` | the live site (the Seurat design); work here |
| `mondrian-style` | colour blocks + metro map |
| `organic-style` | dark fluorescence (shelved) |
| `seurat-style` | snapshot of this design, Dec 2026 |

Content files (`_data/`, `_posts/`) are the same on every branch, so a paper
added here can be copied over with
`git checkout main -- _data/publications.yml` from another branch.
