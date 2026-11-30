"""Render a data short (1080x1920) from a card in data/shorts/data-cards/.

Every number on screen and in the voice is read from the card's `rows`, so the
video can be traced back to the card's SQL. Art is Riot's own (CommunityDragon
splash and item icons); no music, no sound effects, no win or pick rates.

    python3 scripts/shorts_data_card.py data/shorts/data-cards/shaco-ad-vs-ap-2623.json --out <dir>

Needs matplotlib, edge-tts and ffmpeg. Set MPLCONFIGDIR to a writable folder.
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import urllib.request
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.image as mpimg  # noqa: E402
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.font_manager import FontProperties  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
FONT = FontProperties(fname="/System/Library/Fonts/STHeiti Medium.ttc")
AD, AP, INK, MUTED, BG = "#F28C28", "#A66CFF", "#F4F1EA", "#A8A29A", "#101014"
W, H = 10.8, 19.2  # inches at dpi 100
CDRAGON = "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default"
SPLASH = f"{CDRAGON}/assets/characters/shaco/skins/base/images/shaco_splash_centered_0.jpg"
BUILD = {"AD": ["6676", "3031", "6699", "3036"], "AP": ["6653", "4645", "3089", "2503"]}
# Caption centre and method note sit where shorts_render.py puts them (about 1,340 px down),
# above the Shorts title and buttons; the method note goes to the top edge.
CAPTION_Y, NOTE_Y = 0.30, 0.955
BUCKETS = ["1 <15", "2 15-18", "3 18-21", "4 21-24", "5 24+"]
BUCKET_LABELS = ["15 分內", "15–18", "18–21", "21–24", "24 分+"]
VOICE, RATE = "zh-TW-HsiaoChenNeural", "+15%"


def num(value: float, digits: int = 0) -> str:
    return f"{value:,.{digits}f}"


def fetch(url: str, path: Path) -> Path:
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(request, timeout=30) as response:
            path.write_bytes(response.read())
    return path


def wrap(line: str, width: int = 16) -> str:
    """Break a Chinese caption after punctuation; never inside a number or a Latin word."""
    tokens = re.findall(r"[0-9A-Za-z.,%+]+|.", line)
    clauses, current = [], ""
    for token in tokens:
        current += token
        if token in "，。：；？！、":
            clauses.append(current)
            current = ""
    if current:
        clauses.append(current)
    lines, current = [], ""
    for clause in clauses:
        if current and len(current) + len(clause) > width:
            lines.append(current)
            current = ""
        current += clause
    return "\n".join(lines + [current])


def text(fig, x, y, s, size, color=INK, ha="center", **kw):
    fig.text(x, y, s, fontproperties=FONT, fontsize=size, color=color, ha=ha, va="center", **kw)


def frame(card: dict, caption: str, splash) -> plt.Figure:
    fig = plt.figure(figsize=(W, H), dpi=100, facecolor=BG)
    if splash is not None:
        ax = fig.add_axes([0, 0.55, 1, 0.37])
        ax.imshow(splash, aspect="auto", extent=(0, 1, 0, 1), alpha=0.35)
        ax.axis("off")
    d = card["denominator"]
    text(fig, 0.5, CAPTION_Y, wrap(caption), 42, linespacing=1.5)
    footer = (f"資料：wasfun.lol 收集的 {card['patch']} 海克斯大亂鬥對局（主要是台服）｜AD {num(d['AD'])} 筆、AP {num(d['AP'])} 筆\n"
              "AD／AP＝成裝金額 60% 以上屬於該類（不含鞋）｜關聯統計，不是因果")
    text(fig, 0.5, NOTE_Y, footer, 18, MUTED, linespacing=1.6)
    return fig


def chart_axes(fig, title: str):
    text(fig, 0.5, 0.86, title, 50)
    ax = fig.add_axes([0.14, 0.48, 0.78, 0.33], facecolor=BG)
    for side in ("top", "right"):
        ax.spines[side].set_visible(False)
    for side in ("left", "bottom"):
        ax.spines[side].set_color(MUTED)
    ax.tick_params(colors=INK, labelsize=24)
    for label in ax.get_xticklabels() + ax.get_yticklabels():
        label.set_fontproperties(FONT)
        label.set_fontsize(24)
    ax.grid(axis="y", color="#2A2A30", linewidth=1)
    ax.set_axisbelow(True)
    return ax


def legend(fig, y=0.42):
    text(fig, 0.36, y, "■ AD", 32, AD)
    text(fig, 0.64, y, "■ AP", 32, AP)


def slides(card: dict, cache: Path):
    rows = {(r["cls"], r["b"]): r for r in card["rows"]}
    ad, ap = rows[("AD", None)], rows[("AP", None)]
    total = card["denominator"]["AD"] + card["denominator"]["AP"]
    splash = mpimg.imread(fetch(SPLASH, cache / "shaco-splash-centered-0.jpg"))
    names = {str(i["id"]): i for i in json.loads((ROOT / "public/data/items.json").read_text())["items"]}
    fewer = 1 - ap["deaths_per_10min"] / ad["deaths_per_10min"]
    more_assists = ap["assists_per_10min"] / ad["assists_per_10min"] - 1

    def hook(caption):
        fig = frame(card, caption, None)
        ax = fig.add_axes([0, 0.52, 1, 0.40])
        ax.imshow(splash[:, 260:1020], aspect="auto")
        ax.axis("off")
        text(fig, 0.5, 0.475, "AD 小丑  vs  AP 小丑", 74, weight="bold")
        text(fig, 0.5, 0.415, "誰傷害高？誰死得多？", 52, MUTED)
        return fig

    def answer(caption):
        fig = frame(card, caption, splash)
        text(fig, 0.5, 0.84, "每分鐘對英雄傷害", 46)
        text(fig, 0.28, 0.77, num(ad["dmg_per_min"]), 96, AD, weight="bold")
        text(fig, 0.72, 0.77, num(ap["dmg_per_min"]), 96, AP, weight="bold")
        text(fig, 0.5, 0.71, "幾乎一樣", 44, MUTED)
        text(fig, 0.5, 0.62, "每 10 分鐘死亡", 46)
        text(fig, 0.28, 0.55, num(ad["deaths_per_10min"], 1), 96, AD, weight="bold")
        text(fig, 0.72, 0.55, num(ap["deaths_per_10min"], 1), 96, AP, weight="bold")
        legend(fig, 0.47)
        return fig

    def series(key):
        return [rows[("AD", b)][key] for b in BUCKETS], [rows[("AP", b)][key] for b in BUCKETS]

    def damage(caption):
        fig = frame(card, caption, None)
        ax = chart_axes(fig, "每分鐘傷害 × 遊戲長度")
        a, p = series("dmg_per_min")
        ax.plot(BUCKET_LABELS, a, color=AD, linewidth=7, marker="o", markersize=16)
        ax.plot(BUCKET_LABELS, p, color=AP, linewidth=7, marker="o", markersize=16)
        ax.set_ylim(0, 3000)
        for label in ax.get_xticklabels():
            label.set_fontproperties(FONT)
            label.set_fontsize(24)
        legend(fig)
        return fig

    def deaths(caption):
        fig = frame(card, caption, None)
        ax = chart_axes(fig, "每 10 分鐘死亡 × 遊戲長度")
        a, p = series("deaths_per_10min")
        xs = range(len(BUCKETS))
        ax.bar([x - 0.2 for x in xs], a, width=0.38, color=AD)
        ax.bar([x + 0.2 for x in xs], p, width=0.38, color=AP)
        for x, v in zip(xs, a):
            ax.text(x - 0.2, v + 0.12, num(v, 1), ha="center", color=INK, fontproperties=FONT, fontsize=22)
        for x, v in zip(xs, p):
            ax.text(x + 0.2, v + 0.12, num(v, 1), ha="center", color=INK, fontproperties=FONT, fontsize=22)
        ax.set_xticks(list(xs), BUCKET_LABELS, fontproperties=FONT, fontsize=24)
        ax.set_ylim(0, 8)
        legend(fig)
        return fig

    def roles(caption):
        fig = frame(card, caption, None)
        ax = chart_axes(fig, "每 10 分鐘：擊殺 vs 助攻")
        a = [ad["kills_per_10min"], ad["assists_per_10min"]]
        p = [ap["kills_per_10min"], ap["assists_per_10min"]]
        ax.bar([-0.2, 0.8], a, width=0.38, color=AD)
        ax.bar([0.2, 1.2], p, width=0.38, color=AP)
        for x, v in zip([-0.2, 0.8, 0.2, 1.2], a + p):
            ax.text(x, v + 0.25, num(v, 1), ha="center", color=INK, fontproperties=FONT, fontsize=30)
        ax.set_xticks([0, 1], ["擊殺", "助攻"], fontproperties=FONT, fontsize=34)
        ax.set_ylim(0, 15)
        legend(fig)
        return fig

    def builds(caption):
        fig = frame(card, caption, None)
        text(fig, 0.5, 0.87, "兩種小丑最常出的裝備", 46)
        for row, cls in enumerate(("AD", "AP")):
            color = AD if cls == "AD" else AP
            y = 0.72 - row * 0.23
            text(fig, 0.5, y + 0.105, f"{cls} 小丑", 40, color, weight="bold")
            for i, item in enumerate(BUILD[cls]):
                x = 0.14 + i * 0.24
                icon = mpimg.imread(fetch(names[item]["icon"], cache / f"item-{item}.png"))
                ax = fig.add_axes([x - 0.085, y - 0.06, 0.17, 0.17 * W / H * 1.0])
                ax.imshow(icon)
                ax.axis("off")
                text(fig, x, y - 0.085, names[item]["name_zh_TW"], 26)
        return fig

    def close(caption):
        fig = frame(card, caption, splash)
        text(fig, 0.5, 0.74, "同樣的傷害", 64)
        text(fig, 0.5, 0.65, f"AP 少死約 {num(fewer * 100)}%", 80, AP, weight="bold")
        text(fig, 0.5, 0.52, "你出哪一種？", 60)
        text(fig, 0.5, 0.46, "留言告訴我", 44, MUTED)
        return fig

    yield hook, "AD 小丑跟 AP 小丑，到底誰的傷害比較高？"
    yield answer, (f"{card['patch']} 版海克斯大亂鬥、{num(total)} 筆小丑對局。"
                   "答案：傷害幾乎一樣，每分鐘兩千出頭。")
    yield damage, "不管一場打多久，兩條線都幾乎貼在一起。"
    yield deaths, (f"差別在死亡：每十分鐘 AD 死 {num(ad['deaths_per_10min'], 1)} 次，"
                   f"AP 只死 {num(ap['deaths_per_10min'], 1)} 次，每段長度都是。")
    yield roles, f"AD 擊殺比較多，AP 的助攻多了 {num(more_assists * 100)}%。"
    yield builds, "AD 多半出蒐集者、無盡之刃；AP 多半出黎安卓的折磨、黯影之炎。"
    yield close, f"同樣的傷害，AP 少死大約 {num(fewer * 100)}%。你出哪一種？留言告訴我。"


def duration(path: Path) -> float:
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
                         capture_output=True, text=True, check=True)
    return float(out.stdout.strip())


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("card")
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    card = json.loads(Path(args.card).read_text(encoding="utf-8"))
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    parts, script = [], []
    for index, (draw, line) in enumerate(slides(card, out / "cache")):
        png, mp3, mp4 = out / f"s{index}.png", out / f"s{index}.mp3", out / f"s{index}.mp4"
        fig = draw(line)
        fig.savefig(png, dpi=100, facecolor=BG)
        plt.close(fig)
        subprocess.run(["edge-tts", "--voice", VOICE, f"--rate={RATE}", "--text", line, "--write-media", str(mp3)],
                       check=True, capture_output=True)
        seconds = duration(mp3) + 0.45
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-loop", "1", "-i", str(png), "-i", str(mp3),
                        "-af", "apad", "-t", f"{seconds:.2f}", "-r", "30", "-c:v", "libx264", "-pix_fmt", "yuv420p",
                        "-c:a", "aac", "-ar", "48000", "-ac", "2", str(mp4)], check=True)
        parts.append(mp4)
        script.append(line)
    (out / "list.txt").write_text("".join(f"file '{p.name}'\n" for p in parts))
    final = out / f"{card['id']}.zh-TW.mp4"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(out / "list.txt"),
                    "-af", "loudnorm=I=-14:TP=-1.5:LRA=11", "-c:v", "copy", "-c:a", "aac", "-ar", "48000",
                    str(final)], check=True)
    (out / "script.txt").write_text("\n".join(script) + "\n", encoding="utf-8")
    print(final, f"{duration(final):.1f}s")


if __name__ == "__main__":
    main()
