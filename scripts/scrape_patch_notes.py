#!/usr/bin/env python3
"""Fetch Riot patch-note prose metadata without deriving entity changes.

CommunityDragon snapshots and diffs are the sole structural authority for
champion, item, augment, addition/removal, and hotfix records.  Riot's article
remains useful for its title, publication date, canonical URL, attribution, and
optional top-level introduction.

One addition, kept apart from those records: the ARAM: Mayhem section lists, by
name, the Headliners, the new augments (with rarity) and the removed augments.
Those names and counts are stored as `modeNotes.mayhem`, labelled as Riot's own
statement. They are facts, not entity-change records, and none of Riot's
sentences is kept; the game files stay the authority for what changed.
"""

from __future__ import annotations

import argparse
import html as html_module
import json
import re
from html.parser import HTMLParser
from pathlib import Path
from typing import Callable
from urllib.request import Request, urlopen

from data_paths import INTERNAL_DATA_DIR
from safe_http import read_limited_response


BASE_URL = "https://www.leagueoflegends.com"
NEWS_PATH = "/en-us/news/game-updates/"
SCRAPE_N_PATCHES = 6
OUT_DIR = INTERNAL_DATA_DIR
HEADERS = {
    "User-Agent": "Mozilla/5.0 (wasfunlol-Patch-Metadata/1.0)",
    "Accept": "text/html,application/xhtml+xml",
    "Accept-Language": "en-US,en;q=0.9",
}
_TAG_RE = re.compile(r"<[^>]+>")
_WS_RE = re.compile(r"\s+")
_PATCH_URL_RE = re.compile(
    r'href="(/en-us/news/game-updates/league-of-legends-patch-[\w-]+-notes/?)"',
)
_PATCH_VER_RE = re.compile(r"patch-(\d+)-(\d+[a-z]?)-notes")
_TIME_RE = re.compile(r'<time[^>]+date(?:T|t)ime="([^"]+)"')
_TITLE_RE = re.compile(r'<h1[^>]*data-testid="title"[^>]*>(.*?)</h1>', re.DOTALL)
_AUTHORS_RE = re.compile(r'<div class="authors">\s*<span>(.*?)</span>', re.DOTALL)
_META_DATE_RE = re.compile(
    r'<meta[^>]+(?:name|property)="(?:article:published_time|date)"[^>]+content="([^"T]+)',
)
_INTRO_RE = re.compile(
    r'<blockquote[^>]*class="[^"]*context[^"]*"[^>]*>(.*?)</blockquote>',
    re.DOTALL,
)


def fetch(path_or_url: str) -> str:
    url = path_or_url if path_or_url.startswith("http") else BASE_URL + path_or_url
    request = Request(url, headers=HEADERS)
    with urlopen(request, timeout=30) as response:
        return read_limited_response(response).decode("utf-8", errors="replace")


def strip_tags(value: str) -> str:
    return _WS_RE.sub(" ", html_module.unescape(_TAG_RE.sub(" ", value))).strip()


def source_url(path_or_url: str) -> str:
    return path_or_url if path_or_url.startswith("http") else BASE_URL + path_or_url


def patch_version(path_or_url: str) -> str:
    match = _PATCH_VER_RE.search(path_or_url)
    if not match:
        raise ValueError(f"could not identify patch version from URL: {path_or_url}")
    return f"{match.group(1)}.{match.group(2)}"


_VOID_TAGS = frozenset({"br", "hr", "img", "input", "meta", "link", "wbr"})
_MAYHEM_HEADING_RE = re.compile(r'<h2\b[^>]*\bid="patch-aram:-mayhem"', re.IGNORECASE)
_NEXT_H2_RE = re.compile(r"<h2\b", re.IGNORECASE)
_RARITIES = {"silver": "silver", "gold": "gold", "prismatic": "prismatic"}


class _Node:
    def __init__(self, tag: str, attrs: dict[str, str | None]):
        self.tag = tag
        self.classes = set((attrs.get("class") or "").split())
        self.children: list[_Node | str] = []

    def text(self) -> str:
        parts = [c if isinstance(c, str) else c.text() for c in self.children]
        return _WS_RE.sub(" ", "".join(parts)).strip()

    def elements(self, tag: str | None = None) -> list["_Node"]:
        return [c for c in self.children if isinstance(c, _Node) and (tag is None or c.tag == tag)]


class _TreeBuilder(HTMLParser):
    """A forgiving tag tree: unclosed tags close with their parent, strays are ignored."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.root = _Node("root", {})
        self._stack = [self.root]

    def handle_starttag(self, tag, attrs):
        node = _Node(tag, dict(attrs))
        self._stack[-1].children.append(node)
        if tag not in _VOID_TAGS:
            self._stack.append(node)

    def handle_startendtag(self, tag, attrs):
        self._stack[-1].children.append(_Node(tag, dict(attrs)))

    def handle_endtag(self, tag):
        if tag in _VOID_TAGS:
            return
        for depth in range(len(self._stack) - 1, 0, -1):
            if self._stack[depth].tag == tag:
                del self._stack[depth:]
                return

    def handle_data(self, data):
        self._stack[-1].children.append(data)


def _mayhem_section_html(html: str) -> str | None:
    """Riot's ARAM: Mayhem section, from its h2 to the next h2 (the id is the same in every language)."""
    start = _MAYHEM_HEADING_RE.search(html)
    if not start:
        return None
    after = _NEXT_H2_RE.search(html, start.end())
    return html[start.start() : after.start() if after else len(html)]


def _lists_by_heading(section_html: str) -> dict[str, list[_Node]]:
    """The nodes that follow each h4 title, up to the next divider or title."""
    builder = _TreeBuilder()
    builder.feed(section_html)
    builder.close()
    blocks: dict[str, list[_Node]] = {}

    def walk(node: _Node) -> None:
        current: str | None = None
        for child in node.elements():
            if child.tag == "h4":
                current = child.text().lower()
                blocks.setdefault(current, [])
            elif child.tag == "hr":
                current = None
            elif current is not None:
                blocks[current].append(child)
            else:
                walk(child)

    walk(builder.root)
    return blocks


def extract_mayhem_notes(html: str) -> dict[str, object] | None:
    """Names and counts from the ARAM: Mayhem section; None when it lists none of them.

    Counts are counted from the names, never read from Riot's sentences.
    """
    section = _mayhem_section_html(html)
    if section is None:
        return None
    blocks = _lists_by_heading(section)
    headliners_block = blocks.get("headliners")
    new_block = blocks.get("new augments")
    removed_block = blocks.get("removed augments")
    if headliners_block is None and new_block is None and removed_block is None:
        return None

    headliners: list[str] = []
    for node in headliners_block or []:
        for item in node.elements("li"):
            names = item.elements("strong")
            if names and names[0].text():
                headliners.append(names[0].text())

    new_augments: list[dict[str, object]] = []
    rarity: str | None = None
    for node in new_block or []:
        if node.tag != "p":
            continue
        marks = [strong.text() for strong in node.elements("strong") if strong.text()]
        if not marks:
            continue
        if len(marks) > 1:
            rarity = _RARITIES.get(marks[0].lower())
        new_augments.append({"name": marks[-1], "rarity": rarity})

    removed = [
        item.text()
        for node in removed_block or []
        for item in node.elements("li")
        if item.text()
    ]

    by_rarity: dict[str, int] = {}
    for augment in new_augments:
        if augment["rarity"]:
            by_rarity[str(augment["rarity"])] = by_rarity.get(str(augment["rarity"]), 0) + 1
    return {
        "source": "riot-notes",
        "headliners": headliners,
        "newAugments": new_augments,
        "removedAugments": removed,
        "counts": {
            "headliners": len(headliners),
            "newAugments": len(new_augments),
            "removedAugments": len(removed),
            "newByRarity": by_rarity,
        },
    }


def extract_article_metadata(html: str, en_path: str) -> dict[str, object]:
    title = _TITLE_RE.search(html)
    published = _TIME_RE.search(html) or _META_DATE_RE.search(html)
    authors = _AUTHORS_RE.search(html)
    intro = _INTRO_RE.search(html)
    mayhem = extract_mayhem_notes(html)
    return {
        "version": patch_version(en_path),
        "articleTitle": strip_tags(title.group(1)) if title else "",
        "publishedAt": published.group(1).strip() if published else "",
        "sourceUrl": source_url(en_path),
        "authors": [
            author.strip()
            for author in re.split(",\\s*", strip_tags(authors.group(1)) if authors else "")
            if author.strip()
        ],
        "intro": strip_tags(intro.group(1)) if intro else "",
        **({"modeNotes": {"mayhem": mayhem}} if mayhem else {}),
    }


def discover_patch_paths(n: int = SCRAPE_N_PATCHES) -> list[str]:
    html = fetch(NEWS_PATH)
    paths: list[str] = []
    seen: set[str] = set()
    for match in _PATCH_URL_RE.finditer(html):
        path = match.group(1).rstrip("/")
        if path in seen:
            continue
        seen.add(path)
        paths.append(path)
        if len(paths) == n:
            break
    return paths


def build_metadata_document(
    paths: list[str],
    *,
    fetcher: Callable[[str], str] | None = None,
) -> dict[str, object]:
    """Create deterministic metadata only; this function never sees entity data."""
    fetcher = fetcher or fetch
    patches = [extract_article_metadata(fetcher(path), path) for path in paths]
    if not patches:
        raise RuntimeError("Riot patch metadata discovery returned no patch articles")
    return {
        "schema_version": 1,
        "source": "Riot Games prose metadata only",
        "patch": patches[0]["version"],
        "scraped_at": patches[0]["publishedAt"],
        "patches": patches,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out-dir", type=Path, default=OUT_DIR)
    parser.add_argument("--count", type=int, default=SCRAPE_N_PATCHES)
    args = parser.parse_args()
    document = build_metadata_document(discover_patch_paths(args.count))
    args.out_dir.mkdir(parents=True, exist_ok=True)
    output = args.out_dir / "patch-metadata.json"
    output.write_text(json.dumps(document, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Patch prose metadata: {len(document['patches'])} articles → {output.name}")


if __name__ == "__main__":
    main()
