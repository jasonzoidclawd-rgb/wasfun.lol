#!/usr/bin/env python3
"""Draw the Donate mascot: a starving pixel mummy begging with an empty mug.

    python3 scripts/draw_donate_mascot.py                 # write the sheet + CSS
    python3 scripts/draw_donate_mascot.py --preview DIR   # also enlarged GIFs

Writes src/styles/mascot/mummy-sheet.png (every frame, 52 x 36 each, side by
side) and the CSS between the `mascot:frames` markers in src/styles/globals.css
(the keyframes that play the sheet). Run it after any change here; never edit
the sheet or that CSS by hand. Needs Pillow.

How it is drawn (original art; the hints taken from classic arcade zombies are
style only): a hunched, forward-leaning body with a heavy head, both arms held
out like a zombie, which here doubles as begging; starved to the bone (stick
limbs with knobbly joints, a thin waist, ribs showing where the wraps have
slipped); hue-shifted ramps (violet shadows, warm lights); outlines in a
darker shade of each part instead of black; and many small frames with the
head moving half a beat behind the body.

Rigid parts (legs, torso, head) are drawn once and moved by whole pixels, so
nothing shimmers between frames; only the arms and loose wraps are redrawn per
frame, because they stretch.
"""

from __future__ import annotations

import argparse
import math
import re
from collections.abc import Callable
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SHEET = ROOT / "src/styles/mascot/mummy-sheet.png"
CSS = ROOT / "src/styles/globals.css"
SHEET_URL = "./mascot/mummy-sheet.png"   # relative to globals.css
W, H = 52, 36                              # one frame; one pixel = one CSS pixel


# ---------------------------------------------------------------- colours ---

# Ramps run dark -> light; index 0 is the outline on the shadow side.
RAMPS = {
    # dirty linen: violet-brown shadows, warm cream lights
    "wrap": ["#2b1f26", "#54404a", "#7e6858", "#a98f70", "#cdb68d", "#e6d6ad", "#f6edd2"],
    # dried flesh: violet shadows, olive mids, sallow lights
    "flesh": ["#21182a", "#433548", "#62586a", "#7d7a6a", "#9c9878", "#bab38c", "#d4cba0"],
    "mug": ["#16253f", "#24466e", "#3a6fa3", "#5f9ccf", "#8fc2ea", "#bfe0f8", "#ffffff"],
    "heart": ["#4a1530", "#8c2450", "#c23a6a", "#e85a8a", "#ff86a8", "#ffb3c8", "#ffd9e4"],
}

# One character per pixel in the hand-drawn pieces below; "." is empty.
PAL: dict[str, str | tuple[str, int]] = {
    # wraps and flesh by ramp step
    "O": ("wrap", 0), "1": ("wrap", 1), "2": ("wrap", 2), "3": ("wrap", 3), "4": ("wrap", 4), "5": ("wrap", 5), "6": ("wrap", 6),
    "Q": ("flesh", 0), "a": ("flesh", 1), "b": ("flesh", 2), "c": ("flesh", 3), "d": ("flesh", 4), "f": ("flesh", 5), "g": ("flesh", 6),
    # the mug and the cracked heart on it
    "B": ("mug", 1), "C": ("mug", 2), "D": ("mug", 3), "F": ("mug", 4), "G": ("mug", 5), "H": ("mug", 6),
    "q": ("heart", 2), "r": ("heart", 3),        # also the blush
    "I": "#0e0a10", "i": "#241a26",              # the empty inside of the mug
    # face
    "K": "#120c12", "k": "#1c1219", "n": "#120c12",  # hollows, socket rims, nose
    "E": "#fff8dc",                              # the glint in the eyes
    "m": "#1a0f16", "u": "#5a2c3c",              # mouth, tongue
    "t": "#e9dfbf", "W": "#ffffff",              # teeth; W also lights the sparkle
    "v": "#d6e8f2", "V": "#9fc0d4",              # drool
    # moth, coin, sparkle
    "w": "#ddd3c2", "o": "#8a5a14", "Y": "#ffd75e", "h": "#fff4c0", "y": "#d9a02a",
}


# ------------------------------------------------------- hand-drawn pieces ---

# Eyes and mouth go over the head; origin = the head's corner (21, 7) / (21, 12).
EYES = {
    "sad": [  # worried brows (inner corners up), glints high: looking up at you
        "..............",
        ".....k..k.....",
        "...kKK..KKk...",
        "..kKEK..KEKk..",
        "...kKK..KKk...",
    ],
    "blink": [
        "..............",
        "..............",
        "..............",
        "..kKKK..KKKk..",
        "...kk....kk...",
    ],
    "pop": [  # it noticed you
        "..............",
        "....kKk.kKk...",
        "...kKEKkKEKk..",
        "...kKKKkKKKk..",
        "....kKk.kKk...",
    ],
    "happy": [  # ^ ^ and a blush
        "..............",
        "..............",
        "....kK...Kk...",
        "...K..K.K..K..",
        "..qr......rq..",
    ],
}
MOUTH = {  # the wraps have slipped off the jaw: dried flesh and teeth
    "shut": [  # clenched
        ".......n......",
        ".....mmmmm....",
        ".....mtWtm....",
        "......mmm.....",
    ],
    "half": [
        ".......n......",
        ".....mmmmm....",
        ".....mtWtm....",
        ".....mmmmm....",
        "......mmm.....",
    ],
    "open": [  # the moan: the jaw drops
        ".......n......",
        ".....mmmmm....",
        "....mtWtWtm...",
        "....mmmmmmm...",
        "....mmuuumm...",
        ".....mmmmm....",
    ],
    "o": [
        ".......n......",
        "......mmm.....",
        ".....mmmmm....",
        ".....mmmmm....",
        "......mmm.....",
    ],
    "grin": [
        ".......n......",
        "...m.......m..",
        "...mmtWtWtmm..",
        "....mmmmmmm...",
        ".....muuum....",
    ],
}
# The empty mug, a little from above: chipped rim, a crack through the heart.
MUG = [
    ".BBBBBB.B.....",
    "BGHGGGF.DB....",
    "BFIIIIIIICB...",
    "BGiIIIIIiCB...",
    "BGFFFFDDBCBBB.",
    "BFFDDDDBCBB.CB",
    "BFDqrDqBCB..CB",
    "BFDrrrBrCB..CB",
    "BFDDrrrCCBBBCB",
    "BFDDDrDCCBCCB.",
    "BFDDDDCCBBBB..",
    ".BCCCCCCB.....",
    "..BBBBBB......",
]
# Ribs on the bare flank: bone, hollow, bone.
RIBS = [
    "dfd.",
    "abbd",
    "fgfd",
    "aaab",
    "dffd",
    "aaa.",
    ".d..",
]
# Wrapped fingers clamped round the near side of the mug, and the far hand's
# fingertips hooked over the rim.
HAND_NEAR = [
    "..O45..",
    ".O4566O",
    "O344OO.",
    "O34566O",
    ".O34OO.",
    ".O345O.",
    "..OO...",
]
HAND_FAR = [
    ".O44O",
    "O3455",
    ".O.O4",
]
DROOL = [["v", "V"], ["v", "v", "V"], ["v", "v", ".", "V"], ["v", ".", ".", ".", "V"]]
MOTH = [["ww.ww", ".wbw.", "..b.."], ["..b..", "wwbww", "w...w"]]
COIN = [  # spinning: face, three-quarter, edge, three-quarter
    [".oYo.", "oYhYo", "oYYyo", "oyYyo", ".ooo."],
    [".oY.", "oYho", "oYyo", "oyyo", ".oo."],
    [".o.", "oho", "oYo", "oyo", ".o."],
    [".Yo.", "ohYo", "oyYo", "oyyo", ".oo."],
]
SPARK = [[".w.", "wWw", ".w."], ["..w..", "..w..", "wwWww", "..w..", "..w.."]]
BANG = [".YY.", ".YY.", ".YY.", ".oo.", "....", ".YY."]


# ------------------------------------------------------------ the renderer ---

LIGHT = (-0.55, -0.75, 0.75)   # from the upper left, a little in front
_n = math.sqrt(sum(c * c for c in LIGHT))
LIGHT = tuple(c / _n for c in LIGHT)


@dataclass
class Shape:
    """A capsule (limb) or ellipse (body, head) shaded as if it were round."""
    kind: str
    mat: str
    a: tuple = (0.0, 0.0)          # capsule start / ellipse centre
    b: tuple = (0.0, 0.0)          # capsule end
    r0: float = 1.0
    r1: float = 1.0
    rx: float = 1.0
    ry: float = 1.0
    ang: float = 0.0               # ellipse rotation, degrees
    wrap: float = 0.0              # bandage seam spacing along the shape, px
    wrap_slant: float = 0.5
    wrap_phase: float = 0.0
    torn: Callable | None = None   # (u, v) -> True where the wrap is torn off
    bias: float = 0.0              # lighter (+) or darker (-), in ramp steps
    group: int = 0                 # shapes sharing a group draw no line between them

    def sample(self, px: float, py: float):
        """None outside; else (normal, u along the shape in px, v across it, -1..1)."""
        if self.kind == "capsule":
            (ax, ay), (bx, by) = self.a, self.b
            dx, dy = bx - ax, by - ay
            l2 = dx * dx + dy * dy or 1e-9
            t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / l2))
            cx, cy = ax + t * dx, ay + t * dy
            r = self.r0 + (self.r1 - self.r0) * t
            ox, oy = px - cx, py - cy
            d = math.hypot(ox, oy) / r
            if d > 1:
                return None
            length = math.sqrt(l2)
            v = (ox * -dy / length + oy * dx / length) / r
            return (ox / r, oy / r, math.sqrt(max(0.0, 1 - d * d))), t * length, v
        a = math.radians(self.ang)
        ca, sa = math.cos(a), math.sin(a)
        x, y = px - self.a[0], py - self.a[1]
        u = (x * ca + y * sa) / self.rx
        v = (-x * sa + y * ca) / self.ry
        d2 = u * u + v * v
        if d2 > 1:
            return None
        return (u * ca - v * sa, u * sa + v * ca, math.sqrt(max(0.0, 1 - d2))), u * self.rx, v


class Canvas:
    def __init__(self):
        self.col = [[None] * W for _ in range(H)]
        self.mat = [[None] * W for _ in range(H)]
        self.lvl = [[0] * W for _ in range(H)]
        self.part = [[-1] * W for _ in range(H)]
        self.n = 0
        self.groups: dict[int, int] = {}

    def put(self, x, y, color, mat=None, lvl=3, part=None):
        if 0 <= x < W and 0 <= y < H:
            self.col[y][x], self.mat[y][x], self.lvl[y][x] = color, mat, lvl
            self.part[y][x] = self.n if part is None else part

    def shape(self, s: Shape):
        if s.group and s.group in self.groups:
            part = self.groups[s.group]
        else:
            self.n += 1
            part = self.n
            if s.group:
                self.groups[s.group] = part
        for y in range(H):
            for x in range(W):
                hit = s.sample(x + 0.5, y + 0.5)
                if not hit:
                    continue
                n, u, v = hit
                mat = "flesh" if s.torn and s.torn(u, v) else s.mat
                lit = n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]
                f = 2.6 + 3.4 * max(-0.35, lit) + s.bias
                if s.wrap and mat == "wrap":
                    k = (u + v * s.wrap_slant * 2.0 + s.wrap_phase) / s.wrap
                    if k - math.floor(k) < 0.34:
                        f -= 1.4
                lvl = max(1, min(6, round(f)))
                self.put(x, y, RAMPS[mat][lvl], mat, lvl, part)

    def sprite(self, x0, y0, rows, part=None):
        if part is None:
            self.n += 1
        for j, row in enumerate(rows):
            for i, ch in enumerate(row):
                if ch in ". ":
                    continue
                p = PAL[ch]
                if isinstance(p, tuple):
                    self.put(x0 + i, y0 + j, RAMPS[p[0]][p[1]], p[0], p[1], part)
                else:
                    self.put(x0 + i, y0 + j, p, None, 3, part)

    def strip(self, pts, light=4):
        """A loose bandage end, one pixel wide."""
        self.n += 1
        for i, (x, y) in enumerate(pts):
            lvl = light if i % 2 == 0 else light - 1
            self.put(round(x), round(y), RAMPS["wrap"][lvl], "wrap", lvl)

    def finish(self):
        """Outlines in each part's own darkest shades, then a little occlusion."""
        out = [row[:] for row in self.col]
        for y in range(H):
            for x in range(W):
                m = self.mat[y][x]
                if m is None:
                    continue
                me = self.part[y][x]
                shadow_edge = lit_edge = in_front = False
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    X, Y = x + dx, y + dy
                    if not (0 <= X < W and 0 <= Y < H) or self.col[Y][X] is None:
                        if dx > 0 or dy > 0:
                            shadow_edge = True
                        else:
                            lit_edge = True
                    elif self.part[Y][X] < me and self.mat[Y][X] is not None:
                        in_front = True
                if shadow_edge:
                    out[y][x] = RAMPS[m][0]
                elif lit_edge or in_front:   # the lit side keeps some light, so thin limbs don't go dark
                    out[y][x] = RAMPS[m][max(1, self.lvl[y][x] - 2)]
        occluded = [row[:] for row in out]
        for y in range(H):
            for x in range(W):
                m = self.mat[y][x]
                if m is None:
                    continue
                for dx, dy in ((0, -1), (-1, 0)):
                    X, Y = x + dx, y + dy
                    if 0 <= X < W and 0 <= Y < H and self.part[Y][X] > self.part[y][x] and self.mat[Y][X] is not None:
                        if out[y][x] == RAMPS[m][self.lvl[y][x]]:
                            occluded[y][x] = RAMPS[m][max(1, self.lvl[y][x] - 2)]
                        break
        self.col = occluded

    def pixels(self):
        return [(x, y, self.col[y][x], self.mat[y][x]) for y in range(H) for x in range(W) if self.col[y][x] is not None]

    def stamp(self, pixels, dx=0, dy=0):
        for x, y, col, mat in pixels:
            if 0 <= x + dx < W and 0 <= y + dy < H:
                self.col[y + dy][x + dx], self.mat[y + dy][x + dx] = col, mat


# ------------------------------------------------------------- the mummy ---

def _add(p, d):
    return (p[0] + d[0], p[1] + d[1])


@lru_cache(None)
def _legs():
    c = Canvas()
    # Stick legs with knobbly knees: thick at the joint, thin at the ankle.

    def shin(u, v):   # the wrap has slipped down the near shin
        return 1.2 < u < 3.6

    c.shape(Shape("capsule", "wrap", (12.4, 23.6), (10.0, 28.6), 1.65, 1.5, wrap=2.4, wrap_slant=0.4, bias=-0.5))
    c.shape(Shape("capsule", "wrap", (10.0, 28.6), (10.5, 33.4), 1.5, 1.05, wrap=2.4, wrap_slant=0.4, wrap_phase=1.1, bias=-0.5))
    c.shape(Shape("capsule", "flesh", (9.4, 34.3), (12.8, 34.6), 1.15, 1.1, bias=-0.4))
    c.shape(Shape("ellipse", "wrap", (13.9, 22.9), rx=3.7, ry=2.6, ang=-15, wrap=2.4, wrap_slant=0.2))
    c.shape(Shape("capsule", "wrap", (15.2, 23.8), (19.2, 28.6), 1.75, 1.6, wrap=2.4, wrap_slant=-0.4))
    c.shape(Shape("capsule", "wrap", (19.2, 28.6), (18.7, 33.3), 1.6, 1.1, wrap=2.4, wrap_slant=-0.4, wrap_phase=1.0, torn=shin))
    c.shape(Shape("capsule", "flesh", (18.2, 34.3), (22.4, 34.6), 1.2, 1.1, bias=0.4))
    c.finish()
    return tuple(c.pixels())


@lru_cache(None)
def _torso():
    c = Canvas()
    # A bony hump of a back over a thin waist; the wraps have slipped off the
    # flank, and the ribs show through the skin.
    c.shape(Shape("capsule", "wrap", (16.4, 19.0), (14.6, 22.0), 1.6, 1.9, wrap=2.4, wrap_slant=0.3, group=1))
    c.shape(Shape("ellipse", "wrap", (17.4, 13.6), rx=3.9, ry=3.0, ang=-28, wrap=2.5, wrap_slant=0.3, group=1))
    c.shape(Shape("ellipse", "wrap", (18.6, 16.2), rx=5.0, ry=3.6, ang=-48, wrap=2.5, wrap_slant=0.35, wrap_phase=0.6, group=1))
    torso = c.n
    c.finish()
    c.sprite(17, 13, RIBS, part=torso)
    return tuple(c.pixels())


@lru_cache(None)
def _head(eyes: str, mouth: str):
    c = Canvas()
    c.shape(Shape("capsule", "flesh", (21.0, 13.4), (24.6, 13.0), 1.4, 1.4, bias=-0.6))

    def jaw(u, v):   # the wraps have slipped off the jaw
        return v > 0.42 and u > -1.5

    c.shape(Shape("ellipse", "wrap", (27.4, 11.0), rx=6.4, ry=5.8, ang=-8, wrap=2.3, wrap_slant=-0.35, torn=jaw, bias=0.9))
    head = c.n
    c.finish()
    c.sprite(21, 7, EYES[eyes], part=head)
    c.sprite(21, 12, MOUTH[mouth], part=head)
    return tuple(c.pixels())


def _arm(S, E, Wr, far=False):
    c = Canvas()
    # Stick arms: thin, with a knobbly elbow.
    if far:
        c.shape(Shape("capsule", "wrap", S, E, 1.5, 1.35, wrap=2.4, wrap_slant=-0.5, bias=-1.0))
        c.shape(Shape("capsule", "wrap", E, Wr, 1.35, 1.05, wrap=2.4, wrap_slant=-0.5, bias=-1.0))
    else:
        c.shape(Shape("capsule", "wrap", S, E, 1.75, 1.5, wrap=2.4, wrap_slant=0.5))
        c.shape(Shape("capsule", "wrap", E, Wr, 1.55, 1.15, wrap=2.4, wrap_slant=0.5, wrap_phase=1.2))
    c.finish()
    return c.pixels()


def _strip(pts, light):
    c = Canvas()
    c.strip(pts, light)
    return c.pixels()


def draw(f: dict) -> Canvas:
    """One frame. f: lean, bob (body, px), head (offset from the body), hand
    (hands + mug), swing (loose wraps, -1..1), eyes, mouth, and the extras:
    moth, coin, sparks, bang, drool."""
    lean, bob = f.get("lean", 0), f.get("bob", 0)
    body = (lean, bob)
    head = _add(body, f.get("head", (0, 0)))
    hand = f.get("hand", (0, 0))
    sw = f.get("swing", 0.0)
    out = Canvas()
    out.stamp(_arm(_add((19.8, 13.2), body), _add((27.0, 17.6), body), _add((34.2, 18.6), hand), far=True))
    out.stamp(_legs())
    out.stamp(_torso(), *body)
    out.stamp(_head(f.get("eyes", "sad"), f.get("mouth", "shut")), *head)
    hx, hy = _add((23.4, 6.2), head)   # a loose end off the crown, trailing behind
    out.stamp(_strip([(hx - k, hy + k * 0.3 + sw * k * 0.3) for k in range(5)], 5))
    elbow = _add((27.2, 21.2), body)
    out.stamp(_arm(_add((21.6, 16.2), body), elbow, _add((33.4, 22.4), hand)))
    out.stamp(_strip([(elbow[0] + 1.5 + sw * k * 0.4, elbow[1] + 1.6 + k) for k in range(4)], 4))   # off the elbow
    if "drool" in f:   # from the lower lip of the open mouth
        out.sprite(27 + head[0], 18 + head[1], DROOL[f["drool"]])
    if "coin" in f:   # drawn before the mug, so it drops into it
        (cx, cy), k = f["coin"]
        out.sprite(cx, cy, COIN[k])
    out.sprite(35 + hand[0], 14 + hand[1], MUG)
    out.sprite(35 + hand[0], 14 + hand[1], HAND_FAR)
    out.sprite(31 + hand[0], 19 + hand[1], HAND_NEAR)
    if "moth" in f:
        (mx, my), k = f["moth"]
        out.sprite(mx, my, MOTH[k])
    for (sx, sy), k in f.get("sparks", []):
        out.sprite(sx, sy, SPARK[k])
    if "bang" in f:
        out.sprite(*f["bang"], BANG)
    return out


# ----------------------------------------------------------- the timeline ---

# The idle sway, 12 frames: the body lurches forward and sinks, the head
# follows half a beat late and droops, the loose wraps swing after both.
LEAN = [0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0]
BOB = [0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0]
HEAD_X = [0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0]
HEAD_Y = [0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0]
SWING = [0.0, -0.3, -0.7, -1.0, -0.7, 0.0, 0.6, 1.0, 0.8, 0.4, 0.2, 0.0]
TREMBLE = [0, 0, 1, 0, 0, 0, 1, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0]
# A moth flutters out of the empty mug and back in.
MOTH_PATH = {
    14: ((38, 12), 1), 15: ((39, 9), 0), 16: ((41, 6), 1), 17: ((43, 4), 0), 18: ((45, 4), 1),
    19: ((46, 6), 0), 20: ((45, 9), 1), 21: ((43, 10), 0), 22: ((41, 11), 1), 23: ((39, 12), 0),
}


def idle() -> list[tuple[dict, int]]:
    """24 frames, 110 ms each: two sways; a blink in the first, a moan with
    drool (and the moth) in the second."""
    out = []
    for i in range(24):
        k = i % 12
        mouth = "open" if 15 <= i <= 19 else "half" if i in (14, 20) else "shut"
        f = dict(lean=LEAN[k], bob=BOB[k], head=(HEAD_X[k], HEAD_Y[k]), hand=(0, TREMBLE[i]),
                 swing=SWING[k], mouth=mouth, eyes="blink" if i in (9, 10) else "sad")
        if i in MOTH_PATH:
            f["moth"] = MOTH_PATH[i]
        if 16 <= i <= 19:
            f["drool"] = i - 16
        out.append((f, 110))
    return out


def hope_in() -> list[tuple[dict, int]]:
    """It notices you: it jerks upright with a "!", then beams."""
    return [
        (dict(lean=-1, bob=-1, head=(0, -2), eyes="pop", mouth="o", hand=(0, -1), swing=-1.0, bang=(17, 1)), 90),
        (dict(lean=-1, bob=-1, head=(0, -2), eyes="pop", mouth="o", hand=(0, -2), swing=-0.6, bang=(17, 1)), 90),
        (dict(lean=0, bob=-1, head=(0, -1), eyes="happy", mouth="grin", hand=(0, -1), swing=0.4), 100),
        (dict(lean=0, bob=0, head=(0, -1), eyes="happy", mouth="grin", hand=(0, -1), swing=0.8), 100),
    ]


def hope() -> list[tuple[dict, int]]:
    """Loop: a coin spins down into the mug, it glints, a happy hop."""
    out = []
    coin_y = [-4, 0, 4, 8, 11, 13]
    for i in range(12):
        f = dict(eyes="happy", mouth="grin", hand=(0, -1), head=(0, -1), swing=math.sin(i / 12 * 2 * math.pi))
        if i < 6:
            f["coin"] = ((38, coin_y[i]), i % 4)
        if i in (6, 7):            # the mug dips as the coin lands, and glints
            f["hand"] = (0, 0)
            f["sparks"] = [((37, 9), 1 if i == 6 else 0)]
        if i in (8, 9):
            f["bob"], f["head"] = -1, (0, -2)
        if i == 10:
            f["head"] = (1, -1)
        out.append((f, 100))
    return out


STILL_IDLE = 0   # the frame shown when motion is reduced
STILL_HOPE = 9   # index into hope(): beaming, no coin in the air


# --------------------------------------------------------------- outputs ---

def frames_and_timelines():
    """Unique frames, and each animation as a list of (frame index, ms)."""
    frames: list[list[list]] = []
    index: dict[tuple, int] = {}
    timelines = {}
    for name, seq in (("mm-idle", idle()), ("mm-hope-in", hope_in()), ("mm-hope", hope())):
        steps = []
        for f, ms in seq:
            grid = draw(f).col
            key = tuple(tuple(row) for row in grid)
            if key not in index:
                index[key] = len(frames)
                frames.append(grid)
            steps.append((index[key], ms))
        timelines[name] = steps
    return frames, timelines


def _rgba(hex_colour):
    h = hex_colour.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4)) + (255,)


def frame_image(grid, scale=1, bg=None):
    im = Image.new("RGBA", (W * scale, H * scale), (0, 0, 0, 0) if bg is None else _rgba(bg))
    px = im.load()
    for y in range(H):
        for x in range(W):
            if grid[y][x] is None:
                continue
            for j in range(scale):
                for i in range(scale):
                    px[x * scale + i, y * scale + j] = _rgba(grid[y][x])
    return im


def write_sheet(frames):
    """All frames side by side, as an indexed PNG (index 0 = transparent)."""
    colours = sorted({c for g in frames for row in g for c in row if c is not None})
    assert len(colours) < 256, len(colours)
    slot = {c: i + 1 for i, c in enumerate(colours)}
    im = Image.new("P", (W * len(frames), H), 0)
    px = im.load()
    for n, g in enumerate(frames):
        for y in range(H):
            for x in range(W):
                if g[y][x] is not None:
                    px[n * W + x, y] = slot[g[y][x]]
    palette = [0, 0, 0]
    for c in colours:
        palette += list(_rgba(c)[:3])
    im.putpalette(palette)
    SHEET.parent.mkdir(parents=True, exist_ok=True)
    im.save(SHEET, optimize=True, transparency=0)
    return im.size


def keyframes(name, steps):
    total = sum(ms for _, ms in steps)
    lines, t = [], 0
    for frame, ms in steps:
        lines.append(f"{t / total * 100:.3f}".rstrip("0").rstrip(".") + f"% {{ background-position: {-frame * W}px 0; }}")
        t += ms
    return f"@keyframes {name} {{ " + " ".join(lines) + " }", total


def write_css(sheet_size, timelines):
    idle_kf, idle_ms = keyframes("mm-idle", timelines["mm-idle"])
    in_kf, in_ms = keyframes("mm-hope-in", timelines["mm-hope-in"])
    hope_kf, hope_ms = keyframes("mm-hope", timelines["mm-hope"])
    still_idle = timelines["mm-idle"][STILL_IDLE][0] * W
    still_hope = timelines["mm-hope"][STILL_HOPE][0] * W
    hover = ".mascot-host:is(:hover, :focus-visible, [data-happy]) .mummy-sprite"
    block = "\n".join([
        "/* mascot:frames:start (written by scripts/draw_donate_mascot.py) */",
        (f".mummy-sprite {{ display: block; flex-shrink: 0; width: {W}px; height: {H}px; "
         f"background: url(\"{SHEET_URL}\") {-still_idle}px 0 / {sheet_size[0]}px {sheet_size[1]}px no-repeat; "
         f"image-rendering: pixelated; animation: mm-idle {idle_ms}ms steps(1, end) infinite; }}"),
        f"{hover} {{ animation: mm-hope-in {in_ms}ms steps(1, end) forwards, mm-hope {hope_ms}ms steps(1, end) {in_ms}ms infinite; }}",
        idle_kf,
        in_kf,
        hope_kf,
        "@media (prefers-reduced-motion: reduce) {",
        f"  .mummy-sprite, {hover} {{ animation: none; }}",
        f"  {hover} {{ background-position: {-still_hope}px 0; }}",
        "}",
        "/* mascot:frames:end */",
    ])
    css = CSS.read_text()
    pattern = re.compile(r"/\* mascot:frames:start.*?/\* mascot:frames:end \*/", re.DOTALL)
    if not pattern.search(css):
        raise SystemExit("globals.css has no mascot:frames markers")
    CSS.write_text(pattern.sub(lambda _: block, css, count=1))


def write_previews(out_dir: Path, frames, timelines, scale=8):
    out_dir.mkdir(parents=True, exist_ok=True)
    bg = "#0b0a10"
    seq = timelines["mm-idle"] * 2 + timelines["mm-hope-in"] + timelines["mm-hope"] * 3
    ims = [frame_image(frames[i], scale, bg) for i, _ in seq]
    ims[0].save(out_dir / "mummy-preview.gif", save_all=True, append_images=ims[1:],
                duration=[ms for _, ms in seq], loop=0, disposal=1)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--preview", type=Path, help="also write an enlarged GIF here")
    args = parser.parse_args()
    frames, timelines = frames_and_timelines()
    size = write_sheet(frames)
    write_css(size, timelines)
    if args.preview:
        write_previews(args.preview, frames, timelines)
    print(f"{len(frames)} frames, sheet {size[0]}x{size[1]} -> {SHEET.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
