---
name: shorts-cut
description: Cut a zh-TW ARAM Mayhem Short from one of Jason's replays (record clips, write the ledger and storyboard, render, check, hand over). Use when asked to cut, re-cut or restyle a Short, or to copy a reference video's editing style.
---

# Cut a Short from a replay

Read `taste.md` (next to this file) first: it is Jason's current editing taste, one rule per line with his
own words and date, and it overrides the older, contradictory sections of
`docs/shorts/prompt-highlight-hook.zh-TW.md` (the table in taste.md lists which). The prompt doc still holds the
detailed craft notes. This file is the checklist of what must hold every time.

## Hard rules

- Every number and mechanism line cites a `data/shorts/ledger.json` entry (`[[c:ID]]`) and is labelled one
  of: measured in game (replay file, timeline, frames we looked at), two implementations agree, official
  source (Riot game data or notes), unverified. A gap is reported, never filled.
- No win or pick rates anywhere. No AI art. No synthesized sounds or music of our own (Jason 2026-11-24:
  "crappy … too bland"), and no Kenney stock sounds until he says which "weird sound effects" he meant
  (taste.md §5). Jason let us use game audio, the game's announcer and the champion's own voice lines; whether
  they are among the "weird" sounds is not confirmed. Jason adds a song
  at upload and copyrighted songs are never baked in.
- Use the game's own kill announcements (`record --announce`), zoomed in. Show the build. End on the nexus
  breaking when his side won.
- Jason 2026-11-22 chose all three creator-note options (prompt "Jason 2026-11-22 定的三點"):
  - full voice narration: a voiced line every 2-3 s from the first frame to the last, each one a ledger fact;
    the game sound glides to about 15 dB under every line (renderer GAME_UNDER_VOICE; at 0.45 Jason called the
    English cut's audio "a disaster") and comes up only at the kill announcements and the nexus. Before handing a
    cut over, transcribe it back (`whisper --model small.en` / `small`) and compare with the board;
  - end on one question or call-to-action line after the nexus (for example 「…你還會選嗎？留言告訴我」);
  - an opening sticker: a Riot summoner emote (CommunityDragon), never AI art or a drawn emoji. Since 2026-11-24
    second 0 is the most shocking gameplay, not the hook card ("shock value intro", taste.md §2); put the sticker on
    the hook wherever the hook now appears.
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

Jason 2026-11-24: "go over the game footage for scrip while also clip the a roll b roll as you go through it
and follow the shock value intro, a roll b roll intertwine and progression towards end game."

1. Find the game (LCU match history). `python3 scripts/replay_clips.py outliers --rofl <file> --champion <slug>`
   gives the timeline's numbers, but it is a lookup, not the plan.
2. Watch the whole game in order, recording windows of at most 40 s as you go:
   `replay_clips.py record --game <id> --champion <slug> --from <s> --to <s> --announce --free-frame-rate --out <absolute dir>`.
   Re-record any clip reported without game sound. While watching, write the voice lines and mark each A-roll
   (gameplay) and B-roll (augment pick, cards, build) cut at the game time it happens. Note the most shocking
   moment (the opener) and every step of any gradual build-up (each one gets its own short scene).
3. Write ledger entries, then the board under `data/shorts/boards/` in the fixed shape: shock opener → A/B roll
   intertwined in game order → progression to the endgame. Run
   `python3 scripts/shorts_render.py check <board>` and `python3 scripts/shorts_taste_check.py <board>`; fix every
   FAIL and say why each WARN stays.
4. Render: `python3 scripts/shorts_render.py render <board> --media <dir> --font "/System/Library/Fonts/STHeiti Medium.ttc" --out <mp4>`.
5. Look at a contact sheet of the whole video (`fps=2,scale=216:384,tile=10x6`; this ffmpeg has no
   drawtext) and check every banner against the timeline. Measure loudness (`ebur128`).
6. Tests from `scripts/`: `python3 -m unittest test_shorts_render test_shorts_ledger test_replay_clips test_shorts_taste_check`.
7. Commit explicit paths, push, send a small copy with SendUserFile, and report sources by the four labels
   plus every gap. Never write that a cut matches his taste: only his rating says that.
8. When he answers, add a row to taste.md's feedback log (his words, date, rating, which rule, whether it was a
   repeat) and mark the dated predictions right or wrong.

## Timing a fully narrated cut

A scene with "say" lasts its voice line, so splitting a fight into lines moves every zoom and kill call. Lay the
lines out against the timeline's kill times, give each announcement
a short scene without "say" (its "zoom" "at" near 0.1), and keep every clip's "from" plus its scenes inside the
clip's length. Then look at the announcement frames again. EZ v3's board was laid out this way
(`data/shorts/boards/ezreal-back-to-basics-v3.zh-TW.json`). Voice with edge-tts, not the macOS fallback.
