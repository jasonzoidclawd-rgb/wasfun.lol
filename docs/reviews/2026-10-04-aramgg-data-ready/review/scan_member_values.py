"""Scans text files for member evidence written as prose, which the verifier's JSON-key pattern cannot see: every
decimal number that equals a member winRate or appearanceRate exactly as the member artifact serializes it, and every
'wins'/'games'/'WR'/'win rate' mention followed by a number that a member row holds. Durations (a number followed by
'ms') and the report's own aggregate counts (--report) are not evidence and are skipped. Member rates have one or two
decimals, so a hit is a candidate to judge in context, not proof of a leak. Prints each hit with its context and exits
1 if there is any.

    python scan_member_values.py MEMBER_JSON [--report REPORT_JSON] FILE...
"""
import json, re, sys
from pathlib import Path

args = sys.argv[2:]
aggregates = set()
if args[:1] == ["--report"]:
    aggregates = set(re.findall(r"(?<![\w.])([0-9]+)(?![\w.])", json.dumps(json.loads(Path(args[1]).read_text()))))
    args = args[2:]
raw = Path(sys.argv[1]).read_text()
rates = set(re.findall(r'"(?:winRate|appearanceRate)":\s*(-?[0-9]+\.[0-9]+)', raw))
counts = set(re.findall(r'"(?:wins|games)":\s*([0-9]+)', raw))
DECIMAL = re.compile(r"(?<![\w.])([0-9]+\.[0-9]+)(?![\w.])")
NAMED = re.compile(r"(?i)\b(wins?|games?|win ?rate|winRate|WR|appearance(?:Rate)?|seen)\b[^0-9\n]{0,24}?([0-9]+(?:\.[0-9]+)?)(?!\.?[0-9])(?!ms)")
hits = []
for name in args:
    text = Path(name).read_text(errors="replace")
    for m in DECIMAL.finditer(text):
        if m.group(1) in rates and len(m.group(1).split(".")[1]) >= 2:
            hits.append((name, "rate", m.group(1), text[max(0, m.start() - 80):m.end() + 40].replace("\n", " ")))
    for m in NAMED.finditer(text):
        v = m.group(2)
        if v in rates or (v in counts and int(v) >= 10 and v not in aggregates):
            hits.append((name, m.group(1), v, text[max(0, m.start() - 60):m.end() + 40].replace("\n", " ")))
for h in hits:
    print(*h, sep=" | ")
print(f"{len(hits)} hits in {len(args)} files ({len(rates)} rate strings, {len(counts)} count values known)")
sys.exit(1 if hits else 0)
