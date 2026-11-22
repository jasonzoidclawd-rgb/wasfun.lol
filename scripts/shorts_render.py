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
"五連殺" announcement big) and holds. "sticker": {"image", "at"} pops a sticker (a Riot
emote, owner decision 2026-11-22) onto the footage's upper-right corner, over a hook card. "music": {"file", "volume", "under_voice"} lays a
looped bed under the whole film (scripts/shorts_sounds.py makes one), at "volume",
times "under_voice" in a scene with "say" or the scene's own "bed" multiplier, fading out
at the end; a scene's "sfx": [{"at", "sound", "volume"}] drops a sound effect at that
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
cards came from, since the renderer redraws them); "screen" animates a
capture made by scripts/shorts_capture_pick.mjs (taps, then the verdict); the
default is a headline with optional icons. Wrap a phrase in *asterisks* to
colour it. <image> is a URL or a path;
relative paths and captures resolve against the storyboard's folder, or
against --media when given (footage lives outside the repository). Set
"caption_width" (characters per caption, default 13) wider for English.

`check` runs every spoken and on-screen line through the shorts ledger
(scripts/shorts_ledger.py: claims, patch, banned phrases) with citations
kept; `render` strips the citations, voices each scene, and times the scene
to its audio. Voice: edge-tts when installed, otherwise macOS `say`. Needs
ffmpeg and Pillow; runs on the Mac mini, which can reach the art hosts.
"""
from __future__ import annotations

import argparse
import hashlib
import json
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
CITATION = re.compile(r"\s*\[\[c:[A-Za-z0-9_-]+\]\]")
MARKED = re.compile(r"\*([^*]+)\*")
BREAK = "，。：；！？、,.:;!? "
GOLD, WHITE, INK, HOT = (255, 214, 92), (255, 255, 255), (8, 10, 22), (255, 96, 64)
# voiced lines are kept across runs, so a rerun after the voice service fails resumes instead of starting over
VOICE_CACHE = Path.home() / ".cache" / "wasfun-shorts" / "voice"
CLIP_BOX = (0, 300, 1080, 1340)  # x, y, width, height of gameplay footage: full width, most of the height
# with a "header": title 0-20 % of the height, footage 20-79 %, black below (포베's layout, 5 of 5 of its Shorts)
BAND_BOX = (0, 384, 1080, 1140)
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


def card_row(count: int) -> tuple[int, list[int]]:
    """Card width and x positions for a row of `count` augment cards; four shrink to fit."""
    width = 310 if count <= 3 else (W - 27 * (count + 1)) // count
    gap = (W - count * width) // (count + 1)
    return width, [gap + index * (width + gap) for index in range(count)]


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
        lines += [*scene.get("labels", []), *scene.get("chips", []), *(card.get("name", "") for card in scene.get("cards", []))]
        lines += [scene.get("card", {}).get("name", ""), scene.get("card", {}).get("text", "")]
        lines += [banner.get("text", "") for banner in scene.get("banners", [])]
        lines += [scene.get("graphic", {}).get("text", "")]
        hook = scene.get("hook", {})
        lines += [hook.get("name", ""), hook.get("text", ""), hook.get("claim", "")]
        build = scene.get("build", {})
        lines += [build.get("title", ""), *(item.get("name", "") for item in build.get("items", []))]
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


def voice_cache_file(text: str, name: str, rate: str) -> Path:
    return VOICE_CACHE / (hashlib.sha1(f"{name}\n{rate}\n{text}".encode()).hexdigest()[:20] + ".mp3")


def voice(text: str, name: str, rate: str, out: Path) -> Path:
    """Voice one line and trim the silence the voice service pads it with."""
    raw = voice_cache_file(text, name, rate)
    if raw.exists() and raw.stat().st_size:
        return tidy(raw, out.with_suffix(".wav"))
    if shutil.which("edge-tts"):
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
    headline_faces = [big] + [ImageFont.truetype(str(font), size) for size in (84, 72, 62)]
    measure = ImageDraw.Draw(Image.new("RGB", (8, 8)))

    def headline_face(title: str):
        """The largest face that keeps a headline on one line (a second line would sit on the footage)."""
        return next((face for face in headline_faces if measure.textlength(title, font=face) <= W - 120), headline_faces[-1])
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

    def centered(draw, y: int, text: str, face, fill, stroke: int = 5, marks=(), hot=GOLD) -> int:
        for line in balanced(text, lambda value: draw.textlength(value, font=face), W - 120):
            box = draw.textbbox((0, 0), line, font=face)
            x = (W - draw.textlength(line, font=face)) // 2
            for run_text, coloured in segments(line, list(marks)):
                colour = hot + tuple(fill[3:]) if coloured else fill
                draw.text((x, y), run_text, font=face, fill=colour, stroke_width=stroke, stroke_fill=(0, 0, 0))
                x += draw.textlength(run_text, font=face)
            y += box[3] - box[1] + 26
        return y

    def card_image(card: dict, grow: float = 1.0):
        width, height = int(310 * grow), int(470 * grow)
        image = Image.new("RGBA", (width, height), (0, 0, 0, 0))
        draw = ImageDraw.Draw(image)
        draw.rounded_rectangle((0, 0, width - 1, height - 1), radius=28, fill=(18, 20, 40, 235), outline=(190, 160, 255, 255), width=5)
        size = int(210 * grow)
        icon = art(card["image"]).convert("RGBA").resize((size, size))
        image.alpha_composite(icon, ((width - size) // 2, int(40 * grow)))
        face = small if draw.textlength(card["name"], font=small) <= width - 30 else tiny
        draw.text((width // 2, int(350 * grow)), card["name"], font=face, fill=WHITE, anchor="mm")
        return image

    def graphic_image(graphic: dict):
        """Icon → red arrow → result, the reference short's way of explaining an effect over footage."""
        icon = art(graphic["image"]).convert("RGBA").resize((170, 170))
        text = spoken(graphic.get("text", ""))
        room = W - 80 - (icon.width + 36 + 130 + 28)
        face = next((f for f in (mid, small, tiny) if measure.textlength(text, font=f) <= room), tiny)  # longer English text
        text_width = int(measure.textlength(text, font=face))
        total = icon.width + 36 + 130 + 28 + text_width
        image = Image.new("RGBA", (min(W, total + 80), 240), (0, 0, 0, 0))
        draw = ImageDraw.Draw(image)
        draw.rounded_rectangle((0, 0, image.width - 1, 239), radius=34, fill=(8, 10, 22, 175))
        x, middle = 40, 120
        image.alpha_composite(icon, (x, middle - icon.height // 2))
        x += icon.width + 36
        draw.polygon([(x, middle - 20), (x + 72, middle - 20), (x + 72, middle - 46), (x + 130, middle),
                      (x + 72, middle + 46), (x + 72, middle + 20), (x, middle + 20)], fill=HOT + (255,))
        x += 130 + 28
        draw.text((x, middle), text, font=face, fill=GOLD + (255,), anchor="lm", stroke_width=5, stroke_fill=(0, 0, 0, 255))
        return image

    def build_image(build: dict):
        """The build as a row of item icons with their names, over the top of the footage."""
        items = build["items"]
        size, gap = 140, 18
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
        width = W - 120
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
        sizes, colours = ([84, 150] if len(lines) > 1 else [130]), ([WHITE, YELLOW] if len(lines) > 1 else [YELLOW])
        y = 40
        for line, size, colour in zip(lines, sizes, colours):
            face = ImageFont.truetype(str(font), size)
            while draw.textlength(line, font=face) > W * 0.93 and size > 40:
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
            seconds = max(seconds, float(scene.get("seconds", 0)))
            card = scene.get("card")
            if card:
                plan["card_icon"] = art(card["image"]).convert("RGBA").resize((150, 150))
            if scene.get("graphic"):
                plan["graphic_art"] = graphic_image(scene["graphic"])
            if scene.get("hook"):
                plan["hook_art"] = hook_image(scene["hook"])
            if scene.get("sticker"):
                plan["sticker_art"] = art(scene["sticker"]["image"]).convert("RGBA").resize((300, 300))
            if scene.get("build"):
                plan["build_art"] = build_image(scene["build"])
        if scene.get("kind") == "cards":
            grow = card_row(len(scene["cards"]))[0] / 310
            plan["cards"] = [card_image(card, grow) for card in scene["cards"]]
            if "reveal" in scene:
                plan["chosen"] = card_image(scene["cards"][scene["reveal"]], grow * 1.18)
        elif scene.get("images"):
            plan["icons"] = [art(ref).convert("RGBA").resize((300, 300)) for ref in scene["images"]]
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
            centered(draw, 1400 if plan["scene"].get("kind") == "clip" else 1330, current, mid, WHITE, stroke=7, marks=plan["marks"])

    def draw_cards(frame, draw, plan: dict, t: float, top: int) -> None:
        scene, cards = plan["scene"], plan["cards"]
        width, xs = card_row(len(cards))
        reveal = scene.get("reveal")
        for index, card in enumerate(cards):
            enter = ease((t - 0.08 * index) / 0.28)
            x, y = xs[index], top + int(90 * (1 - enter))
            if reveal is None:
                frame.alpha_composite(faded(card, enter), (x, y))
            elif index != reveal:
                frame.alpha_composite(faded(card, 1 - 0.65 * ease(t / 0.3)), (x, y))
        if reveal is not None:
            pop = ease(t / 0.3)
            chosen = plan["chosen"]
            x = xs[reveal] - int((chosen.width - width) / 2 * pop)
            x = max(20, min(W - chosen.width - 20, x))
            y = top - int((chosen.height - cards[reveal].height) / 2 * pop)
            frame.alpha_composite(chosen if pop >= 1 else plan["cards"][reveal], (x, y))
            if pop >= 1:
                draw.rounded_rectangle((x - 4, y - 4, x + chosen.width + 3, y + chosen.height + 3), radius=32, outline=GOLD + (255,), width=8)
                if scene.get("badge"):
                    cx, cy = x + chosen.width - 30, y + 20
                    draw.ellipse((cx - 78, cy - 78, cx + 78, cy + 78), fill=GOLD + (255,), outline=(0, 0, 0, 255), width=5)
                    draw.text((cx, cy), scene["badge"], font=mid, fill=(20, 16, 0, 255), anchor="mm")
            chips = scene.get("chips", [])
            if chips and plan["said"]:
                shown_chips = chips[: int(len(chips) * min(1.0, t / (plan["said"] * 0.9)) + 0.999)] if t > 0.3 else []
                cx, cy = 60, top + 600
                for chip in shown_chips:
                    width = int(draw.textlength(chip, font=small)) + 56
                    if cx + width > W - 60:
                        cx, cy = 60, cy + 100
                    draw.rounded_rectangle((cx, cy, cx + width, cy + 80), radius=40, fill=(255, 214, 92, 235))
                    draw.text((cx + width // 2, cy + 40), chip, font=small, fill=(20, 16, 0, 255), anchor="mm")
                    cx += width + 20
        count = float(scene.get("countdown", 0))
        left = plan["seconds"] - t
        if count and left <= count:
            draw.text((W // 2, top + 640), str(max(1, int(left + 0.999))), font=huge, fill=GOLD + (255,), anchor="mm",
                      stroke_width=8, stroke_fill=(0, 0, 0, 255))
            draw.rounded_rectangle((140, top + 760, 140 + int(800 * left / count), top + 780), radius=10, fill=GOLD + (255,))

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

    def stamp(frame, tag: str) -> None:
        """A small label on the footage box's lower-right corner saying what the picture is."""
        tag_draw = ImageDraw.Draw(frame)
        right, bottom = cx + cw - 24, cy + ch - 24
        box = tag_draw.textbbox((0, 0), tag, font=tiny)
        tag_draw.rounded_rectangle((right - (box[2] - box[0]) - 36, bottom - (box[3] - box[1]) - 28, right, bottom),
                                   radius=18, fill=(0, 0, 0, 170))
        tag_draw.text((right - 18, bottom - 14), tag, font=tiny, fill=WHITE + (255,), anchor="rd")

    def draw_clip(frame, draw, plan: dict, t: float, fresh: bool) -> None:
        scene = plan["scene"]
        picture = clip_frame(scene, fresh)
        if scene.get("zoom"):
            box = zoom_box(t, scene["zoom"], cw, ch)
            if box != (0, 0, cw, ch):
                picture = picture.crop(box).resize((cw, ch), Image.BICUBIC)
        frame.paste(picture, (cx, cy))
        graphic = scene.get("graphic")
        if graphic:
            look = graphic_look(t, float(graphic.get("at", 0.6)))
            if look:
                image = plan["graphic_art"]
                top = cy + int(ch * 0.52) + int(40 * (1 - look))
                frame.alpha_composite(faded(image, look), ((W - image.width) // 2, top))
        for banner in scene.get("banners", []):
            look = banner_look(t, float(banner["at"]))
            if look:
                image = banner_image(banner["text"])
                image = faded(image.resize((int(image.width * look[0]), int(image.height * look[0]))), look[1])
                frame.alpha_composite(image, ((W - image.width) // 2, cy + int(ch * 0.4) - image.height // 2))
        card = scene.get("card")
        if card:
            rise = ease(t / 0.25)  # from the first frame: the card stands where the caption was
            top = cy + ch - 250 + int(60 * (1 - rise))  # over the footage's lower edge, where the caption would be
            panel = Image.new("RGBA", (cw - 40, 230), (0, 0, 0, 0))
            panel_draw = ImageDraw.Draw(panel)
            panel_draw.rounded_rectangle((0, 0, cw - 41, 229), radius=26, fill=(12, 14, 30, 225), outline=(190, 160, 255, 255), width=4)
            panel.alpha_composite(plan["card_icon"], (26, 40))
            panel_draw.text((200, 22), card["name"], font=small, fill=GOLD + (255,))
            y = 92
            for line in wrap(panel_draw, spoken(card.get("text", "")), tiny, cw - 40 - 230)[:3]:
                panel_draw.text((200, y), line, font=tiny, fill=WHITE + (255,))
                y += 44
            frame.alpha_composite(faded(panel, rise), (cx + 20, top))
        if plan.get("build_art") is not None:
            look = graphic_look(t, float(scene["build"].get("at", 0.3)))
            if look:
                row = plan["build_art"]
                frame.alpha_composite(faded(row, look), ((W - row.width) // 2, cy + 24 - int(30 * (1 - look))))
        if plan.get("hook_art") is not None:  # on from the first frame: the hook is already there when the video starts
            hook = plan["hook_art"]
            frame.alpha_composite(hook, ((W - hook.width) // 2, cy + (ch - hook.height) // 2))
        if plan.get("sticker_art") is not None:  # over the hook card's upper-right corner, or the band's
            look = sticker_look(t, float(scene["sticker"].get("at", 0.2)))
            if look:
                size = int(300 * look[0])
                sticker = faded(plan["sticker_art"].resize((size, size)), look[1])
                frame.alpha_composite(sticker, (W - 30 - 150 - size // 2, cy + 20 + 150 - size // 2))

    video = work / "video.mp4"
    encoder = subprocess.Popen(["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS),
                                "-i", "-", "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-pix_fmt", "yuv420p", str(video)],
                               stdin=subprocess.PIPE)
    frames = round(total * FPS)
    index, entered = 0, -1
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
        if title_art is not None:
            frame.alpha_composite(title_art, (0, 0))
        elif title:
            y = centered(draw, (190 if has_art else 620) + int(30 * (1 - rise)), title,
                         headline_face(title) if has_art else big, GOLD + (int(255 * rise),),
                         marks=marked(scene.get("title", "")), hot=HOT)
        if scene.get("kind") == "cards":
            draw_cards(frame, draw, plan, t, max(y + 70, 520))
            if scene.get("tag"):
                stamp(frame, scene["tag"])
        elif plan.get("icons") and scene.get("kind") != "clip":
            icons, labels = plan["icons"], (scene.get("labels") or []) + [""] * len(plan["icons"])
            x, icon_y = (W - (len(icons) * 300 + (len(icons) - 1) * 40)) // 2, max(y + 60, 620) + int(40 * (1 - rise))
            for icon, label in zip(icons, labels):
                frame.alpha_composite(icon, (x, icon_y))
                if label:
                    draw.text((x + 150, icon_y + 345), label, font=small, fill=WHITE + (int(255 * rise),), anchor="mm",
                              stroke_width=4, stroke_fill=(0, 0, 0))
                x += 340
        caption(draw, plan, t)
        if header:  # a small mark in the footage's corner, like the studied channels' watermarks
            draw.text((cx + 24, cy + 18), "wasfun.lol", font=tiny, fill=(230, 230, 240, 200), stroke_width=3, stroke_fill=(0, 0, 0))
        else:
            draw.text((W // 2, 110), "wasfun.lol", font=tiny, fill=(230, 230, 240, 230), anchor="mm", stroke_width=3, stroke_fill=(0, 0, 0))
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
        fade = max(total - 1.5, 0)
        graph.append(f"[2:a]atrim=0:{total:.3f},{same},volume='{bed_expression(bed_gains(scenes_, lengths, music))}':eval=frame,"
                     f"afade=t=out:st={fade:.3f}:d=1.5[bed]")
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
