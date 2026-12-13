#!/usr/bin/env python3
"""Build step for the interactive book in docs/.

    python3 tools/build_book.py                  # write ids into lecture pages + manifest
    python3 tools/build_book.py --manifest-only  # leave lecture pages untouched
    python3 tools/build_book.py --docs DIR       # work on another copy of docs/

For every docs/lectures/lecNN.html it
  * writes stable ids on sections (main > h2), definition boxes (.box.def/.quote/.law)
    and interactive figures (figure.interactive), using exactly the rules of decorate()
    in assets/common.js, so the ids and numbers match what the page shows at runtime;
  * makes sure assets/manifest.js is loaded just before assets/common.js;
and then writes docs/assets/manifest.js (window.BOOK = {...}), which common.js uses for
search, cross-lecture term links and previews, the cover's contents and the glossary.

Ids are inserted by small text edits into the original file (the authors' formatting is
kept); BeautifulSoup is used only to read and locate elements. Running it twice changes
nothing the second time.
"""
import argparse
import copy
import json
import re
import sys
import unicodedata
from pathlib import Path

from bs4 import BeautifulSoup, Comment, NavigableString, Tag

KIND_LABEL = {"def": "Definition", "quote": "Definition", "law": "Law"}
BOX_KINDS = ["def", "quote", "law", "result", "note", "try"]  # order used by boxKind() in common.js
COMMON_RE = re.compile(r'([ \t]*)<script\s+src="\.\./assets/common\.js"\s*>\s*</script>')
MANIFEST_TAG = '<script src="../assets/manifest.js"></script>'


# ---------------------------------------------------------------- helpers
def slug(s):
    """Port of slug() in common.js."""
    s = str(s).lower()
    s = unicodedata.normalize("NFKD", s)
    s = re.sub("[̀-ͯ]", "", s)
    s = re.sub(r"\$[^$]*\$", "", s)
    s = re.sub(r"[^a-z0-9]+", "-", s)
    s = re.sub(r"^-+|-+$", "", s)
    return s[:60] or "x"


def classes(tag):
    c = tag.get("class") or []
    return c.split() if isinstance(c, str) else list(c)


def box_kind(tag):
    cl = classes(tag)
    for k in BOX_KINDS:
        if k in cl:
            return k
    return "box"


def text_of(node):
    """Like DOM textContent (comments excluded)."""
    if isinstance(node, NavigableString):
        return "" if isinstance(node, Comment) else str(node)
    return "".join(text_of(c) for c in node.contents)


def squash(s):
    return re.sub(r"\s+", " ", s or "").strip()


def clip(s, n):
    """Cut to about n characters at a word boundary, never inside $...$."""
    s = squash(s)
    if len(s) <= n:
        return s
    cut = s[:n]
    sp = cut.rfind(" ")
    if sp > n * 0.6:
        cut = cut[:sp]
    if len(re.findall(r"(?<!\\)\$", cut)) % 2:  # unbalanced math: drop the open formula
        cut = cut[: cut.rfind("$")]
    return cut.rstrip(" ,;:-(") + "…"


def first_sentence(s):
    s = squash(s)
    parts = re.split(r"(?<=[.!?])\s+(?=[A-Z(“\"])", s, maxsplit=1)
    out = parts[0].rstrip(".")
    return clip(out, 110)


def line_offsets(text):
    offs, pos = [0], 0
    while True:
        i = text.find("\n", pos)
        if i < 0:
            return offs
        offs.append(i + 1)
        pos = i + 1


def strip_children(tag, selector_classes):
    """Copy of tag's title without .bnum/.anchor/.secnum children."""
    c = copy.copy(tag)
    for x in c.find_all(True):
        if set(classes(x)) & selector_classes:
            x.decompose()
    return squash(text_of(c))


# ---------------------------------------------------------------- one lecture
def process_lecture(path, n, warn, write_pages):
    raw = path.read_bytes().decode("utf-8")
    soup = BeautifulSoup(raw, "html.parser")
    body = soup.body
    if body is not None and body.get("data-lecture") not in (None, str(n)):
        warn(f"lec{n:02d}: body data-lecture={body.get('data-lecture')!r}, expected {n}")
    main = soup.find("main")
    if main is None:
        warn(f"lec{n:02d}: no <main>, skipped")
        return raw, None

    # ---- ids exactly as decorate() would make them
    all_ids = [t["id"] for t in soup.find_all(attrs={"id": True})]
    seen, dups = set(), set()
    for i in all_ids:
        (dups if i in seen else seen).add(i)
    for i in sorted(dups):
        warn(f"lec{n:02d}: duplicate id {i!r}")
    used = set(all_ids)

    def uniq(base):
        i, k = base, 2
        while i in used:
            i = f"{base}-{k}"
            k += 1
        used.add(i)
        return i

    inserts = []  # (tag, id)
    sections = main.find_all("h2", recursive=False)
    for h in main.find_all("h2"):
        if h.parent is not main and h.parent.name == "p":
            warn(f"lec{n:02d}: <h2> inside an unclosed <p> near line {h.sourceline}; browsers would treat it as a section")
    for h in sections:
        if not h.get("id"):
            inserts.append((h, uniq("sec-" + slug(text_of(h)))))

    boxes = [b for b in main.find_all(class_="box") if box_kind(b) in KIND_LABEL]
    for d, b in enumerate(boxes, 1):
        if not b.get("id"):
            t = b.find(class_="box-title", recursive=False)
            base = b.get("data-term") or (text_of(t) if t else f"d{d}")
            inserts.append((b, uniq("def-" + slug(base))))

    figs = main.find_all("figure", class_="interactive")
    for f, fig in enumerate(figs, 1):
        if not fig.get("id"):
            inserts.append((fig, uniq(f"fig-{n}-{f}")))

    # ---- minimal text edits
    offs = line_offsets(raw)
    edits = []
    for tag, new_id in inserts:
        pos = offs[tag.sourceline - 1] + tag.sourcepos
        m = re.compile(r"<" + re.escape(tag.name) + r"\b", re.I).match(raw, pos)
        if not m:
            raise RuntimeError(f"{path}: cannot locate <{tag.name}> at line {tag.sourceline}")
        edits.append((m.end(), f' id="{new_id}"'))
    text = raw
    for pos, s in sorted(edits, reverse=True):
        text = text[:pos] + s + text[pos:]

    if "assets/manifest.js" not in text:
        m = COMMON_RE.search(text)
        if m:
            text = text[: m.start()] + m.group(1) + MANIFEST_TAG + "\n" + text[m.start():]
        else:
            warn(f"lec{n:02d}: no ../assets/common.js script tag found; manifest.js not added")
    elif not re.search(re.escape(MANIFEST_TAG) + r"\s*<script\s+src=\"\.\./assets/common\.js\"", text):
        warn(f"lec{n:02d}: manifest.js is not loaded immediately before common.js")

    if write_pages and text != raw:
        path.write_bytes(text.encode("utf-8"))

    # ---- read the (possibly edited) page for the manifest
    soup = BeautifulSoup(text, "html.parser") if text != raw else soup
    main = soup.find("main")
    h1 = main.find("h1")
    head = main.find("header", class_="lecture-head")
    lede = (head.find(class_="lede") if head else None) or main.find(class_="lede")
    lec = {
        "n": n,
        "title": squash(text_of(h1)) if h1 else "",
        "lede": squash(text_of(lede)) if lede else "",
        "sections": [],
        "figures": [],
    }
    for k, h in enumerate(main.find_all("h2", recursive=False), 1):
        paras, other = [], []
        for sib in h.next_siblings:
            if isinstance(sib, Tag):
                if sib.name == "h2":
                    break
                if sib.name == "p":
                    paras.append(text_of(sib))
                elif sib.name not in ("figure", "script", "style", "details"):
                    other.append(text_of(sib))
        if not paras:  # a section made only of boxes or lists
            paras = other
        lec["sections"].append({
            "id": h["id"], "num": f"{n}.{k}",
            "title": strip_children(h, {"secnum", "anchor"}),
            "text": clip(" ".join(paras), 300),
        })
    for k, fig in enumerate(main.find_all("figure", class_="interactive"), 1):
        cap = fig.find("figcaption")
        cap_text = squash(text_of(cap)) if cap else ""
        title = squash(fig.get("data-title") or "")
        if not title:
            warn(f"lec{n:02d}: figure #{fig['id']} has no data-title")
            title = first_sentence(cap_text) if cap_text else f"Figure {n}.{k}"
        lec["figures"].append({"id": fig["id"], "num": f"{n}.{k}", "title": title, "text": clip(cap_text, 250)})

    entries = []
    boxes = [b for b in main.find_all(class_="box") if box_kind(b) in KIND_LABEL]
    for d, b in enumerate(boxes, 1):
        kind = box_kind(b)
        label = b.get("data-kind") or KIND_LABEL[kind]
        term = (b.get("data-term") or "").strip()
        terms = [term] if term else []
        if b.get("data-aliases"):
            terms += [a.strip() for a in b["data-aliases"].split("|") if a.strip()]
        if not term:
            warn(f"lec{n:02d}: {kind} box #{b['id']} ({n}.{d}) has no data-term")
        t = b.find(class_="box-title", recursive=False)
        title = strip_children(t, {"bnum", "anchor"}) if t else ""
        if term and (not title or title.lower() in ("definition", "law", "principle", label.lower())):
            title = term[:1].upper() + term[1:]
        c = copy.copy(b)
        for x in c.find_all(class_="box-title", recursive=False):
            x.decompose()
        for x in c.find_all(["details", "script"]):
            x.decompose()
        for x in c.find_all(class_="mini"):
            x.decompose()
        for x in c.find_all(attrs={"id": True}):
            del x["id"]
        html = squash("".join(str(x) for x in c.contents if not isinstance(x, Comment)))
        entries.append({
            "kind": kind, "kindLabel": label, "id": b["id"], "lec": n, "num": f"{n}.{d}",
            "title": title or label, "terms": terms, "html": html,
            "text": clip(text_of(BeautifulSoup(html, "html.parser")), 400),
        })
    lec["_counts"] = (len(lec["sections"]), len(entries), len(lec["figures"]), len(inserts))
    return text, (lec, entries)


# ---------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--docs", default=None, help="docs directory (default: <repo>/docs)")
    ap.add_argument("--manifest-only", action="store_true", help="do not write ids or script tags into the lecture pages")
    args = ap.parse_args()
    docs = Path(args.docs) if args.docs else Path(__file__).resolve().parent.parent / "docs"

    warnings = []
    warn = warnings.append
    lectures, entries = [], []
    print(f"{'lecture':<9}{'sections':>9}{'boxes':>7}{'figures':>9}{'new ids':>9}")
    for n in range(1, 21):
        p = docs / "lectures" / f"lec{n:02d}.html"
        if not p.exists():
            warn(f"missing {p}")
            continue
        _, res = process_lecture(p, n, warn, not args.manifest_only)
        if not res:
            continue
        lec, ents = res
        s, b, f, new = lec.pop("_counts")
        print(f"lec{n:02d}    {s:>9}{b:>7}{f:>9}{new:>9}")
        lectures.append(lec)
        entries += ents
    tot = (sum(len(l["sections"]) for l in lectures), len(entries), sum(len(l["figures"]) for l in lectures))
    print(f"{'total':<9}{tot[0]:>9}{tot[1]:>7}{tot[2]:>9}")

    owners = {}
    for e in entries:
        if e["terms"]:
            owners.setdefault(e["terms"][0].lower(), set()).add(e["lec"])
    for t, ls in sorted(owners.items()):
        if len(ls) > 1:
            warn(f"term {t!r} is a data-term in lectures {', '.join(map(str, sorted(ls)))}")

    def dumps(x):
        return json.dumps(x, ensure_ascii=False, separators=(",", ":"))
    js = ("/* Generated by tools/build_book.py. Do not edit by hand. */\nwindow.BOOK = {\n\"lectures\": [\n"
          + ",\n".join(dumps(l) for l in lectures) + "\n],\n\"entries\": [\n"
          + ",\n".join(dumps(e) for e in entries) + "\n]\n};\n")
    out = docs / "assets" / "manifest.js"
    old = out.read_text(encoding="utf-8") if out.exists() else None
    if old != js:
        out.write_text(js, encoding="utf-8")
        print(f"wrote {out} ({len(js.encode('utf-8')) // 1024} KB)")
    else:
        print(f"{out} unchanged")
    if args.manifest_only:
        print("(--manifest-only: lecture pages not modified)")
    if warnings:
        print(f"\n{len(warnings)} warning(s):")
        for w in warnings:
            print("  - " + w)


if __name__ == "__main__":
    sys.exit(main())
