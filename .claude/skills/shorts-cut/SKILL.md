---
name: shorts-cut
description: Cut a zh-TW ARAM Mayhem Short from one of Jason's replays (record clips, write the ledger and storyboard, render, check, hand over). Use when asked to cut, re-cut or restyle a Short, or to copy a reference video's editing style.
---

# Cut a Short from a replay

The rules live in `docs/shorts/prompt-highlight-hook.zh-TW.md`; read all of it first. This file is the
checklist of what must hold every time.

## Hard rules

- Every number and mechanism line cites a `data/shorts/ledger.json` entry (`[[c:ID]]`) and is labelled one
  of: measured in game (replay file, timeline, frames we looked at), two implementations agree, official
  source (Riot game data or notes), unverified. A gap is reported, never filled.
- No win or pick rates anywhere. No AI art. No sound effects and no music of our own; Jason adds a song at
  upload and copyrighted songs are never baked in.
- Use the game's own kill announcements (`record --announce`), zoomed in. Show the build. End on the nexus
  breaking when his side won.
- Jason 2026-11-22 chose all three creator-note options (prompt "Jason 2026-11-22 定的三點"):
  - full voice narration: a voiced line every 2-3 s from the first frame to the last, each one a ledger fact;
    the game sound glides to about 15 dB under every line (renderer GAME_UNDER_VOICE; at 0.45 Jason called the
    English cut's audio "a disaster") and comes up only at the kill announcements and the nexus. Before handing a
    cut over, transcribe it back (`whisper --model small.en` / `small`) and compare with the board;
  - end on one question or call-to-action line after the nexus (for example 「…你還會選嗎？留言告訴我」);
  - an opening sticker beside the hook card: a Riot summoner emote (CommunityDragon), never AI art or a drawn emoji.
- Jason 2026-11-22 after v2: the narration becomes the video's captions (CC), so neither voice nor subtitles name
  any other champion (no kill calls by name; "第二名" for stat comparisons). The narration explains why the build
  works: each item's and augment's Riot text (ledger `riot_game_data` claims), then how they connect. A connection
  is our reading of Riot text, reported as unverified, never as measured. No guesses at the player's intent or the
  enemy team, no purchase order. A slightly controversial angle ("自廢大絕", "AD 出魔攻裝？") is welcome.
- Jason 2026-11-22 after v3: no made-up terms in voice or subtitles (「技能裝」 is not a word players use); the
  closing question names something concrete. English cuts reuse the same clips and anchors, take every champion,
  item and augment name and effect from Riot's en_US text (ledger `*-text-en` claims), never our translation, and
  keep titles clear of claims the stats contradict (the "no ult" game still shows 7 R casts).
- Anything the replay cannot show (pick screens, own HUD, champ select) is either Jason's screenshot in a
  `"still"` scene or a redrawn `"cards"` scene with a `"tag"` saying where it came from.
- Nothing is uploaded. Hand the render to Jason; draft PRs only.
- No mouse or keyboard on the Mini while Jason uses it. Recording needs the client idle.

## Steps

1. Find the game (LCU match history) and run `python3 scripts/replay_clips.py outliers --rofl <file>
   --champion <slug>` to see which numbers stand out.
2. Record windows of at most 40 s: `replay_clips.py record --game <id> --champion <slug> --from <s> --to <s>
   --announce --free-frame-rate --out <absolute dir>`. Re-record any clip reported without game sound.
3. Write ledger entries, then the board under `data/shorts/boards/`, and run
   `python3 scripts/shorts_render.py check <board>`.
4. Render: `python3 scripts/shorts_render.py render <board> --media <dir> --font "/System/Library/Fonts/STHeiti Medium.ttc" --out <mp4>`.
5. Look at a contact sheet of the whole video (`fps=2,scale=216:384,tile=10x6`; this ffmpeg has no
   drawtext) and check every banner against the timeline. Measure loudness (`ebur128`).
6. Tests from `scripts/`: `python3 -m unittest test_shorts_render test_shorts_ledger test_replay_clips`.
7. Commit explicit paths, push, send a small copy with SendUserFile, and report sources by the four labels
   plus every gap.

## Timing a fully narrated cut

A scene with "say" lasts its voice line, so splitting a fight into lines moves every zoom and kill call. Lay the
lines out against the timeline's kill times, give each announcement
a short scene without "say" (its "zoom" "at" near 0.1), and keep every clip's "from" plus its scenes inside the
clip's length. Then look at the announcement frames again. EZ v3's board was laid out this way
(`data/shorts/boards/ezreal-back-to-basics-v3.zh-TW.json`). Voice with edge-tts, not the macOS fallback.
