#!/usr/bin/env python3
"""Render a 9:16 short from a storyboard: AI voice, moving art, the Pick screen, captions.

Owner decisions 2026-11-11: combo shorts use an AI voice, fully automatic;
the first cut (a slideshow of headlines) was rejected, so every scene here
moves and the Pick screen itself is on screen. A storyboard is JSON:

    {"voice": "zh-TW-HsiaoChenNeural", "rate": "+15%", "background": "<image>",
     "scenes": [
       {"kind": "cards", "say": "…", "title": "…", "countdown": 3,
        "cards": [{"image": "<image>", "name": "…"}, …]},
       {"kind": "clip", "say": "…", "title": "…", "clip": "<video>", "from": 12.5,
        "card": {"image": "<image>", "name": "…", "text": "…"}},
       {"kind": "screen", "say": "…", "title": "…", "capture": "<dir>"},
       {"kind": "cards", "say": "…", "reveal": 2, "badge": "S+", "chips": ["…"], "cards": […]},
       {"say": "…", "title": "…", "sub": "…", "images": ["<image>"], "labels": ["…"]}],
     "end": {"title": "…", "say": "…", "line": "…"}}

Board keys from the 2026-11-21 style study (docs/shorts/prompt-highlight-hook.zh-TW.md):
"header": ["當杰西拿到", "老練狙擊手"] puts a fixed two-line title (white over
yellow) on every frame from the first, puts the footage in a full-width band
under it on black (no background art), and replaces each scene's "title";
"game_audio": true plays each clip's own game sound, gliding to about 15 dB under
any voice line ("game_under_voice" sets the level). A clip
scene's "hook": {"image", "name", "text", "claim"} lays one big augment card over
the footage for that scene, and "build": {"title", "items": [{"image", "name"}], "at"}
eases in a row of item icons over the top of the footage, and "zoom": {"at", "scale",
"focus": [x, y]} pushes into the footage at "at" seconds (to make the game's own
"五連殺" announcement big) and holds; "punches": [{"at", "scale"}] bump into the footage for
0.4 s with a small shake (a kill landing). "transition": "whip" | "zoom" | "flash" (or
{"kind", "seconds"}) carries the scene in from the scene before's last frame. "sticker": {"image", "at"} pops a sticker (a Riot
emote, owner decision 2026-11-22) onto the footage's upper-right corner, over a hook card. "overlay": {"image", "at",
"tag"} lays a picture over the footage at its own pixel size (a Riot card drawn at true size, owner request
2026-12-09), its visible part from the safe area's top-left, fading in at "at" and stamped with "tag". "music": {"file", "volume", "under_voice", "fade_out"} lays a
looped bed under the whole film (scripts/shorts_sounds.py makes one), at "volume",
times "under_voice" in a scene with "say" or the scene's own "bed" multiplier, fading out
over the last "fade_out" seconds (1.5; 0 for a film that loops); a scene's "sfx": [{"at", "sound", "volume"}] drops a sound effect at that
moment. "say" and "end" are optional: a scene without a
voice line lasts its "seconds" and its "sub" is spread over them.

Scene kinds: "clip" plays gameplay footage (scripts/replay_clips.py records
it from a replay) across the full width, with the headline above and the caption and
optionally an augment card over its lower edge; consecutive scenes on the
same clip keep playing it unless "from" is given; "seconds" fixes a clip scene's
length, "banners": [{"at": 2.4, "text": "四殺！"}] pops a kill banner over the
footage, and "graphic": {"image": "<icon>", "text": "…", "at": 0.6} eases in an
icon → red arrow → result strip that stays for the scene. "art" shows a still
illustration ("image", an AI picture for the title beat) in the footage box,
pushing in slowly, always stamped "AI 示意圖" so it is never taken for game
footage; "seconds" sets its length. "still" shows a real replay screenshot (say a
champion's stats panel) the same way, but whole on black instead of cropped to
fill the box, stamped "回放截圖". "cards" lays out an augment offer (three full size, four shrunk to fit) (optionally a countdown, or a
reveal of one card with a grade badge and stat chips; "tag": "…" stamps where the
cards came from, since the renderer redraws them). Cards that all carry "rarity" (prismatic /
gold / silver), "text" and "tags" are drawn as the game's own card from Riot's art; "app":
{"tiers": ["S+", …], "at": 0.3, "note": "…"} puts a wasfun.app grade badge over each card
and stamps "note" lower-left (it is an illustration, never a capture); "screen" animates a
capture made by scripts/shorts_capture_pick.mjs (taps, then the verdict); the
default is a headline with optional icons. Wrap a phrase in *asterisks* to
colour it. <image> is a URL or a path;
relative paths and captures resolve against the storyboard's folder, or
against --media when given (footage lives outside the repository). Set
"caption_width" (characters per caption, default 13) wider for English.

`check` runs every spoken and on-screen line through the shorts ledger
(scripts/shorts_ledger.py: claims, patch, banned phrases) with citations
kept; `render` strips the citations, voices each scene, and times the scene
to its audio. Voice: a "kokoro:<voice>" name runs Kokoro locally through uv
(scripts/kokoro_voice.py); otherwise edge-tts when installed, else macOS `say`. Needs
ffmpeg and Pillow; runs on the Mac mini, which can reach the art hosts.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
W, H, FPS = 1080, 1920, 30
CARD_NAME_SIZES = (50, 44, 38, 34, 30, 26)  # card name sizes, largest first; a row shares one (2026-11-28)
CITATION = re.compile(r"\s*\[\[c:[A-Za-z0-9_-]+\]\]")
MARKED = re.compile(r"\*([^*]+)\*")
BREAK = "，。：；！？、,.:;!? "
GOLD, WHITE, INK, HOT = (255, 214, 92), (255, 255, 255), (8, 10, 22), (255, 96, 64)
# voiced lines are kept across runs, so a rerun after the voice service fails resumes instead of starting over
VOICE_CACHE = Path.home() / ".cache" / "wasfun-shorts" / "voice"
# What YouTube's Shorts player covers, in frame pixels, measured on Jason's iPhone (a 1179x2556 screenshot of a
# published Short, 2026-11-30; frame = (screen + (60, -2)) / 1.2): status bar and back/search/menu buttons down to
# y 265, about 50 px off each side, the like/comment/share column right of x 905 from y 1030 down, the channel and
# description from y 1530 down. Other phones are unverified. Everything we draw stays inside these, with a margin.
SAFE_LEFT, SAFE_TOP, SAFE_RIGHT, SAFE_BOTTOM = 80, 280, 1000, 1510
RAIL_TOP, RAIL_LEFT = 1000, 880  # anything reaching below RAIL_TOP stays left of RAIL_LEFT
CLIP_BOX = (0, 300, 1080, 1220)  # x, y, width, height of gameplay footage: full width, down to the player's channel row
# with a "header": the title in the visible top (from SAFE_TOP), footage below it down to the channel row, black below
# (포베's layout, 5 of 5 of its Shorts, moved down after Jason's 2026-11-30 screenshot)
BAND_BOX = (0, 530, 1080, 990)
YELLOW = (255, 230, 0)
GAME_LOUDNESS = "loudnorm=I=-16:TP=-1.5:LRA=11"  # the studied Shorts sit near -16 LUFS; raw replay sound is near -28 dB
# seconds: lead-in before the first tap, one tap beat, pan to the verdict, hold on it
TAP_LEAD, TAP_BEAT, VERDICT_PAN, VERDICT_HOLD = 0.45, 0.9, 0.5, 2.0


def spoken(text: str) -> str:
    """The text without its ledger citations and colour marks."""
    return CITATION.sub("", text).replace("*", "").strip()


def marked(text: str) -> list[str]:
    """The phrases a line wraps in *asterisks*."""
    return MARKED.findall(CITATION.sub("", text))


def segments(line: str, marks: list[str]) -> list[tuple[str, bool]]:
    """Split a line into (text, coloured) runs at every marked phrase."""
    spans = sorted((at, at + len(mark)) for mark in marks if mark for at in [line.find(mark)] if at >= 0)
    out, cursor = [], 0
    for begin, end in spans:
        if begin < cursor:
            continue
        if begin > cursor:
            out.append((line[cursor:begin], False))
        out.append((line[begin:end], True))
        cursor = end
    if cursor < len(line):
        out.append((line[cursor:], False))
    return out


def chunks(text: str, width: int = 13) -> list[str]:
    """Split a sentence into caption pages of about `width` characters. A page ends at
    punctuation when one is in reach (up to two characters past the width), at a
    space otherwise, so a page does not stop one word short of its comma."""
    out, rest = [], text.strip()
    while len(rest) > width + 2:
        # 26.22, 120,000 and wasfun.lol stay whole: Latin punctuation ends a page only before a space
        strong = max((i + 1 for i, ch in enumerate(rest[:width + 2]) if ch in BREAK and ch != " "
                      and not (ch in ".,:;!?" and rest[i + 1:i + 2].strip())), default=0)
        spaces = [i + 1 for i, ch in enumerate(rest[:width]) if ch == " "]
        soft = max(spaces, default=0)
        floor = width * 0.4  # a page shorter than this reads as a stray word
        cut = strong if strong >= floor else soft if soft >= floor else strong or soft or width
        if cut == soft and strong < floor and len(rest) - cut < floor:
            cut = min(spaces, key=lambda at: abs(at - len(rest) / 2))  # two even pages, not a page and a stray word
        out.append(rest[:cut].strip(" ，、,"))
        rest = rest[cut:].strip()
    if rest:
        out.append(rest.strip(" ，、,"))
    return [piece for piece in out if piece]


CLOSERS = "，。！？、：；,.!?:;）」』"  # never the first character of a line


def greedy(text: str, measure, width: float) -> list[str]:
    """Lines no wider than `width` by `measure`. Words stay whole; text without spaces breaks between characters."""
    lines, line = [], ""
    for word in text.split(" "):
        candidate = f"{line} {word}" if line else word
        if measure(candidate) <= width:
            line = candidate
            continue
        if line:
            lines.append(line)
        line = ""
        for ch in word:
            if measure(line + ch) > width and line and ch not in CLOSERS:
                lines.append(line)
                line = ch
            else:
                line += ch
    return lines + [line] if line else lines


def balanced(text: str, measure, width: float) -> list[str]:
    """The same number of lines as `greedy`, but about equally long, so a wrap never
    leaves one word or one character alone on the last line. A line break in the
    text is kept. Two lines break after punctuation when that is not much less even,
    and never between a number and the word after it."""
    if "\n" in text:
        return [line for part in text.split("\n") for line in balanced(part.strip(), measure, width)]
    lines = greedy(text, measure, width)
    if len(lines) < 2:
        return lines
    if len(lines) == 2:
        return two_lines(text, measure, width) or lines
    narrow = measure(text) / len(lines)
    for step in range(13):
        tried = greedy(text, measure, narrow + (width - narrow) * step / 12)
        if len(tried) == len(lines):
            return tried
    return lines


def fit_lines(text: str, faces: tuple, measure, room: float) -> tuple:
    """The face and lines for a graphic's result text: one line in the two larger faces,
    then two lines, then the smallest face. Text that fits none of them is an error, so
    it is never drawn past the panel."""
    mid, small, tiny = faces
    for face, count in ((mid, 1), (small, 1), (mid, 2), (small, 2), (tiny, 1), (tiny, 2)):
        width = lambda value, face=face: measure.textlength(value, font=face)  # noqa: E731
        lines = balanced(text, width, room)
        if len(lines) <= count and all(width(line) <= room for line in lines):
            return face, lines
    raise ValueError(f"graphic text does not fit the safe area in two lines: {text!r}")


def two_lines(text: str, measure, width: float) -> list[str] | None:
    """The best single break: even lines, better after punctuation, never after a number."""
    wide = lambda ch: ord(ch) > 0x2E7F  # noqa: E731  CJK text breaks between any two characters
    best = None
    for at in range(1, len(text)):
        before, after = text[at - 1], text[at]
        if before == " ":
            first, second = text[:at - 1], text[at:]
        elif after != " " and (wide(before) or wide(after)) and after not in CLOSERS:
            first, second = text[:at], text[at:]
        else:
            continue
        if not first or not second or measure(first) > width or measure(second) > width:
            continue
        score = abs(measure(first) - measure(second))
        if before == " " and any(wide(ch) for ch in text):
            score -= 0.3 * width  # in Chinese text a space is a seam: 「wasfun.lol / 選擇畫面」, not 「wasfun.lol 選 / 擇畫面」
        if first[-1] in CLOSERS:
            score -= 0.45 * width  # 「暴擊換攻速，/ 攻速再換暴擊傷害。」 reads better than an even split inside a word
        if first[-1].isdigit():
            score += 0.5 * width  # "got 31 / kills"
        if best is None or score < best[0]:
            best = (score, [first, second])
    return best[1] if best else None


def item_label(name: str, measure, width: float) -> list[str]:
    """An item's name under its icon: one line when it fits, else two about equal halves.
    Names with spaces break between words; a single word stays whole (the caller shrinks the font)."""
    if measure(name) <= width:
        return [name]
    if " " in name:
        spaces = [i for i, ch in enumerate(name) if ch == " "]
        cut = min(spaces, key=lambda at: abs(at - len(name) / 2))
        return [name[:cut], name[cut + 1:]]
    if name.isascii():
        return [name]
    cut = (len(name) + 1) // 2
    return [name[:cut], name[cut:]]


def timed(pieces: list[str], duration: float) -> list[tuple[float, float, str]]:
    """Give each subtitle piece a share of the scene's duration in proportion to its length."""
    total = sum(len(p) for p in pieces) or 1
    out, start = [], 0.0
    for piece in pieces:
        end = start + duration * len(piece) / total
        out.append((start, end, piece))
        start = end
    return out


def ease(x: float) -> float:
    """Smoothstep, clamped to 0..1."""
    x = max(0.0, min(1.0, x))
    return x * x * (3 - 2 * x)


def zoom_box(t: float, zoom: dict, width: int, height: int) -> tuple[int, int, int, int]:
    """The part of a footage frame shown `t` seconds into a scene with a "zoom": all of it
    before "at", then a quick push in to 1/"scale" of it around "focus" (fractions of the
    frame), held for the rest of the scene and kept inside the frame."""
    scale = 1 + (float(zoom.get("scale", 1.6)) - 1) * ease((t - float(zoom.get("at", 0))) / 0.3)
    w, h = round(width / scale), round(height / scale)
    fx, fy = zoom.get("focus", [0.5, 0.5])
    left = min(max(round(fx * width - w / 2), 0), width - w)
    top = min(max(round(fy * height - h / 2), 0), height - h)
    return left, top, left + w, top + h


def punch_box(t: float, punches: list[dict], width: int, height: int) -> tuple[int, int, int, int]:
    """The part of a footage frame shown `t` seconds into a scene with "punches": a quick bump in to
    1/"scale" of the frame at each "at" (0.08 s in, 0.35 s back out) with a small shake that dies with it."""
    scale, shake = 1.0, 0.0
    for punch in punches:
        k = t - float(punch["at"])
        if 0 <= k < 0.43:
            bump = ease(k / 0.08) - ease((k - 0.08) / 0.35)
            scale *= 1 + (float(punch.get("scale", 1.25)) - 1) * bump
            shake += bump * math.sin(k * 90)
    if scale <= 1.0:
        return 0, 0, width, height
    w, h = round(width / scale), round(height / scale)
    left = min(max(round((width - w) / 2 + shake * (width - w) / 3), 0), width - w)
    top = min(max(round((height - h) / 2 - shake * (height - h) / 4), 0), height - h)
    return left, top, left + w, top + h


def graphic_look(t: float, at: float) -> float | None:
    """Opacity of a conversion graphic (icon → result) shown from `at` seconds; it stays for the scene."""
    if t < at:
        return None
    return ease((t - at) / 0.35)


def sticker_look(t: float, at: float) -> tuple[float, float] | None:
    """Scale and opacity of an opening sticker shown from `at` seconds: it pops past full size, then stays."""
    k = t - at
    if k < 0:
        return None
    scale = 1.0 + 0.25 * ease(k / 0.12) - 0.25 * ease((k - 0.12) / 0.2)
    return scale, min(1.0, 0.4 + k / 0.1)


def text_span(top: float, bottom: float) -> tuple[int, int]:
    """The x range text or a panel may use between `top` and `bottom` without going under the Shorts player's buttons."""
    return SAFE_LEFT, (SAFE_RIGHT if bottom <= RAIL_TOP else RAIL_LEFT)


def safe_row(count: int, most: int, gap: int) -> tuple[int, list[int]]:
    """Width and x positions of `count` equal boxes spread across the safe width, each at most `most` wide."""
    span = SAFE_RIGHT - SAFE_LEFT
    width = min(most, (span - gap * (count + 1)) // count)
    space = (span - count * width) // (count + 1)
    return width, [SAFE_LEFT + space + index * (width + space) for index in range(count)]


def card_row(count: int) -> tuple[int, list[int]]:
    """Card width and x positions for a row of `count` augment cards; more than two shrink to fit."""
    return safe_row(count, 310, 12)


def card_names(names: list[str], faces: list, width: float) -> tuple:
    """One face for a whole row of card names, the largest (in order) that fits every name on at most two
    lines broken only between words (Chinese may break anywhere), and each name's lines in it. Else the last face's wrap."""
    for face in faces:
        wrapped = [balanced(name, face.getlength, width) for name in names]
        if all(len(lines) <= 2 and (" ".join(lines) == name or not name.isascii())
               and all(face.getlength(line) <= width for line in lines) for name, lines in zip(names, wrapped)):
            return face, wrapped
    return faces[-1], [balanced(name, faces[-1].getlength, width) for name in names]


def icon_grid(count: int) -> tuple[int, list[tuple[int, int]]]:
    """Icon side and (x, y offset) slots for a headline, preserving the current three-column spacing."""
    side = 300 if count <= 2 else 260 if count == 3 else 220
    slots = []
    for row in range(0, count, 3):
        per_row = min(3, count - row)
        left = (SAFE_LEFT + SAFE_RIGHT - (per_row * side + (per_row - 1) * 70)) // 2
        slots += [(left + index * (side + 70), (row // 3) * (side + 110)) for index in range(per_row)]
    return side, slots



# Riot's own augment card from the ARAM: Mayhem pick screen (owner 2026-11-22: "make the cards look identical
# to in game cards"). Sources, CommunityDragon 16.23: the layout is game/clientstates/gameplay/ux/lol/kiwi/
# kiwiaugmentselection/uibase.cdtb.bin.json (a 1600x1200 screen; one card slot is 364x586 and its parts sit at
# RIOT_BOXES); the card's layers and sheen strength are Augment_{Silver,Gold,Prismatic}_IdleVFX in
# game/gameplay.kiwiaugmentselection.bin.json; the text colours are the styles of game/ux/fonts.cdtb.bin.json,
# which stores them as B,G,R (reversed here; checked against overlay/corpus/card-layout, a recorded pick screen);
# the fonts are the game's own Beaufort (Latin) and FZXHYSZK (zh_TW). The card shows an augment's DescriptionTra
# (kiwi.bin AugmentData), not its AugmentTooltipTra. Nothing is committed: each file is
# fetched at render time like the other art.
CDRAGON = "https://raw.communitydragon.org/latest/"
RIOT_CARD_FILES = CDRAGON + "game/assets/ux/cherry/augments/augmentselection/augmentcard_{}.png"
RIOT_ATLAS = CDRAGON + "game/uiautoatlas/clientstates/gameplay/ux/lol/kiwi/kiwiaugmentselection/atlas_0.png"
TAG_FRAME_BOX, REROLL_BOX = (2, 2, 66, 18), (322, 2, 400, 50)  # augmenttag_frame / reroll_button_idle in that atlas
RIOT_FONTS = {"latin": CDRAGON + "game/assets/ux/fonts/beaufortforlol-bold.otf",
              "cjk": CDRAGON + "game/assets/ux/fonts/fzxhyszk.ttf",
              # the game's ko_KR and zh_CN faces (game/ux/fonts.cdtb.bin.json); FZXHYSZK has no Hangul
              "ko": CDRAGON + "game/assets/ux/fonts/uttumdotum.ttf",
              "zh-CN": CDRAGON + "game/assets/ux/fonts/fzdhtk.ttf"}
TEXT_ICON = CDRAGON + "plugins/rcp-be-lol-game-data/global/default/assets/ux/fonts/texticons/lol/{}/{}.png"
GAMEPLAY_ICONS = {"statanvil", "cooldown", "activeeffect", "goldcoins", "augment"}  # the rest are statsicon
ICON_FILES = {"scalear": "scalearmor"}  # Riot's icon names whose CommunityDragon file is spelled differently
RIOT_SLOT = (364, 586)
RIOT_BOXES = {"icon": (92, 42, 180, 180), "name": (38, 261, 288, 33), "tag": (152, 302, 60, 16),
              "text": (44, 348, 276, 194), "reroll": (147, 611, 78, 48)}
RIOT_POINT = 1200 / 768  # the layout's font sizes are points of a 768-high screen
RIOT_SIZES = {"name": 16, "tag": 9}  # BeaufortBold 16 / 9
# The description's size is measured, not the bin's 10 / 16 points: on a 1080p pick screen (slot x 0.9) a CJK
# character is 13 px and the line pitch 16 px (three-cards-e.png; the bin would give 14 / 22.5).
RIOT_TEXT_EM, RIOT_LINE = 13 / 0.9, 16 / 0.9  # slot units
RIOT_INK = (240, 230, 210)  # Gold1
RIOT_STYLES = {  # lower-cased tag → colour (RGBA where Riot's style has alpha)
    "scalead": (235, 141, 52), "scaleap": (120, 108, 255), "scalemana": (24, 156, 231), "scalehealth": (31, 153, 92),
    "keywordmajor": (221, 221, 119), "scalelethality": (249, 95, 85), "shield": (77, 208, 235, 215),
    "speed": (255, 253, 201, 150), "truedamage": (205, 250, 250), "healing": (96, 224, 143),
    "keyword": (209, 130, 190), "scaleabilityhaste": (178, 255, 220), "prismatic": (210, 88, 249),
    "rules": (90, 89, 85)}
RIOT_SHEEN = {"silver": None, "gold": 0.5, "prismatic": 0.75}  # SheenGlow alpha; silver has none
RIOT_GLOW_MARGIN = 60  # the sheen spills this far (slot units) past the card
TAG_FILL = (190, 184, 176)  # the tag frame is white; this is how it reads on a recorded pick screen
TAG_INK = (1, 10, 19)  # HextechBlack
RIOT_CARD_W = 330  # three cards across the 1080 frame
RIOT_TOKEN = re.compile(r"<br\s*/?>|<(/?)([A-Za-z][A-Za-z0-9_]*)([^<>]*)>|%i:([A-Za-z0-9_]+)%")
RIOT_COLOUR = re.compile(r"color\s*=\s*['\"]?#([0-9a-fA-F]{6})")
CJK_CHARS = "\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef\u3000-\u303f"  # one line break chance per character
RIOT_UNIT = re.compile(rf"[{CJK_CHARS}]|[^\s{CJK_CHARS}]+\s*|\s+")
NO_LINE_START = "。，、；：！？）」』%．,.;:!?)"
# wasfun.app's card badge (overlay/src/overlay/overlay.css .badge.g-*): ring highlight/base/shadow, letter, glow
APP_TIERS = {
    "S+": {"ring": ((255, 211, 107), (255, 70, 85), (138, 16, 32)), "ink": (255, 107, 119), "glow": (255, 70, 85, 140), "border": 4},
    "S": {"ring": ((255, 224, 176), (255, 140, 0), (138, 74, 0)), "ink": (255, 167, 51), "glow": (255, 140, 0, 107), "border": 3},
    "A": {"ring": ((219, 234, 254), (59, 130, 246), (30, 58, 138)), "ink": (110, 164, 255), "glow": (59, 130, 246, 77), "border": 3},
    "B": {"ring": ((220, 252, 231), (34, 197, 94), (20, 83, 45)), "ink": (74, 222, 128), "glow": (34, 197, 94, 56), "border": 3},
    "C": {"ring": ((75, 85, 99), (75, 85, 99), (75, 85, 99)), "ink": (156, 163, 175), "glow": (0, 0, 0, 0), "border": 3},
}
APP_BADGE = (84, 66)  # the overlay's badge frame, sitting APP_BADGE_LIFT above the card (calibration.ts y 0.168)
APP_BADGE_LIFT = 32
OSWALD = "https://github.com/google/fonts/raw/main/ofl/oswald/Oswald%5Bwght%5D.ttf"  # the badge letter's face


def riot_font_kind(text: str, cjk: str = "cjk") -> str:
    """Which RIOT_FONTS face draws this card text: Hangul is Korean, other CJK is `cjk` (a board's card_font)."""
    if re.search("[\uac00-\ud7af\u1100-\u11ff\u3130-\u318f]", text):
        return "ko"
    return cjk if re.search(f"[{CJK_CHARS}]", text) else "latin"


def riot_markup(text: str) -> list[tuple]:
    """Riot's card text as ("text", str, colour) / ("icon", name) / ("br",) pieces; a tag only picks a colour."""
    pieces, colours, cursor = [], [RIOT_INK], 0
    for match in RIOT_TOKEN.finditer(text):
        if match.start() > cursor:
            pieces.append(("text", text[cursor:match.start()], colours[-1]))
        cursor = match.end()
        closing, tag, attrs, icon = match.groups()
        if icon:
            pieces.append(("icon", ICON_FILES.get(icon.lower(), icon.lower())))
        elif tag is None:
            pieces.append(("br",))
        elif closing:
            if len(colours) > 1:
                colours.pop()
        else:
            hexed = RIOT_COLOUR.search(attrs or "")
            colours.append(tuple(int(hexed[1][i:i + 2], 16) for i in (0, 2, 4)) if hexed
                           else RIOT_STYLES.get(tag.lower(), colours[-1]))
    if cursor < len(text):
        pieces.append(("text", text[cursor:], colours[-1]))
    return pieces


def riot_wrap(pieces: list[tuple], measure, icon_width: float, width: float) -> list[list[tuple]]:
    """Lines of pieces no wider than `width`: Chinese breaks between characters, Latin between words, and a
    closing mark stays on the line before it."""
    units = []
    for piece in pieces:
        if piece[0] != "text":
            units.append(piece)
            continue
        for unit in RIOT_UNIT.findall(piece[1]):
            units.append(("text", unit, piece[2]))
    lines, line, used = [], [], 0.0
    for unit in units:
        if unit[0] == "br":
            lines.append(line)
            line, used = [], 0.0
            continue
        size = icon_width if unit[0] == "icon" else measure(unit[1].rstrip())
        keep = unit[0] == "text" and unit[1][0] in NO_LINE_START
        if line and used + size > width and not keep:
            lines.append(line)
            line, used = [], 0.0
            if unit[0] == "text" and not unit[1].strip():
                continue
        line.append(unit)
        used += icon_width if unit[0] == "icon" else measure(unit[1])
    lines.append(line)
    return lines


def riot_card_files(rarity: str) -> tuple[str, str, str | None, float | None]:
    """Background, rarity frame, sheen and its strength for a card of this rarity."""
    if rarity not in RIOT_SHEEN:
        raise ValueError(f"unknown augment rarity {rarity!r}")
    sheen = RIOT_SHEEN[rarity]
    return (RIOT_CARD_FILES.format("bg"), RIOT_CARD_FILES.format(f"frame_{rarity}"),
            RIOT_CARD_FILES.format(f"sheenglow_{rarity}") if sheen else None, sheen)


def riot_row(count: int) -> tuple[int, list[int]]:
    """Card width and x positions (of the card itself, not its glow) for a row of Riot cards."""
    return safe_row(count, RIOT_CARD_W, 12)


def app_tier_look(tier: str) -> dict:
    if tier not in APP_TIERS:
        raise ValueError(f"unknown wasfun.app tier {tier!r}")
    return APP_TIERS[tier]


ART_ZOOM = 1.08  # an illustration scene pushes in this far over its length
AI_TAG = "AI 示意圖"  # stamped on every illustration so it is never taken for game footage
STILL_TAG = "回放截圖"  # stamped on a real replay screenshot, which is shown whole


def art_zoom(t: float, seconds: float) -> float:
    """Scale of an illustration `t` seconds into a scene of `seconds`: a slow, steady push-in."""
    return 1.0 + (ART_ZOOM - 1.0) * max(0.0, min(1.0, t / max(seconds, 0.01)))


BANNER_SECONDS = 1.6  # how long a kill banner (四殺！/五殺！) stays on the footage


def banner_look(t: float, at: float) -> tuple[float, float] | None:
    """Scale and opacity of a banner shown at `at` seconds into its scene; None while it is off screen."""
    k = t - at
    if k < 0 or k > BANNER_SECONDS:
        return None
    scale = 1.6 - 0.6 * ease(k / 0.18)
    alpha = min(1.0, k / 0.08 + 0.25) * (1 - ease((k - (BANNER_SECONDS - 0.3)) / 0.3))
    return scale, alpha


def overlay_spot(image) -> tuple[int, int]:
    """Where a scene's "overlay" goes, unscaled: its visible part (alpha > 0) starts at the safe area's top-left.
    A picture that would leave the safe area, or reach below RAIL_TOP right of RAIL_LEFT, is refused."""
    left, top, right, bottom = image.getchannel("A").getbbox() or (0, 0, 1, 1)
    x, y = SAFE_LEFT - left, SAFE_TOP - top
    edge = RAIL_LEFT if y + bottom > RAIL_TOP else SAFE_RIGHT
    if x + right > edge or y + bottom > SAFE_BOTTOM:
        raise ValueError(f"overlay {right - left}x{bottom - top} does not fit the safe area at its own size")
    return x, y


TRANSITION_SECONDS = 0.3  # a scene's "transition" (whip / zoom / flash) runs over its first 0.3 s
TRANSITIONS = ("whip", "zoom", "flash")


def transition_progress(scene: dict, t: float) -> tuple[str, float] | None:
    """The kind of a scene's entry transition and how far it is (0..1) `t` seconds in; None when the
    scene has none or it is over. "transition" is a kind, or {"kind", "seconds"}."""
    spec = scene.get("transition")
    if not spec:
        return None
    kind, seconds = (spec, TRANSITION_SECONDS) if isinstance(spec, str) else (spec["kind"], float(spec.get("seconds", TRANSITION_SECONDS)))
    if kind not in TRANSITIONS:
        raise SystemExit(f"unknown transition {kind!r}; use one of {', '.join(TRANSITIONS)}")
    return None if t >= seconds else (kind, t / seconds)


def transition_frame(prev, new, kind: str, k: float):
    """One frame of a transition `k` (0..1) of the way from the scene before's last frame `prev` to the new
    scene's frame `new`, both RGB and the same size. whip: the old picture slides out left as the new one
    comes in from the right, smeared sideways mid-move; zoom: the old picture pushes in and dissolves into the
    new one through a light flash; flash: a dip to white."""
    from PIL import Image

    if k <= 0:
        return prev.copy()
    if k >= 1:
        return new.copy()
    width, height = new.size
    s = ease(k)
    if kind == "whip":
        shift = round(width * s)
        out = Image.new("RGB", (width, height))
        out.paste(prev, (-shift, 0))
        out.paste(new, (width - shift, 0))
        smear = math.sin(math.pi * k)
        if smear > 0.05:
            blurred = out.resize((max(1, width // 12), height), Image.BILINEAR).resize((width, height), Image.BILINEAR)
            out = Image.blend(out, blurred, min(1.0, smear))
        return out
    white = Image.new("RGB", (width, height), (255, 255, 255))
    if kind == "zoom":
        grow = 1 + 0.35 * s
        w, h = round(width * grow), round(height * grow)
        left, top = (w - width) // 2, (h - height) // 2
        pushed = prev.resize((w, h), Image.BILINEAR).crop((left, top, left + width, top + height))
        return Image.blend(Image.blend(pushed, new, s), white, 0.45 * math.sin(math.pi * k))
    if kind == "flash":
        return Image.blend(prev, white, s * 2) if k < 0.5 else Image.blend(white, new, ease((k - 0.5) * 2))
    raise SystemExit(f"unknown transition {kind!r}")


def screen_timeline(taps: int) -> tuple[list[float], float, float]:
    """When each tap lands, when the verdict is in view, and the shortest scene that shows it."""
    tap_times = [TAP_LEAD + i * TAP_BEAT for i in range(taps)]
    verdict = (tap_times[-1] if tap_times else 0.0) + 0.35 + VERDICT_PAN
    return tap_times, verdict, verdict + VERDICT_HOLD


def audio_offsets(scenes: list[dict], seconds: list[float]) -> list[float | None]:
    """Where in its clip each clip scene's sound starts, mirroring the video decoder: a scene
    with "from" restarts its clip there, one without it carries on where that clip stopped."""
    played: dict[str, float] = {}
    out: list[float | None] = []
    for scene, length_s in zip(scenes, seconds):
        if scene.get("kind") != "clip":
            out.append(None)
            continue
        clip = scene["clip"]
        at = float(scene.get("from", 0)) if "from" in scene or clip not in played else played[clip]
        out.append(at)
        played[clip] = at + length_s
    return out


def sound_cues(scenes: list[dict], seconds: list[float]) -> list[tuple[float, str, float]]:
    """Each scene's "sfx" at its time in the film: (seconds from the start, sound, volume)."""
    cues, start = [], 0.0
    for scene, length_s in zip(scenes, seconds):
        for cue in scene.get("sfx", []):
            cues.append((round(start + float(cue.get("at", 0)), 3), cue["sound"], float(cue.get("volume", 1.0))))
        start += length_s
    return sorted(cues)


def bed_gains(scenes: list[dict], seconds: list[float], music: dict) -> list[tuple[float, float, float]]:
    """The music bed's level in each scene (start, end, gain): "volume", times "under_voice"
    where the scene has a voice line, or times the scene's own "bed" (say 0.3 under the
    game's kill announcements)."""
    out, start = [], 0.0
    for scene, length_s in zip(scenes, seconds):
        factor = scene.get("bed", music.get("under_voice", 0.5) if scene.get("say") else 1.0)
        out.append((round(start, 3), round(start + length_s, 3), float(music.get("volume", 0.2)) * float(factor)))
        start += length_s
    return out


def bed_fade(total: float, music: dict) -> str:
    """The bed's fade-out at the end of the film: "fade_out" seconds (default 1.5); 0 keeps it at full level to
    the last frame, for a film made to loop (its bed file is cut to loop at the same length)."""
    seconds = float(music.get("fade_out", 1.5))
    return f",afade=t=out:st={max(total - seconds, 0):.3f}:d={seconds}" if seconds > 0 else ""


GAME_UNDER_VOICE = 0.18  # about 15 dB under a voice line: at 0.45 the fights drowned the English voice (2026-11-22)


def game_gains(scenes: list[dict], seconds: list[float], board: dict) -> list[tuple[float, float, float]]:
    """The game sound's level in each scene (start, end, gain): full where nobody speaks, "game_under_voice"
    (default GAME_UNDER_VOICE) under a voice line. bed_expression glides between them."""
    under = float(board.get("game_under_voice", GAME_UNDER_VOICE))
    out, start = [], 0.0
    for scene, length_s in zip(scenes, seconds):
        out.append((round(start, 3), round(start + length_s, 3), under if scene.get("say") else 1.0))
        start += length_s
    return out


def bed_expression(gains: list[tuple[float, float, float]], ramp: float = 0.15) -> str:
    """An ffmpeg volume expression holding each scene's level and gliding over 2 x `ramp`
    seconds where it changes."""
    expr = f"{gains[-1][2]:.4f}"
    for (_, edge, before), (_, _, after) in reversed(list(zip(gains, gains[1:]))):
        if abs(after - before) < 1e-6:
            continue
        lo, hi = edge - ramp, edge + ramp
        glide = f"{before:.4f}+({after - before:.4f})*(t-{lo:.3f})/{2 * ramp:.3f}"
        expr = f"if(lt(t,{lo:.3f}),{before:.4f},if(lt(t,{hi:.3f}),{glide},{expr}))"
    return expr


def check_lines(board: dict) -> list[str]:
    """Every line a viewer hears or reads."""
    lines = []
    for scene in board["scenes"]:
        lines += [scene.get("say", ""), scene.get("title", ""), scene.get("sub", ""), scene.get("badge", "")]
        lines += [*scene.get("labels", []), *scene.get("chips", [])]
        lines += [line for card in scene.get("cards", []) for line in (card.get("name", ""), card.get("text", ""), *card.get("tags", []))]
        lines += [scene.get("card", {}).get("name", ""), scene.get("card", {}).get("text", "")]
        lines += [banner.get("text", "") for banner in scene.get("banners", [])]
        lines += [scene.get("graphic", {}).get("text", "")]
        hook = scene.get("hook", {})
        lines += [hook.get("name", ""), hook.get("text", ""), hook.get("claim", "")]
        build = scene.get("build", {})
        lines += [build.get("title", ""), *(item.get("name", "") for item in build.get("items", []))]
        lines += [scene.get("tag", ""), scene.get("app", {}).get("note", "")] if scene.get("kind") == "cards" else []
        lines += [scene.get("overlay", {}).get("tag", "")]
    end = board.get("end") or {}
    lines += [end.get("say", ""), end.get("title", ""), end.get("line", "")]
    return [line for line in [*board.get("header", []), *lines] if line]


def check(board: dict, current: str | None = None) -> list[str]:
    """The ledger check before a render; `current` defaults to the live game patch."""
    import shorts_ledger as ledger

    claims = ledger.validate_ledger(json.loads((ROOT / "data/shorts/ledger.json").read_text(encoding="utf-8")))
    if current is None:
        status = json.loads((ROOT / "public/data/pipeline-status.json").read_text(encoding="utf-8"))
        current = status["structural"]["patch"]
    banned = ledger.load_banned(ROOT / "docs/shorts/voice.zh-TW.md")
    return ledger.check_script("\n".join(check_lines(board)), claims, current, banned)


def fetch(ref: str, cache: Path, base: Path) -> Path:
    if not ref.startswith("http"):
        path = Path(ref)
        return path if path.is_absolute() else base / path
    path = cache / (hashlib.sha1(ref.encode()).hexdigest()[:16] + Path(ref.split("?")[0]).suffix)
    if not path.exists():
        # CommunityDragon augment icons come in _small and _large; the large one is sharper at 300 px
        for url in ([ref.replace("_small.", "_large."), ref] if "_small." in ref else [ref]):
            try:
                request = urllib.request.Request(url, headers={"User-Agent": "wasfun-shorts"})
                path.write_bytes(urllib.request.urlopen(request, timeout=30).read())
                break
            except OSError:
                if url == ref:
                    raise
    return path


def run(*command: str) -> None:
    subprocess.run(command, check=True)


def length(audio: Path) -> float:
    probe = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(audio)],
                           check=True, capture_output=True, text=True)
    try:
        return float(probe.stdout.strip())
    except ValueError:  # an empty file after trimming
        return 0.0


KOKORO_SCRIPT = Path(__file__).resolve().parent / "kokoro_voice.py"


def voice_cache_file(text: str, name: str, rate: str) -> Path:
    return VOICE_CACHE / (hashlib.sha1(f"{name}\n{rate}\n{text}".encode()).hexdigest()[:20] + ".mp3")


def voice(text: str, name: str, rate: str, out: Path) -> Path:
    """Voice one line and trim the silence the voice service pads it with."""
    raw = voice_cache_file(text, name, rate)
    if raw.exists() and raw.stat().st_size:
        return tidy(raw, out.with_suffix(".wav"))
    if name.startswith("kokoro:"):
        # Kokoro (Apache-2.0) runs on the Mini in a throwaway uv env; rate "+10%" is speed 1.1.
        # torch 2.16 dropped torch.jit.script, which spaCy's curated-transformers still calls (2026-12-18)
        raw.parent.mkdir(parents=True, exist_ok=True)
        partial = raw.with_suffix(".part.wav")
        speed = str(round(1 + int(rate.rstrip("%")) / 100, 2))
        subprocess.run(["uv", "run", "--python", "3.12", "--with", "kokoro", "--with", "soundfile", "--with",
                        "misaki[en]", "--with", "torch<2.16", "python", str(KOKORO_SCRIPT), name.split(":", 1)[1], speed, text, str(partial)],
                       check=True)
        run("ffmpeg", "-v", "error", "-y", "-i", str(partial), str(raw))
        partial.unlink()
    elif shutil.which("edge-tts"):
        raw.parent.mkdir(parents=True, exist_ok=True)
        partial = raw.with_suffix(".part.mp3")
        command = ["edge-tts", "--voice", name, f"--rate={rate}", "--text", text, "--write-media", str(partial)]
        # the voice service drops about half of first connections from the Mac mini (2026-11-11); retry with backoff
        for attempt in range(8):
            if subprocess.run(command).returncode == 0 and partial.exists() and partial.stat().st_size:
                partial.replace(raw)
                break
            time.sleep(min(2 ** attempt, 20))
        else:
            raise SystemExit(f"edge-tts failed 8 times for: {text}")
    elif shutil.which("say"):
        raw = out.with_suffix(".aiff")
        run("say", "-v", "Meijia", "-o", str(raw), text)
    else:
        raise SystemExit("no voice: install edge-tts (pip install edge-tts) or run on macOS")
    return tidy(raw, out.with_suffix(".wav"))


TRIM = "silenceremove=start_periods=1:start_threshold=-45dB"
# a pause inside a line longer than PAUSE seconds is cut down to PAUSE (voices rest about a second after ？ and 。)
PAUSE = 0.35
SQUEEZE = f"silenceremove=stop_periods=-1:stop_duration={PAUSE}:stop_threshold=-45dB"


def tidy(raw: Path, target: Path) -> Path:
    """Trim the silence a voice pads a line with, and shorten long pauses inside it."""
    run("ffmpeg", "-y", "-v", "error", "-i", str(raw), "-af", f"{TRIM},areverse,{TRIM},areverse,{SQUEEZE}",
        "-ar", "44100", "-ac", "1", str(target))
    if length(target) < 0.3:  # nothing but silence (a stub voice): keep the original length
        run("ffmpeg", "-y", "-v", "error", "-i", str(raw), "-ar", "44100", "-ac", "1", str(target))
    return target


def render(board: dict, out: Path, font: Path, work: Path, base: Path) -> None:
    from PIL import Image, ImageDraw, ImageFilter, ImageFont

    cache = work / "art"
    cache.mkdir(parents=True, exist_ok=True)
    huge, big, mid, small, tiny = (ImageFont.truetype(str(font), size) for size in (150, 96, 72, 50, 38))
    name_faces = [ImageFont.truetype(str(font), size) for size in CARD_NAME_SIZES]
    headline_faces = [big] + [ImageFont.truetype(str(font), size) for size in (84, 72, 62)]
    measure = ImageDraw.Draw(Image.new("RGB", (8, 8)))

    def headline_face(title: str):
        """The largest face that keeps a headline on one line (a second line would sit on the footage)."""
        return next((face for face in headline_faces if measure.textlength(title, font=face) <= SAFE_RIGHT - SAFE_LEFT),
                    headline_faces[-1])
    art = lambda ref: Image.open(fetch(ref, cache, base))  # noqa: E731

    header = [spoken(line) for line in board.get("header", [])]
    # background: the art, darkened, a little larger than the frame so it can drift; plain black under a header
    if header:
        bg = Image.new("RGB", (W + 160, H + 160), (0, 0, 0))
    else:
        bg = art(board["background"]).convert("RGB")
        scale = max((W + 160) / bg.width, (H + 160) / bg.height)
        bg = bg.resize((int(bg.width * scale) + 1, int(bg.height * scale) + 1)).filter(ImageFilter.GaussianBlur(4))
        bg = Image.blend(bg, Image.new("RGB", bg.size, INK), 0.5)
    shade = Image.new("L", (1, H), 0)
    for y in range(H):  # darker at the top (headline) and from the caption down
        shade.putpixel((0, y), int(150 * max(0.0, 1 - y / 420) + 190 * max(0.0, min(1.0, (y - 1080) / 380))))
    shade = shade.resize((W, H))
    black = Image.new("RGB", (W, H), (0, 0, 0))

    def wrap(draw, text: str, face, width: int) -> list[str]:
        # balanced, not greedy: greedy filled the first line and left 「跑速多 / 20%」 on a card (2026-11-21)
        return balanced(text, lambda value: draw.textlength(value, font=face), width)

    def centered(draw, y: int, text: str, face, fill, stroke: int = 5, marks=(), hot=GOLD, bottom: int | None = None) -> int:
        """Lines centred in the safe width from `y` down, or, with `bottom`, ending there (beside the like column)."""
        lines = balanced(text, lambda value: draw.textlength(value, font=face), SAFE_RIGHT - SAFE_LEFT)
        if bottom is not None:
            left, right = text_span(0, bottom)
            lines = balanced(text, lambda value: draw.textlength(value, font=face), right - left)
            heights = [draw.textbbox((0, 0), line, font=face)[3] - draw.textbbox((0, 0), line, font=face)[1] for line in lines]
            y = bottom - sum(heights) - 26 * (len(lines) - 1)
        else:
            left, right = SAFE_LEFT, SAFE_RIGHT
        for line in lines:
            box = draw.textbbox((0, 0), line, font=face)
            x = left + (right - left - draw.textlength(line, font=face)) // 2
            for run_text, coloured in segments(line, list(marks)):
                colour = hot + tuple(fill[3:]) if coloured else fill
                draw.text((x, y), run_text, font=face, fill=colour, stroke_width=stroke, stroke_fill=(0, 0, 0))
                x += draw.textlength(run_text, font=face)
            y += box[3] - box[1] + 26
        return y

    def card_image(card: dict, grow: float = 1.0, row: list[str] | None = None):
        width, height = int(310 * grow), int(470 * grow)
        image = Image.new("RGBA", (width, height), (0, 0, 0, 0))
        draw = ImageDraw.Draw(image)
        draw.rounded_rectangle((0, 0, width - 1, height - 1), radius=28, fill=(18, 20, 40, 235), outline=(190, 160, 255, 255), width=5)
        size = int(210 * grow)
        icon = art(card["image"]).convert("RGBA").resize((size, size))
        image.alpha_composite(icon, ((width - size) // 2, int(40 * grow)))
        face, wrapped = card_names(row or [card["name"]], name_faces, width - 20)
        lines = wrapped[(row or [card["name"]]).index(card["name"])]
        draw.multiline_text((width // 2, int(350 * grow)), "\n".join(lines), font=face, fill=WHITE, anchor="mm", align="center", spacing=4)
        return image

    riot_faces: dict[tuple, ImageFont.FreeTypeFont] = {}

    def riot_face(kind: str, size: float):
        key = (kind, round(size))
        if key not in riot_faces:
            riot_faces[key] = ImageFont.truetype(str(fetch(RIOT_FONTS[kind], cache, base)), max(1, round(size)))
        return riot_faces[key]

    def atlas_part(box: tuple[int, int, int, int]):
        return art(RIOT_ATLAS).convert("RGBA").crop(box)

    def nine_slice(part, width: int, height: int, edge: int):
        """Stretch a frame to width x height keeping its `edge`-pixel border unscaled."""
        out_image = Image.new("RGBA", (width, height), (0, 0, 0, 0))
        pw, ph = part.size
        xs_, ys_ = (0, edge, pw - edge, pw), (0, edge, ph - edge, ph)
        tx, ty = (0, edge, width - edge, width), (0, edge, height - edge, height)
        for row in range(3):
            for col in range(3):
                piece = part.crop((xs_[col], ys_[row], xs_[col + 1], ys_[row + 1]))
                size = (tx[col + 1] - tx[col], ty[row + 1] - ty[row])
                if size[0] > 0 and size[1] > 0:
                    out_image.alpha_composite(piece.resize(size), (tx[col], ty[row]))
        return out_image

    def tinted(image, colour: tuple[int, int, int]):
        r_, g_, b_, a_ = image.split()
        r_, g_, b_ = (band.point(lambda v, c=c: v * c // 255) for band, c in zip((r_, g_, b_), colour))
        return Image.merge("RGBA", (r_, g_, b_, a_))

    def riot_card_image(card: dict, width: int):
        """Riot's own pick-screen card (layers, layout, fonts and colours from the game files), with its reroll
        button underneath. Returns the image and where the card's own top-left corner sits inside it."""
        k = 2  # drawn at twice the size, then scaled down for clean edges
        s = width / RIOT_SLOT[0] * k
        margin, below = RIOT_GLOW_MARGIN, 80
        sw, sh = round(RIOT_SLOT[0] * s), round(RIOT_SLOT[1] * s)
        ox = oy = round(margin * s)
        image = Image.new("RGBA", (sw + 2 * ox, oy + sh + round(below * s)), (0, 0, 0, 0))
        bg_ref, frame_ref, sheen_ref, sheen_alpha = riot_card_files(card["rarity"])
        if sheen_ref:
            sheen = art(sheen_ref).convert("RGBA")
            # the 1024 px sheen has the same pixel density as the frame's 312 x 512 content
            size = (round(sheen.width * RIOT_SLOT[0] / 312 * s), round(sheen.height * RIOT_SLOT[1] / 512 * s))
            sheen = sheen.resize(size, Image.LANCZOS)
            sheen.putalpha(sheen.getchannel("A").point(lambda a: int(a * sheen_alpha)))
            layer = Image.new("RGBA", image.size, (0, 0, 0, 0))
            layer.paste(sheen, (ox + sw // 2 - size[0] // 2, oy + sh // 2 - size[1] // 2))
            image.alpha_composite(layer)
        for ref in (bg_ref, frame_ref):
            image.alpha_composite(art(ref).convert("RGBA").crop((100, 0, 412, 512)).resize((sw, sh), Image.LANCZOS), (ox, oy))
        box = lambda name: [round(v * s) for v in RIOT_BOXES[name]]  # noqa: E731
        ix, iy, iw, _ = box("icon")
        image.alpha_composite(art(card["image"]).convert("RGBA").resize((iw, iw), Image.LANCZOS), (ox + ix, oy + iy))
        draw = ImageDraw.Draw(image)
        text = spoken(card.get("text", ""))
        kind = riot_font_kind(card["name"] + text, board.get("card_font", "cjk"))
        nx, ny, nw, nh = box("name")
        name_face = riot_face(kind, RIOT_SIZES["name"] * RIOT_POINT * s)
        while draw.textlength(card["name"], font=name_face) > nw and name_face.size > 8:
            name_face = riot_face(kind, name_face.size - 1)
        draw.text((ox + nx + nw / 2, oy + ny + nh), card["name"], font=name_face, fill=RIOT_INK + (255,), anchor="md",
                  stroke_width=max(1, round(s)), stroke_fill=(0, 0, 0, 153))
        tags = card.get("tags", [])
        if tags:
            tag_face = riot_face(kind, RIOT_SIZES["tag"] * RIOT_POINT * s)
            _, ty, tw, th = box("tag")
            frame_part = tinted(atlas_part(TAG_FRAME_BOX), TAG_FILL)
            widths = [max(tw, round(draw.textlength(tag, font=tag_face) + 12 * s)) for tag in tags]
            gap = round(4 * s)
            x = ox + sw // 2 - (sum(widths) + gap * (len(tags) - 1)) // 2
            for tag, tag_w in zip(tags, widths):
                image.alpha_composite(nine_slice(frame_part.resize((64 * k, 16 * k)), tag_w, th, 4 * k), (x, oy + ty))
                draw.text((x + tag_w / 2, oy + ty + th / 2), tag, font=tag_face, fill=TAG_INK + (255,), anchor="mm")
                x += tag_w + gap
        if text:
            tx, ty, tw, _ = box("text")
            text_face = riot_face(kind, RIOT_TEXT_EM * s)
            line_h = RIOT_LINE * s
            icon_size = round(line_h * 0.8)
            lines = riot_wrap(riot_markup(text), lambda value: draw.textlength(value, font=text_face), icon_size, tw)
            y = oy + ty
            for line in lines:
                pieces = [piece for piece in line]
                if pieces and pieces[-1][0] == "text":
                    pieces[-1] = ("text", pieces[-1][1].rstrip(), pieces[-1][2])
                used = sum(icon_size if piece[0] == "icon" else draw.textlength(piece[1], font=text_face) for piece in pieces)
                x = ox + tx + (tw - used) / 2
                for piece in pieces:
                    if piece[0] == "icon":
                        group = "gameplay" if piece[1] in GAMEPLAY_ICONS else "statsicon"
                        icon = art(TEXT_ICON.format(group, piece[1])).convert("RGBA").resize((icon_size, icon_size), Image.LANCZOS)
                        image.alpha_composite(icon, (round(x), round(y + (line_h - icon_size) / 2)))
                        x += icon_size
                        continue
                    colour = tuple(piece[2]) if len(piece[2]) == 4 else tuple(piece[2]) + (255,)
                    draw.text((x, y + line_h / 2), piece[1], font=text_face, fill=colour, anchor="lm")
                    x += draw.textlength(piece[1], font=text_face)
                y += line_h
        rx, ry, rw, rh = box("reroll")
        image.alpha_composite(atlas_part(REROLL_BOX).resize((rw, rh), Image.LANCZOS), (ox + rx, oy + ry))
        return image.resize((image.width // k, image.height // k), Image.LANCZOS), (ox // k, oy // k)

    def app_badge_image(tier: str, scale: float):
        """wasfun.app's tier badge as the overlay draws it (overlay.css .badge): ring, dark face, glowing letter."""
        look, k = app_tier_look(tier), 2
        bw, bh = round(APP_BADGE[0] * scale * k), round(APP_BADGE[1] * scale * k)
        pad, radius, border = round(14 * scale * k), round(12 * scale * k), max(1, round(look["border"] * scale * k))
        image = Image.new("RGBA", (bw + 2 * pad, bh + 2 * pad), (0, 0, 0, 0))
        shape = (pad, pad, pad + bw - 1, pad + bh - 1)
        if look["glow"][3]:
            glow = Image.new("RGBA", image.size, (0, 0, 0, 0))
            ImageDraw.Draw(glow).rounded_rectangle(shape, radius=radius, fill=look["glow"])
            image.alpha_composite(glow.filter(ImageFilter.GaussianBlur(pad / 2)))
        hi, mid_, lo = look["ring"]
        ramp = Image.new("RGBA", (1, bh))
        for y in range(bh):
            f = y / max(1, bh - 1)
            a, b, t_ = (hi, mid_, f * 2) if f < 0.5 else (mid_, lo, f * 2 - 1)
            ramp.putpixel((0, y), tuple(int(a[i] + (b[i] - a[i]) * t_) for i in range(3)) + (255,))
        mask = Image.new("L", image.size, 0)
        ImageDraw.Draw(mask).rounded_rectangle(shape, radius=radius, fill=255)
        ring = Image.new("RGBA", image.size, (0, 0, 0, 0))
        ring.paste(ramp.resize((bw, bh)), (pad, pad))
        image.paste(ring, (0, 0), mask)
        draw = ImageDraw.Draw(image)
        draw.rounded_rectangle((pad + border, pad + border, pad + bw - 1 - border, pad + bh - 1 - border),
                               radius=max(1, radius - border), fill=(13, 11, 20, 255))
        face = ImageFont.truetype(str(fetch(OSWALD, cache, base)), round(40 * scale * k))
        face.set_variation_by_axes([600])
        centre = (pad + bw / 2, pad + bh / 2)
        if look["glow"][3]:
            letter_glow = Image.new("RGBA", image.size, (0, 0, 0, 0))
            ImageDraw.Draw(letter_glow).text(centre, tier, font=face, fill=look["glow"][:3] + (255,), anchor="mm")
            image.alpha_composite(letter_glow.filter(ImageFilter.GaussianBlur(4 * scale * k)))
        draw.text(centre, tier, font=face, fill=look["ink"] + (255,), anchor="mm")
        return image.resize((image.width // k, image.height // k), Image.LANCZOS), pad // k

    def graphic_image(graphic: dict):
        """Icon → red arrow → result, the reference short's way of explaining an effect over footage."""
        icon = art(graphic["image"]).convert("RGBA").resize((170, 170))
        text = spoken(graphic.get("text", ""))
        room = SAFE_RIGHT - SAFE_LEFT - 80 - (icon.width + 36 + 130 + 28)
        face, lines = fit_lines(text, (mid, small, tiny), measure, room)
        text_width = int(max(measure.textlength(line, font=face) for line in lines))
        total = icon.width + 36 + 130 + 28 + text_width
        image = Image.new("RGBA", (min(SAFE_RIGHT - SAFE_LEFT, total + 80), 240), (0, 0, 0, 0))
        draw = ImageDraw.Draw(image)
        draw.rounded_rectangle((0, 0, image.width - 1, 239), radius=34, fill=(8, 10, 22, 175))
        x, middle = 40, 120
        image.alpha_composite(icon, (x, middle - icon.height // 2))
        x += icon.width + 36
        draw.polygon([(x, middle - 20), (x + 72, middle - 20), (x + 72, middle - 46), (x + 130, middle),
                      (x + 72, middle + 46), (x + 72, middle + 20), (x, middle + 20)], fill=HOT + (255,))
        x += 130 + 28
        step = int(face.size * 1.15)
        for row, line in enumerate(lines):
            y = middle + (row - (len(lines) - 1) / 2) * step
            draw.text((x, y), line, font=face, fill=GOLD + (255,), anchor="lm", stroke_width=5, stroke_fill=(0, 0, 0, 255))
        return image

    def build_image(build: dict):
        """The build as a row of item icons with their names, over the top of the footage."""
        items = build["items"]
        gap = 18
        size = min(140, (SAFE_RIGHT - SAFE_LEFT - 60 - (len(items) - 1) * gap) // len(items))
        width = len(items) * size + (len(items) - 1) * gap + 60
        title = spoken(build.get("title", ""))
        top = 84 if title else 30
        measure = ImageDraw.Draw(Image.new("RGBA", (1, 1)))
        labels = [item_label(spoken(item.get("name", "")), lambda value: measure.textlength(value, font=tiny), size + gap)
                  for item in items]
        label_face = tiny
        for label_size in (32, 28, 24):  # a long English word under its icon: shrink until names keep a gap
            if all(measure.textlength(line, font=label_face) <= size for label in labels for line in label):
                break
            label_face = ImageFont.truetype(str(font), label_size)
            labels = [item_label(spoken(item.get("name", "")), lambda value: measure.textlength(value, font=label_face), size)
                      for item in items]
        rows = max(len(label) for label in labels)
        image = Image.new("RGBA", (width, top + size + 40 + 42 * rows), (0, 0, 0, 0))
        draw = ImageDraw.Draw(image)
        draw.rounded_rectangle((0, 0, width - 1, image.height - 1), radius=30, fill=(8, 10, 22, 215), outline=(214, 180, 110, 255), width=4)
        if title:
            draw.text((width // 2, 44), title, font=small, fill=GOLD + (255,), anchor="mm")
        for index, (item, label) in enumerate(zip(items, labels)):
            x = 30 + index * (size + gap)
            image.alpha_composite(art(item["image"]).convert("RGBA").resize((size, size)), (x, top))
            for row, line in enumerate(label):
                draw.text((x + size // 2, top + size + 38 + 42 * row), line, font=label_face, fill=WHITE + (255,), anchor="mm")
        return image

    def hook_image(hook: dict):
        """One augment card, big, over the footage: icon, name, what it does, and a claim line."""
        width = RAIL_LEFT - SAFE_LEFT
        image = Image.new("RGBA", (width, 1000), (0, 0, 0, 0))
        draw = ImageDraw.Draw(image)
        draw.rounded_rectangle((0, 0, width - 1, 999), radius=40, fill=(12, 14, 30, 238), outline=(214, 180, 110, 255), width=8)
        icon = art(hook["image"]).convert("RGBA").resize((300, 300))
        image.alpha_composite(icon, ((width - 300) // 2, 50))
        draw.text((width // 2, 420), spoken(hook["name"]), font=big, fill=GOLD + (255,), anchor="mm")
        y = 510
        for line in wrap(draw, spoken(hook.get("text", "")), small, width - 100)[:4]:
            draw.text((width // 2, y), line, font=small, fill=WHITE + (255,), anchor="mt")
            y += 66
        claim = spoken(hook.get("claim", ""))
        if claim:
            draw.text((width // 2, 900), claim, font=big, fill=WHITE + (255,), anchor="mm", stroke_width=6, stroke_fill=(0, 0, 0, 255))
        return image

    def header_image(lines: list[str]):
        """The fixed title: a white line over a bigger yellow one, each fitted to the width."""
        image = Image.new("RGBA", (W, BAND_BOX[1]), (0, 0, 0, 0))
        draw = ImageDraw.Draw(image)
        sizes, colours = ([72, 120] if len(lines) > 1 else [120]), ([WHITE, YELLOW] if len(lines) > 1 else [YELLOW])
        y = SAFE_TOP
        for line, size, colour in zip(lines, sizes, colours):
            face = ImageFont.truetype(str(font), size)
            while draw.textlength(line, font=face) > SAFE_RIGHT - SAFE_LEFT and size > 40:
                size -= 4
                face = ImageFont.truetype(str(font), size)
            box = draw.textbbox((0, 0), line, font=face, stroke_width=8)
            draw.text(((W - draw.textlength(line, font=face)) // 2, y - box[1]), line, font=face, fill=colour + (255,),
                      stroke_width=8, stroke_fill=(0, 0, 0, 255))
            y += box[3] - box[1] + 18
        return image

    def faded(image, alpha: float):
        if alpha >= 1:
            return image
        out_image = image.copy()
        out_image.putalpha(out_image.getchannel("A").point(lambda a: int(a * alpha)))
        return out_image

    scenes = [*board["scenes"], *([{**board["end"], "sub": board["end"].get("line", "")}] if board.get("end") else [])]
    plans, start = [], 0.0
    for index, scene in enumerate(scenes):
        text = spoken(scene.get("say", ""))
        track = voice(text, board.get("voice", "zh-TW-HsiaoChenNeural"), board.get("rate", "+15%"), work / f"say{index}") if text else None
        said = length(track) if track else 0.0
        seconds = said + 0.15 + float(scene.get("hold", 0)) + float(scene.get("countdown", 0))
        plan = {"scene": scene, "said": said, "track": track, "start": start}
        if scene.get("kind") == "screen":
            folder = fetch(scene["capture"], cache, base)
            capture = json.loads((folder / "capture.json").read_text(encoding="utf-8"))
            plan["capture"] = capture
            plan["pages"] = [Image.open(folder / name).convert("RGB") for name in capture["states"]]
            seconds = max(seconds, screen_timeline(len(capture["taps"]))[2])
        if scene.get("kind") == "art":
            seconds = max(seconds, float(scene.get("seconds", 0)))
            picture, (_, _, box_w, box_h) = art(scene["image"]).convert("RGB"), CLIP_BOX
            fit = max(box_w / picture.width, box_h / picture.height) * ART_ZOOM  # covers the box even fully zoomed in
            plan["art"] = picture.resize((int(picture.width * fit) + 1, int(picture.height * fit) + 1))
        if scene.get("kind") == "still":
            seconds = max(seconds, float(scene.get("seconds", 0)))
            picture, (_, _, box_w, box_h) = art(scene["image"]).convert("RGB"), (BAND_BOX if header else CLIP_BOX)
            fit = min(box_w / picture.width, box_h / picture.height)  # whole, never cropped
            canvas = Image.new("RGB", (int(box_w * ART_ZOOM) + 1, int(box_h * ART_ZOOM) + 1), (0, 0, 0))
            picture = picture.resize((int(picture.width * fit * ART_ZOOM), int(picture.height * fit * ART_ZOOM)), Image.LANCZOS)
            canvas.paste(picture, ((canvas.width - picture.width) // 2, (canvas.height - picture.height) // 2))
            plan["art"], plan["tag"] = canvas, STILL_TAG
        if scene.get("kind") == "clip":
            if "seconds" in scene and seconds > float(scene["seconds"]):
                # the footage plays on past the board's "seconds", so a multikill run checked by
                # shorts_taste_check.py no longer matches what is on screen
                print(f"WARN scene {index}: voice line {seconds:.2f} s runs past its seconds {scene['seconds']}", file=sys.stderr)
            seconds = max(seconds, float(scene.get("seconds", 0)))
            card = scene.get("card")
            if card:
                plan["card_icon"] = art(card["image"]).convert("RGBA").resize((150, 150))
            if scene.get("graphic"):
                plan["graphic_art"] = graphic_image(scene["graphic"])
            if scene.get("hook"):
                plan["hook_art"] = hook_image(scene["hook"])
            if scene.get("overlay"):
                plan["overlay_art"] = art(scene["overlay"]["image"]).convert("RGBA")
                plan["overlay_at"] = overlay_spot(plan["overlay_art"])
            if scene.get("sticker"):
                plan["sticker_art"] = art(scene["sticker"]["image"]).convert("RGBA").resize((300, 300))
            if scene.get("build"):
                plan["build_art"] = build_image(scene["build"])
        if scene.get("kind") == "cards" and all("rarity" in card for card in scene["cards"]):
            width, plan["xs"] = riot_row(len(scene["cards"]))
            plan["width"], plan["riot"] = width, True
            body = lambda w: (w, round(RIOT_SLOT[1] * w / RIOT_SLOT[0]))  # noqa: E731
            plan["body"], plan["chosen_body"] = body(width), body(round(width * 1.08))
            plan["cards"], plan["pads"] = zip(*(riot_card_image(card, width) for card in scene["cards"]))
            if "reveal" in scene:
                plan["chosen"], plan["chosen_pad"] = riot_card_image(scene["cards"][scene["reveal"]], round(width * 1.08))
            app = scene.get("app")
            if app:
                scale = width / RIOT_SLOT[0] * 1.25
                plan["badges"] = [app_badge_image(tier, scale) for tier in app["tiers"]]
                plan["badge_lift"] = round(APP_BADGE_LIFT * width / RIOT_SLOT[0])
        elif scene.get("kind") == "cards":
            grow = card_row(len(scene["cards"]))[0] / 310
            plan["width"], plan["xs"] = card_row(len(scene["cards"]))
            row = [card["name"] for card in scene["cards"]]
            plan["cards"] = [card_image(card, grow, row) for card in scene["cards"]]
            plan["pads"], plan["body"] = [(0, 0)] * len(plan["cards"]), plan["cards"][0].size
            if "reveal" in scene:
                plan["chosen"], plan["chosen_pad"] = card_image(scene["cards"][scene["reveal"]], grow * 1.18, row), (0, 0)
                plan["chosen_body"] = plan["chosen"].size
        elif scene.get("images"):
            side = icon_grid(len(scene["images"]))[0]
            plan["icons"] = [art(ref).convert("RGBA").resize((side, side)) for ref in scene["images"]]
        seconds = max(seconds, 1.2)
        shown = spoken(scene.get("sub") or "") or text
        pages = [shown] if scene is scenes[-1] and board.get("end") else chunks(shown, int(board.get("caption_width", 13)))  # the end card's line stays whole
        plan["subs"] = timed(pages, said or seconds) if shown else []
        plan["marks"] = marked(scene.get("sub") or scene.get("say", ""))
        plan["seconds"] = seconds
        plans.append(plan)
        start += seconds
    total = start
    if board.get("game_audio"):
        for plan, at in zip(plans, audio_offsets([plan["scene"] for plan in plans], [plan["seconds"] for plan in plans])):
            plan["game_at"] = at
    title_art = header_image(header) if header else None

    def caption(draw, plan: dict, t: float) -> None:
        current = next((piece for begin, end, piece in plan["subs"] if begin <= t < end), "")
        if not current and plan["subs"] and t >= plan["subs"][-1][1] and not plan["scene"].get("countdown"):
            current = plan["subs"][-1][2]
        if current and not (plan["scene"].get("card") or plan["scene"].get("hook")):  # a card takes the caption's place
            centered(draw, 0, current, mid, WHITE, stroke=7, marks=plan["marks"], bottom=SAFE_BOTTOM)

    def place(frame, image, x: float, y: float) -> None:
        """alpha_composite that lets the image hang off the frame's edges."""
        x, y = round(x), round(y)
        left, upper = max(0, -x), max(0, -y)
        if left >= image.width or upper >= image.height:
            return
        frame.alpha_composite(image.crop((left, upper, image.width, image.height)) if left or upper else image, (x + left, y + upper))

    def draw_cards(frame, draw, plan: dict, t: float, top: int) -> None:
        scene, cards, pads = plan["scene"], plan["cards"], plan["pads"]
        width, xs, (_, body_h) = plan["width"], plan["xs"], plan["body"]
        badges = plan.get("badges")
        if badges:  # room for the wasfun.app badges above the cards
            top += max(image.height - 2 * pad for image, pad in badges) + plan["badge_lift"]
        reveal = scene.get("reveal")
        bodies = []  # where each card's own top-left corner is, and how visible it is
        for index, card in enumerate(cards):
            enter = ease((t - 0.08 * index) / 0.28)
            x, y = xs[index], top + int(90 * (1 - enter))
            alpha = enter if reveal is None else (1 - 0.65 * ease(t / 0.3) if index != reveal else 1.0)
            bodies.append((x + width / 2, y, alpha, width, body_h))
            if reveal is None or index != reveal:
                place(frame, faded(card, alpha), x - pads[index][0], y - pads[index][1])
        if reveal is not None:
            pop = ease(t / 0.3)
            chosen, (chosen_w, chosen_h) = plan["chosen"], plan["chosen_body"]
            centre = (min(SAFE_RIGHT - chosen_w / 2, max(SAFE_LEFT + chosen_w / 2, xs[reveal] + width / 2)) if pop >= 1
                      else xs[reveal] + width / 2)
            if pop >= 1:
                x, y = centre - chosen_w / 2, top - (chosen_h - body_h) / 2
                place(frame, chosen, x - plan["chosen_pad"][0], y - plan["chosen_pad"][1])
                bodies[reveal] = (centre, y, 1.0, chosen_w, chosen_h)
            else:
                place(frame, cards[reveal], xs[reveal] - pads[reveal][0], top - pads[reveal][1])
            if pop >= 1 and not plan.get("riot"):
                draw.rounded_rectangle((x - 4, y - 4, x + chosen_w + 3, y + chosen_h + 3), radius=32, outline=GOLD + (255,), width=8)
                if scene.get("badge"):
                    bx, by = x + chosen_w - 30, y + 20
                    draw.ellipse((bx - 78, by - 78, bx + 78, by + 78), fill=GOLD + (255,), outline=(0, 0, 0, 255), width=5)
                    draw.text((bx, by), scene["badge"], font=mid, fill=(20, 16, 0, 255), anchor="mm")
        if badges:
            shown = ease((t - float(scene["app"].get("at", 0))) / 0.25)
            for (image, pad), (centre, y, alpha, _, _) in zip(badges, bodies):
                if shown * alpha > 0:
                    place(frame, faded(image, shown * alpha), centre - image.width / 2, y - plan["badge_lift"] - (image.height - pad))
        if reveal is not None:
            chips = scene.get("chips", [])
            if chips and plan["said"]:
                shown_chips = chips[: int(len(chips) * min(1.0, t / (plan["said"] * 0.9)) + 0.999)] if t > 0.3 else []
                # under the chosen card and its reroll button, above the caption, left of the like column
                below = plan["chosen_body"][1] - (plan["chosen_body"][1] - body_h) / 2
                if plan.get("riot"):
                    below += 80 * plan["width"] / RIOT_SLOT[0]
                chip_x, chip_y = SAFE_LEFT, int(top + below + 24)
                for chip in shown_chips:
                    width = int(draw.textlength(chip, font=small)) + 56
                    if chip_x + width > RAIL_LEFT:
                        chip_x, chip_y = SAFE_LEFT, chip_y + 100
                    draw.rounded_rectangle((chip_x, chip_y, chip_x + width, chip_y + 80), radius=40, fill=(255, 214, 92, 235))
                    draw.text((chip_x + width // 2, chip_y + 40), chip, font=small, fill=(20, 16, 0, 255), anchor="mm")
                    chip_x += width + 20
        count = float(scene.get("countdown", 0))
        left = plan["seconds"] - t
        if count and left <= count:
            draw.text(((SAFE_LEFT + RAIL_LEFT) // 2, top + 640), str(max(1, int(left + 0.999))), font=huge, fill=GOLD + (255,),
                      anchor="mm", stroke_width=8, stroke_fill=(0, 0, 0, 255))
            draw.rounded_rectangle((SAFE_LEFT + 40, top + 760, SAFE_LEFT + 40 + int(720 * left / count), top + 780), radius=10,
                                   fill=GOLD + (255,))

    def draw_screen(plan: dict, t: float):
        capture, pages = plan["capture"], plan["pages"]
        taps = capture["taps"]
        tap_times, verdict, _ = screen_timeline(len(taps))
        centre = lambda box: box["y"] + box["h"] / 2 - 980  # noqa: E731
        state, cam, ripple = 0, centre(taps[0]["before"]), None
        for index, tap in enumerate(taps):
            at = tap_times[index]
            if at <= t < at + 0.25:
                ripple = (tap["before"]["x"] + tap["before"]["w"] / 2, tap["before"]["y"] + tap["before"]["h"] / 2, (t - at) / 0.25)
            if t < at + 0.25:
                break
            state, ripple = index + 1, None
            cam += tap["after"]["y"] - tap["before"]["y"]
            target = centre(taps[index + 1]["before"]) if index + 1 < len(taps) else capture["take"]["y"] - 430
            span = VERDICT_PAN if index + 1 == len(taps) else 0.45
            cam += (target - cam) * ease((t - at - 0.35) / span)
        page = pages[state]
        cam = int(max(0, min(page.height - H, cam)))
        frame = page.crop((0, cam, W, cam + H)).convert("RGBA")
        draw = ImageDraw.Draw(frame)
        if ripple:
            x, y, k = ripple[0], ripple[1] - cam, ripple[2]
            r = 40 + 90 * k
            draw.ellipse((x - r, y - r, x + r, y + r), outline=(255, 255, 255, int(255 * (1 - k))), width=10)
            draw.ellipse((x - 34, y - 34, x + 34, y + 34), fill=(255, 255, 255, int(170 * (1 - k))))
        if t >= verdict:
            box = capture["take"]
            pulse = 0.5 + 0.5 * abs(((t - verdict) * 1.6) % 2 - 1)
            draw.rounded_rectangle((box["x"] - 8, box["y"] - cam - 8, box["x"] + box["w"] + 8, box["y"] - cam + box["h"] + 8),
                                   radius=30, outline=GOLD + (int(255 * pulse),), width=10)
        return frame

    cx, cy, cw, ch = BAND_BOX if header else CLIP_BOX
    decoders: dict[str, dict] = {}

    def clip_frame(scene: dict, fresh: bool):
        """The next frame of the scene's footage; the last one again once the footage runs out."""
        source = str(fetch(scene["clip"], cache, base))
        state = decoders.get(source)
        if state is None or (fresh and "from" in scene):
            if state:
                state["proc"].kill()
            crop = f"crop='min(iw,ih*{cw}/{ch})':ih,scale={cw}:{ch},fps={FPS}"
            proc = subprocess.Popen(["ffmpeg", "-v", "error", "-ss", str(scene.get("from", 0)), "-i", source, "-vf", crop,
                                     "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
            state = decoders[source] = {"proc": proc, "last": None}
        raw = state["proc"].stdout.read(cw * ch * 3)
        if len(raw) == cw * ch * 3:
            state["last"] = Image.frombytes("RGB", (cw, ch), raw)
        if state["last"] is None:
            raise SystemExit(f"no frames in {source} from {scene.get('from', 0)} s")
        return state["last"]

    banner_art: dict[str, Image.Image] = {}

    def banner_image(text: str):
        if text not in banner_art:
            box = ImageDraw.Draw(Image.new("RGBA", (1, 1))).textbbox((0, 0), text, font=huge, stroke_width=12)
            art_image = Image.new("RGBA", (box[2] - box[0] + 40, box[3] - box[1] + 40), (0, 0, 0, 0))
            ImageDraw.Draw(art_image).text((20 - box[0], 20 - box[1]), text, font=huge, fill=GOLD + (255,),
                                           stroke_width=12, stroke_fill=(120, 20, 10))
            banner_art[text] = art_image
        return banner_art[text]

    def draw_art(frame, plan: dict, t: float) -> None:
        """The illustration cropped to the footage box, pushing in, with its tag (AI or screenshot) on its lower-right corner."""
        picture, zoom = plan["art"], art_zoom(t, plan["seconds"]) / ART_ZOOM
        width, height = int(picture.width * zoom), int(picture.height * zoom)
        left, top = (width - cw) // 2, (height - ch) // 2
        frame.paste(picture.resize((width, height)).crop((left, top, left + cw, top + ch)), (cx, cy))
        stamp(frame, plan.get("tag", AI_TAG))

    def stamp(frame, tag: str, left: bool = False) -> None:
        """A small label on the footage box's lower-right (or lower-left) corner saying what the picture is."""
        tag_draw = ImageDraw.Draw(frame)
        box = tag_draw.textbbox((0, 0), tag, font=tiny)
        # on the footage's upper edge: its lower corners are under the like column and the caption
        width, height = box[2] - box[0] + 36, box[3] - box[1] + 28
        right = SAFE_LEFT + width if left else SAFE_RIGHT
        top = max(cy, SAFE_TOP) + 12
        tag_draw.rounded_rectangle((right - width, top, right, top + height), radius=18, fill=(0, 0, 0, 170))
        tag_draw.text((right - 18, top + height - 14), tag, font=tiny, fill=WHITE + (255,), anchor="rd")

    def draw_clip(frame, draw, plan: dict, t: float, fresh: bool) -> None:
        scene = plan["scene"]
        picture = clip_frame(scene, fresh)
        if scene.get("zoom"):
            box = zoom_box(t, scene["zoom"], cw, ch)
            if box != (0, 0, cw, ch):
                picture = picture.crop(box).resize((cw, ch), Image.BICUBIC)
        if scene.get("punches"):
            box = punch_box(t, scene["punches"], cw, ch)
            if box != (0, 0, cw, ch):
                picture = picture.crop(box).resize((cw, ch), Image.BICUBIC)
        frame.paste(picture, (cx, cy))
        graphic = scene.get("graphic")
        if graphic:
            look = graphic_look(t, float(graphic.get("at", 0.6)))
            if look:
                image = plan["graphic_art"]
                top = RAIL_TOP - image.height - 50 + int(40 * (1 - look))  # above the like column
                frame.alpha_composite(faded(image, look), ((SAFE_LEFT + SAFE_RIGHT - image.width) // 2, top))
        for banner in scene.get("banners", []):
            look = banner_look(t, float(banner["at"]))
            if look:
                image = banner_image(spoken(banner["text"]))
                fit = min(1.0, (SAFE_RIGHT - SAFE_LEFT) / image.width)
                image = faded(image.resize((int(image.width * look[0] * fit), int(image.height * look[0] * fit))), look[1])
                middle = min(cy + int(ch * 0.4), RAIL_TOP - image.height // 2)
                frame.alpha_composite(image, ((SAFE_LEFT + SAFE_RIGHT - image.width) // 2, middle - image.height // 2))
        card = scene.get("card")
        if card:
            rise = ease(t / 0.25)  # from the first frame: the card stands where the caption was
            top = SAFE_BOTTOM - 230 + int(60 * (1 - rise))  # where the caption would be, left of the like column
            panel_w = RAIL_LEFT - SAFE_LEFT
            panel = Image.new("RGBA", (panel_w, 230), (0, 0, 0, 0))
            panel_draw = ImageDraw.Draw(panel)
            panel_draw.rounded_rectangle((0, 0, panel_w - 1, 229), radius=26, fill=(12, 14, 30, 225), outline=(190, 160, 255, 255), width=4)
            panel.alpha_composite(plan["card_icon"], (26, 40))
            panel_draw.text((200, 22), card["name"], font=small, fill=GOLD + (255,))
            y = 92
            for line in wrap(panel_draw, spoken(card.get("text", "")), tiny, panel_w - 230)[:3]:
                panel_draw.text((200, y), line, font=tiny, fill=WHITE + (255,))
                y += 44
            frame.alpha_composite(faded(panel, rise), (SAFE_LEFT, top))
        if plan.get("build_art") is not None:
            look = graphic_look(t, float(scene["build"].get("at", 0.3)))
            if look:
                row = plan["build_art"]
                frame.alpha_composite(faded(row, look), ((SAFE_LEFT + SAFE_RIGHT - row.width) // 2, cy + 64 - int(30 * (1 - look))))
        if plan.get("hook_art") is not None:  # on from the first frame: the hook is already there when the video starts
            hook = plan["hook_art"]
            frame.alpha_composite(hook, (SAFE_LEFT, min(cy + (ch - hook.height) // 2, SAFE_BOTTOM - hook.height)))
        if plan.get("sticker_art") is not None:  # over the hook card's upper-right corner, or the band's
            look = sticker_look(t, float(scene["sticker"].get("at", 0.2)))
            if look:
                size = int(300 * look[0])
                sticker = faded(plan["sticker_art"].resize((size, size)), look[1])
                frame.alpha_composite(sticker, (SAFE_RIGHT - 180 - size // 2, max(cy, SAFE_TOP) + 20 + 150 - size // 2))

    video = work / "video.mp4"
    encoder = subprocess.Popen(["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS),
                                "-i", "-", "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-pix_fmt", "yuv420p", str(video)],
                               stdin=subprocess.PIPE)
    frames = round(total * FPS)
    index, entered = 0, -1
    shown_band = leaving = None
    for frame_no in range(frames):
        now = frame_no / FPS
        while index + 1 < len(plans) and now >= plans[index + 1]["start"]:
            index += 1
        plan = plans[index]
        fresh, entered = index != entered, index
        scene, t = plan["scene"], now - plan["start"]
        if scene.get("kind") == "screen":
            frame = draw_screen(plan, t)
        else:
            drift = now / max(total, 1)
            frame = bg.crop((int(160 * drift), int(160 * (1 - drift)), int(160 * drift) + W, int(160 * (1 - drift)) + H)).convert("RGBA")
        frame = Image.composite(black, frame.convert("RGB"), shade).convert("RGBA")
        draw = ImageDraw.Draw(frame)
        title = spoken(scene.get("title", ""))
        # a headline that carries over from the scene before stays put instead of fading in again
        carried = index > 0 and title == spoken(plans[index - 1]["scene"].get("title", ""))
        rise = 1.0 if carried else ease(t / 0.25)
        has_art = scene.get("kind") in ("cards", "screen", "clip", "art", "still") or plan.get("icons")
        y = 300
        if scene.get("kind") == "clip":  # footage first, so a two-line headline stays on top of it
            draw_clip(frame, draw, plan, t, fresh)
        if scene.get("kind") in ("art", "still"):
            draw_art(frame, plan, t)
        # a true-size card takes the headline's place while it is up
        carded = plan.get("overlay_art") is not None and t >= float(scene["overlay"].get("at", 0))
        if title_art is not None and not carded:
            frame.alpha_composite(title_art, (0, 0))
        elif title:
            y = centered(draw, (SAFE_TOP + 60 if has_art else 620) + int(30 * (1 - rise)), title,
                         headline_face(title) if has_art else big, GOLD + (int(255 * rise),),
                         marks=marked(scene.get("title", "")), hot=HOT)
        if plan.get("overlay_art") is not None:  # over the headline too: a true-size card needs the height
            shown = ease((t - float(scene["overlay"].get("at", 0))) / 0.2)
            if shown > 0:
                art = plan["overlay_art"]
                frame.alpha_composite(faded(art, shown), plan["overlay_at"])
                if scene["overlay"].get("tag"):  # in the footage right of the card, one word per line
                    right = plan["overlay_at"][0] + art.getchannel("A").getbbox()[2]
                    words = spoken(scene["overlay"]["tag"]).split()
                    width = max(draw.textlength(word, font=tiny) for word in words) + 28
                    top, line_h = max(cy, SAFE_TOP) + 12, int(tiny.size * 1.25)
                    draw.rounded_rectangle((SAFE_RIGHT - width, top, SAFE_RIGHT, top + line_h * len(words) + 16), radius=16,
                                           fill=(0, 0, 0, int(170 * shown)))
                    for row, word in enumerate(words):
                        draw.text((SAFE_RIGHT - 14, top + 8 + row * line_h), word, font=tiny, fill=WHITE + (int(255 * shown),), anchor="ra")
                    if SAFE_RIGHT - width < right:
                        raise ValueError(f"overlay tag {scene['overlay']['tag']!r} runs into the card")
        if scene.get("kind") == "cards":
            draw_cards(frame, draw, plan, t, max(y + 70, cy + 110 if header else 520))  # below the band-top watermark and tag
            if scene.get("tag"):
                stamp(frame, scene["tag"])
            if scene.get("app", {}).get("note"):
                stamp(frame, spoken(scene["app"]["note"]), left=True)
        elif plan.get("icons") and scene.get("kind") != "clip":
            icons, labels = plan["icons"], (scene.get("labels") or []) + [""] * len(plan["icons"])
            top = max(y + 60, 620) + int(40 * (1 - rise))
            side, slots = icon_grid(len(icons))
            # one face for the whole row: the smallest any of its names needs
            label_faces = (small, tiny, tiny) if all(fit_lines(label, (small, tiny, tiny), draw, side + 60)[0] is small
                                                    for label in labels if label) else (tiny, tiny, tiny)
            for icon, label, (x, dy) in zip(icons, labels, slots):
                icon_y = top + dy
                frame.alpha_composite(icon, (x, icon_y))
                if label:  # a long name wraps under its own icon instead of running into the next one
                    face, lines = fit_lines(label, label_faces, draw, side + 60)
                    for row, line in enumerate(lines):
                        draw.text((x + side // 2, icon_y + side + 45 + row * int(face.size * 1.15)), line, font=face,
                                  fill=WHITE + (int(255 * rise),), anchor="mm", stroke_width=4, stroke_fill=(0, 0, 0))
        caption(draw, plan, t)
        if fresh:  # the scene before's last picture, frozen, is what a transition leaves from
            leaving = shown_band
        moving = transition_progress(scene, t) if index > 0 else None
        if moving and leaving is not None:
            region = (cx, cy, cx + cw, cy + ch) if header else (0, 0, W, H)
            frame.paste(transition_frame(leaving, frame.convert("RGB").crop(region), *moving), region[:2])
            draw = ImageDraw.Draw(frame)
        shown_band = frame.convert("RGB").crop((cx, cy, cx + cw, cy + ch) if header else (0, 0, W, H))
        if carded:
            pass
        elif header:  # a small mark in the footage's corner, like the studied channels' watermarks
            draw.text((SAFE_LEFT, cy + 18), "wasfun.lol", font=tiny, fill=(230, 230, 240, 200), stroke_width=3, stroke_fill=(0, 0, 0))
        else:  # the headline starts SAFE_TOP + 60 below the player's top buttons
            draw.text((SAFE_LEFT, SAFE_TOP), "wasfun.lol", font=tiny, fill=(230, 230, 240, 230), stroke_width=3, stroke_fill=(0, 0, 0))
        encoder.stdin.write(frame.convert("RGB").tobytes())
    encoder.stdin.close()
    for state in decoders.values():
        state["proc"].kill()
    if encoder.wait():
        raise SystemExit("ffmpeg could not encode the frames")

    listing = work / "audio.txt"
    game_listing = work / "game.txt"
    channels = "2" if board.get("game_audio") else "1"
    with listing.open("w", encoding="utf-8") as handle, game_listing.open("w", encoding="utf-8") as game_handle:
        for number, plan in enumerate(plans):
            padded = work / f"scene{number}.wav"
            seconds = f"{plan['seconds']:.3f}"
            source = ["-i", str(plan["track"])] if plan["track"] else ["-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono"]
            run("ffmpeg", "-y", "-v", "error", *source, "-af", "apad", "-t", seconds, "-ar", "44100", "-ac", channels, str(padded))
            handle.write(f"file '{padded}'\n")
            if board.get("game_audio"):
                # the clip's own sound from where its picture is, kept apart so its level can glide under the voice
                game_padded = work / f"game{number}.wav"
                if plan.get("game_at") is not None:
                    game = ["-ss", f"{plan['game_at']:.3f}", "-t", seconds, "-i", str(fetch(plan["scene"]["clip"], cache, base)),
                            "-map", "0:a:0"]
                else:
                    game = ["-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo"]
                run("ffmpeg", "-y", "-v", "error", *game, "-af", "apad", "-t", seconds, "-ar", "44100", "-ac", "2", str(game_padded))
                game_handle.write(f"file '{game_padded}'\n")
    loudness = ["-af", GAME_LOUDNESS, "-ar", "48000"] if board.get("game_audio") else []  # loudnorm would otherwise output 96 kHz
    music = board.get("music")
    scenes_, lengths = [plan["scene"] for plan in plans], [plan["seconds"] for plan in plans]
    cues = sound_cues(scenes_, lengths)
    if not music and not cues and not board.get("game_audio"):
        run("ffmpeg", "-y", "-v", "error", "-i", str(video), "-f", "concat", "-safe", "0", "-i", str(listing), *loudness,
            "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-shortest", "-movflags", "+faststart", str(out))
        return
    same = "aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo"
    inputs, graph, mixed = [], [f"[1:a]{same}[base]"], ["[base]"]
    if music:
        inputs += ["-stream_loop", "-1", "-i", str(fetch(music["file"], cache, base))]
        graph.append(f"[2:a]atrim=0:{total:.3f},{same},volume='{bed_expression(bed_gains(scenes_, lengths, music))}':eval=frame"
                     f"{bed_fade(total, music)}[bed]")
        mixed.append("[bed]")
    for number, (at, sound, gain) in enumerate(cues):
        inputs += ["-i", str(fetch(sound, cache, base))]
        delay = int(round(at * 1000))
        graph.append(f"[{2 + bool(music) + number}:a]{same},adelay={delay}|{delay},volume={gain:.3f}[fx{number}]")
        mixed.append(f"[fx{number}]")
    if board.get("game_audio"):
        inputs += ["-f", "concat", "-safe", "0", "-i", str(game_listing)]
        graph.append(f"[{2 + bool(music) + len(cues)}:a]{same},"
                     f"volume='{bed_expression(game_gains(scenes_, lengths, board))}':eval=frame[game]")
        mixed.append("[game]")
    final = f"amix=inputs={len(mixed)}:duration=first:normalize=0"
    if board.get("game_audio"):
        final += f",{GAME_LOUDNESS},aresample=48000"
    graph.append("".join(mixed) + final + "[mix]")
    run("ffmpeg", "-y", "-v", "error", "-i", str(video), "-f", "concat", "-safe", "0", "-i", str(listing), *inputs,
        "-filter_complex", ";".join(graph), "-map", "0:v", "-map", "[mix]",
        "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-shortest", "-movflags", "+faststart", str(out))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("command", choices=["check", "render"])
    parser.add_argument("storyboard", type=Path)
    parser.add_argument("--out", type=Path)
    parser.add_argument("--font", type=Path, help="a CJK font file (OTF/TTF/TTC)")
    parser.add_argument("--media", type=Path, help="folder that relative clip, capture and image paths resolve against")
    args = parser.parse_args()
    board = json.loads(args.storyboard.read_text(encoding="utf-8"))
    errors = check(board)
    if errors:
        print("\n".join(errors), file=sys.stderr)
        return 1
    if args.command == "check":
        print(f"OK: {args.storyboard}")
        return 0
    if not args.out or not args.font:
        parser.error("render needs --out and --font")
    with tempfile.TemporaryDirectory() as work:
        render(board, args.out, args.font, Path(work), (args.media or args.storyboard.parent).resolve())
    print(f"wrote {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
