# ARAMGG real-data findings — release 16.19.1 (checked 2026-09-30)

Read this before the next ARAMGG proof run. Everything below was measured on real
provider output, not fixtures: the full ingest the owner's Actions workflow ran on
2026-09-29, its logs, three probes from 2026-09-28, the 19-credit probe of 2026-09-30
(section 4b), and free checks made on 2026-09-30. It is a dated snapshot: re-verify a
number against its source before relying on it. The run prompt that uses it is
`docs/plans/2026-09-30-aramgg-pr77-production-proof-run-prompt.md`; the numbers are
reproducible offline with `docs/research/aramgg-real-data/analyze_staged_feeds.py`.
What to do with the tiers and counts, and how to build our own data from them, is in
`docs/research/2026-09-30-aramgg-tiers-and-own-data-report.md`
(`analyze_own_data.py` reproduces its numbers).

## What matters most

1. **The real data already exists in git.** Branch `test/aramgg-full-proof-20260929`
   @ `a30d7e4` holds a full 173-champion ingest of `dataVersion 16.19.1`: validator 0
   errors / 2 warnings, replay 0 requests / 0 credits. It rehearses the verifier hook
   for free and is the golden baseline for the next run. The raw provider payloads were
   not kept (the runner's archive died with the job, no artifact was uploaded).
2. **The pair win-rate triplets are not what the feed labels them.** ARAMGG's public
   docs (read 2026-09-30) say a champion+augment row's `winRate`, `wins` and `games`
   are **anonymous client uploads aggregated across all servers** (`aramgg-client-upload`,
   `WORLD`) once the row has **≥ 255 games**; below that they stay null. The 2026-09-28
   expanded-endpoint probe (Aatrox) labels them `winRateGamePatch 16.18`,
   `winRateDate 2026-09-21`, and the staged feed's Aatrox rows carry exactly those
   numbers (3 of 3 rows: wins, games, rank, tier identical). The feed calls every pair
   row `tencent/CN`, patch 26.19, date 2026-09-26, which is true only of
   `appearanceRate`, `rank` and `tier`. The lane reads only `win_rate`,
   `num_win_games`, `num_games`, `pick_rate`, `rank` and `tier` from a raw row, so it
   cannot label the triplets truthfully without a change. This fails the brief's
   "truthful source / patch / observation date"
   (section 4, gate G18 in the run prompt). **The probe of 2026-09-30 settled the fix:**
   the raw rows do carry per-row `win_rate_source`, `win_rate_region`,
   `win_rate_game_patch`, `win_rate_date`, `win_rate_generated_at` and
   `win_rate_minimum_games`, which the lane ignores, so G18 is a mapping change with no
   further credits. Of 900 measured rows on 8 sampled champions, 97.9 % are patch 16.18,
   1.4 % patch 16.17 and 0.7 % carry no patch (section 4b).
3. **The cloud environment's key is rejected; the Actions secret works.**
   `ARAMGG_DATA_API_KEY` in a Claude Code cloud session gets HTTP 401 `invalid_api_key`
   (checked 2026-09-30; 58 characters, no `hx_live_` prefix). The repo secret
   authenticated on 2026-09-28 and 2026-09-29. Paid runs therefore go through GitHub
   Actions unless the owner replaces the environment value. A 401 costs nothing, so
   do not burn a session debugging it.
4. **A full sync costs ~181 of the 200 daily credits** (observed). One attempt per UTC
   day, about 9 to 10 minutes.
5. **The release is ageing.** `16.19.1` (rows dated 2026-09-26) is still what ARAMGG
   serves. Ingest refuses observations older than 7 days, so a fetch of this release
   fails validation *after* the paid loop from 2026-10-04 UTC. The site's own 72 h
   freshness rule (observation = end of the data date) calls the source stale from
   2026-09-30 00:00 UTC, i.e. already today.
6. **Promoting the real feeds turns 15 tests red** on today's merged code, and the site
   loses all grades: ARAMGG champion rows carry no `history`, so the score pack is null.
   That is a grades decision, not a defect of the proof run, and the owner answered it on
   2026-09-30: **use ARAMGG's tiers**. How (labelled tiers, a tier prior, our own
   posterior from the counts) is in the tiers report; none of it is part of the proof
   run. The site still builds (7,281 pages), the boundary check finds 0 leaks and the
   rendered-HTML lint 0 problems.
7. **The provider's numbers are cleaner than the gates assume.** Win-rate arithmetic
   is exact to the 4th decimal, every pair sample is at least 255 games (the documented
   floor), only 5 of 20,082 rows equal the global rate, and all 173 champions join by
   Riot id.
8. **A cloud session cannot download Actions artifacts.** The probe's artifact uploaded
   (id 11080019332), but `curl` through the session proxy gets `CONNECT tunnel failed,
   response 403` for `productionresultssa12.blob.core.windows.net:443`: the environment's
   network policy denies the host. The owner adds `productionresultssa*.blob.core.windows.net`
   (or broadens Network access) in the cloud environment's settings. Until then a paid run
   cannot hand its raw archive to a session, and the run prompt's artifact rule blocks it.
9. **The probe credits are spent.** 19 on 2026-09-30 (run 36678491702); the pool read
   200 remaining before and 181 after (06:30 UTC). No further probing is needed.

## 1. Where the real data lives

| What | Where |
| --- | --- |
| Full ingest, feeds and snapshot | branch `test/aramgg-full-proof-20260929`, commit `a30d7e4` "data: prove ARAMGG full staging ingest": `data/internal/augment-stats-feed.json`, `champion-build-feed.json`, `stats-snapshots/2026-09-26/*.json.gz` |
| Its log | Actions run 36549989816 (job 109345530528), 2026-09-29 09:34 to 09:43 UTC. Workflow `aramgg-full-proof.yml` on that branch: fetch, validate, replay with zero requests, commit. Started by pushing `.aramgg-full-proof-trigger` |
| CI with the real feeds | runs 36551156289 and 36551482999 on that branch: red, 15 failing tests (section 6) |
| Probes, 2026-09-28 | runs 36424467224 (live probe), 36424607797 (expanded champion probe), 36424794121 (raw values probe), branch `test/aramgg-live-probe-20260928` |
| Probe, 2026-09-30 | run 36678491702 (job 109768594313), one-shot workflow `aramgg-tier-probe.yml` (removed after use; it is in `2dc3828`) on `claude/aramgg-pr77-verification-rq21zz`: 19 credits, success. Script `docs/research/aramgg-real-data/probe_tiers_expanded.py`. Its artifact (id 11080019332, private, 7 days) is not downloadable from a session (item 8 above); the results below are read from the job log |
| The failed full ingest, 2026-09-28 | run 36426107308: 8 min, then `refresh failed at validate: 18 live rows neither matched nor reviewed`. The identity gate now runs before the paid loop |
| The release today | free `config.json` on 2026-09-30 05:45 UTC: `dataVersion 16.19.1`, `gamePatch 16.19` (site 26.19), `apiRelease 1`, published 2026-09-27T11:53Z |
| The provider's docs | public and keyless: `https://data.dtodo.cn/api/v1/en/docs/cf-data-api.md` (203 lines, read 2026-09-30). Quoted in section 4: the 255-game client-upload floor and the WORLD aggregation. They still say nothing about the `pick_rate` denominator. They confirm 175 credits for 173 champions, `HEAD` free but keyed, 404 for a missing file, `Upstream failures refund the reserved credits` |

Only the staging branch carries the real feeds; `main` and PR #77 still hold the
arammayhem feeds.

## 2. Access, cost and timing

| Fact | Value |
| --- | --- |
| Cloud env key | rejected: 401 on `HEAD /augments.json` with `Authorization: Bearer` and with `x-api-key`; a keyless request answers the same `invalid_api_key`. This matches the 2026-09-27 handoff |
| Actions secret | works (probe, full-ingest and proof runs on 09-28 and 09-29) |
| Pool | 200 credits per UTC day, resets 00:00 UTC. Probes on 09-28 used 6 (3 + 2 + 1); the probe on 09-30 used 19 (1 + 1 + 1 + 8 × 2) |
| A full sync | 09-29: 185 requests (2 of them free `config.json` reads), 183 charged by the client's counter, and the provider's `usedToday` read **181** after the run (`remaining 19`). The minimum is 175 (1 + 1 + 173), so up to ~6 retried attempts were charged, if nothing else used credits that day; the client counts every attempt, refunded failures included |
| Duration | 8 m 21 s (09-28) and 9 m 40 s (09-29). Pacing alone (1.1 s per request) is about 3.5 minutes; the rest is response time, retries and rate-limit waits, which the log does not itemise |
| Free | `config.json` (keyless, `Cache-Control: max-age=300`) and `HEAD`. A keyed `HEAD` returns `x-credits-cost`, `x-credits-used-today`, `x-credits-daily` and `x-credits-remaining` (0 / 0 / 200 / 200 on 09-30 at 06:30 UTC), so credits before a run can be read for free |
| `--credit-budget` | must clear 183; a cap of 185 leaves no margin. The provider's `x-credits-remaining` is the authority |

## 3. The release and its clocks

- Every row is dated 2026-09-26 (`sourceDates` spread 0 days); `dataDate` 2026-09-26;
  `observationKey dataDate:2026-09-26`; `observedAt` null (the source gives a date only).
- Ingest gate `MAX_OBSERVATION_AGE = 7 days` (`aramgg_adapter_contract.py`): valid
  through 2026-10-03 UTC, failing from 2026-10-04 unless a newer release is published.
  It is only checked after the per-champion loop, so the money is spent first; a
  pre-loop age check on the `augments.json` row dates would save the day.
- Site gate `OBSERVATION_MAX_AGE = 72 h` (`stats_freshness.py`), measured from the end
  of the data date (2026-09-26 23:59:59 UTC): the source is "stale" from 2026-09-30
  00:00 UTC, so a switch today would report it so until ARAMGG publishes a newer
  release.
- `stats-snapshots/` on `main` holds legacy dirs `2026-09-21`, `2026-09-25`,
  `2026-09-28`. The lane writes `<dataDate>/…` only when no readable file exists
  there, so an ARAMGG release dated 2026-09-28 would silently *not* write its
  snapshot next to the legacy one. Today's release (09-26) has no collision.

## 4. What the feeds contain

Source: the staged feeds (`a30d7e4`), 173 champions, 21,644 pair rows.

| Topic | Measured |
| --- | --- |
| Roster join | 173 feed champions = 173 roster champions; `identity` is `riot-id` for all 173; provider ids are unique numeric Riot ids; 0 missing, 0 extra; `failures` 0; `championsNotRanked` 0; `perChampionFileMissing` (404) 0 |
| Pair rows | 21,644 (per champion 95 to 162, median 126; fewest viktor, xerath, ziggs; most udyr, tryndamere); **20,082 measured, 1,562 not-published (7.2%)**, all-null, none carries games or wins; 0 partial triplets; 0 duplicate (champion, rarity, augment); every row has `sourceRank` and `sourceTier`; population `tencent/CN` throughout |
| Arithmetic | `games` and `wins` are integers, 0 zero-game rows (0 dropped), 0 with wins above games. `abs(100·wins/games − winRate)`: **max 0.00500 pp**, median 0.0025; 15 rows sit a floating-point hair above 0.005, none above 0.0051. `winRate` carries 2 decimals of percent (the 4-decimal fraction). The ingest tolerance is 0.51 pp and the site's 0.06 pp: 100× and 12× looser than the data |
| Sample floor | the smallest published pair sample is **255 games** (p1 266, median 2,260, max 106,878); 0 rows below 255. The docs state exactly this: "once a champion-Augment row has at least 255 anonymously uploaded client games … rows below the threshold remain `null`" (`winRateMinimumGames`). So the 1,562 not-published rows are rows under the floor, and every measured row is a client-upload aggregate |
| **Pair win-rate provenance** | **Not what the feed says; the raw rows say it themselves.** Docs: `winRate` / `wins` / `games` of a champion+augment row are `aramgg-client-upload`, `WORLD`, aggregated across all servers, floor 255 games. Raw `data/champion-augments/266.json` (probe 2026-09-30, Aatrox, 126 rows): every row has `win_rate`, `num_games`, `num_win_games`, `pick_rate`, `rank`, `tier`, `total`; **123 rows also carry `win_rate_source`, `win_rate_region`, `win_rate_minimum_games` and 122 carry `win_rate_game_patch`, `win_rate_date`, `win_rate_generated_at`** (the 3 not-published rows carry none; one measured row has a null patch and date). The row-level Tencent label is separate: tuple tail (version 16.19, date 2026-09-26), `stats_json` `source tencent`, `region CN`. The expanded endpoint gives the same values per row (`winRateSource`, `winRateRegion`, `winRateGamePatch`, `winRateDate`, `winRateMinimumGames`) beside `source tencent`, `region CN`, `gamePatch 16.19`, `date 2026-09-26` for `pickRate`, `rank`, `tier`. Measured rows on 8 sampled champions (section 4b): 881 of 900 patch 16.18 dated 2026-09-21, 13 patch 16.17 dated 2026-09-07, 6 with no patch or date. The staged feed labels all 21,644 pair rows `population tencent/CN` and the feed `patch 26.19`, `dataDate 2026-09-26`: true only of `appearanceRate`, `rank` and `tier`. The lane's normalizer reads none of the `win_rate_*` provenance keys, so the fix (gate G18) is a **mapping change**, not a probe or a paid re-fetch |
| Pair win rate | 31.21 to 69.88, median 47.88 |
| Pair vs global | comparable 20,082; equal within 0.005 pp: **5 (0.025%)**; within 0.05 pp 122; within 0.5 pp 1,185 (5.9%); within 1.0 pp 2,345. Coincidence at the honest 0.005 pp tolerance is rare; at 0.5 pp it is not, so never test copying at a loose tolerance. All 5 equal rows are augments listed by 13 to 173 champions (tahmkench Stats!, trundle BONK!, shyvana Nightstalking, yuumi Pinball, ziggs King Me) |
| Coverage of augments | every augment is listed by ≥ 6 champions (median 99, max 173); **no single-champion augment** exists in this release |
| Two different frames | pair − global: mean **−4.46 pp**, stdev 4.77; games-weighted per augment **−2.77**. Pair − its own champion's win rate: games-weighted **−0.11**. Mean global augment rate 52.13 vs mean champion rate 49.31 (+2.82). The populations differ (pair triplets are WORLD client uploads, the global augment rate and champion rate are Tencent CN), which fits the offset. Subtracting global from pair calls 14,009 of 20,082 rows "≥ 2 pp worse" and only 1,525 "≥ 2 pp better"; against the champion's own rate it is 2,933 better, 7,989 worse. Never treat `pair − global` as an effect |
| Appearance (`pick_rate`) | present on all 21,644 rows (`appearanceRate` 0.01 to 32.55%, median 1.69); rank-1 rows median 18.3%; never equal to the global `pickRate` (0 rows); `championAugmentsWithoutPickRate` 0. Per champion the rows sum to **359 to 380%** (median 370). That fits "share of the champion's games in which the augment was picked, summing to picks per game" but is an empirical hint, not primary evidence: the unit stays `unconfirmed`, the UI stays Seen |
| Identity | 211 global rows, all `live` (72 prismatic, 80 gold, 59 silver); **195 resolved by `key`, 16 reviewed provider-only** (`alias:unresolved`, no CDragon card) = **1,193 pair rows (5.5%)** with `augmentId` null. Names: Adaptive Ward, Don't Change the Channel, Forged By The Master, It's Go Time, Pat On The Back, Pin Cushion, Porcupine, Pursuit of Power, Squishy Slappy Grab, Terrain'd, Trusty Weapon, Ultra Hydra, Upgrade Death's Dance, Upgrade Ravenous Hydra, Upgrade Sundered Sky, Warlock Juicebox. Every pair augment exists in the global list |
| Global rows | `winRate`/`pickRate` only: **no `games` or `wins`** (cannot be recomputed), all `tencent/CN`, win rate 42.75 / 51.93 / 65.41 (min / median / max), pick rate up to 64.65% |
| Champion rows | `winRate` for all 173 (40.60 / 49.02 / 57.27), **`games` null for all**, `pickRate` sums to exactly 1000.0%, **no `history`** |
| Semantics | `semantics["augments[].winRate"].status = champion-specific`, `rowsEqualToGlobal 5`, `rowsCompared 20082`, `rowsNotPublished 1562`, `labelsFromProvider [champion-specific, not-published]`; `units.appearanceRate.status = unconfirmed` |

### 4b. The 2026-09-30 probe (run 36678491702, 19 credits, read from the job log)

| Call | Credits | Result |
| --- | --- | --- |
| `config.json` | 0 | `dataVersion 16.19.1`, `gamePatch 16.19`, `apiRelease 1`, published 2026-09-27T11:53:47Z |
| `HEAD augments.json` | 0 | ok; headers `x-credits-cost 0`, `used-today 0`, `daily 200`, `remaining 200` |
| `augments.json` | 1 | 211 rows, `statsAvailable` 211. Row keys: description, enabled, iconUrl, id, key, name, rarity, rarityDisplayName, rarityName, stages, stats, statsAvailable, tooltip, topChampions. `stats` keys: date, gamePatch, games, pickRate, region, source, tier, winRate, wins, all `tencent` / `CN` / 16.19 / 2026-09-26. **Global tier** 9 / 23 / 32 / 21 / 126 (T1 to T5), mean win rate by tier 60.82 / 57.59 / 54.86 / 53.13 / 49.65, Spearman(tier, win rate) −0.884. `winRate` and `pickRate` equal the staged global feed on 211 of 211. `stages` empty on all 211. `topChampions`: 6 per augment (1,266 in all), each with `rank` and `stats: null` |
| `champions.json` | 1 | 173 rows, all ranked. Tier 7 / 19 / 26 / 18 / 103; tier and win rate equal the staged feed on 173 of 173. `stats` has `wins` and `games` keys, null |
| raw `champion-augments/266.json` | 1 | Aatrox: see the provenance row above. `stats_json` keys `augment_trios`, `augment_trios_source`, `augments`, `region`, `source`. Equals the staged feed on 126 of 126 rows |
| expanded `champions/{id}.json` × 8 | 16 | Aatrox 126 rows, Udyr 162, Viktor 95, Brand 116, Miss Fortune 135, Evelynn 107, Ivern 127, Ashe 132: **1,000 rows, all equal to the staged feed rows (0 different)**; 900 measured, 100 not published (Ivern 53 of 127, Evelynn 30 of 107). Keys per row: date, gamePatch, games, pickRate, rank, region, source, tier, total, winRate, wins, plus the `winRate*` provenance keys on measured rows |

- **Older-patch rows.** 16.18 on 881 of 900 measured rows (Aatrox 120 of 123, Udyr 155 of 157, Viktor 86 of 87, Brand 113 of 115, Miss Fortune 135 of 135, Evelynn 73 of 77, Ivern 67 of 74, Ashe 132 of 132), 16.17 dated 2026-09-07 on 13, no patch or date on 6. Whether the older rows are a fallback for thin samples is not established.
- **Trios.** `augmentTrios` (expanded) and `augment_trios` (raw): 0 to 5 per champion (Aatrox 3, Udyr 4, Viktor 5, Brand 5, Miss Fortune 5, Evelynn 0, Ivern 0, Ashe 5); each has `augmentIds`, `augments`, `games`, `pickRateTier` (null), `winRateTier` (null) and `stats` (`aramgg-client-upload`, `WORLD`, 16.18, 2026-09-21, `tier` null). Docs: emitted from 151 games, up to five per champion "sorted by win rate and games". Samples of 151 to 220 games; Ashe's first trio is 138 of 172 (80.2 %). A top-five by win rate carries a winner's curse.
- **`minGames`** per champion (smallest measured pair sample): 255 to 365 on the 8 champions, matching the 255 floor.

**Golden digests** (SHA-256 of canonical JSON, keys sorted, `fetchedAt`,
`checkedAt` and `observationFirstSeenAt` removed): `augment-stats-feed`
`2ea4e6331453d57cba03f1e26ca57fbed38999f610dc3c4b67471d4698989a8f`,
`champion-build-feed`
`2805c1094ac12056ed3b6d83118fbe5c649c72834feb67a470407fe0a56fd61e`. A new fetch of
the same `dataVersion` should reproduce them; a difference means the provider changed
data within a release (or the lane's feed shape changed) and needs a look.

## 5. Ten shared-augment examples (real, recomputed)

Widest spread among augments with three or more champions at 500 or more games; every
row's `wins/games` reproduces its win rate to 0.005 pp.

| Augment | Global | High | Middle | Low |
| --- | --- | --- | --- | --- |
| Echo Cast | 51.98 | twistedfate 69.88 (26370/37738) | lillia 46.19 (661/1431) | naafiri 36.93 (226/612) |
| Draw Your Sword | 61.01 | caitlyn 68.53 (28614/41751) | ashe 52.13 (2923/5607) | kayle 37.05 (1542/4162) |
| Mystic Punch | 55.35 | yasuo 64.48 (30031/46572) | senna 45.38 (4140/9122) | leesin 36.43 (791/2171) |
| Ultra Hydra | 56.64 | masteryi 61.82 (6791/10986) | smolder 49.85 (4081/8187) | ksante 34.15 (319/934) |
| Ultimate Awakening | 51.36 | hecarim 63.74 (17978/28203) | diana 46.62 (1001/2147) | leesin 36.72 (868/2364) |
| Infinite Recursion | 59.76 | hecarim 65.60 (8967/13669) | poppy 49.64 (897/1807) | samira 39.09 (301/770) |
| Back To Basics | 57.78 | hecarim 63.38 (10504/16572) | sett 50.38 (1398/2775) | ksante 38.07 (367/964) |
| Double Tap | 49.92 | belveth 62.87 (2525/4016) | xayah 46.38 (6036/13014) | udyr 38.31 (277/723) |
| Critical Missile | 59.09 | belveth 61.53 (4240/6891) | kindred 50.16 (10671/21275) | thresh 37.07 (311/839) |
| Fan The Hammer | 52.71 | gwen 62.24 (516/829) | nocturne 47.51 (736/1549) | leesin 38.25 (389/1017) |

209 of the 211 augments have three or more champions at 500 or more games, so the
"same augment, different champions" check has plenty to work with.

## 6. What promoting the real feeds does

Run on today's merged code (`main` ⊕ PR #77 head `b5884a6`, scratch tree, the staged
feeds and snapshot dropped into `data/internal/`). `validate_stats_feeds.py`: 0 errors,
the same 2 warnings. `python3 -m unittest`: **543 OK** (1 skipped). `npx vitest run`:
**16 failed, 744 passed** (93 files):

| Test file | Red | Cause |
| --- | --- | --- |
| `stats-provenance.test.ts` | 2 | the provider gate: catalog host (`public/data/meta.json`) and source copy still name arammayhem.com; the owner-gated switch turns them green |
| `score-pack.test.ts` | 4 | the score pack is null |
| `pick-screen.test.ts` | 4 | same |
| `swap-check.test.ts` | 2 | same (`loadChampionLetters()` null) |
| `phase4-member.test.ts` | 2 | same |
| `broadcast-augment-stats.test.ts` | 1 | asserts the legacy "champion rows are global copies" semantics |
| `update-workflow-ordering.test.ts` | 1 | **not feed-caused**: `aramgg-full-ingest.yml` is a publisher without the normal-CI steps (fails right after the merge, before any promotion) |

15 are feed-caused and match the staging branch's CI (`[15/15]`). The 12 pack-related
failures share one root: `loadScorePack()` calls `estimateVolume` over
`champions.*.history`, ARAMGG rows have none, so it returns null ("grade nothing
rather than assume a scale", `src/lib/score/pack.ts`). With the feeds promoted the
site shows no letters. The owner chose ARAMGG's own `sourceTier` / `sourceRank` on
2026-09-30; the alternative was history rebuilt from our daily snapshots (only one
exists, dated 2026-09-26). The design is in the tiers report. `synergy()` cannot be
evaluated on this feed for the same reason.

Web build on the same tree: **passes** (exit 0, 7,281 static pages, about 4.4 min);
`verify_public_bundle_boundary.py` 0 leaks (61 files); `lint_rendered_html.py` 0
problems across 7,237 pages. Rendered `data-grade` letter chips, ARAMGG feeds vs a
legacy-feed build of the same code: Ahri champion page **0 vs 188**, tier list 0 vs
15, prismatic tier list 0 vs 64, an augment page 0 vs 1, the pick screen 0 vs 68. With
ARAMGG feeds the site shows no grades.

## 7. Calibrating the proof-run gates

| Gate | Real value | Set it to |
| --- | --- | --- |
| Roster / manifest | 173 / 173 by Riot id; 0 missing, extra, 404, unranked, empty | exactly that |
| Arithmetic tolerance | max 0.00500 pp | ≤ 0.0051 pp (not 0.06, not 0.51) |
| Equal-to-global | 5 of 20,082 (0.025%) at 0.005 pp | ≤ 1% at 0.005 pp; list the rows |
| Sample floor | min 255 games (documented floor) | tripwire: any measured row below 255 ⇒ NEEDS_REVIEW |
| Pair-WR provenance | feed says `tencent/CN`, 26.19, 2026-09-26; the raw rows say `aramgg-client-upload`, `WORLD`, patch 16.18 (97.9 %), 16.17 (1.4 %) or none (0.7 %), per row (8 champions, section 4b) | fail until each measured row's source, region, patch and date come from the raw `win_rate_*` keys, and a null patch reads unknown (gate G18: a mapping change) |
| Not-published | 1,562 rows, all-null | allowed, counted, never filled |
| Identity | 195 by key, 16 reviewed provider-only, 1,193 rows | unreviewed 0; the 16 / 1,193 are golden |
| Appearance | all rows, 0.01 to 32.55, never global | presence, range, not-global; unit `unconfirmed` |
| Golden digests | section 4 | equal for `16.19.1`, else NEEDS_REVIEW |
| Credit cap | 183 charged locally | `--credit-budget` 195 |
| Post-promotion red set | the 15 in section 6 | exactly that set, each with its cause |

## 8. Not verified

- **Raw payloads.** None were kept, so the independent re-derivation from raw and the
  replay proof have never run on real bytes outside the job that fetched them. The
  probe's artifact exists but cannot be downloaded from a session (item 8 above). A new
  paid fetch of the same release, with the artifact reachable, is the only way to get
  them.
- **Why 183 vs 181**, and how many rate-limit 429s the loop hit; the fetch step prints
  no per-request log.
- **Whether the provider changes data within a `dataVersion`.** The digests in
  section 4 exist to find out.
- **The patch and date of the pair win rates beyond 8 champions.** 900 measured rows
  were checked (section 4b); the other 165 champions follow the same raw keys but were
  not sampled. Whether the older-patch rows are a fallback for thin samples is open.
- **Whether every raw row carries the `win_rate_*` keys.** On Aatrox 122 to 123 of 126
  do; the rest are the not-published rows and one measured row with a null patch and date.
- **Two raw endpoints never fetched:** `data/augments-stats-raw.json` and
  `data/champions-stats.json` (1 credit each, documented). They might carry global
  counts, which the `augments.json` rows do not (`games`, `wins` null).
- **The appearance denominator.** The 370% sum is a hint; the docs only say
  "`0-1` decimals".
- **Rights** (the owner asks ARAMGG in writing) remains an owner decision. **Grades** are
  decided (ARAMGG's tiers, 2026-09-30); the design, the cost and what stays open are in
  the tiers report.

## 9. Reproduce, free

```bash
git fetch origin test/aramgg-full-proof-20260929
mkdir -p /tmp/aramgg-staged
for f in champion-build-feed augment-stats-feed; do
  git show origin/test/aramgg-full-proof-20260929:data/internal/$f.json > /tmp/aramgg-staged/$f.json
done
python3 docs/research/aramgg-real-data/analyze_staged_feeds.py /tmp/aramgg-staged   # sections 4 and 5
python3 docs/research/aramgg-real-data/analyze_own_data.py /tmp/aramgg-staged        # the tiers report's numbers
curl -sS https://data.dtodo.cn/api/v1/en/config.json                                # release, free, keyless
```

The probe and proof logs are in the Actions runs listed in section 1 (the GitHub MCP
`get_job_logs`, or the run pages).
