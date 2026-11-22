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

## Open choices (Jason's, not yet made)

Full voice narration, a call-to-action or question ending, an opening sticker. Don't adopt them until he
decides; see "等 Jason 決定" in the prompt.
