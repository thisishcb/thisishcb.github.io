#!/usr/bin/env python3
"""Look for new papers on PubMed and add them to _data/publications.yml.

Run it yourself whenever you like (standard library only, no installs):

  python3 scripts/pubmed_check.py            # asks about each new paper
  python3 scripts/pubmed_check.py --dry-run  # just list what's new, change nothing
  python3 scripts/pubmed_check.py --yes      # add everything, research lines left empty

For each new paper you can add it (and pick its research lines), skip it for
now, or say "never": that writes its PMID to scripts/pubmed_ignore.txt so it is
not suggested again (useful for papers by someone else with the same name).
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

# ---- settings ---------------------------------------------------------------
# Full-name author search. PubMed stores full first names for papers since
# ~2002, so this is far more precise than "Huang C".
SEARCH_TERM = '"Huang, Chenbin"[Author]'
MY_NAME = ("Huang", "C")          # (last name, initials) as shown on the site
ROOT = Path(__file__).resolve().parent.parent
PUBS = ROOT / "_data" / "publications.yml"
LINES = ROOT / "_data" / "lines.yml"
IGNORE = ROOT / "scripts" / "pubmed_ignore.txt"
EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/"
TOOL = "personal-site-pubmed-check"
SKIP_TYPES = {"Published Erratum", "Retraction of Publication", "Comment", "Editorial"}
SMALL = {"a", "an", "and", "as", "at", "by", "for", "in", "of", "on", "or", "the", "to", "with"}
# -----------------------------------------------------------------------------


def get(endpoint: str, **params) -> bytes:
    params.update(tool=TOOL)
    if os.environ.get("NCBI_API_KEY"):
        params["api_key"] = os.environ["NCBI_API_KEY"]
    url = EUTILS + endpoint + "?" + urllib.parse.urlencode(params)
    for attempt in range(4):
        try:
            with urllib.request.urlopen(url, timeout=30) as r:
                return r.read()
        except Exception as exc:  # network hiccup or rate limit
            if attempt == 3:
                raise
            print(f"retrying after {exc}", file=sys.stderr)
            time.sleep(2 * (attempt + 1))
    raise RuntimeError("unreachable")


def norm(title: str) -> str:
    return re.sub(r"[^a-z0-9]", "", title.lower())


def existing_keys(text: str) -> tuple[set, set, list]:
    """DOIs, PMIDs and normalised titles already in publications.yml."""
    dois = {m.lower() for m in re.findall(r'^\s+doi:\s*"?([^"\n]+)"?', text, re.M)}
    pmids = set(re.findall(r'^\s+pmid:\s*"?(\d+)"?', text, re.M))
    titles = [norm(json.loads(t) if t.startswith('"') else t)
              for t in re.findall(r'^- title:\s*(.+?)\s*$', text, re.M)]
    return dois, pmids, titles


def title_known(t: str, titles: list) -> bool:
    n = norm(t)
    return any(n == k or (len(n) > 40 and len(k) > 40 and (n in k or k in n)) for k in titles)


def smart_title(s: str) -> str:
    out = []
    for i, w in enumerate(s.split(" ")):
        if i and w.lower() in SMALL:
            out.append(w.lower())
        else:
            out.append("-".join(p[:1].upper() + p[1:] for p in w.split("-")))
    return " ".join(out)


def text_of(node) -> str:
    return "".join(node.itertext()).strip() if node is not None else ""


def parse(article) -> dict | None:
    med = article.find("MedlineCitation")
    art = med.find("Article")
    types = {text_of(t) for t in art.findall("PublicationTypeList/PublicationType")}
    if types & SKIP_TYPES:
        return None
    pmid = text_of(med.find("PMID"))
    title = re.sub(r"\s+", " ", text_of(art.find("ArticleTitle"))).rstrip(".")

    authors, mine = [], None
    for a in art.findall("AuthorList/Author"):
        last, ini = text_of(a.find("LastName")), text_of(a.find("Initials"))
        if not last:
            coll = text_of(a.find("CollectiveName"))
            if coll:
                authors.append(coll)
            continue
        if mine is None and last == MY_NAME[0] and ini.startswith(MY_NAME[1]):
            mine, ini = len(authors), MY_NAME[1]
        authors.append(f"{ini} {last}")
    if len(authors) > 8:
        if mine is not None and mine >= 6:
            shown = ", ".join(authors[:5]) + f", …, {authors[mine]}, …, {authors[-1]}"
        else:
            shown = ", ".join(authors[:6]) + ", et al."
    else:
        shown = ", ".join(authors)

    j = art.find("Journal")
    journal = smart_title(text_of(j.find("Title")) or text_of(j.find("ISOAbbreviation")))
    vol = text_of(j.find("JournalIssue/Volume"))
    issue = text_of(j.find("JournalIssue/Issue"))
    pages = text_of(art.find("Pagination/MedlinePgn"))
    year = (text_of(j.find("JournalIssue/PubDate/Year"))
            or text_of(j.find("JournalIssue/PubDate/MedlineDate"))[:4]
            or text_of(art.find("ArticleDate/Year")))
    venue = (journal + (f" {vol}" if vol else "") + (f" ({issue})" if issue else "")
             + (f", {pages.replace('-', '–')}" if pages else ""))

    doi = ""
    for aid in article.findall("PubmedData/ArticleIdList/ArticleId"):
        if aid.get("IdType") == "doi":
            doi = text_of(aid)
    for eid in art.findall("ELocationID"):
        if not doi and eid.get("EIdType") == "doi":
            doi = text_of(eid)

    if "Preprint" in types:
        kind = "preprint"
    elif types & {"Congress", "Meeting Abstract"}:
        kind = "abstract"
    else:
        kind = "article"

    return {
        "title": title, "authors": shown, "venue": venue,
        "year": int(year) if year.isdigit() else None,
        "doi": doi, "pmid": pmid, "type": kind, "first_author": mine == 0, "lines": [],
    }


def to_yaml(p: dict) -> str:
    q = lambda s: json.dumps(s, ensure_ascii=False)
    out = [f"- title: {q(p['title'])}", f"  authors: {q(p['authors'])}", f"  venue: {q(p['venue'])}"]
    if p["year"]:
        out.append(f"  year: {p['year']}")
    if p["doi"]:
        out.append(f"  doi: {q(p['doi'])}")
    out.append(f"  pmid: {q(p['pmid'])}")
    if p["lines"]:
        out.append(f"  lines: [{', '.join(p['lines'])}]")
    else:
        out.append("  lines: []          # TODO: pick research line(s)")
    out.append(f"  type: {p['type']}")
    if p["first_author"]:
        out.append("  first_author: true")
    return "\n".join(out) + "\n\n"


def insert(text: str, entry: str, year: int | None) -> str:
    """Put the entry before the first existing paper that is older (or undated),
    so the year groups on the site stay in order."""
    starts = [m.start() for m in re.finditer(r"^- title:", text, re.M)]
    for i, pos in enumerate(starts):
        end = starts[i + 1] if i + 1 < len(starts) else len(text)
        m = re.search(r"^\s+year:\s*(\d{4})", text[pos:end], re.M)
        y = int(m.group(1)) if m else None
        if (year is not None and (y is None or y <= year)) or (year is None and y is None):
            return text[:pos] + entry + text[pos:]
    return text.rstrip("\n") + "\n\n" + entry


def ask(prompt: str, valid: set, default: str) -> str:
    while True:
        a = input(prompt).strip().lower() or default
        if a in valid:
            return a
        print(f"  please answer one of: {', '.join(sorted(valid))}")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dry-run", action="store_true", help="list new papers, change nothing")
    ap.add_argument("--yes", action="store_true", help="add all new papers without asking")
    args = ap.parse_args()
    interactive = not args.yes and not args.dry_run and sys.stdin.isatty()
    if not args.yes and not args.dry_run and not interactive:
        print("Not running in a terminal: use --dry-run or --yes.", file=sys.stderr)
        return 2

    text = PUBS.read_text(encoding="utf-8")
    dois, pmids, titles = existing_keys(text)
    ignored = set()
    if IGNORE.exists():
        ignored = {l.split("#")[0].strip() for l in IGNORE.read_text().splitlines()} - {""}
    line_ids = re.findall(r"^- id:\s*(\S+)", LINES.read_text(encoding="utf-8"), re.M)

    found = json.loads(get("esearch.fcgi", db="pubmed", term=SEARCH_TERM, retmax=500, retmode="json"))
    ids = found["esearchresult"]["idlist"]
    print(f"PubMed: {len(ids)} record(s) for {SEARCH_TERM}")
    todo = [i for i in ids if i not in pmids and i not in ignored]
    if not todo:
        print("Nothing new.")
        return 0

    root = ET.fromstring(get("efetch.fcgi", db="pubmed", id=",".join(todo), retmode="xml"))
    new = []
    for article in root.findall("PubmedArticle"):
        p = parse(article)
        if not p:
            continue
        if (p["doi"] and p["doi"].lower() in dois) or title_known(p["title"], titles):
            print(f'  already listed (you can add  pmid: "{p["pmid"]}"  to it): {p["title"][:60]}')
            continue
        new.append(p)
    if not new:
        print("Nothing new.")
        return 0

    new.sort(key=lambda p: -(p["year"] or 0))
    print(f"{len(new)} new paper(s):")
    for p in new:
        print(f"  {p['year']}  PMID {p['pmid']}  {p['title'][:90]}")
    if args.dry_run:
        return 0

    add, never = [], []
    for p in new:
        if interactive:
            print("\n" + "-" * 72)
            print(p["title"])
            print(f"  {p['authors']}")
            print(f"  {p['venue']}, {p['year']} · {p['type']} · https://pubmed.ncbi.nlm.nih.gov/{p['pmid']}/")
            a = ask("Add to site? [y]es / [s]kip for now / [n]ever suggest again (default s): ", {"y", "s", "n"}, "s")
            if a == "n":
                never.append(p)
                continue
            if a == "s":
                continue
            raw = input(f"Research line(s), comma separated {line_ids} (blank = decide later): ")
            p["lines"] = [x.strip() for x in raw.split(",") if x.strip() in line_ids]
        add.append(p)

    for p in reversed(add):  # oldest first so newer ones land above them
        text = insert(text, to_yaml(p), p["year"])
    if add:
        PUBS.write_text(text, encoding="utf-8")
    if never:
        with IGNORE.open("a", encoding="utf-8") as f:
            for p in never:
                f.write(f"{p['pmid']}  # {p['title'][:70]}\n")

    print()
    if add:
        print(f"Added {len(add)} paper(s) to {PUBS.relative_to(ROOT)}.")
        if any(not p["lines"] for p in add):
            print("  Some have `lines: []`: search the file for 'TODO' and pick their lines.")
        print('  Optional per paper: featured: true, short: "Map label", cited: N')
    if never:
        print(f"Will ignore {len(never)} PMID(s) from now on ({IGNORE.relative_to(ROOT)}).")
    if not add and not never:
        print("No changes.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
