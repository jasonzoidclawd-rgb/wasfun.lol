#!/usr/bin/env python3
"""Render a 9:16 short from a storyboard: AI voice, art, headline and subtitles.

Owner decision 2026-11-11: combo shorts use an AI voice, fully automatic.
A storyboard is JSON:

    {"voice": "zh-TW-HsiaoChenNeural", "background": "<image url or path>",
     "scenes": [{"say": "narration [[c:id]]", "title": "on-screen line",
                 "images": ["<url or path>", ...], "labels": ["name under each image"]}, ...],
     "end": {"title": "wasfun.lol", "line": "/zh-TW/guides/..."}}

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
BREAK = "，。：；！？、,.:;!? "


def spoken(text: str) -> str:
    """The text without its ledger citations."""
    return CITATION.sub("", text).strip()


def chunks(text: str, width: int = 13) -> list[str]:
    """Split a sentence into subtitle pieces of at most `width` characters, at punctuation when possible."""
    out, rest = [], text.strip()
    while len(rest) > width:
        cut = max((i + 1 for i, ch in enumerate(rest[:width]) if ch in BREAK), default=width)
        out.append(rest[:cut].strip(" ，,"))
        rest = rest[cut:].strip()
    if rest:
        out.append(rest.strip(" ，,"))
    return [piece for piece in out if piece]


def timed(pieces: list[str], duration: float) -> list[tuple[float, float, str]]:
    """Give each subtitle piece a share of the scene's duration in proportion to its length."""
    total = sum(len(p) for p in pieces) or 1
    out, start = [], 0.0
    for piece in pieces:
        end = start + duration * len(piece) / total
        out.append((start, end, piece))
        start = end
    return out


def check_lines(board: dict) -> list[str]:
    lines = []
    for scene in board["scenes"]:
        lines += [scene["say"], scene.get("title", ""), scene.get("sub", ""), *scene.get("labels", [])]
    end = board["end"]
    lines += [end.get("say", ""), end.get("title", ""), end.get("line", "")]
    return [line for line in lines if line]


def check(board: dict) -> list[str]:
    import shorts_ledger as ledger

    claims = ledger.validate_ledger(json.loads((ROOT / "data/shorts/ledger.json").read_text(encoding="utf-8")))
    status = json.loads((ROOT / "public/data/pipeline-status.json").read_text(encoding="utf-8"))
    banned = ledger.load_banned(ROOT / "docs/shorts/voice.zh-TW.md")
    return ledger.check_script("\n".join(check_lines(board)), claims, status["structural"]["patch"], banned)


def fetch(ref: str, cache: Path) -> Path:
    if not ref.startswith("http"):
        return Path(ref)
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


def voice(text: str, name: str, out: Path) -> Path:
    if shutil.which("edge-tts"):
        target = out.with_suffix(".mp3")
        command = ["edge-tts", "--voice", name, "--rate=+8%", "--text", text, "--write-media", str(target)]
        # the voice service drops about half of first connections from the Mac mini (2026-11-11); retry with backoff
        for attempt in range(8):
            if subprocess.run(command).returncode == 0 and target.exists() and target.stat().st_size:
                return target
            time.sleep(min(2 ** attempt, 20))
        raise SystemExit(f"edge-tts failed 8 times for: {text}")
    if shutil.which("say"):
        target = out.with_suffix(".aiff")
        subprocess.run(["say", "-v", "Meijia", "-o", str(target), text], check=True)
        return target
    raise SystemExit("no voice: install edge-tts (pip install edge-tts) or run on macOS")


def length(audio: Path) -> float:
    probe = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(audio)],
                           check=True, capture_output=True, text=True)
    return float(probe.stdout.strip())


def render(board: dict, out: Path, font: Path, work: Path) -> None:
    from PIL import Image, ImageDraw, ImageFilter, ImageFont

    cache = work / "art"
    cache.mkdir(parents=True, exist_ok=True)
    big, mid, small = (ImageFont.truetype(str(font), size) for size in (92, 64, 44))

    bg = Image.open(fetch(board["background"], cache)).convert("RGB")
    scale = max(W / bg.width, H / bg.height)
    bg = bg.resize((int(bg.width * scale) + 1, int(bg.height * scale) + 1))
    left, top = (bg.width - W) // 2, (bg.height - H) // 2
    bg = bg.crop((left, top, left + W, top + H)).filter(ImageFilter.GaussianBlur(6))
    bg = Image.blend(bg, Image.new("RGB", (W, H), (8, 10, 22)), 0.45)

    def centered(draw, y, text, face, fill):
        for line in wrap(draw, text, face, W - 140):
            box = draw.textbbox((0, 0), line, font=face)
            draw.text(((W - (box[2] - box[0])) // 2, y), line, font=face, fill=fill, stroke_width=4, stroke_fill=(0, 0, 0))
            y += box[3] - box[1] + 24
        return y

    scenes = board["scenes"] + [{"say": board["end"].get("say", ""), "title": board["end"]["title"],
                                 "sub": board["end"].get("line", ""), "images": board["end"].get("images", [])}]
    audio, clips = [], []
    for index, scene in enumerate(scenes):
        text = spoken(scene["say"])
        if text:
            track = voice(text, board.get("voice", "zh-TW-HsiaoChenNeural"), work / f"say{index}")
            seconds = length(track) + 0.25
            audio.append(track)
        else:
            seconds = 2.5
            silent = work / f"say{index}.wav"
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono",
                            "-t", str(seconds), str(silent)], check=True)
            audio.append(silent)
        icons = [Image.open(fetch(ref, cache)).convert("RGBA").resize((300, 300)) for ref in scene.get("images", [])]
        labels = (scene.get("labels") or []) + [""] * len(icons)
        shown = spoken(scene.get("sub") or "") or text
        subs = timed(chunks(shown), seconds) if shown else []
        frames = work / f"scene{index}"
        frames.mkdir(exist_ok=True)
        count = max(1, round(seconds * FPS))
        last = None
        for frame in range(count):
            t = frame / FPS
            current = next((piece for start, end, piece in subs if start <= t < end), subs[-1][2] if subs else "")
            fade = min(1.0, t / 0.3)
            key = (current, round(fade, 2))
            path = frames / f"{frame:05d}.png"
            if key == last:
                shutil.copyfile(frames / f"{frame - 1:05d}.png", path)
                continue
            last = key
            image = bg.copy()
            layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
            draw = ImageDraw.Draw(layer)
            title_y = 300 if icons else 760
            y = centered(draw, title_y, spoken(scene.get("title", "")), big, (255, 214, 92, int(255 * fade)))
            if icons:
                gap = 40
                row = len(icons) * 300 + (len(icons) - 1) * gap
                x = (W - row) // 2
                icon_y = max(y + 60, 720) + int(40 * (1 - fade))
                for icon, label in zip(icons, labels):
                    layer.alpha_composite(icon, (x, icon_y))
                    if label:
                        draw.text((x + 150, icon_y + 340), label, font=small, fill=(255, 255, 255, int(255 * fade)),
                                  anchor="mm", stroke_width=3, stroke_fill=(0, 0, 0))
                    x += 300 + gap
            if current:
                centered(draw, 1450, current, mid, (255, 255, 255, 255))
            draw.text((W // 2, H - 120), "wasfun.lol", font=small, fill=(200, 200, 210, 220), anchor="mm")
            image.paste(layer, (0, 0), layer)
            image.save(path)
        clip = work / f"scene{index}.mp4"
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-framerate", str(FPS), "-i", str(frames / "%05d.png"),
                        "-i", str(audio[-1]), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-ar", "44100",
                        "-shortest", str(clip)], check=True)
        clips.append(clip)
    listing = work / "clips.txt"
    listing.write_text("".join(f"file '{clip}'\n" for clip in clips), encoding="utf-8")
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", str(listing), "-c", "copy", str(out)],
                   check=True)


def wrap(draw, text: str, face, width: int) -> list[str]:
    """Lines that fit `width`; spaces are the preferred breaks, then any character."""
    lines, line = [], ""
    for word in text.split(" "):
        candidate = f"{line} {word}" if line else word
        if draw.textlength(candidate, font=face) <= width:
            line = candidate
            continue
        if line:
            lines.append(line)
        line = ""
        for ch in word:
            if draw.textlength(line + ch, font=face) > width and line:
                lines.append(line)
                line = ch
            else:
                line += ch
    return lines + [line] if line else lines


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("command", choices=["check", "render"])
    parser.add_argument("storyboard", type=Path)
    parser.add_argument("--out", type=Path)
    parser.add_argument("--font", type=Path, help="a CJK font file (OTF/TTF/TTC)")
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
        render(board, args.out, args.font, Path(work))
    print(f"wrote {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
