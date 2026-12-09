#!/usr/bin/env python3
"""Fetch Riot patch-note prose metadata without deriving entity changes.

CommunityDragon snapshots and diffs are the sole structural authority for
champion, item, augment, addition/removal, and hotfix records.  Riot's article
remains useful for its title, publication date, canonical URL, attribution, and
optional top-level introduction.

Two additions, kept apart from those records. First, the ARAM: Mayhem section lists, by
name, the Headliners, the new augments (with rarity) and the removed augments.
Those names and counts are stored as `modeNotes.mayhem`, labelled as Riot's own
statement. They are facts, not entity-change records; the game files stay the
authority for what changed. The only Riot sentences kept are the first two of
that section (owner decision 2026-10-22), per language, to be quoted with a link.

Second, Riot's "Mid-Patch Updates" section: the changes Riot makes after a patch
is live and edits into the same article (no new article, no new date). Some of
them are server-side and never reach the game files, so CommunityDragon cannot
see them. Each dated entry keeps its names and Riot's "old ⇒ new" lines, per
language where the numbers match English, labelled as Riot's statement (owner
decision 2026-10-29); the designer notes are not kept. `digest` lets the hourly
watcher see an edit to the section.

Third, the champion lines of the ARAM: Mayhem section ("Yasuo / Total Attack Speed
Increase: 2.5% ⇒ 0%") as `mayhemChampionChanges`, Riot's numbers as written, so
scrape_mode_balance.py can check the wiki's per-champion modifiers against them.
"""

from __future__ import annotations

import argparse
import hashlib
import html as html_module
import json
import re
from html.parser import HTMLParser
from pathlib import Path
from typing import Callable
from urllib.request import Request, urlopen

from data_paths import INTERNAL_DATA_DIR
from locale_registry import PATCH_LOCALES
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
# Riot's zh-TW article prints the section title as a plain <h2> with no id, so that language is found by its title.
_MAYHEM_TITLE_HEADING_RE = re.compile(r"<h2\b[^>]*>\s*(?:隨機單中：大混戰)\s*</h2>", re.IGNORECASE)
_NEXT_H2_RE = re.compile(r"<h2\b", re.IGNORECASE)
_RARITIES = {"silver": "silver", "gold": "gold", "prismatic": "prismatic"}


class _Node:
    def __init__(self, tag: str, attrs: dict[str, str | None]):
        self.tag = tag
        self.classes = set((attrs.get("class") or "").split())
        self.id = attrs.get("id") or ""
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
    """Riot's ARAM: Mayhem section, from its h2 to the next h2 (the id is the same in every language but zh-TW)."""
    start = _MAYHEM_HEADING_RE.search(html) or _MAYHEM_TITLE_HEADING_RE.search(html)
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


_LEAD_SENTENCES = 2
# A quote, not an article: a first sentence longer than this is not a lead.
_MAX_LEAD_CHARS = 360
_SENTENCE_MARKS = ".!?…。！？"
_CJK_MARKS = "。！？"
_CLOSERS = "\"'”’»」』)]"


def split_sentences(text: str) -> list[str]:
    """Sentences of one paragraph. A Latin stop ends a sentence only before a space and a capital, so
    "e.g. a band", "3.5 gold" and "26.21" stay whole; 。！？ end one without a space."""
    sentences: list[str] = []
    start = 0
    i = 0
    n = len(text)
    while i < n:
        if text[i] not in _SENTENCE_MARKS:
            i += 1
            continue
        j = i + 1
        while j < n and text[j] in _SENTENCE_MARKS:
            j += 1
        while j < n and text[j] in _CLOSERS:
            j += 1
        cjk = text[i] in _CJK_MARKS
        if j >= n or cjk:
            ends = True
        elif text[j].isspace():
            k = j
            while k < n and text[k].isspace():
                k += 1
            ends = k >= n or not text[k].islower()
        else:
            ends = False
        if ends:
            sentences.append(text[start:j].strip())
            start = i = j
        else:
            i = j
    tail = text[start:].strip()
    if tail:
        sentences.append(tail)
    return [sentence for sentence in sentences if sentence]


def _paragraphs(node: _Node) -> list[str]:
    """The text paragraphs under a node: block elements and a run of two or more <br> start a new one."""
    paragraphs: list[list[str]] = [[]]
    state = {"breaks": 0}

    def boundary() -> None:
        if paragraphs[-1]:
            paragraphs.append([])
        state["breaks"] = 0

    def walk(current: _Node) -> None:
        for child in current.children:
            if isinstance(child, str):
                if not child.strip():
                    paragraphs[-1].append(" ") if paragraphs[-1] else None
                    continue
                if state["breaks"] >= 2:
                    boundary()
                elif state["breaks"] == 1:
                    paragraphs[-1].append(" ")
                state["breaks"] = 0
                paragraphs[-1].append(child)
            elif child.tag == "br":
                state["breaks"] += 1
            elif child.tag in {"p", "div", "ul", "ol", "li", "blockquote"}:
                boundary()
                walk(child)
                boundary()
            else:
                walk(child)

    walk(node)
    return [_WS_RE.sub(" ", "".join(parts)).strip() for parts in paragraphs if "".join(parts).strip()]


def _first_blockquote(node: _Node) -> _Node | None:
    """The first blockquote in document order, unless a list heading comes before it."""
    for child in node.elements():
        if child.tag == "h4":
            return None
        if child.tag == "blockquote":
            return child
        found = _first_blockquote(child)
        if found is not None:
            return found
        if _has_h4(child):
            return None
    return None


def _has_h4(node: _Node) -> bool:
    return any(child.tag == "h4" or _has_h4(child) for child in node.elements())


def extract_mayhem_lead(html: str) -> str | None:
    """The first two sentences of Riot's ARAM: Mayhem section, in the article's own language.

    The opening blockquote's first paragraph only; None when the section has no such blockquote before
    its first list heading, or when its first sentence is too long to quote.
    """
    section = _mayhem_section_html(html)
    if section is None:
        return None
    builder = _TreeBuilder()
    builder.feed(section)
    builder.close()
    quote = _first_blockquote(builder.root)
    if quote is None:
        return None
    paragraphs = _paragraphs(quote)
    if not paragraphs:
        return None
    lead = ""
    for sentence in split_sentences(paragraphs[0])[:_LEAD_SENTENCES]:
        glue = "" if lead and lead[-1] in _CJK_MARKS else " "
        candidate = f"{lead}{glue}{sentence}" if lead else sentence
        if len(candidate) > _MAX_LEAD_CHARS:
            break
        lead = candidate
    # Riot's Turkish article carries U+FFFD where its quote marks broke: a garbled quote is worse than none.
    if "\ufffd" in lead:
        return None
    return lead or None



def _new_badged_name(node: _Node) -> str | None:
    """26.23 layout: the name in a `<p><span><strong>NEW</strong></span><strong>Name</strong></p>` paragraph."""
    children = node.elements()
    if not children or children[0].tag != "span" or children[0].text().upper() != "NEW":
        return None
    marks = [strong.text() for strong in node.elements("strong") if strong.text()]
    return marks[-1] if marks else None


def _headliner_names(blocks: list[_Node]) -> list[str]:
    """Headliners the section introduces. 26.21: a bare list, one bold name per item. 26.23: a NEW
    badge paragraph per name. A list that follows a name paragraph holds that entry's changed
    properties (True Damage, "Prismatic Anvil: capped ..."), never Headliners."""
    names: list[str] = []
    after_name = False
    for node in blocks:
        if node.tag == "p":
            badged = _new_badged_name(node)
            if badged:
                names.append(badged)
            after_name = bool(badged) or any(strong.text() for strong in node.elements("strong"))
        elif node.tag == "ul":
            if not after_name:
                for item in node.elements("li"):
                    marks = item.elements("strong")
                    if marks and marks[0].text():
                        names.append(marks[0].text())
            after_name = False
    return names


def _badge_new_augments(blocks: list[_Node]) -> list[dict[str, object]]:
    """26.22 layout: `<p><strong>Name</strong></p>` then a list whose first item opens with a NEW badge.

    Riot gives no rarity here. A REMOVED (or any other) badge marks a property, never an augment.
    """
    found: list[dict[str, object]] = []
    name: str | None = None
    for node in blocks:
        if node.tag == "p":
            badged = _new_badged_name(node)
            if badged:
                found.append({"name": badged, "rarity": None})
                name = None
                continue
            marks = [strong.text() for strong in node.elements("strong") if strong.text()]
            name = marks[-1] if marks else None
        elif node.tag == "ul" and name:
            items = node.elements("li")
            first = items[0].elements()[:1] if items else []
            if first and first[0].tag == "span" and first[0].text().upper() == "NEW":
                found.append({"name": name, "rarity": None})
            name = None
    return found


def extract_mayhem_notes(html: str) -> dict[str, object] | None:
    """Names and counts from the ARAM: Mayhem section; None when it lists none of them.

    Counts are counted from the names, never read from Riot's sentences. `lead` is the one quoted
    passage: the section's first two sentences, English here, other languages added by the builder.
    """
    section = _mayhem_section_html(html)
    if section is None:
        return None
    blocks = _lists_by_heading(section)
    headliners_block = blocks.get("headliners")
    new_block = blocks.get("new augments")
    removed_block = blocks.get("removed augments")
    badge_new: list[dict[str, object]] = []
    if new_block is None:
        badge_new = _badge_new_augments(blocks.get("augments") or [])
    headliners = _headliner_names(headliners_block or [])
    if new_block is None and removed_block is None and not badge_new and not headliners:
        return None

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

    new_augments.extend(badge_new)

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
    notes: dict[str, object] = {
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
    lead = extract_mayhem_lead(html)
    if lead:
        notes["lead"] = {"en": lead}
    return notes


_CHANGE_LINE_RE = re.compile(r"^(?P<label>[^:⇒]+):\s*(?P<old>.+?)\s*⇒\s*(?P<new>.+?)\s*$")


def extract_mayhem_champion_changes(html: str) -> list[dict[str, str]]:
    """Riot's own "old ⇒ new" lines for champions in the ARAM: Mayhem section, as written.

    Kept apart from modeNotes (names and counts): scrape_mode_balance.py checks the wiki's
    per-champion Mayhem modifiers against them every patch.
    """
    section = _mayhem_section_html(html)
    return _champion_change_lines(section) if section else []


def _champion_change_lines(section_html: str) -> list[dict[str, str]]:
    """Every "Label: old ⇒ new" line under a Champions title, with the champion name in the <p> above it.

    Riot separates champions with divider rules (26.6), so the run ends at the next title, not at a rule.
    """
    builder = _TreeBuilder()
    builder.feed(section_html)
    builder.close()
    lines: list[dict[str, str]] = []

    def walk(node: _Node) -> None:
        in_champions = False
        name: str | None = None
        for child in node.elements():
            if child.tag == "h4":
                in_champions = "champion" in child.text().lower()
                name = None
            elif not in_champions:
                walk(child)
            elif child.tag == "p":
                name = child.text() or name
            elif child.tag == "ul" and name:
                for item in child.elements("li"):
                    match = _CHANGE_LINE_RE.match(item.text())
                    if match:
                        lines.append({"name": name, **{k: match.group(k).strip() for k in ("label", "old", "new")}})

    walk(builder.root)
    return lines


_MIDPATCH_HEADING_RE = re.compile(r'<h2\b[^>]*\bid="patch-midpatch-updates"', re.IGNORECASE)
# The dated entry's id spells the English date in every language: "patch-october-22,-2026-updates".
_MIDPATCH_ENTRY_ID_RE = re.compile(r"^patch-([a-z]+)-(\d{1,2}),?-(\d{4})-updates$")
_MONTHS = {
    name: number
    for number, name in enumerate(
        ("january", "february", "march", "april", "may", "june", "july",
         "august", "september", "october", "november", "december"),
        start=1,
    )
}
MIDPATCH_ANCHOR = "patch-midpatch-updates"


def _midpatch_entry_date(entry_id: str) -> str | None:
    match = _MIDPATCH_ENTRY_ID_RE.match(entry_id)
    month = _MONTHS.get(match.group(1)) if match else None
    if not match or not month:
        return None
    return f"{match.group(3)}-{month:02d}-{int(match.group(2)):02d}"


def extract_midpatch_entries(html: str) -> list[dict[str, object]]:
    """Riot's Mid-Patch Updates, oldest first as Riot lists them: [{id, date, changes: [{name, lines}]}].

    One entry per dated h3; one change per h4 title with the list items that follow it.
    The blockquote under a title is the designers' reasoning, which is not kept.
    """
    start = _MIDPATCH_HEADING_RE.search(html)
    if not start:
        return []
    after = _NEXT_H2_RE.search(html, start.end())
    builder = _TreeBuilder()
    builder.feed(html[start.start() : after.start() if after else len(html)])
    builder.close()
    entries: list[dict[str, object]] = []

    def walk(node: _Node) -> None:
        for child in node.elements():
            if child.tag == "h3":
                date = _midpatch_entry_date(child.id)
                if date:
                    entries.append({"id": child.id.removeprefix("patch-").removesuffix("-updates"), "date": date, "changes": []})
            elif child.tag == "h4" and entries and child.text():
                entries[-1]["changes"].append({"name": child.text(), "lines": []})
            elif child.tag == "ul" and entries and entries[-1]["changes"]:
                lines = entries[-1]["changes"][-1]["lines"]
                lines.extend(item.text() for item in child.elements("li") if item.text())
            elif child.tag != "blockquote":
                walk(child)

    walk(builder.root)
    for entry in entries:
        entry["changes"] = [change for change in entry["changes"] if change["lines"]]
    return [entry for entry in entries if entry["changes"]]


_NUMBER_TOKEN_RE = re.compile(r"\d+(?:[.,]\d+)?")


def _numbers(text: str) -> list[str]:
    """The numbers of a line in order, decimal commas read as points ("1,1" and "1.1" agree)."""
    return [token.replace(",", ".") for token in _NUMBER_TOKEN_RE.findall(text)]


def midpatch_digest(entries: list[dict[str, object]]) -> str:
    """A short hash of the English entries: it changes when Riot adds or edits one."""
    canonical = json.dumps(
        [[entry["id"], [[change["name"], change["lines"]] for change in entry["changes"]]] for entry in entries],
        ensure_ascii=False,
        separators=(",", ":"),
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()[:16]


def extract_midpatch_updates(html: str) -> dict[str, object] | None:
    """The English section as stored: lines keyed by patch locale, so other languages can join."""
    entries = extract_midpatch_entries(html)
    if not entries:
        return None
    return {
        "source": "riot-notes",
        "anchor": MIDPATCH_ANCHOR,
        "digest": midpatch_digest(entries),
        "entries": [
            {
                "id": entry["id"],
                "date": entry["date"],
                "changes": [{"name": change["name"], "lines": {"en": change["lines"]}} for change in entry["changes"]],
            }
            for entry in entries
        ],
    }


def attach_midpatch_locale(updates: dict[str, object], locale: str, html: str) -> None:
    """Add one language's lines where they say the same thing as English.

    An entry pairs by its id (the English date in every language) and a change by its
    place in the entry; a change takes the language only when it has as many lines and
    every line carries the English line's numbers. Anything else stays English.
    """
    by_id = {entry["id"]: entry for entry in extract_midpatch_entries(html)}
    for entry in updates.get("entries") or []:
        local = by_id.get(entry["id"])
        if not local or len(local["changes"]) != len(entry["changes"]):
            continue
        for change, local_change in zip(entry["changes"], local["changes"]):
            english = change["lines"]["en"]
            lines = local_change["lines"]
            if len(lines) == len(english) and all(
                _numbers(line) == _numbers(source) for line, source in zip(lines, english)
            ):
                change["lines"][locale] = lines


def extract_article_metadata(html: str, en_path: str) -> dict[str, object]:
    title = _TITLE_RE.search(html)
    published = _TIME_RE.search(html) or _META_DATE_RE.search(html)
    authors = _AUTHORS_RE.search(html)
    intro = _INTRO_RE.search(html)
    mayhem = extract_mayhem_notes(html)
    midpatch = extract_midpatch_updates(html)
    champion_changes = extract_mayhem_champion_changes(html)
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
        **({"midPatchUpdates": midpatch} if midpatch else {}),
        **({"mayhemChampionChanges": champion_changes} if champion_changes else {}),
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


def _attach_localized_leads(metadata: dict[str, object], en_path: str, fetcher: Callable[[str], str]) -> None:
    """Add the same passage, and the same mid-patch lines, from Riot's article in each other site language.

    Only for a patch whose English article has a lead or mid-patch updates; a language whose
    article is missing, slow or has no such section is skipped, never an error.
    """
    mode_notes = metadata.get("modeNotes")
    mayhem = mode_notes.get("mayhem") if isinstance(mode_notes, dict) else None
    leads = mayhem.get("lead") if isinstance(mayhem, dict) else None
    midpatch = metadata.get("midPatchUpdates")
    if not isinstance(leads, dict):
        leads = None
    if not isinstance(midpatch, dict):
        midpatch = None
    if (leads is None and midpatch is None) or "/en-us/" not in en_path:
        return
    for locale in PATCH_LOCALES:
        if locale == "en":
            continue
        try:
            html = fetcher(en_path.replace("/en-us/", f"/{locale}/", 1))
        except Exception:  # noqa: BLE001 - an article that cannot be read just has no quote
            continue
        if leads is not None and (lead := extract_mayhem_lead(html)):
            leads[locale] = lead
        if midpatch is not None:
            attach_midpatch_locale(midpatch, locale, html)


def build_metadata_document(
    paths: list[str],
    *,
    fetcher: Callable[[str], str] | None = None,
) -> dict[str, object]:
    """Create deterministic metadata only; this function never sees entity data."""
    fetcher = fetcher or fetch
    patches = []
    for path in paths:
        metadata = extract_article_metadata(fetcher(path), path)
        _attach_localized_leads(metadata, path, fetcher)
        patches.append(metadata)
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
    for patch in document["patches"]:
        leads = ((patch.get("modeNotes") or {}).get("mayhem") or {}).get("lead")
        if leads:
            print(f"  Mayhem lead {patch['version']}: {', '.join(sorted(leads))}")
        midpatch = patch.get("midPatchUpdates") or {}
        for entry in midpatch.get("entries") or []:
            languages = sorted({locale for change in entry["changes"] for locale in change["lines"]})
            print(f"  Mid-patch {patch['version']} {entry['date']}: {len(entry['changes'])} changes ({', '.join(languages)})")


if __name__ == "__main__":
    main()
