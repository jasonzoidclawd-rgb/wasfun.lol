"""Fetch Riot en-us patch notes and extract ARAM / ARAM: Mayhem / Mid-Patch (ARAM-related) sections.
usage: python3 -I riot.py OUTDIR RAWDIR"""
import sys, os, re, json, subprocess, time
from html.parser import HTMLParser
from html import unescape

OUT, RAW = sys.argv[1], sys.argv[2]
os.makedirs(os.path.join(OUT, "full"), exist_ok=True)
os.makedirs(RAW, exist_ok=True)
BASE = "https://www.leagueoflegends.com/en-us/news/game-updates/"

def urls():
    for n in range(5, 25):
        yield f"25.{n:02d}", BASE + f"patch-25-{n:02d}-notes/"
    for n in range(1, 25):
        slug = f"patch-26-{n}-notes" if n <= 3 else f"league-of-legends-patch-26-{n}-notes"
        yield f"26.{n:02d}", BASE + slug + "/"

BLOCK = {"h1", "h2", "h3", "h4", "h5", "h6", "p", "li", "blockquote", "td", "th"}

class P(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.lines, self.stack, self.buf, self.skip = [], [], [], 0
    def flush(self):
        t = re.sub(r"\s+", " ", "".join(self.buf)).strip()
        self.buf = []
        if t and self.stack:
            self.lines.append((self.stack[-1], t))
    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style"):
            self.skip += 1
        if tag in BLOCK:
            self.flush(); self.stack.append(tag)
        if tag == "br":
            self.buf.append(" ")
    def handle_endtag(self, tag):
        if tag in ("script", "style"):
            self.skip = max(0, self.skip - 1)
        if tag in BLOCK:
            self.flush()
            if tag in self.stack:
                while self.stack and self.stack.pop() != tag:
                    pass
    def handle_data(self, d):
        if not self.skip:
            self.buf.append(d)

def fmt(tag, t):
    if tag[0] == "h":
        return "#" * int(tag[1]) + " " + t
    if tag == "li":
        return "- " + t
    return t

def extract(lines):
    out, cur_h2, keep_h2, sub = [], None, False, None
    mid, heads, mkeep = False, [], None
    for tag, t in lines:
        if tag == "h2":
            cur_h2 = t
            keep_h2 = "aram" in t.lower()
            mid = "mid-patch" in t.lower() or "mid patch" in t.lower()
            sub = None
            heads = []
            mkeep = None
            if keep_h2:
                out.append(""); out.append(fmt(tag, t))
            elif mid:
                out.append(""); out.append(fmt(tag, t) + "   [filtered: ARAM/Mayhem lines + their headings only]")
            continue
        if keep_h2:
            out.append(fmt(tag, t)); continue
        lvl = int(tag[1]) if tag[0] == "h" else None
        # ARAM sub-headings inside other h2 sections (e.g. "Modes" -> "ARAM")
        if lvl:
            if sub is not None and lvl <= sub:
                sub = None
            if sub is None and "aram" in t.lower() and not mid:
                sub = lvl
                out.append(""); out.append(f"## [inside h2 '{cur_h2}']")
                out.append(fmt(tag, t)); continue
        if sub is not None:
            out.append(fmt(tag, t)); continue
        if mid:
            if lvl:
                if mkeep is not None and lvl <= mkeep:
                    mkeep = None
                if mkeep is None and re.search(r"aram|mayhem", t, re.I):
                    mkeep = lvl
                    for _, h in heads:
                        if _ < lvl: out.append(h)
                    heads = []
                    out.append(fmt(tag, t)); continue
                if mkeep is not None:
                    out.append(fmt(tag, t)); continue
                heads = [h for h in heads if h[0] < lvl] + [(lvl, fmt(tag, t))]
                continue
            if mkeep is not None:
                out.append(fmt(tag, t)); continue
            if re.search(r"aram|mayhem", t, re.I):
                for _, h in heads:
                    out.append(h)
                heads = []  # print each heading once
                out.append(fmt(tag, t))
    return out

summary = {}
for patch, url in urls():
    rawp = os.path.join(RAW, patch + ".html")
    code = None
    for i in range(4):
        r = subprocess.run(["curl", "-sS", "-L", "--compressed", "-A", "Mozilla/5.0", "-o", rawp, "-w", "%{http_code}", url],
                           capture_output=True, text=True)
        code = r.stdout.strip()
        if code in ("200", "404"):
            break
        time.sleep(3 * (i + 1))
    if code != "200":
        summary[patch] = {"url": url, "status": code}
        print(patch, code, url); continue
    html = open(rawp, encoding="utf-8", errors="replace").read()
    m = re.search(r'"datePublished":"([^"]+)"', html)
    date = m.group(1) if m else "unknown"
    p = P(); p.feed(html); p.flush()
    h2s = [t for tag, t in p.lines if tag == "h2"]
    with open(os.path.join(OUT, "full", patch + ".txt"), "w") as f:
        f.write(f"{url} published {date}\n")
        f.write("\n".join(fmt(tag, t) for tag, t in p.lines) + "\n")
    ex = extract(p.lines)
    with open(os.path.join(OUT, patch + ".txt"), "w") as f:
        f.write(f"{url} published {date}\n")
        f.write("\n".join(ex).strip() + "\n")
    has_mayhem = any("mayhem" in h.lower() for h in h2s)
    summary[patch] = {"url": url, "status": code, "date": date, "h2": h2s,
                      "mayhem_h2": has_mayhem, "extracted_lines": len([l for l in ex if l.strip()]),
                      "mayhem_word_anywhere": bool(re.search(r"mayhem", " ".join(t for _, t in p.lines), re.I))}
    print(patch, code, date[:10], "mayhem_h2" if has_mayhem else "-", len(ex))
json.dump(summary, open(os.path.join(OUT, "summary.json"), "w"), indent=1)
