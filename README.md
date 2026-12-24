# chenbinhuang.github.io

Personal site of Chenbin Huang. Jekyll on GitHub Pages: push and GitHub
Pages rebuilds it.

## Style branches

The content is the same on every branch; only the look differs.

| Branch | Look |
|---|---|
| `mondrian-style` | Mondrian colour blocks + a Mini Metro research map |
| `organic-style` | Dark fluorescence field, glowing cell clusters, a UMAP-style research plot |

Content lives in `_data/`, `_posts/` and `scripts/`. Styling lives in
`assets/`, `_layouts/`, `_includes/`, the page files (`index.html`,
`research/`, `cv/`, `blog/`, `404.html`) and `_data/palette.yml`. To copy a content
change (say, a new paper) to the other branch, commit it on its own and
`git cherry-pick` it there.

In `organic-style`, research-line colours always come from `_data/palette.yml`
(by line order) and the `color:` in `_data/lines.yml` is ignored, so both
branches can share `lines.yml`.

## Where things live

| To change… | Edit |
|---|---|
| Name, tagline, profile links | `_config.yml` |
| Bio, role, citation numbers | `_data/profile.yml` |
| Publications (and the metro map) | `_data/publications.yml` |
| Research lines (colours, blurbs) | `_data/lines.yml` |
| Education / experience / skills | `_data/cv.yml` |
| Top navigation stations | `_data/nav.yml` |
| Styles | `assets/css/main.css` |

## Blogging

Add `_posts/YYYY-MM-DD-title.md`:

```markdown
---
title: "My post"
summary: "Teaser for the list."
line: blue        # red | blue | yellow | ink
tags: [notes]
math: true        # optional, enables KaTeX
---

Markdown here.
```

Images go in `assets/img/`.

## Adding a paper

Add an entry at the right place (newest first) in `_data/publications.yml`.
Give it `lines: [blue]` (or two neighbouring lines for an interchange) and a
`type` (`article`, `abstract`, `poster`, `preprint`). The metro map
redraws itself.

## Adding a research line

Append to `_data/lines.yml`:

```yaml
- id: spatial              # short id used in publications.yml
  name: Spatial omics      # shown in the legend and cards
  blurb: One or two sentences about the direction.
  # color: "#3E9B4F"       # optional (Mondrian style); otherwise the next colour in _data/palette.yml
```

Then tag papers with `lines: [spatial]`. Order in the file = top-to-bottom on
the map. Two neighbouring lines on one paper bend to meet (interchange);
lines further apart, or three or more, get a tall transfer station.

## Checking PubMed for new papers

Run this whenever you like (no installs needed):

```bash
python3 scripts/pubmed_check.py --dry-run   # list anything new, change nothing
python3 scripts/pubmed_check.py             # go through each one: add / skip / never
```

It searches PubMed for `"Huang, Chenbin"[Author]` and skips anything already in
`_data/publications.yml` (matched by PMID, DOI or title). For each new paper you
choose:

- **y**: add it, then type its research line(s), e.g. `blue, yellow`
- **s**: skip for now (it'll be suggested again next time)
- **n**: never suggest it again (its PMID goes in `scripts/pubmed_ignore.txt`)

PubMed doesn't index most conference abstracts, and Google Scholar can't be
queried automatically, so add those, and update citation numbers in
`_data/profile.yml`, by hand.

## Local preview (optional)

```bash
bundle install
bundle exec jekyll serve --livereload   # http://localhost:4000
```
