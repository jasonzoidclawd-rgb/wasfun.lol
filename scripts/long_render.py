#!/usr/bin/env python3
"""Render a horizontal (1920x1080) narrated video from replay clips: the long-form
companion to shorts_render.py, which only makes vertical Shorts.

A board is JSON: {"voice", "rate", "scenes": [...]}. Scene kinds:
  clip   {"clip", "from", "seconds"?, "say"?, "sub"?, "zoom"? {"at","scale","focus"},
          "panel"? {"title", "at", "items": [{"image","name","text"}]}, "sticker"? {"image","at"},
          "sfx"? [{"at", "sound", "volume"}], "overlay"? {"image", "x", "y", "at", "tag"}}
          captioned with "sub", else with its "say" line; "overlay" lays a picture at its own pixel
          size with its top-left at (x, y) (a Riot card drawn at the game's 1080p size, i.e. true size)
  title  {"clip", "from", "seconds", "title", "sub"?}  darkened footage with a chapter title
"music" {"file", "volume", "under_voice", "fade_out"} loops a bed under the whole video, as in Shorts.
A scene with "say" lasts its voice line unless "seconds" is longer; the game sound sits
about 15 dB under the voice and plays at full level in scenes without "say" (kill
announcements, the nexus). Every line goes through the same ledger check as Shorts
(`[[c:ID]]` citations); `render` strips them.

  python3 scripts/long_render.py check <board>
  python3 scripts/long_render.py render <board> --media <clip dir> --font <ttc> --out <mp4>
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import shorts_render as sr  # noqa: E402

W, H, FPS = 1920, 1080, 30
UNDER_VOICE_DB = -15
VOICE_DB = 0  # the Shorts' voice level: +6 dB here sank the music bed 6 dB under theirs (2026-11-28)
CAPTION_CHARS = 22
GOLD, WHITE = (255, 214, 92), (255, 255, 255)


def check_lines(board: dict) -> list[str]:
    """Every line a viewer hears or reads."""
    lines = []
    for scene in board["scenes"]:
        lines += [scene.get("say", ""), scene.get("sub", ""), scene.get("title", "")]
        panel = scene.get("panel") or {}
        lines += [panel.get("title", ""), (scene.get("overlay") or {}).get("tag", "")]
        lines += [part for item in panel.get("items", []) for part in (item.get("name", ""), item.get("text", ""))]
    return [line for line in lines if line]


def check(board: dict, current: str | None = None) -> list[str]:
    return sr.check({"scenes": [{"say": line} for line in check_lines(board)]}, current)


def zoom_expr(zoom: dict | None) -> tuple[str, str, str] | None:
    """(scale factor, crop x, crop y) ffmpeg expressions of t: the whole frame before "at",
    then a 0.3 s push in to "scale" around "focus" (fractions of the frame), held."""
    if not zoom:
        return None
    at, scale = float(zoom.get("at", 0)), float(zoom.get("scale", 1.6))
    fx, fy = zoom.get("focus", [0.5, 0.5])
    z = f"(1+{scale - 1:.4f}*min(max((t-{at:.3f})/0.3,0),1))"
    # crop keeps the frame size it saw first (before the push in), so its iw/ih are stale: size from z
    return (z, f"min(max({fx:.4f}*{W}*{z}-{W / 2},0),{W}*{z}-{W})",
            f"min(max({fy:.4f}*{H}*{z}-{H / 2},0),{H}*{z}-{H})")


def zoom_graph(zoom: dict, src: str, dst: str) -> str:
    """The filter that pushes [src] in to the zoom and crops it back to W x H as [dst]."""
    z, x, y = zoom_expr(zoom)
    return f"[{src}]scale=w='{W}*{z}':h='{H}*{z}':eval=frame,crop={W}:{H}:x='{x}':y='{y}'[{dst}]"


def scene_length(scene: dict, voice_seconds: float | None) -> float:
    spoken_for = voice_seconds + 0.35 if voice_seconds else 0.0
    return round(max(float(scene.get("seconds", 0)), spoken_for), 3)


def caption_text(scene: dict) -> str | None:
    """What a scene's caption reads: its own "sub", else its voice line. A title scene shows its sub on the card."""
    if scene.get("kind") == "title":
        return None
    return sr.spoken(scene.get("sub") or scene.get("say") or "") or None


def sfx_filters(cues: list[dict], first_input: int) -> tuple[list[str], list[str]]:
    """One filter per "sfx" cue (inputs from `first_input` on, in order): the sound at "volume", delayed to "at"."""
    filters, labels = [], []
    for n, cue in enumerate(cues):
        delay = round(float(cue.get("at", 0)) * 1000)
        filters.append(f"[{first_input + n}:a]aresample=48000,volume={float(cue.get('volume', 1.0)):.3f},"
                       f"adelay={delay}:all=1[x{n}]")
        labels.append(f"x{n}")
    return filters, labels


def mix_filter(labels: list[str]) -> str:
    """The scene's game sound (first label, which sets the length) mixed with its voice and sound effects as [a]."""
    if len(labels) == 1:
        return f"[{labels[0]}]anull[a]"
    return "".join(f"[{label}]" for label in labels) + f"amix=inputs={len(labels)}:normalize=0:duration=first[a]"


def caption_image(text: str, marks: list[str], face, path: Path) -> Path:
    from PIL import Image, ImageDraw

    image = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    line = sr.spoken(text)
    width = sum(draw.textlength(part, font=face) for part, _ in sr.segments(line, marks))
    x, y = (W - width) / 2, H - 150
    for part, hot in sr.segments(line, marks):
        draw.text((x, y), part, font=face, fill=(GOLD if hot else WHITE) + (255,), stroke_width=6, stroke_fill=(0, 0, 0, 255))
        x += draw.textlength(part, font=face)
    image.save(path)
    return path


PANEL_W, PANEL_ICON, PANEL_PAD = 700, 76, 26
PANEL_ROOM = H - 170 - 40  # the box stays between the top margin and the caption line
PANEL_TOKEN = re.compile(r"[0-9A-Za-z.%+/-]+|.", re.S)


def panel_lines(text: str, measure, width: float) -> list[str]:
    """Lines no wider than `width`, broken between characters (zh-TW text has spaces only
    inside stat lists), keeping a number like 1000 or 25% whole and never starting a line
    with a space or a closing mark."""
    lines, line = [], ""
    for token in PANEL_TOKEN.findall(text):
        if line and measure(line + token) > width and token not in sr.CLOSERS and token != " ":
            lines.append(line)
            line = ""
        if line or token != " ":
            line += token
    return lines + [line] if line else lines


def panel_rows(panel: dict, font: Path) -> tuple[list[tuple[dict, list[str], int]], int]:
    """Each item with its wrapped text and row height, and the box height; a panel taller
    than the room above the caption is refused instead of running off the frame."""
    from PIL import Image, ImageDraw, ImageFont

    text_face = ImageFont.truetype(str(font), 28)
    probe = ImageDraw.Draw(Image.new("RGBA", (1, 1)))
    rows = []
    for item in panel.get("items", []):
        text = sr.spoken(item.get("text", ""))
        lines = panel_lines(text, lambda value: probe.textlength(value, font=text_face),
                            PANEL_W - PANEL_ICON - 3 * PANEL_PAD) if text else []
        rows.append((item, lines, max(PANEL_ICON, 46 + 36 * len(lines))))
    box_h = PANEL_PAD * 2 + 64 + sum(h + 18 for _, _, h in rows)
    if box_h > PANEL_ROOM:
        raise ValueError(f"panel {panel.get('title')!r} is {box_h}px tall; the frame has room for {PANEL_ROOM}px")
    return rows, box_h


def panel_height(panel: dict, font: Path) -> int:
    return panel_rows(panel, font)[1]


def panel_image(panel: dict, font: Path, base: Path, cache: Path, path: Path) -> Path:
    """A dark box at the right: title, then one row per item (icon, gold name, Riot effect text)."""
    from PIL import Image, ImageDraw, ImageFont

    title_face, name_face, text_face = (ImageFont.truetype(str(font), size) for size in (44, 36, 28))
    box_w, icon, pad = PANEL_W, PANEL_ICON, PANEL_PAD
    rows, box_h = panel_rows(panel, font)
    image = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    left, top = W - box_w - 50, max(40, (H - 170 - box_h) // 2)
    ImageDraw.Draw(image).rounded_rectangle((left, top, left + box_w, top + box_h), 22, fill=(8, 10, 22, 215),
                                            outline=GOLD + (200,), width=3)
    draw = ImageDraw.Draw(image)
    draw.text((left + pad, top + pad), sr.spoken(panel.get("title", "")), font=title_face, fill=GOLD + (255,))
    y = top + pad + 64
    for item, lines, height in rows:
        if item.get("image"):
            art = Image.open(sr.fetch(item["image"], cache, base)).convert("RGBA").resize((icon, icon))
            image.alpha_composite(art, (left + pad, y))
        tx = left + pad * 2 + icon
        draw.text((tx, y), sr.spoken(item.get("name", "")), font=name_face, fill=GOLD + (255,))
        for index, text_line in enumerate(lines):
            draw.text((tx, y + 44 + 36 * index), text_line, font=text_face, fill=WHITE + (255,))
        y += height + 18
    image.save(path)
    return path


def overlay_image(overlay: dict, base: Path, cache: Path, path: Path, font: Path | None = None) -> Path:
    """The overlay picture, unscaled, on a transparent frame at (x, y); "tag" is written under it.
    A picture that would leave the frame or run into the caption line is refused."""
    from PIL import Image, ImageDraw, ImageFont

    picture = Image.open(sr.fetch(overlay["image"], cache, base)).convert("RGBA")
    x, y = int(overlay.get("x", 60)), int(overlay.get("y", 40))
    left, top, right, bottom = picture.getchannel("A").getbbox() or (0, 0, 1, 1)
    if x + left < 0 or y + top < 0 or x + right > W or y + bottom > H - 170:
        raise ValueError(f"overlay {overlay['image']} at ({x}, {y}) leaves the frame or covers the caption")
    image = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    image.alpha_composite(picture, (x, y))
    if overlay.get("tag") and font:
        face = ImageFont.truetype(str(font), 26)
        draw = ImageDraw.Draw(image)
        tag = sr.spoken(overlay["tag"])
        width = draw.textlength(tag, font=face)
        tx, ty = x + (left + right - width) / 2, y + bottom + 8
        draw.rounded_rectangle((tx - 14, ty - 6, tx + width + 14, ty + 38), 14, fill=(0, 0, 0, 170))
        draw.text((tx, ty), tag, font=face, fill=WHITE + (255,))
    image.save(path)
    return path


def title_image(scene: dict, font: Path, path: Path) -> Path:
    from PIL import Image, ImageDraw, ImageFont

    image = Image.new("RGBA", (W, H), (0, 0, 0, 120))
    draw = ImageDraw.Draw(image)
    big, small = ImageFont.truetype(str(font), 120), ImageFont.truetype(str(font), 56)
    title = sr.spoken(scene["title"])
    draw.text((W / 2, H / 2 - 40), title, font=big, fill=GOLD + (255,), anchor="mm", stroke_width=6, stroke_fill=(0, 0, 0, 255))
    if scene.get("sub"):
        draw.text((W / 2, H / 2 + 90), sr.spoken(scene["sub"]), font=small, fill=WHITE + (255,), anchor="mm",
                  stroke_width=4, stroke_fill=(0, 0, 0, 255))
    image.save(path)
    return path


def render_scene(index: int, scene: dict, board: dict, font: Path, base: Path, work: Path) -> Path:
    from PIL import ImageFont

    voice_file = None
    if scene.get("say"):
        voice_file = sr.voice(sr.spoken(scene["say"]), board.get("voice", "zh-TW-HsiaoChenNeural"),
                              board.get("rate", "+10%"), work / f"v{index}.wav")
    seconds = scene_length(scene, sr.length(voice_file) if voice_file else None)
    clip = sr.fetch(scene["clip"], work, base)
    overlays: list[tuple[Path, float, float]] = []
    if scene["kind"] == "title":
        overlays.append((title_image(scene, font, work / f"t{index}.png"), 0, seconds))
    elif caption_text(scene):
        face = ImageFont.truetype(str(font), 64)
        pages = sr.chunks(caption_text(scene), board.get("caption_width", CAPTION_CHARS))
        marks = sr.marked(scene.get("sub") or scene.get("say", ""))
        said = sr.length(voice_file) if voice_file and not scene.get("sub") else seconds
        for page_index, (start, end, page) in enumerate(sr.timed(pages, said)):
            overlays.append((caption_image(page, marks, face, work / f"c{index}_{page_index}.png"), start, end))
    if scene.get("panel"):
        at = float(scene["panel"].get("at", 0))
        overlays.append((panel_image(scene["panel"], font, base, work, work / f"p{index}.png"), at, seconds))
    if scene.get("overlay"):
        overlays.append((overlay_image(scene["overlay"], base, work, work / f"o{index}.png", font),
                         float(scene["overlay"].get("at", 0)), seconds))
    if scene.get("sticker"):
        from PIL import Image
        sticker = Image.open(sr.fetch(scene["sticker"]["image"], work, base)).convert("RGBA").resize((220, 220))
        canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        canvas.alpha_composite(sticker, (W - 270, 50))
        canvas.save(work / f"s{index}.png")
        overlays.append((work / f"s{index}.png", float(scene["sticker"].get("at", 0)), seconds))

    probe = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=index",
                            "-of", "csv=p=0", str(clip)], capture_output=True, text=True, check=True)
    if not probe.stdout.strip():
        raise SystemExit(f"{clip} has no game sound: re-record it (the cut needs the announcer)")
    inputs = ["-ss", f"{float(scene.get('from', 0)):.3f}", "-t", f"{seconds:.3f}", "-i", str(clip)]
    for image, _, _ in overlays:
        inputs += ["-loop", "1", "-t", f"{seconds:.3f}", "-i", str(image)]
    graph = [f"[0:v]fps={FPS},scale={W}:{H},setsar=1[v0]"]
    zoom = zoom_expr(scene.get("zoom"))
    last = "v0"
    if zoom:
        graph.append(zoom_graph(scene["zoom"], "v0", "vz"))
        last = "vz"
    for n, (_, start, end) in enumerate(overlays, start=1):
        graph.append(f"[{last}][{n}:v]overlay=0:0:enable='between(t,{start:.3f},{end:.3f})'[o{n}]")
        last = f"o{n}"
    game = UNDER_VOICE_DB if voice_file else 0
    graph.append(f"[0:a]aresample=48000,volume={game}dB,apad,atrim=0:{seconds:.3f}[ga]")
    sounds = ["ga"]
    if voice_file:
        inputs += ["-i", str(voice_file)]
        graph.append(f"[{len(overlays) + 1}:a]aresample=48000,adelay=150:all=1,volume={VOICE_DB}dB[va]")
        sounds.append("va")
    cues = scene.get("sfx", [])
    for cue in cues:
        inputs += ["-i", str(sr.fetch(cue["sound"], work, base))]
    filters, labels = sfx_filters(cues, len(overlays) + 1 + (1 if voice_file else 0))
    graph += filters
    graph.append(mix_filter(sounds + labels))
    out = work / f"scene{index:03d}.mp4"
    sr.run("ffmpeg", "-y", "-v", "error", *inputs, "-filter_complex", ";".join(graph), "-map", f"[{last}]", "-map", "[a]",
           "-t", f"{seconds:.3f}", "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p",
           "-r", str(FPS), "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2", str(out))
    return out


def music_filter(board: dict, lengths: list[float]) -> str:
    """The board's "music" {"file", "volume", "under_voice", "fade_out"} as a looped bed under the whole video,
    dipped under each voice line the same way shorts_render.py does it, then mixed with the scenes' sound."""
    music, total = board["music"], sum(lengths)
    gains = sr.bed_expression(sr.bed_gains(board["scenes"], lengths, music))
    return (f"[1:a]aresample=48000,atrim=0:{total:.3f},volume='{gains}':eval=frame{sr.bed_fade(total, music)}[bed];"
            f"[0:a][bed]amix=inputs=2:normalize=0:duration=first,{sr.GAME_LOUDNESS}[a]")


def render(board: dict, out: Path, font: Path, work: Path, base: Path) -> None:
    parts = [render_scene(i, scene, board, font, base, work) for i, scene in enumerate(board["scenes"])]
    listing = work / "parts.txt"
    listing.write_text("".join(f"file '{part}'\n" for part in parts))
    joined = work / "joined.mp4"
    sr.run("ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", str(listing), "-c", "copy", str(joined))
    if board.get("music"):
        lengths = [float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0",
                                         str(part)], capture_output=True, text=True, check=True).stdout) for part in parts]
        audio = ["-stream_loop", "-1", "-i", str(sr.fetch(board["music"]["file"], work, base)),
                 "-filter_complex", music_filter(board, lengths), "-map", "0:v", "-map", "[a]"]
    else:
        audio = ["-af", sr.GAME_LOUDNESS]
    sr.run("ffmpeg", "-y", "-v", "error", "-i", str(joined), *audio, "-c:v", "copy", "-c:a", "aac",
           "-b:a", "192k", "-ar", "48000", "-shortest", str(out))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("command", choices=["check", "render"])
    parser.add_argument("board", type=Path)
    parser.add_argument("--out", type=Path)
    parser.add_argument("--font", type=Path)
    parser.add_argument("--media", type=Path)
    args = parser.parse_args()
    board = json.loads(args.board.read_text(encoding="utf-8"))
    errors = check(board)
    if errors:
        print("\n".join(errors), file=sys.stderr)
        return 1
    if args.command == "check":
        print(f"OK: {args.board}")
        return 0
    if not args.out or not args.font:
        parser.error("render needs --out and --font")
    with tempfile.TemporaryDirectory() as work:
        render(board, args.out, args.font, Path(work), (args.media or args.board.parent).resolve())
    print(f"wrote {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
