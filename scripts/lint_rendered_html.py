#!/usr/bin/env python3
"""Rendered-HTML lint (site-wide gate, v3 spec "Never display").

The public directories also need a heading and an internal link in main without JavaScript.
A streamed React fallback can leave the real content in a hidden div.

Fails on text a person can see that claims more precision or certainty than
the data holds:

- "±" anywhere;
- "confidence" / "significant" (and their zh-CN, zh-TW, ja, ko equivalents);
- a two-decimal percentage ("56.98%");
- a decimal lift ("+1.3 pp", "−0.4 pp", "lift +2.5");
- a number followed by "games" (and locale equivalents): we never observe counts.
  The one exception is a provider's own reported sample size, shown on the
  champion sections that carry `data-provider-counts` (owner decisions
  2026-10-13 #25 and 2026-10-14: show every per-champion number the provider
  carries, games included). Those subtrees skip only this rule.

Scans the visible text of every prerendered page in the Next build output
(.next/server/app/**/*.html): scripts, styles and attributes are stripped, so
data payloads are the kill-switch crawl's job, not this lint's.

Quoted game text (Riot and wiki ability, item and augment descriptions such as
"(+ 85.25% AP)") is not a statistics claim: its containers carry
`data-game-text` and their subtrees are skipped. Nothing else is exempt.

It also fails on a raw game-text marker a visitor or a crawler would read:
Riot's value slot (`@ADAmp*100@`), keyword slot (`{{ Item_Keyword_OnHit }}`) or
icon slot (`%i:scaleAD%`). This rule reads game text too, and the `content`,
`alt`, `title` and `aria-label` attributes (meta descriptions, tooltips).

Usage:
    python3 scripts/lint_rendered_html.py [--root .next/server/app]
"""

from __future__ import annotations

import argparse
import re
import sys
from html.parser import HTMLParser
from pathlib import Path

COUNT_RULE = "count of games"

RULES: list[tuple[str, re.Pattern[str]]] = [
    ("plus-minus", re.compile(r"±")),
    ("confidence", re.compile(r"\bconfidence\b|置信|信賴度|信頼度|신뢰도", re.I)),
    ("significant", re.compile(r"\bsignifican(?:t|tly|ce)\b|显著|顯著|有意差|有意に|유의|significativamente", re.I)),
    ("two-decimal percentage", re.compile(r"(?<![\d.])\d+\.\d{2}\s*%")),
    ("decimal lift", re.compile(r"[+\-−]\s?\d+\.\d+\s*(?:pp\b|points?\b|個百分點|个百分点|ポイント|%p)", re.I)),
    (COUNT_RULE, re.compile(
        r"\d[\d,.]*\s*(?:games?\b|場對局|场对局|場比賽|场比赛|試合|게임"
        r"|Spiele[n]?\b|parties\b|partidas\b|игр[ыа]?\b|gier\b|gry\b|trận\b|maç\b)",
        re.I,
    )),
]

SLOT_RULE = "raw game-text slot"
SLOT_PATTERN = re.compile(
    r"@[A-Za-z][A-Za-z0-9_.:{}]*(?:\*-?[0-9.]+)?@|\{\{\s*[A-Za-z0-9_]+\s*\}\}|%i:[A-Za-z0-9_]+%"
)
READ_ATTRIBUTES = {"content", "alt", "title", "aria-label"}

VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}


def _pop_to(stack: list[str], tag: str) -> None:
    """Pop to the matching tag (tolerates sloppy nesting)."""
    while stack:
        if stack.pop() == tag:
            break


class _Visible(HTMLParser):
    """Collects visible text, skipping scripts, styles and data-game-text subtrees.

    `parts` is all visible text; `count_parts` leaves out data-provider-counts
    subtrees, for the count-of-games rule only; `slot_parts` is everything a
    reader or crawler gets, game text and the read attributes included, for
    the raw-slot rule only.
    """

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self.count_parts: list[str] = []
        self.slot_parts: list[str] = []
        self.hidden_stack: list[str] = []  # open tags inside a script, style or template
        self.skip_stack: list[str] = []  # open tags inside a skipped subtree
        self.counts_stack: list[str] = []  # open tags inside a data-provider-counts subtree

    def handle_starttag(self, tag, attrs):
        self.slot_parts.extend(v for k, v in attrs if k in READ_ATTRIBUTES and v)
        if tag in VOID:
            return
        if self.hidden_stack or tag in ("script", "style", "template"):
            self.hidden_stack.append(tag)
        if self.skip_stack or tag in ("script", "style", "template") or any(k == "data-game-text" for k, _ in attrs):
            self.skip_stack.append(tag)
        if self.counts_stack or any(k == "data-provider-counts" for k, _ in attrs):
            self.counts_stack.append(tag)

    def handle_endtag(self, tag):
        if tag in VOID:
            return
        if self.hidden_stack:
            _pop_to(self.hidden_stack, tag)
        if self.skip_stack:
            _pop_to(self.skip_stack, tag)
        if self.counts_stack:
            _pop_to(self.counts_stack, tag)

    def handle_data(self, data):
        if not self.hidden_stack:
            self.slot_parts.append(data)
        if not self.skip_stack:
            self.parts.append(data)
            if not self.counts_stack:
                self.count_parts.append(data)


def _join(parts: list[str]) -> str:
    return re.sub(r"\s+", " ", " ".join(parts))


def visible_text(page: str) -> str:
    parser = _Visible()
    parser.feed(page)
    return _join(parser.parts)


DIRECTORIES = {"augments", "champions", "items", "patch-notes", "tier-list", "overlay"}


class _InitialContent(HTMLParser):
    """Read initial HTML independently of the broader statistics checks."""

    def __init__(self) -> None:
        super().__init__()
        self.stack: list[str] = []
        self.hidden: list[str] = []
        self.heading = False
        self.link = False

    def handle_starttag(self, tag, attrs):
        if tag in VOID:
            return
        self.stack.append(tag)
        if self.hidden or tag in ("script", "style", "template") or "hidden" in dict(attrs):
            self.hidden.append(tag)
        elif tag == "a" and "main" in self.stack:
            href = dict(attrs).get("href") or ""
            if (href.startswith("/") and not href.startswith("//")) or href.startswith("https://wasfun.lol/"):
                self.link = True

    def handle_endtag(self, tag):
        if tag not in VOID:
            _pop_to(self.stack, tag)
            _pop_to(self.hidden, tag)

    def handle_data(self, data):
        if not self.hidden and "main" in self.stack and "h1" in self.stack and data.strip():
            self.heading = True


def lint(root: Path) -> list[tuple[str, str, str]]:
    problems = []
    for path in sorted(root.rglob("*.html")):
        parser = _Visible()
        html = path.read_text(encoding="utf-8", errors="replace")
        parser.feed(html)
        relative = path.relative_to(root)
        if len(relative.parts) == 2 and path.stem in DIRECTORIES:
            initial = _InitialContent()
            initial.feed(html)
            if not initial.heading:
                problems.append((str(relative), "initial HTML", "missing visible h1 inside main"))
            elif not initial.link:
                problems.append((str(relative), "initial HTML", "missing internal link inside main"))
        texts = {True: _join(parser.count_parts), False: _join(parser.parts)}
        for name, pattern in RULES:
            text = texts[name == COUNT_RULE]
            for m in pattern.finditer(text):
                context = text[max(0, m.start() - 50) : m.end() + 30].strip()
                problems.append((str(path.relative_to(root)), name, context))
        text = _join(parser.slot_parts)
        for m in SLOT_PATTERN.finditer(text):
            context = text[max(0, m.start() - 50) : m.end() + 30].strip()
            problems.append((str(path.relative_to(root)), SLOT_RULE, context))
    return problems


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", type=Path, default=Path(".next/server/app"))
    args = ap.parse_args()
    if not args.root.exists():
        print(f"no build output at {args.root}; run npm run build first")
        return 1
    problems = lint(args.root)
    pages = len(list(args.root.rglob("*.html")))
    for path, name, context in problems[:60]:
        print(f"  ✗ {name}: {path}: …{context}…")
    print(f"rendered-HTML lint: {len(problems)} problem(s) across {pages} page(s)")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
