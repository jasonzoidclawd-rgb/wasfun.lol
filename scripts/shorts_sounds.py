#!/usr/bin/env python3
"""Make the Shorts' own music bed and sound effects, synthesized here so no one else's
recording (and no licence question) goes into a film.

    python3 scripts/shorts_sounds.py .shorts-review/sounds

writes music.wav (an 8-bar 128 BPM loop in A minor: kick, clap, hats, sub bass and a
pluck arpeggio), whoosh.wav (for a zoom), riser.wav (1.5 s build-up) and hit.wav (a low
impact). Noise is seeded, so the files come out the same every run. A board points at
them with "music" and a scene's "sfx" (scripts/shorts_render.py).
"""
from __future__ import annotations

import sys
import wave
from pathlib import Path

import numpy as np

RATE = 44100
BPM = 128
BEAT = 60 / BPM
CHORDS = [(57, 60, 64), (53, 57, 60), (48, 52, 55), (55, 59, 62)]  # Am F C G, MIDI notes


def hz(note: float) -> float:
    return 440.0 * 2 ** ((note - 69) / 12)


def lowpass(signal: np.ndarray, cutoff: np.ndarray | float) -> np.ndarray:
    """One-pole low-pass; the cutoff may change per sample."""
    alpha = 1 - np.exp(-2 * np.pi * np.broadcast_to(cutoff, signal.shape) / RATE)
    out, y = np.empty_like(signal), 0.0
    for i, (x, a) in enumerate(zip(signal, alpha)):
        y += a * (x - y)
        out[i] = y
    return out


def kick(seconds: float = 0.35) -> np.ndarray:
    t = np.arange(int(seconds * RATE)) / RATE
    pitch = 45 + 110 * np.exp(-t * 28)
    return np.sin(2 * np.pi * np.cumsum(pitch) / RATE) * np.exp(-t * 9)


def clap(rng: np.random.Generator, seconds: float = 0.18) -> np.ndarray:
    t = np.arange(int(seconds * RATE)) / RATE
    noise = rng.standard_normal(t.size)
    body = noise - lowpass(noise, 900.0)  # keep the snap, drop the rumble
    return body * np.exp(-t * 22) * 0.5


def hat(rng: np.random.Generator, seconds: float = 0.05) -> np.ndarray:
    t = np.arange(int(seconds * RATE)) / RATE
    noise = rng.standard_normal(t.size)
    return (noise - lowpass(noise, 6000.0)) * np.exp(-t * 80) * 0.25


def tone(note: float, seconds: float, shape: str = "sine", decay: float = 4.0) -> np.ndarray:
    t = np.arange(int(seconds * RATE)) / RATE
    phase = 2 * np.pi * hz(note) * t
    wave_ = np.sin(phase) if shape == "sine" else 2 * ((hz(note) * t) % 1) - 1
    return wave_ * np.exp(-t * decay)


def place(track: np.ndarray, sound: np.ndarray, at: float, gain: float = 1.0) -> None:
    start = int(at * RATE)
    end = min(start + sound.size, track.size)
    if start < track.size:
        track[start:end] += gain * sound[: end - start]


def music(rng: np.random.Generator, bars: int = 8) -> np.ndarray:
    total = bars * 4 * BEAT
    drums, bass, keys = (np.zeros(int(total * RATE) + RATE) for _ in range(3))
    for bar in range(bars):
        root = CHORDS[bar % 4][0] - 24
        for beat in range(4):
            at = (bar * 4 + beat) * BEAT
            place(drums, kick(), at, 0.9)
            if beat in (1, 3):
                place(drums, clap(rng), at, 0.6)
            for half in (0, 0.5):
                place(drums, hat(rng), at + half * BEAT, 0.5 if half else 0.3)
                place(bass, np.tanh(2 * tone(root, BEAT * 0.45, decay=5)), at + half * BEAT, 0.5)
        for step in range(8):  # a pluck up and down the chord, one per eighth
            note = CHORDS[bar % 4][[0, 1, 2, 1, 0, 1, 2, 1][step]] + 12
            place(keys, tone(note, 0.3, "saw", decay=12), (bar * 4 + step / 2) * BEAT, 0.18)
    keys = lowpass(keys, 2500.0)
    mix = (drums + bass + keys)[: int(total * RATE)]
    return mix / np.max(np.abs(mix)) * 0.89


def whoosh(rng: np.random.Generator, seconds: float = 0.55) -> np.ndarray:
    t = np.arange(int(seconds * RATE)) / RATE
    swell = np.sin(np.pi * t / seconds) ** 2
    noise = rng.standard_normal(t.size)
    return lowpass(noise, 300 + 5000 * swell) * swell * 0.9


def riser(rng: np.random.Generator, seconds: float = 1.5) -> np.ndarray:
    t = np.arange(int(seconds * RATE)) / RATE
    rise = t / seconds
    noise = lowpass(rng.standard_normal(t.size), 400 + 7000 * rise ** 2) * rise ** 2
    sweep = np.sin(2 * np.pi * np.cumsum(200 + 900 * rise ** 2) / RATE) * rise ** 3 * 0.3
    return (noise + sweep) * 0.8


def hit(rng: np.random.Generator, seconds: float = 1.2) -> np.ndarray:
    t = np.arange(int(seconds * RATE)) / RATE
    boom = np.sin(2 * np.pi * np.cumsum(32 + 90 * np.exp(-t * 18)) / RATE) * np.exp(-t * 3.5)
    crack = lowpass(rng.standard_normal(t.size), 3000.0) * np.exp(-t * 30) * 0.6
    tail = lowpass(rng.standard_normal(t.size), 500.0) * np.exp(-t * 4) * 0.3
    return np.tanh(1.5 * (boom + crack + tail))


def save(path: Path, mono: np.ndarray) -> None:
    peak = np.max(np.abs(mono)) or 1.0
    data = (np.clip(mono / max(peak, 1.0), -1, 1) * 32767).astype("<i2")
    with wave.open(str(path), "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(RATE)
        handle.writeframes(data.tobytes())


def main(argv: list[str]) -> int:
    if len(argv) != 1:
        print(__doc__, file=sys.stderr)
        return 2
    folder = Path(argv[0])
    folder.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(20261121)
    for name, sound in (("music", music(rng)), ("whoosh", whoosh(rng)), ("riser", riser(rng)), ("hit", hit(rng))):
        save(folder / f"{name}.wav", sound)
        print(folder / f"{name}.wav")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
