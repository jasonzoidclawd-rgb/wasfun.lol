"""Check a Shorts storyboard against what Jason has already rejected.

Usage: python3 scripts/shorts_taste_check.py data/shorts/boards/<board>.json [...]

Each finding names the feedback it comes from (see .claude/skills/shorts-cut/taste.md).
FAIL is something Jason rejected in words; WARN is a rule whose exact meaning is not yet
confirmed by him, or one a later decision may override. Passing this check says nothing about
whether a cut matches his taste: only his rating does.
Exit code 1 when any board has a FAIL.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

# Jason 2026-11-24 on TK v5: "dont use those crappy sound effects you generated those are too bland".
SYNTH_SOUNDS = {"hit", "whoosh", "riser", "music"}
# Kenney CC0 packs (impact + interface). Jason 2026-11-24 on TK v8: "the weird sound effects are still
# there". Which sounds he meant is not confirmed; Kenney is the only stock family left in v8.
KENNEY_STEM = re.compile(
    r"^(impact[A-Z][A-Za-z]*_(heavy|medium|light)|impactMining|back|bong|click|close|confirmation|drop|"
    r"error|footstep_[a-z]+|glass|glitch|maximize|minimize|open|pluck|question|scratch|scroll|select|"
    r"switch|tick|toggle)$"
)
# Jason 2026-11-24 on Lillia/Katarina v2 and TK v7: "fewer pronouns".
PRONOUN_LIMIT = 2
CITE = re.compile(r"\[\[c:[^\]]*\]\]")


def stem(sound: str) -> str:
    return re.sub(r"_?\d+$", "", Path(sound).stem)


def is_broll(scene: dict) -> bool:
    return scene.get("kind") != "clip" or any(scene.get(k) for k in ("hook", "build", "cards", "card"))


def clip_minute(scene: dict) -> int | None:
    match = re.search(r"(\d{2,4})(?:-\d+)?\.(?:webm|mp4)$", scene.get("clip") or "")
    return int(match.group(1)) if match else None


def check(board: dict) -> list[tuple[str, str]]:
    scenes = board.get("scenes", [])
    found: list[tuple[str, str]] = []

    music = board.get("music") or {}
    if stem(music.get("file", "")) in SYNTH_SOUNDS:
        found.append(("FAIL", f"music bed '{music['file']}' is our synthesized track (rejected 2026-11-24)"))

    for i, scene in enumerate(scenes):
        for sfx in scene.get("sfx", []):
            name = stem(sfx.get("sound", ""))
            if name in SYNTH_SOUNDS:
                found.append(("FAIL", f"scene {i}: synthesized sound '{name}' (rejected 2026-11-24, 'crappy … too bland')"))
            elif KENNEY_STEM.match(name):
                found.append(("WARN", f"scene {i}: stock Kenney sound '{name}' (suspected 'weird sound effects', 2026-11-24, unconfirmed)"))

    # 「其他」 (other) is not a pronoun.
    said = " ".join(CITE.sub("", s.get("say", "")) for s in scenes).replace("其他", "")
    for pronoun in ("我", "他"):
        count = said.count(pronoun)
        if count > PRONOUN_LIMIT:
            found.append(("FAIL", f"voice says 「{pronoun}」 {count} times, limit {PRONOUN_LIMIT} ('fewer pronouns', 2026-11-24)"))

    if scenes and is_broll(scenes[0]):
        found.append(("WARN", "scene 0 is a card/build, not game footage ('shock value intro', 2026-11-24)"))

    for i in range(1, len(scenes)):
        if is_broll(scenes[i]) != is_broll(scenes[i - 1]) and not scenes[i].get("transition"):
            found.append(("WARN", f"scene {i}: A/B-roll switch with no transition ('the a roll and b roll switch can use some more transition', 2026-11-24)"))

    # The opener may flash the ending, then "rewind": only the A-roll after the first clip must run forward.
    minutes = [m for m in (clip_minute(s) for s in scenes if not is_broll(s)) if m is not None]
    minutes = [m for i, m in enumerate(minutes) if i == 0 or m != minutes[i - 1]][1:]
    jumps = [(a, b) for a, b in zip(minutes, minutes[1:]) if b < a]
    if jumps:
        found.append(("WARN", f"A-roll runs backwards in game time after the opener: {jumps} ('progression towards end game', 2026-11-24)"))
    return found


def main(paths: list[str]) -> int:
    failed = False
    for path in paths:
        findings = check(json.loads(Path(path).read_text()))
        print(f"{path}: {sum(1 for f in findings if f[0] == 'FAIL')} FAIL, {sum(1 for f in findings if f[0] == 'WARN')} WARN")
        for level, text in findings:
            print(f"  {level} {text}")
        failed |= any(level == "FAIL" for level, _ in findings)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
