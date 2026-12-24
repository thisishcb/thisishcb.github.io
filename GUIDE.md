# Site guide

My own reference for how this site is built and how to update it. Not
published: it is in `exclude:` in `_config.yml`. Step-by-step numbers for
sizes, colours and soften settings are in `NOTEBOOK.md`.

The site is Jekyll on GitHub Pages: push to `main` on
`thisishcb/thisishcb.github.io` and GitHub Pages rebuilds it. I work on `main`
(the Seurat design) and publish with a plain `git push`. `seurat-style` is a
snapshot of that design from Dec 2026.

## Style branches

The content is the same on every branch; only the look differs.

| Branch | Look |
|---|---|
| `mondrian-style` | Mondrian colour blocks + a Mini Metro research map |
| `organic-style` | Dark fluorescence field, glowing cell clusters, a UMAP-style research plot |
| `seurat-style` | Pointillist painting (after Seurat) shaped like a UMAP; linen and serif pages |

Content lives in `_data/`, `_posts/` and `scripts/`. Styling lives in
`assets/`, `_layouts/`, `_includes/`, the page files (`index.html`,
`research/`, `cv/`, `blog/`, `404.html`) and `_data/palette.yml`. To copy a content
change (say, a new paper) to the other branch, commit it on its own and
`git cherry-pick` it there.

In `organic-style` and `seurat-style`, research-line colours always come from
`_data/palette.yml` (by line order) and the `color:` in `_data/lines.yml` is
ignored, so every branch can share `lines.yml`.

### How the Seurat painting works

`assets/js/painting.js` paints the home page, the thin painted strip on the
research page, the bands of dabs on inner pages and the CV trail, all from
`_data/lines.yml` and `_data/publications.yml`:

- each research line is an **island** of dabs in its palette colour (a family
  of nearby hues plus flecks of the complement), sized by how many papers it has;
- islands are placed by a small **force layout**: lines that share papers are
  pulled together and joined by a **bridge** of dabs, unrelated lines drift apart;
- a paper on **three or more** lines sits at a **junction** where streams from
  each of its islands meet;
- each paper is one large dark dab painted on top, a little larger with more citations.

Step-by-step notes on changing sizes, angles, colours, categories and papers
are in `NOTEBOOK.md`.

The painting is seeded, so it looks the same on every visit until the data
changes.

## Where things live

| To change… | Edit |
|---|---|
| Name, tagline, profile links | `_config.yml` |
| Bio, role, citation numbers | `_data/profile.yml` |
| Publications (and the painting) | `_data/publications.yml` |
| Research lines (colours, blurbs) | `_data/lines.yml` |
| Education / experience / skills | `_data/cv.yml` |
| Top navigation stations | `_data/nav.yml` |
| Styles | `assets/css/main.css` (pages), `assets/css/painting.css` (home, painting widgets) |
| The painting itself | `assets/js/painting.js` |

## Blogging

Add `_posts/YYYY-MM-DD-title.md`:

```markdown
---
title: "My post"
summary: "Teaser for the list."
line: blue        # red | blue | green | all: colour of the band under the title; leave out for a general post
tags: [notes]
math: true        # optional, enables KaTeX
---

Markdown here.
```

Images go in `assets/img/`.

## Adding a paper

Add an entry at the right place (newest first) in `_data/publications.yml`.
Give it `lines: [blue]` (any number of lines) and a `type` (`article`,
`abstract`, `poster`, `preprint`). The painting repaints itself: one line puts
the paper in that island, two put it on the bridge between them, three or more
at a junction.

## Adding a research line

Append to `_data/lines.yml`:

```yaml
- id: spatial              # short id used in publications.yml
  name: Spatial omics      # shown in the legend and cards
  blurb: One or two sentences about the direction.
  # colour: the next one in _data/palette.yml, by position in this list
```

Then tag papers with `lines: [spatial]`. The new line gets the next colour in
`_data/palette.yml` (8 colours, then they repeat; add more there if needed),
its own island, and bridges or junctions to any line it shares papers with.
Nothing else to edit.

## Error pages

`404.html` uses `_layouts/error.html`, which paints the error code in dots.
GitHub Pages shows it automatically for any address on the site that does not
exist (try `/anything-made-up` once the site is live). GitHub Pages only lets
a site customise 404; other errors come from GitHub itself. On a host that
allows other error pages, add one like this (e.g. `500.html`):

```yaml
---
layout: error
title: Server error
code: 500
permalink: /500.html
---
```

Default wording exists for 403, 404, 410, 500 and 503; set `heading:` and
`lede:` to change it.

## Checking PubMed for new papers

Run this whenever you like (no installs needed):

```bash
python3 scripts/pubmed_check.py --dry-run   # list anything new, change nothing
python3 scripts/pubmed_check.py             # go through each one: add / skip / never
```

It searches PubMed for `"Huang, Chenbin"[Author]` and skips anything already in
`_data/publications.yml` (matched by PMID, DOI or title). For each new paper you
choose:

- **y**: add it, then type its research line(s), e.g. `blue, green`
- **s**: skip for now (it'll be suggested again next time)
- **n**: never suggest it again (its PMID goes in `scripts/pubmed_ignore.txt`)

PubMed doesn't index most conference abstracts, and Google Scholar can't be
queried automatically, so add those, and update citation numbers in
`_data/profile.yml`, by hand.

## Local preview (optional)

A local test env that builds the site the way GitHub Pages does (Jekyll 3.10,
same plugins), kept in a conda env outside the repo:

```bash
scripts/setup_jekyll_env.sh   # once (needs conda/mamba, e.g. Miniforge); re-run after editing Gemfile
scripts/serve.sh              # http://localhost:4000, rebuilds and reloads the browser on save
```

Missing pages show the painted 404, like the live site. The built site goes to a
temp folder rather than `_site/`, so OneDrive doesn't sync it. To remove the env:
`rm -rf ~/.conda/envs/jekyll`.
