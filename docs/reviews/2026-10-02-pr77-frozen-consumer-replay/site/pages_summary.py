#!/usr/bin/env python3
"""Summarize the champion pages suite.sh / pages.sh fetched (anonymous visitor) and drop the raw HTML.

For each <out>/<crawl>-page-<slug>.html: size and sha256 of the page as served, then what its rendered markup
shows. Counts are taken from the markup with every <script> element removed: the RSC payload in those scripts
carries the whole message catalog (every label in the locale, shown or not), so counting there would report
captions and labels the page does not show. In the markup: the WR-scope cells (data-wr-scope, by scope), the
augment-number markers (data-augment-stat), augment grade-letter chips and champion grade-letter chips (the kill-
switch crawl's own rule: data-grade="S|A|B|C|D", champion when data-grade-kind="champion"), the "across all
champions" caption, "Seen", a "PR" / "Pick Rate" label, and "Grades are unavailable". Writes <out>/pages-summary.json.

    python3 pages_summary.py <out dir>
"""

import hashlib
import json
import re
import sys
from collections import Counter
from pathlib import Path

CHIP = re.compile(r'data-grade="([SABCD])')
CHAMPION_KIND = re.compile(r'^.{0,40}?data-grade-kind="champion', re.S)

out = Path(sys.argv[1])
summary = {}
for page in sorted(out.glob("*-page-*.html")):
    raw = page.read_bytes()
    html = raw.decode("utf-8", errors="replace")
    markup = re.sub(r"<script\b[^>]*>.*?</script>", " ", html, flags=re.S | re.I)
    chips = Counter("champion" if CHAMPION_KIND.match(markup[m.end():m.end() + 80]) else "augment"
                    for m in CHIP.finditer(markup))
    crawl, slug = page.stem.split("-page-")
    summary.setdefault(crawl, {})[slug] = {
        "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest(), "markupChars": len(markup),
        "wrScopeCells": dict(Counter(re.findall(r'data-wr-scope="(\w+)', markup))),
        "augmentStatMarkers": markup.count("data-augment-stat"),
        "augmentGradeChips": chips["augment"], "championGradeChips": chips["champion"],
        "acrossAllChampions": len(re.findall(r"across all champions", markup, re.I)),
        "seen": len(re.findall(r">\s*Seen\s*<", markup)),
        "pickRateLabel": len(re.findall(r">\s*PR\s*<|Pick Rate", markup)),
        "gradesUnavailable": "Grades are unavailable" in markup,
    }
    page.unlink()
(out / "pages-summary.json").write_text(json.dumps(summary, indent=1) + "\n")
print(json.dumps(summary, indent=1))
