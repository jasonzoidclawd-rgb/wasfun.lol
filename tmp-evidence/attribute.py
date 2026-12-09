"""Save raw HTML of ARAM / Mid-Patch h2 sections and attribute every change line to a name.
usage: python3 -I attribute.py RAWDIR OUTDIR   (OUTDIR = tmp-evidence/riot)"""
import sys, os, re, glob, json
from html.parser import HTMLParser

RAW, OUT = sys.argv[1], sys.argv[2]
os.makedirs(os.path.join(OUT, "html"), exist_ok=True)
os.makedirs(os.path.join(OUT, "attributed"), exist_ok=True)
CHANGE = re.compile(r"⇒|→|=>")
GENERIC = {"buffs", "nerfs", "adjustments", "champions", "champion", "items", "item", "augments", "augment",
           "systems", "system", "runes", "summoner spells", "changes", "champion changes", "mayhem champion changes",
           "misc changes", "bugfixes", "bug fixes", "quality of life changes", "set changes"}
HEADS = {"h3", "h4", "h5", "h6"}

def norm(t):
    return re.sub(r"\s+", " ", t.replace("\xa0", " ")).strip()

class Sec(HTMLParser):
    """Emits events: ('H', text) heading, ('N', text) name (strong outside li/heading/prose),
    ('L', text) list item, ('U',) ul start."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.ev = []
        self.open = []          # tag stack (only tags we care about)
        self.buf = {}           # per-open-tag text buffers
        self.strong_txt = None
        self.p_strong = []
        self.skip = 0
    def _add(self, d):
        for k in self.buf:
            self.buf[k].append(d)
    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style"):
            self.skip += 1; return
        if tag == "br":
            self._add(" "); return
        if tag == "img":
            a = dict(attrs)
            if a.get("alt"):
                self.ev.append(("I", norm(a["alt"])))
            return
        if tag in HEADS | {"li", "p", "strong", "blockquote", "ul", "h2"}:
            if tag == "ul":
                self.ev.append(("U",))
            self.open.append(tag)
            key = (tag, len(self.open))
            self.buf[key] = []
    def handle_endtag(self, tag):
        if tag in ("script", "style"):
            self.skip = max(0, self.skip - 1); return
        if tag not in self.open:
            return
        # pop to the matching tag
        while self.open:
            t = self.open.pop()
            key = (t, len(self.open) + 1)
            txt = norm("".join(self.buf.pop(key, [])))
            if t == tag:
                break
        ctx = set(self.open)
        if tag in HEADS and txt:
            self.ev.append(("H", txt, int(tag[1])))
        elif tag == "li" and txt:
            self.ev.append(("L", txt))
        elif tag == "strong" and txt:
            if not (ctx & (HEADS | {"li", "blockquote", "h2"})):
                if "p" in ctx:
                    self.p_strong.append(txt)
                else:
                    self.ev.append(("N", txt))
        elif tag == "p":
            if self.p_strong and txt and txt == norm(" ".join(self.p_strong)):
                self.ev.append(("N", txt))
            elif txt:
                self.ev.append(("P", txt))
            self.p_strong = []
        elif tag == "h2" and txt:
            self.ev.append(("H2", txt))
    def handle_data(self, d):
        if not self.skip:
            self._add(d)

def attribute(section_title, html):
    p = Sec(); p.feed(html); p.close()
    lines, heads, name, last = [], {}, None, None
    for e in p.ev:
        k = e[0]
        if k == "H":
            heads = {l: t for l, t in heads.items() if l < e[2]}
            heads[e[2]] = e[1]; name = None
        elif k in ("N", "I"):
            name = e[1]
        elif k == "P":
            # a prose paragraph ends a name only if it is followed by a heading; keep name otherwise
            pass
        elif k == "U":
            if last and last[0] == "H" and name is None:
                # heading directly above the list: it is the name unless it is a generic group title
                if last[1].lower().strip(" :") not in GENERIC:
                    name = heads.pop(last[2])
        elif k == "L":
            if CHANGE.search(e[1]):
                sub = " > ".join(heads[l] for l in sorted(heads)) if heads else "-"
                lines.append(f"{section_title} | {sub} | {name or '?'} | {e[1]}")
        if k not in ("U", "P"):   # prose between a heading and its list does not break the link
            last = e
    return lines

def sections(html):
    """yield (title, slice) for each h2 whose title has ARAM or Mid-Patch."""
    hs = [m for m in re.finditer(r"<h2\b[^>]*>(.*?)</h2>", html, re.S)]
    for i, m in enumerate(hs):
        title = norm(re.sub(r"<[^>]+>", "", m.group(1)))
        if re.search(r"aram", title, re.I) or re.search(r"mid-?\s*patch", title, re.I):
            end = hs[i + 1].start() if i + 1 < len(hs) else len(html)
            yield title, html[m.start():end]

report = {}
for rawp in sorted(glob.glob(os.path.join(RAW, "*.html"))):
    patch = os.path.basename(rawp)[:-5]
    html = open(rawp, encoding="utf-8", errors="replace").read()
    url = re.search(r'<link rel="canonical" href="([^"]+)"', html)
    out, n, unk = [], 0, 0
    for title, sl in sections(html):
        n += 1
        with open(os.path.join(OUT, "html", f"{patch}.{n}.html"), "w") as f:
            f.write(sl)
        ls = attribute(title, sl)
        unk += sum(1 for l in ls if l.split(" | ")[2] == "?")
        out += ls
    with open(os.path.join(OUT, "attributed", patch + ".txt"), "w") as f:
        f.write(f"# {url.group(1) if url else patch}  format: section | sub-heading path | name | change line\n")
        f.write("\n".join(out) + ("\n" if out else ""))
    report[patch] = {"sections": n, "change_lines": len(out), "unattributed": unk}
    print(patch, report[patch])
json.dump(report, open(os.path.join(OUT, "attributed", "summary.json"), "w"), indent=1)
