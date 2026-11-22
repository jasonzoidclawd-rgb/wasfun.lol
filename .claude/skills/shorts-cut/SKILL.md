---
name: shorts-cut
description: Cut a zh-TW or English ARAM Mayhem Short from one of Jason's replays (record clips, write the ledger and storyboard, render, check, hand over). Use when asked to cut, re-cut or restyle a Short, or to copy a reference video's editing style.
---

# Cut a Short from a replay

The rules live in `docs/shorts/prompt-highlight-hook.zh-TW.md`; read all of it first. This file is the
checklist of what must hold every time.

## Hard rules

- Every number and mechanism line cites a `data/shorts/ledger.json` entry (`[[c:ID]]`) and is labelled one
  of: measured in game (replay file, timeline, frames we looked at), two implementations agree, official
  source (Riot game data or notes), unverified. A gap is reported, never filled.
- No win or pick rates anywhere. No AI art inside the video (covers are the exception below). No sound effects and no music of our own; Jason adds a song at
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
- Jason 2026-11-22 after v3 (rated v4 zh "a solid 8"): lead with the build's most striking concrete number,
  in his words 「Ｑ多少下沒人在意,而是Ｑ的ＣＤ短到只有多少秒」. Hook, title, opening and closing say the same
  number. A number we calculate from Riot values (EZ Q 4.5 x 100/205 = 2.2 s) carries 「依 Riot 數值計算，未在遊戲內
  實測」 on screen (a clip scene's `"tag"`, stamped top right) and lists its gaps in the ledger.
- Pick screens are redrawn as the game's own cards (`"riot"` cards scene): Riot card art, rarity frame, tags, and the
  card text from the stringtable with its values filled in from the bin (ledger `riot_game_data`). Cards we only
  read by OCR (the unpicked ones) stay labelled unverified.
- The WASFUN.LOL plug (the site's overlay, still called wasfun.app on the site): only features the site's overlay page states (`messages/*.json` `overlay.*`, ledger kind
  `wasfun_product`), never win or pick rate. Grade badges come from `/api/overlay/data` tiers and are stamped as an
  illustration with their data date (`"app": {"tiers", "at", "note"}`), because they are today's grades, not what
  the overlay showed in that game. The address said and shown is wasfun.lol; wasfun.app does not resolve
  (checked 2026-11-22). Feature chips sit under the footage box when full-size cards fill it.
- Brand (Jason 2026-11-22 "just use full letters WASFUN.LOL for brand recognition"): every name the viewer reads is
  WASFUN.LOL in capitals: the watermark (renderer `BRAND`), subtitles, notes, end card, covers (wordmark bottom
  left, opposite the AI stamp), channel name, titles and descriptions. Addresses stay lowercase (https://wasfun.lol)
  and the handle stays @wasfunlol. Voice says "wasfun dot lol" (English) / 「wasfun.lol」 (zh); whisper it back.
  The site itself still says wasfun.app; renaming it is a separate PR, never part of a Shorts PR.
- Voices: zh-TW edge-tts; English Kokoro `kokoro:am_fenrir` at +10% (Jason's pick 2026-11-22 from 12 samples;
  edge-tts Andrew scored 6 and swallowed "No ult"). Kokoro runs locally through uv (`scripts/kokoro_voice.py`).
- Covers: a GPT illustration with no text (Codex image generation), the video's two title lines and one voiced
  line laid on with PIL, and an 「AI 示意圖」 / "AI illustration" stamp. Make 2-3 directions; Jason liked the
  card-pick one for EZ. `codex exec --skip-git-repo-check --enable image_generation -s workspace-write -C <dir>
  "<prompt>" < /dev/null` (without `< /dev/null` it waits on stdin forever).
- Anything the replay cannot show (pick screens, own HUD, champ select) is either Jason's screenshot in a
  `"still"` scene or a redrawn `"cards"` scene with a `"tag"` saying where it came from.
- Nothing is uploaded. Hand the render to Jason; draft PRs only.
- No mouse or keyboard on the Mini while Jason uses it. Recording needs the client idle.

## Watch the recording for mechanics

Jason 2026-11-22: spotting how the build plays out on screen is part of the edit ("those are the things you
should spot during recording"). He caught that EZ's autos shorten Q; the cut should have found it first.

- While watching each clip, note what happens between ability casts: autos, on-hit procs, resets, stacks. For
  every item and augment, read its Riot text (stringtable plus bin values) and ask what it changes in what you
  see: cooldown refunds on hit or on auto, haste, attack speed, stacking. EZ example: Mystic Punch refunds
  1.25 s on-hit (`ARAM_MysticPunch` CooldownRefund; Riot's text says 「命中效果」/"On-Hit", the wiki says basic attacks
  only, and Q 「可附加命中效果」, so whether Q triggers it is unverified), and Q refunds 1.5 s of its own cooldown on
  hit (`CDRefund`).
- Turn each interaction into the number a viewer would care about, from Riot values (EZ: Q 2.2 s after haste,
  about 0.95 s after one auto under Mystic Punch). Label it calculated, and put each unknown in the ledger as a
  gap (Mystic Punch's `MinCDR` 0.5 is unexplained, so the 0.95 s may be floored).
- Then look for it in the footage. Only an interval you can pin to that ability counts as measured, and it is an
  upper bound (the player may wait). On 2026-11-22 Ezreal's Q and auto bolts could not be told apart in 20 fps
  tiles at normal replay speed, so EZ's Q was not measured; next time record the fight at a slower replay speed
  or a closer camera.
- Compute it yourself with the repo calculator (`scripts/spell_formula.py`: `load_spell`, `run(..., mode="Kiwi")`
  for ARAM Mayhem); never ask Jason which number to use. Jason 2026-11-22: "dont pretend that you didnt see me ask
  you to calculate q CD, work that out by using our calculator". Give one answer with its derivation, say what the
  calculator cannot model (EZ: Mystic Punch's refund is subtracted by hand, its `MinCDR` 0.5 is in no file we have,
  runes are unknown), and when his number differs, show where the gap comes from (his 1.2 s matches 85 haste, not
  the game's 105). Then put the computed number in the ledger and the cut.
- What triggers an effect comes from Riot's stringtable text (resolve `{{ Item_Keyword_* }}` in the same locale),
  never from the wiki. When Riot's text and the wiki disagree and no file settles it (EZ: does Q's hit trigger
  Mystic Punch?), neither reading goes in the video. A number that depends on a case says which case and whether it is
  a bound (EZ: "one auto, Q back within 0.95 s" assumes Q missed; a Q hit is sooner).

## Steps

1. Find the game (LCU match history) and run `python3 scripts/replay_clips.py outliers --rofl <file>
   --champion <slug>` to see which numbers stand out.
2. Record windows of at most 40 s: `replay_clips.py record --game <id> --champion <slug> --from <s> --to <s>
   --announce --free-frame-rate --out <absolute dir>`. Re-record any clip reported without game sound.
3. Write ledger entries, then the board under `data/shorts/boards/`, and run
   `python3 scripts/shorts_render.py check <board>`.
4. Render: `python3 scripts/shorts_render.py render <board> --media <dir> --font "/System/Library/Fonts/STHeiti Medium.ttc" --out <mp4>`
   (English: `--font "/System/Library/Fonts/Supplemental/Arial Bold.ttf"`).
5. Look at a contact sheet of the whole video (`fps=2,scale=216:384,tile=10x6`; this ffmpeg has no
   drawtext) and check every banner against the timeline. Measure loudness (`ebur128`).
6. Tests from `scripts/`: `python3 -m unittest test_shorts_render test_shorts_ledger test_replay_clips`.
7. Commit explicit paths, push, send a 720p copy with SendUserFile (the project folder takes 20 MB at most:
   `scale=720:-2`, `-b:v 1200k`, `-b:a 96k`), and report sources by the four labels plus every gap.
8. Write the upload text per platform (see "Publishing"), but upload nothing until Jason says yes for that video.

## Checks that caught real mistakes (2026-11-22)

- A clip scene's `"tag"` is stamped top right and checked like a voice line. A tag too wide to sit beside the
  WASFUN.LOL watermark drops under it; look at a crop of the top of the footage box in both languages.
- Changing one line moves a run's start: the English build stopped with "starts at -0.80" when a line grew. Merge
  or shorten lines before the anchor, never move the anchor.
- Whisper both cuts and read them against the board. "Mystic Punch" comes out as "This stick punch" (Kokoro's
  pronunciation, not a mix problem).
- When a colleague questions a mechanic, quote Riot's stringtable text in both languages before answering, and
  correct the earlier claim in the thread if it came from the wiki.

## Publishing

Plan and handles: project memory `media-outlets` (YouTube Shorts zh-TW first, then English TikTok, handle
@wasfunlol). Jason creates accounts and signs in himself; you fill in profile text and art once he has.

- Title = the video's own two title lines (the hook number), plus `#Shorts` on YouTube.
- Description: the hook claim with the same on-screen label (「依 Riot 數值計算，未在遊戲內實測」), the wasfun.lol
  link, then hashtags (#大混戰 #海克斯大亂鬥 #ARAMMayhem, the champion, #英雄聯盟; English #arammayhem
  #leagueoflegends). Same rules as the video: no win or pick rates, no other champion named, no claim the ledger
  lacks.
- The channel description carries Riot's fan-content notice in English ("WASFUN.LOL isn't endorsed by Riot
  Games...").
- Cover: Jason's pick, with its AI illustration stamp.

## Timing a fully narrated cut

A scene with "say" lasts its voice line, so splitting a fight into lines moves every zoom and kill call. Lay the
lines out against the timeline's kill times, give each announcement
a short scene without "say" (its "zoom" "at" near 0.1), and keep every clip's "from" plus its scenes inside the
clip's length. Then look at the announcement frames again. EZ v3's board was laid out this way
(`data/shorts/boards/ezreal-back-to-basics-v3.zh-TW.json`). Voice with edge-tts, not the macOS fallback.

## Replay facts (16.23, 2026-11-22)

- The Replay API never shows the ability bar, whatever the interface flags, so cooldowns cannot be measured from
  a replay; calculate them and label it.
- The camera follows a player only when `selectionName` is the `summonerName`; `championName` is localized
  (伊澤瑞爾), so match on `rawChampionName`. `screencapture` grabs the desktop, not the fullscreen game; use
  `/replay/recording`.
- Kill banners show champion names only (zh-TW 伊羅旖 is Illaoi, not a player).
