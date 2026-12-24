---
title: "Welcome aboard: how this blog works"
summary: "A first stop on the line, and a cheat sheet for writing posts in Markdown."
line: red            # red | blue | green | all: the colour of the painted band under the title; leave out for a general post
tags: [meta, markdown]
math: true           # turn on KaTeX for this post (leave out if not needed)
published: false
---

This site is built with Jekyll, so **every post is just a Markdown file** in
the `_posts/` folder. Push it to GitHub and the site rebuilds on its own.
Feel free to delete this post once you've written your own.

## Writing a post

Create a file named `YYYY-MM-DD-some-title.md` in `_posts/`, starting with a
small header:

```yaml
---
title: "What I learned integrating 540k cells"
summary: "One-line teaser shown in the blog list."
line: blue
tags: [single-cell, notes]
---
```

Everything below the second `---` is ordinary Markdown.

## Things that already work

- Code blocks with syntax highlighting:

```python
import scanpy as sc

adata = sc.read_h5ad("atlas.h5ad")
sc.pp.neighbors(adata, n_neighbors=15)
sc.tl.umap(adata)
```

- Math, when the post sets `math: true`. Inline $$\hat{h}(t) = h_0(t)\,e^{\beta x}$$
  works, and so do display equations:

$$
S(t) = \exp\!\left(-\int_0^t h(u)\,du\right)
$$

- Tables:

| Line | Theme |
|------|-------|
| Red | Immunotherapy |
| Blue | Single-cell atlases |
| Yellow | Tools & web servers |

> Block quotes get a dotted rule in the post's colour.

- Images: put them in `assets/img/` and write `![alt text](/assets/img/figure.png)`.

---

See you at the next stop.
