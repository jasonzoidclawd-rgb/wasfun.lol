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
# Jason 2026-11-25: "Many of the scenes were cut short of the development of multi kill".
# A multikill is the player's own kills, each within 10 s of the one before (the 5th within 30 s,
# League wiki, not checked by us). The 10 s matches Riot's banners in our replays: Katarina's kills
# 9.7 s apart were a quadra, Lillia's 27.5 s apart were not (ledger kt-kills, li-kills).
CHAIN_GAP_S = 10.0
PENTA_GAP_S = 30.0
# Our choice, unverified: the run-up that shows how the fight starts.
CHAIN_LEAD_S = 3.0
# Measured in game: the banner came 0-1.5 s after the kill on Katarina 704 and 2.5 s after it on
# Lillia 760 (queued behind the double kill's), and stayed about 3 s, so it was gone 5 s after the kill.
CHAIN_TAIL_S = 5.0
# Jason 2026-12-12: "update the skill by not mention timestamps, focus on build augment choice and
# progression". A game-clock time in voice, captions or titles: 14:30, 12 分 / 12 分鐘 / 四分半,
# "12 minutes", 12분.
GAME_CLOCK = re.compile(
    r"\b\d{1,2}:\d{2}\b|\d+\s*分(?:鐘|钟|多|半|\s*\d+\s*秒)?(?![之数數])|[一二三四五六七八九十兩两]+分(?:鐘|钟|半)"
    r"|\b\d+\s*(?:min|mins|minute|minutes)\b|\d+\s*분"
)
# Jason 2026-12-13: 「還是一堆秒數根本沒意義」. Elapsed seconds (「五殺 13.2 秒」「31 秒內」) fail too;
# only an ability cooldown may keep its seconds (「Q 的 CD 短到只有幾秒」 is a number he cares about, 2026-11-22).
SECONDS = re.compile(r"\d+(?:\.\d+)?\s*秒|[一二三四五六七八九十兩两半]+秒|\b\d+(?:\.\d+)?\s*(?:s|sec|secs|seconds)\b|\d+(?:\.\d+)?\s*초")
COOLDOWN = re.compile(r"冷卻|冷却|CD|cooldown|쿨", re.IGNORECASE)


def elapsed_seconds(text: str) -> str | None:
    """The first seconds count in text that is not an ability cooldown."""
    for match in SECONDS.finditer(text):
        if not COOLDOWN.search(text[max(0, match.start() - 10):match.start()]):
            return match.group(0).strip()
    return None


def stem(sound: str) -> str:
    return re.sub(r"_?\d+$", "", Path(sound).stem)


def is_broll(scene: dict) -> bool:
    return scene.get("kind") != "clip" or any(scene.get(k) for k in ("hook", "build", "cards", "card"))


def clip_minute(scene: dict) -> int | None:
    match = re.search(r"(\d{2,4})(?:-\d+)?\.(?:webm|mp4)$", scene.get("clip") or "")
    return int(match.group(1)) if match else None


def multikill_chains(kill_times: list[float]) -> list[list[float]]:
    """The player's kills grouped into multikills (two or more), in game order."""
    chains: list[list[float]] = []
    for moment in sorted(kill_times):
        limit = PENTA_GAP_S if chains and len(chains[-1]) == 4 else CHAIN_GAP_S
        if chains and moment - chains[-1][-1] <= limit:
            chains[-1].append(moment)
        else:
            chains.append([moment])
    return [chain for chain in chains if len(chain) >= 2]


def game_spans(board: dict) -> tuple[list[tuple[float, float, list[int]]], list[str]]:
    """Runs of back-to-back clip scenes as (game start, game end, scene indexes); B-roll or a jump ends a run."""
    starts = board.get("clip_starts") or {}
    spans: list[tuple[float, float, list[int]]] = []
    gaps: list[str] = []
    previous = None
    for i, scene in enumerate(board.get("scenes", [])):
        if scene.get("kind") != "clip":
            previous = None
            continue
        name = scene.get("clip")
        if name not in starts:
            gaps.append(f"scene {i}: no game time for clip '{name}' (add it to the board's clip_starts)")
            previous = None
            continue
        begin = starts[name] + float(scene.get("from", 0))
        end = begin + float(scene.get("seconds", 0))
        # a run may cross into the next recording when game time carries on (a long penta)
        if previous and spans and abs(begin - spans[-1][1]) <= 0.25:
            spans[-1] = (spans[-1][0], end, spans[-1][2] + [i])
        else:
            spans.append((begin, end, [i]))
        previous = name
    return spans, gaps


def multikill_findings(board: dict) -> list[tuple[str, str]]:
    kills = board.get("kills")
    if not isinstance(kills, dict) or not isinstance(kills.get("times"), list) or not kills.get("claim"):
        return [("FAIL", "board has no kills {claim, times}: the player's own kill times are needed to check "
                         "that each multikill plays out (2026-11-25, 'cut short of the development of multi kill')")]
    chains = multikill_chains(kills["times"])
    if not chains:
        return []
    spans, gaps = game_spans(board)
    found = [("FAIL", gap) for gap in gaps]
    for chain in chains:
        shown_anywhere = False
        for begin, end, indexes in spans:
            shown = [t for t in chain if begin <= t <= end]
            if not shown:
                continue
            shown_anywhere = True
            where = f"scene {indexes[0]}" if len(indexes) == 1 else f"scenes {indexes[0]}-{indexes[-1]}"
            if len(shown) < len(chain):
                found.append(("FAIL", f"{where} (game {begin:.1f}-{end:.1f} s) shows {len(shown)} of {len(chain)} kills of "
                                      f"the multikill at {chain[0]:.1f}-{chain[-1]:.1f} s ('cut short of the development of multi kill', 2026-11-25)"))
            elif chain[0] - begin < CHAIN_LEAD_S:
                found.append(("FAIL", f"{where} starts {chain[0] - begin:.1f} s before the first kill at {chain[0]:.1f} s; "
                                      f"show at least {CHAIN_LEAD_S:.0f} s of the run-up ('development of multi kill', 2026-11-25)"))
            elif end - chain[-1] < CHAIN_TAIL_S:
                found.append(("FAIL", f"{where} ends {end - chain[-1]:.1f} s after the last kill at {chain[-1]:.1f} s; "
                                      f"keep {CHAIN_TAIL_S:.0f} s so the game's banner plays out ('development of multi kill', 2026-11-25)"))
        if not shown_anywhere:
            found.append(("FAIL", f"multikill at {chain[0]:.1f}-{chain[-1]:.1f} s is not shown in any uninterrupted gameplay span "
                                  f"('cut short of the development of multi kill', 2026-11-25)"))
    return found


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

    for i, scene in enumerate(scenes):
        for field in ("say", "sub", "title"):
            text = CITE.sub("", scene.get(field) or "")
            match = GAME_CLOCK.search(text)
            if match:
                found.append(("FAIL", f"scene {i} {field}: game time 「{match.group(0).strip()}」 ('not mention timestamps, "
                                      "focus on build augment choice and progression', 2026-12-12)"))
            elif seconds := elapsed_seconds(text):
                found.append(("FAIL", f"scene {i} {field}: seconds 「{seconds}」 (「還是一堆秒數根本沒意義」, 2026-12-13; "
                                      "only an ability cooldown keeps its seconds)"))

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
    found.extend(multikill_findings(board))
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
