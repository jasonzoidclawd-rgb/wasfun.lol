---
name: creator-distill
description: Turn queued creator-video transcripts (scripts/creator_watch.py) into checked claims in data/creators/claims.json. Use when the creator watcher has a queue, or when asked to distill a creator video into game knowledge.
---

# Distill creator videos into checked claims

Creators are **leads, never sources**. A claim reaches the site only after our own
evidence backs it. Their words, footage and win rates never do. (Owner decisions
2026-11-15; guide rules in docs/research/mayhem-knowledge-base.zh-TW.md.)

## Input

`python3 scripts/creator_watch.py pending` lists transcript files (outside the repo).
Each holds `creator`, `id`, `title`, `published`, `url` and `lines: [{t, text}]`
read by OCR from burned-in subtitles: expect typos (similar-looking characters),
missing lines and simplified Chinese game slang.

## For each transcript

1. Read it whole. Skip it (no claims) when it has no game content or is only about a
   Mayhem version or patch older than 26.22.
2. Split it into atomic claims, one checkable statement each. Write `claim` in
   **your own zh-TW words** (never copy the creator's sentence), with `t` = m:ss of
   the line it comes from, and `champion` (Data Dragon id, lower case) / `augment`
   (slug from public/data/augments.json) when one applies. Match Chinese names
   through `name_zh_CN` / `name_zh_TW` in public/data/augments.json and
   data/internal/champions.json; CN slang (小蜜蜂 = bees, 天帝 = stacking build,
   居家办公, etc.) see docs/research/mayhem-knowledge-base.zh-TW.md.
3. `kind`: number (a value or a change), mechanic (how one thing works),
   interaction (two things together, tricks), build (items/order), setting (client
   options), pool (who can roll what), winrate, opinion ("strongest", "trap").
   winrate and opinion are recorded as `dropped` and never checked further.
4. Check each claim, cheapest evidence first, and set `status`:
   - number: diff CommunityDragon values and formulas
     (data/internal/cdragon-augment-latest.json, cdragon-champion-latest.json,
     cdragon-item-latest.json; earlier patches via `git log -p` of those files and
     the knowledge base's change tables). Never leave a buff/nerf claim unchecked.
   - pool: our ARAMKit per-champion rows (data/internal/champion-build-feed.json,
     data/internal/stats-snapshots/*/champion-build-feed.json.gz) and
     data/internal/pool-rules.json.
   - mechanic: wiki text and Riot tooltips in public/data/augments.json, abilities.json.
   - interaction / setting / anything only play can show: `needs_test`, with a
     one-line test in `evidence[].note` (what to do in a custom game, what to look for).
   - verified = our evidence says the same; partly = right direction, wrong detail
     (say which); wrong = our evidence contradicts it.
   Evidence `source_kind` is one of riot_notes, riot_game_data, aramkit, wiki,
   owner_in_game, custom_game, and `ref` names the file/field you read.
   Never use the creator's video as evidence.
5. Append the claims to data/creators/claims.json (keep existing rows; id =
   `<creator>-<video id>-<short-slug>`, `patch` = current patch from
   public/data/pipeline-status.json, `checked_at` = today). Keep only claims worth
   knowing: skip generic tips anyone knows and duplicates of rows already there
   (if a new video repeats a known claim, leave the old row).
6. For each `needs_test` claim worth testing, add one row to §8 待驗清單 in
   docs/research/mayhem-knowledge-base.zh-TW.md (next V number, source "creator lead
   <video id> <t>").
7. `python3 scripts/creator_watch.py check-claims` must pass, then
   `python3 scripts/creator_watch.py done <ids>` for every transcript you finished.

## Output

End with a short zh-TW summary for the owner: per video, how many claims and
their statuses, and the one or two most interesting verified or needs_test items.
Do not edit site code, public/data/ or guides here: publishing verified claims to
pages is a separate, reviewed step.
