import json, re, sys, os
SRC = sys.argv[1] if len(sys.argv) > 1 else "fetch"; OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "server", "data", "library")   # usage: python3 scripts/build-library.py <dir of fetched sources>: wiki_<Title>.json (the API extract) and alice.txt / carol.txt / artofwar.txt (Gutenberg)
MAX_WIKI_CH = 12  # top-level sections kept per article

def paras_to_verses(paras, heading_first=None):
    vs = []
    for i, p in enumerate(paras):
        v = {"verse": i + 1, "text": p}
        if i == 0 and heading_first: v["heading"] = heading_first
        vs.append(v)
    return vs

# ---- Wikipedia: book = article, chapter = top-level section, verses = paragraphs, headings = subsections
SKIP = {"See also", "References", "External links", "Further reading", "Notes", "Bibliography", "Sources", "Citations", "Footnotes", "Explanatory notes", "Works cited"}
def wiki_book(fname, bid):
    d = json.load(open(os.path.join(SRC, fname)))
    page = list(d["query"]["pages"].values())[0]
    title, text = page["title"], page["extract"]
    chapters = []; cur = {"title": "Overview", "verses": [], "sub": None}
    def flush():
        if cur["verses"]: chapters.append({"chapter": len(chapters) + 1, "title": cur["title"], "verses": cur["verses"]})
    for line in text.split("\n"):
        line = line.strip()
        if not line: continue
        m = re.match(r"^(=+)\s*(.*?)\s*=+$", line)
        if m:
            level, name = len(m.group(1)), m.group(2)
            if level == 2:
                flush(); cur = {"title": name, "verses": [], "sub": None, "skip": name in SKIP}
            else:
                cur["sub"] = name
            continue
        if cur.get("skip"): continue
        if len(line) < 40: continue
        v = {"verse": len(cur["verses"]) + 1, "text": line}
        if cur["sub"]: v["heading"] = cur["sub"]; cur["sub"] = None
        cur["verses"].append(v)
    flush()
    chapters = chapters[:MAX_WIKI_CH]
    for i, c in enumerate(chapters): c["chapter"] = i + 1
    return {"id": bid, "name": title, "source": f"Wikipedia, {title}, CC BY-SA 4.0", "chapters": chapters}

# ---- Gutenberg: paragraphs separated by blank lines
def gut_paras(lines):
    paras, buf = [], []
    for l in lines:
        if l.strip(): buf.append(l.strip())
        elif buf: paras.append(" ".join(buf)); buf = []
    if buf: paras.append(" ".join(buf))
    out = []
    for p in paras:
        p = re.sub(r"\s+", " ", p).replace("_", "").strip()
        if len(p) < 2 or re.fullmatch(r"[\*\s]+", p) or p.upper() == "THE END": continue
        out.append(p)
    return out

def gut_book(fname, bid, name, author, marker, title_from):
    raw = open(os.path.join(SRC, fname), encoding="utf-8").read()
    body = raw.split("*** START")[1].split("*** END")[0]
    lines = body.split("\n")
    starts = [i for i, l in enumerate(lines) if marker.match(l)]
    # Alice/Carol: a table of contents may repeat the markers; keep the last run of them
    seen = {}
    for i in starts: seen.setdefault(marker.match(lines[i]).group(1), []).append(i)
    starts = sorted(v[-1] for v in seen.values())
    chapters = []
    for k, s in enumerate(starts):
        e = starts[k + 1] if k + 1 < len(starts) else len(lines)
        title = title_from(lines, s)
        paras = gut_paras(lines[s + 1:e])
        if paras and paras[0].strip().upper() == title.upper(): paras = paras[1:]   # the title repeated on its own line
        chapters.append({"chapter": k + 1, "title": title, "verses": paras_to_verses(paras)})
    return {"id": bid, "name": name, "author": author, "source": f"Project Gutenberg, {name}", "chapters": chapters}

def title_next_line(lines, s):
    for l in lines[s + 1:s + 4]:
        if l.strip(): return l.strip().title() if l.strip().isupper() else l.strip()
    return lines[s].strip()
SMALL = {"of", "the", "a", "an", "and", "in", "by", "on", "at", "to", "for", "it"}
def tcase(t):
    w = t.lower().split()
    return " ".join(x if (i and x in SMALL) else x[0].upper() + x[1:] for i, x in enumerate(w))
def title_same_line(sep):
    return lambda lines, s: tcase(lines[s].split(sep, 1)[1].strip())

alice = gut_book("alice.txt", "alice", "Alice's Adventures in Wonderland", "Lewis Carroll", re.compile(r"^CHAPTER ([IVX]+)\.\s*$"), title_next_line)
carol = gut_book("carol.txt", "christmascarol", "A Christmas Carol", "Charles Dickens", re.compile(r"^STAVE ([IVX]+):"), title_same_line(":"))
artofwar = gut_book("artofwar.txt", "artofwar", "The Art of War", "Sun Tzu", re.compile(r"^Chapter ([IVX]+)\. [A-Z]"), title_same_line("."))
# Art of War: Giles' translation numbers each saying; drop the bracketed commentary that follows a saying only when very long
for c in artofwar["chapters"]:
    vs = [v for v in c["verses"] if not v["text"].startswith("[")]
    for v in vs: v["text"] = re.sub(r"^\d+\.\s+", "", v["text"])
    for i, v in enumerate(vs): v["verse"] = i + 1
    c["verses"] = vs

wiki = [wiki_book("wiki_King_James_Version.json", "wikikjv"), wiki_book("wiki_Gutenberg_Bible.json", "wikigutenbergbible"), wiki_book("wiki_Dead_Sea_Scrolls.json", "wikideadseascrolls"),
        wiki_book("wiki_Jerusalem.json", "wikijerusalem"), wiki_book("wiki_Olive_oil.json", "wikioliveoil"), wiki_book("wiki_Honey.json", "wikihoney")]

json.dump({"id": "wikipedia", "name": "Wikipedia", "icon": "globe", "divisions": [
    {"name": "Scripture and History", "icon": "scroll", "books": wiki[:4]},
    {"name": "Food and Nature", "icon": "wheat", "books": wiki[4:]}]}, open(os.path.join(OUT, "wikipedia.json"), "w"), ensure_ascii=False, indent=0)
json.dump({"id": "books", "name": "Books", "icon": "shelf", "divisions": [
    {"name": "Stories", "icon": "lamp", "books": [alice, carol]},
    {"name": "Classics", "icon": "sword", "books": [artofwar]}]}, open(os.path.join(OUT, "books.json"), "w"), ensure_ascii=False, indent=0)
for b in wiki + [alice, carol, artofwar]:
    print(b["id"], len(b["chapters"]), "chapters", sum(len(c["verses"]) for c in b["chapters"]), "paras;", [c["title"] for c in b["chapters"]][:6])
