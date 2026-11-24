#!/usr/bin/env python3
"""List Riot's summoner emotes for a Short's "sticker", with their zh_TW names and image URLs.

    python3 scripts/shorts_emotes.py --champion tahmkench
    python3 scripts/shorts_emotes.py --grep 哭 --grep 驚
    python3 scripts/shorts_emotes.py --champion tahmkench --sheet out.png
    python3 scripts/shorts_emotes.py --any --grep 笑死 --grep 傻眼 --download media/emotes

A champion's emotes are the ones Riot tags with its id or whose file names it;
--grep matches the zh_TW name (every word, or any word with --any). --sheet tiles
the matches into one image to pick from; --download saves each as <id>.png.
"""
from __future__ import annotations

import argparse
import io
import json
import sys
import urllib.request
from pathlib import Path

CDRAGON = "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global"
EMOTES = f"{CDRAGON}/zh_tw/v1/summoner-emotes.json"
CHAMPIONS = f"{CDRAGON}/zh_tw/v1/champion-summary.json"


def image_url(icon: str) -> str | None:
    """A /lol-game-data/assets/… path as a CommunityDragon URL (None for an empty icon)."""
    prefix = "/lol-game-data/assets/"
    if not icon.startswith(prefix) or icon == prefix:
        return None
    return f"{CDRAGON}/default/{icon[len(prefix):].lower()}"


def matches(emotes: list[dict], champion: dict | None = None, words: list[str] | None = None,
            any_word: bool = False) -> list[dict]:
    """Emotes tagged with or named after `champion` ({"id", "alias"}) whose name has every word (or any, with any_word)."""
    rows = []
    for emote in emotes:
        url = image_url(emote.get("inventoryIcon", ""))
        if not url:
            continue
        if champion and not (champion["id"] in emote.get("taggedChampionsIds", [])
                             or champion["alias"].lower() in url.rsplit("/", 1)[-1]):
            continue
        if words and not (any if any_word else all)(word in emote.get("name", "") for word in words):
            continue
        rows.append({"id": emote["id"], "name": emote.get("name", ""), "image": url})
    return rows


def get_bytes(url: str, tries: int = 4) -> bytes:
    """`url`'s body; CommunityDragon sometimes cuts a response short, so retry."""
    import http.client
    for attempt in range(tries):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": "wasfun-shorts"})
            with urllib.request.urlopen(request, timeout=30) as response:
                return response.read()
        except (http.client.IncompleteRead, OSError):
            if attempt == tries - 1:
                raise
    raise AssertionError("unreachable")


def fetch(url: str) -> object:
    return json.loads(get_bytes(url))


def sheet(rows: list[dict], out: Path, font: str | None) -> None:
    from PIL import Image, ImageDraw, ImageFont
    size, columns = 180, 8
    lines = (len(rows) + columns - 1) // columns
    board = Image.new("RGB", (columns * size, lines * (size + 40)), "black")
    draw = ImageDraw.Draw(board)
    text = ImageFont.truetype(font, 16) if font else ImageFont.load_default()
    for index, row in enumerate(rows):
        x, y = index % columns * size, index // columns * (size + 40)
        picture = Image.open(io.BytesIO(get_bytes(row["image"]))).convert("RGBA").resize((size - 20, size - 20))
        board.paste(picture, (x + 10, y + 10), picture)
        draw.text((x + 6, y + size), f'{row["id"]} {row["name"]}'[:14], fill="white", font=text)
    board.save(out)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--champion", help="champion alias, e.g. tahmkench")
    parser.add_argument("--grep", action="append", default=[], help="word the zh_TW name must contain")
    parser.add_argument("--any", action="store_true", help="a name needs only one of the --grep words")
    parser.add_argument("--download", type=Path, help="save each match's image as <id>.png in this folder")
    parser.add_argument("--sheet", type=Path, help="also write a contact sheet of the matches")
    parser.add_argument("--font", help="a CJK font for the sheet's labels")
    args = parser.parse_args(argv)
    if not args.champion and not args.grep:
        parser.error("give --champion or --grep")
    champion = None
    if args.champion:
        found = [c for c in fetch(CHAMPIONS) if c.get("alias", "").lower() == args.champion.lower()]
        if not found:
            raise SystemExit(f"no champion with alias {args.champion!r}")
        champion = found[0]
    rows = matches(fetch(EMOTES), champion, args.grep, args.any)
    for row in rows:
        print(f'{row["id"]}\t{row["name"]}\t{row["image"]}')
    if args.download:
        args.download.mkdir(parents=True, exist_ok=True)
        for row in rows:
            (args.download / f'{row["id"]}.png').write_bytes(get_bytes(row["image"]))
    if args.sheet and rows:
        sheet(rows, args.sheet, args.font)
    print(f"{len(rows)} emote(s)", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
