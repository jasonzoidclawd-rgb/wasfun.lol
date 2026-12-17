---
name: creator-distill
description: Turn queued creator-video transcripts (scripts/creator_watch.py) into checked claims in data/creators/claims.json. Use when the creator watcher has a queue, or when asked to distill a creator video into game knowledge.
---

# Distill creator videos into checked claims

Creators are **leads, never sources**. A claim reaches the site only after our own
evidence backs it. Their words, footage and win rates never do. (Owner decisions
2026-11-15; guide rules in docs/research/mayhem-knowledge-base.zh-TW.md.)

## Branch and conflicts

All runs (the Mac mini watcher and the daily Xiaohongshu task) share branch
`claude/creator-leads` and one draft PR. Before editing anything:
`git fetch origin main claude/creator-leads`; if the branch exists, check it out and
`git merge --no-edit origin/main`, else start it from `origin/main`. Merge main first so
the next free V number in §8 is current.

If that merge conflicts, resolve it, never by dropping rows:
- `data/creators/claims.json`: union of both sides by `id` (main's row wins on the same id).
- `data/creators/xhs-seen.json`: union of `seen` (a `claims` value beats `before-since`).
- §8 待驗清單 in the knowledge base: keep every main row as is; renumber this branch's
  creator-lead rows to the next free V numbers and update any `V..` they are cited by
  in claims.json `evidence[].note`.
Then run the tests and `check-claims`, commit the merge, and push (never force-push).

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
     one-line test in `measure` (what to read, what to look for).
   - **Only two kinds of test exist** (owner correction 2026-12-07). Live servers have no
     custom ARAM Mayhem lobby; Howling Abyss has no practice tool, target dummies or bots; a
     real Mayhem game cannot force a champion or an augment (random pick of 3, one reroll).
     So a measure starts with one of:
     `召喚峽谷練習工具：` for a pure champion or item mechanic that needs no augment card and
     no Mayhem-only item (example: can Sylas's passive crit); or
     `實戰或回放觀測：` for anything that needs an augment, a Mayhem item or teammates: when
     that combination shows up in a real game or replay, which two numbers to read and divide.
     Write it as a ratio that does not depend on a setup nobody can force. Before writing it,
     look at the creator's video at the cited second: if the on-screen damage or heal numbers
     already give the ratio, compute it and show both numbers in the note, labelled as a reading
     from the creator's video (unverified, never 遊戲內實測); if not, say why. Never write
     「自訂大混戰」, bots or dummies outside the practice tool: `check-claims` rejects them.
     Never automate the game client or play by program or computer use.
   - **Damage follows code, so every damage or stat claim is measurable** (owner rule
     2026-11-15). Compute it: values from CommunityDragon
     (`python3 scripts/cdragon_formulas.py augment <slug>` /
     `champion <slug> [--slot P|Q|W|E|R]` prints an augment's or a champion's spell
     numbers, passives included, with `{hash}` names given back;
     `python3 scripts/spell_formula.py champion <slug> <slot> <calculation> --rank N
     --stat bonus_ad=100 ...` turns a calculation into its number, or names the part
     type, stat code or input it lacks), damage math from
     `src/lib/data/damage-calculations.ts` (armor/MR, pen, crit), haste as
     `1 - 100/(100+haste)`. If Riot's live files hold the whole formula, the claim ends official
     (the files state it), unverified (it needs our arithmetic or reading on top), partly or wrong
     with the computed number in the note, never needs_test. When a piece is
     missing (how two effects stack, what counts as a trigger, a passive or an unnamed
     `{hash}` value our files lack), say which piece in the note and give the row
     `predictions`: two or more hypotheses, each `{hypothesis, formula, expected}` with the
     number it predicts for the same test, plus `measure` (the number to read, in one of the two
     kinds of test above: a damage ratio, a stat panel value, a count). Pick a reading where the
     hypotheses predict different numbers; when they depend on a panel value, give the formula
     and one worked example. Only a claim with no number at all (a direction,
     a key binding) takes `not_formula` instead. `check-claims` enforces this.
   - A measured result settles a rule, not one claim: write it to the knowledge base
     §8 已確認 as a rule ("暴傷加法疊", "召喚師技能不算技能命中") and later claims that depend on
     it are computed from it (`source_kind` custom_game, `ref` = that V row), no new test.
   - Status labels follow CLAUDE.md "Claims about correctness" (owner rule 2026-11-17):
     verified = measured in the game (custom_game / owner_in_game evidence only); official = Riot's
     notes or Riot's live game files state it (riot_notes, or riot_game_data that holds the value or
     whole formula with nothing added by us; a ratio read through our stat-code table is added by us); unverified = the wiki, third-party statistics
     (aramkit play counts, also for pool claims), PBE files, or our own inference on top of the files
     (stacking, triggers, our arithmetic across sources) say the same; partly = right direction, wrong detail (say which);
     wrong = our evidence contradicts it. Our own computation agreeing is never "verified".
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

## Xiaohongshu via Chrome (daily scheduled task)

Xiaohongshu shows a login wall to scripts, so the Mac mini watcher skips it. A daily
scheduled task reads 二等饼干 through the Mini's logged-in Chrome instead (owner
decision 2026-11-15). Read only: never like, comment, follow, type into the site,
or touch the login; on a captcha or login wall, stop and report (no bypass).

1. Claude in Chrome: `list_connected_browsers`, select the macOS "Browser 1" (the
   Mini), `tabs_context_mcp` with createIfEmpty. If no browser is connected, stop and
   report.
2. Open `https://www.xiaohongshu.com/user/profile/<profile_id>` (data/creators/sources.json).
   With `javascript_tool` read `window.__INITIAL_STATE__.user.notes` (Vue refs:
   `._value` or `._rawValue`; flatten), keep `{id, title, type, likes, xsecToken}` in
   `sessionStorage` and return only ids, titles and types (tool output blocks query
   strings, so never return tokens or URLs).
3. New = video notes not in data/creators/xhs-seen.json whose publish time (first 8 hex
   digits of the id = Unix seconds) is on or after `since`; oldest first, at most 5 a run.
   Older ones go into xhs-seen.json as "before-since".
4. Per note: set `location.href` to `/explore/<id>?xsec_token=<token>&xsec_source=pc_user`
   from sessionStorage. Mute and pause the `<video>`, read its duration, the note
   `desc` and the first ~10 comments (`.comment-item .content`). Take one screenshot at
   scale 0.5 to find the burned-in subtitle band, then for t = 1, 3.5, 6, ... seek
   (`video.currentTime = t`, wait ~1 s) and `zoom` that band at scale 0.4 (batch these
   with `browser_batch`). Write the subtitles you read as `{t, text}` lines; that is the
   transcript (keep it in the session, never in the repo).
5. Distill each transcript with steps 1-6 above (`creator` = erdeng-binggan,
   `video_id` = note id, url without the token), then add the id to xhs-seen.json.
6. Then do "YouTube via Chrome" and "Bilibili via Chrome" below in the same tab (owner requests
   2026-11-22 and 2026-11-26), and only then close the tabs you opened. If
   `list_connected_browsers` comes back empty, wait a few seconds and ask once more before
   reporting that no browser is connected.

## YouTube via Chrome (same daily task)

Owner request 2026-11-22: the daily task also reads the YouTube creators in
data/creators/sources.json (防御塔质检员 `fytzjy`, 显眼煲 `xianyanbao`; since 2026-11-26 also the
top Korean and Chinese channels, `chrome_only`). The cloud can't reach YouTube (proxy 403), so read
them in the same Mini Chrome tab, read only, after 二等饼干.

1. On any youtube.com page, `fetch('/feeds/videos.xml?channel_id=<id>')` in `javascript_tool`
   and cut the text with regex (DOMParser is blocked by Trusted Types). fytzjy's channel id is
   `UCZUcBH8A0cEhHGPfr3ZWnlA`. Keep `{videoId, published, title, views}`.
2. New = ids not in data/creators/yt-seen.json for that creator and published on or after `since`.
   Per channel read at most its `cap` (default **2**), the most-viewed first; skip pure win-rate or
   news-poll titles. The feed has no view counts for Shorts: read them from the channel's `/shorts`
   tab (`ytInitialData` → `shortsLockupViewModel.overlayMetadata`).
   Mark the other new ids `skipped-cap` so the next run only looks at newer uploads.
3. Open `https://www.youtube.com/watch?v=<id>` (navigate on its own, then batch). The Shorts have
   no caption tracks; read the burned-in subtitles with a contact sheet instead of one zoom per
   second: define a function in the page that seeks the `<video>` (muted, paused) to t = 0.5, 2.7,
   4.9 ... , draws the subtitle band (`ctx.drawImage(video, 0, y0, 360, y1-y0, ...)`) of each frame
   into one canvas, 3 columns with the time printed above each crop, and shows it as a fixed `<img>`
   at the top left. One `zoom` of 1080x500 then reads ~18 subtitles. Find the band first with a
   sheet of 8 whole frames at 0.4 scale (fytzjy: y 395-465 when the title bar is on top, 422-478
   when it is not; xianyanbao: 462-500). The video canvas is not tainted on YouTube.
   Also read the first ~10 comments (POST `/youtubei/v1/next` with the comment section's
   continuation token, `commentEntityPayload.properties.content`). 포베 pins a comment that states
   the trigger condition and the arithmetic; treat it as part of the transcript (`t` = `0:00`).
   Korean (`lang` ko): write the claim in zh-TW and add "韓文由我們讀，無母語校對" to the evidence
   note; the reading itself stays 未驗證.
4. Distill with "For each transcript" (`creator` = the sources.json id, `video_id` = the video id,
   url `https://www.youtube.com/watch?v=<id>`), then record the id in yt-seen.json as `claims` or
   `no-claims`.

## Bilibili via Chrome (same daily task)

Owner request 2026-11-26 ("start syphoning the top korean and chinese channels"). Bilibili creators
in sources.json (`platform` bilibili, `mid`) are read in the same Mini Chrome (logged in), read only,
after YouTube. Never like, coin, follow, comment or send danmaku.

1. Open `https://space.bilibili.com/<mid>/video`, then in `javascript_tool`
   `fetch('https://api.bilibili.com/x/polymer/web-dynamic/v1/feed/space?host_mid=<mid>', {credentials:'include'})`
   (`x/space/wbi/arc/search` answers -403 unsigned). Archive items:
   `modules.module_dynamic.major.archive` {bvid, title, stat.play (text such as 18.9万)}, `modules.module_author.pub_ts`.
2. New = bvids not in data/creators/bili-seen.json for that creator, published on or after `since`;
   read at most `cap`, the most-played first; mark the rest `skipped-cap`. Skip win-rate titles.
3. Per video: `x/web-interface/view?bvid=` (aid, cid, desc), the top 12 hot comments
   `x/v2/reply?type=1&oid=<aid>&sort=1&ps=12`, and subtitles from `x/player/wbi/v2?aid=&cid=`
   (`data.subtitle.subtitles[].subtitle_url`) when there are any. Most of these videos have no
   subtitles and are voice over gameplay: then the transcript is the title, desc and comments only,
   and the summary says the voice was not read (gap). Tool output blocks some query strings:
   replace `=&?%` in text you return.
4. Distill with "For each transcript" (`video_id` = bvid, url `https://www.bilibili.com/video/<bvid>`),
   then record the bvid in bili-seen.json as `claims` / `no-claims`.

## Output

End with a short zh-TW summary for the owner: per video, how many claims and
their statuses, and the one or two most interesting verified or needs_test items. For the Korean and
Chinese top channels also give, per video read, one idea we could cut from Jason's own replays
(structure and idea only: never their footage, script or voice) and any question their comments ask
that our augment pages do not answer.
Do not edit site code, public/data/ or guides here: publishing verified claims to
pages is a separate, reviewed step.
