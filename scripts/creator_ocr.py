#!/usr/bin/env python3
"""Read a video's burned-in subtitles into timed text lines, on macOS, for $0.

Both watched creators burn their narration into the picture, so one frame per
second through Apple's Vision OCR (the `ocrmac` package) recovers the script
without audio models. Frames come from ffmpeg (system ffmpeg, or the static
binary that `imageio-ffmpeg` ships). Only the subtitle line is kept: the
biggest CJK text in the lower part of the frame, which drops the game HUD.

    python3 scripts/creator_ocr.py VIDEO.mp4 > transcript.json

The pure helpers (pick_subtitle, dedupe_lines) are unit-tested on any OS; the
OCR itself needs macOS.
"""
from __future__ import annotations

import difflib
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

CJK = re.compile(r"[㐀-鿿]")
MIN_CONFIDENCE = 0.5
# Vision boxes are normalised with the origin at the bottom left: (x, y, w, h)
MIN_LINE_HEIGHT = 0.02   # subtitle glyphs are large; HUD numbers and chat are small
MAX_CENTER_Y = 0.55      # subtitle sits in the lower ~55% of the frame
SAME_LINE = 0.8          # consecutive frames with ratio >= this are one subtitle


def pick_subtitle(annotations: list[tuple[str, float, list[float]]]) -> str:
    """The subtitle text in one frame's OCR result, or '' when there is none.

    Keeps confident CJK lines low in the frame, then the ones whose height is
    close to the tallest (a two-line subtitle has two equal-height lines),
    ordered top to bottom.
    """
    lines = []
    for text, confidence, box in annotations:
        x, y, w, h = box
        if confidence < MIN_CONFIDENCE or h < MIN_LINE_HEIGHT or not CJK.search(text):
            continue
        if y + h / 2 > MAX_CENTER_Y:
            continue
        lines.append((text.strip(), y, h))
    if not lines:
        return ""
    tallest = max(h for _, _, h in lines)
    big = sorted((ln for ln in lines if ln[2] >= tallest * 0.75), key=lambda ln: ln[1])  # bottom first
    # the subtitle block is the lowest big line plus lines stacked directly above it;
    # a section title card elsewhere on screen is the same size but not adjacent
    block = [big[0]]
    for ln in big[1:]:
        below = block[-1]
        if ln[1] - (below[1] + below[2]) <= below[2] * 0.6:
            block.append(ln)
        else:
            break
    return "".join(t for t, _, _ in reversed(block))  # read top to bottom


def dedupe_lines(frames: list[tuple[float, str]]) -> list[dict]:
    """Collapse runs of the same subtitle across frames into one timed line."""
    out: list[dict] = []
    for t, text in frames:
        if not text:
            continue
        if out and difflib.SequenceMatcher(None, out[-1]["text"], text).ratio() >= SAME_LINE:
            if len(text) > len(out[-1]["text"]):
                out[-1]["text"] = text  # keep the fullest read of the line
            continue
        out.append({"t": round(t, 1), "text": text})
    return out


def ffmpeg_binary() -> str:
    found = shutil.which("ffmpeg")
    if found:
        return found
    try:
        import imageio_ffmpeg  # type: ignore

        return imageio_ffmpeg.get_ffmpeg_exe()
    except ImportError as exc:
        raise SystemExit("ffmpeg not found: install it or `pip install imageio-ffmpeg`") from exc


def extract_frames(video: Path, out_dir: Path, fps: float = 1.0) -> list[Path]:
    subprocess.run(
        [ffmpeg_binary(), "-loglevel", "error", "-i", str(video), "-vf", f"fps={fps},scale=-2:720",
         str(out_dir / "f%05d.jpg")],
        check=True,
    )
    return sorted(out_dir.glob("f*.jpg"))


def ocr_frame(path: Path) -> list[tuple[str, float, list[float]]]:
    from ocrmac import ocrmac  # type: ignore  # macOS only

    result = ocrmac.OCR(str(path), language_preference=["zh-Hans", "en-US"],
                        recognition_level="accurate").recognize()
    return [(text, float(conf), list(box)) for text, conf, box in result]


def transcribe(video: Path, fps: float = 1.0) -> list[dict]:
    with tempfile.TemporaryDirectory() as tmp:
        frames = extract_frames(video, Path(tmp), fps)
        timed = [(i / fps, pick_subtitle(ocr_frame(frame))) for i, frame in enumerate(frames)]
    return dedupe_lines(timed)


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print(__doc__, file=sys.stderr)
        return 2
    json.dump(transcribe(Path(argv[1])), sys.stdout, ensure_ascii=False, indent=1)
    print()
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
