# PR #77 (ARAMGG lane) — production-proof run, 2026-10-01

Brief: the owner's PR #77 production-proof brief of 2026-09-30 (§0–§18).
Branch: `claude/aramgg-production-proof` (PR #77 + `main` + the proof tooling).
Nothing was merged. `WASFUN_ARAMGG_LANE` was not turned on. No production switch
was made: that needs the owner's explicit approval after reading this packet.
Evidence files: [`2026-10-01-pr77-aramgg-production-proof/`](2026-10-01-pr77-aramgg-production-proof/):
`bundle/` (the verifier's output and the run's logs), `freeze.json`, `reviews/` (both
prompts and reviews, the Herdr session's approval log and scrollback), `reconciliation/`
(with the reproduction test and its report), `postgate/` and `site/`. `SHA256SUMS` covers
every file. The reproduction test is stored as `.ts.txt` so that lint and vitest skip it.
To run it, copy it to `src/lib/__tests__/repro-reviewer-blockers.test.ts`. Not committed: the raw ARAMGG payloads and the candidate feeds (17 MB).
`freeze.json` holds the sha256 of each of them.

**Result: FAIL. This run is not the production proof.**

The data half of the Definition of Done holds. The review and site halves do not.

- **Data.** One ARAMGG release (16.19.2): 173 of 173 production champions mapped by Riot id, and every provider-published pair row (21,644) archived and carried over field by field. All 20,082 measured pair WRs reproduce from their own wins and games (max 0.005 pp); 7 of them (0.035%) equal the all-champion WR. Appearance stays "Seen". The verifier passes 24 of 24 checks on the runner, on a second machine and again after reconciliation. Replay reproduces the candidate.
- **Reviews.** Astra High **FAIL**, Herdr **FAIL**. Reconciliation: **FAIL**, 5 confirmed blockers (one raised by both reviewers, four reproduced mechanically), 0 unresolved. They are three defects, none in the fetched numbers:
  1. Synergy turns on over this candidate. It lists 355 champion+augment rows as significant at 95% confidence by comparing a WORLD client-upload pair WR with the Tencent CN all-champion WR; 20 of those pair WRs are from game patch 26.18. Raised by both reviewers (Q18), astraHigh A1 and herdr B2.
  2. A champion page's ranked augment list (members) prints the all-champion WR as a bare percentage under "Ranked for this champion". The champion's own pair WR reaches no page. herdr B1; §14 fails on the same evidence.
  3. The promoted champion snapshot keeps 20,082 measured WRs without their wins and games (`stats_snapshots.slim`). astraHigh A2. The verifier only checked snapshot = slim(feed), so it missed this.
- **Site.** Over the candidate, grades disappear (the score pack is null without arammayhem history: C1). Augment statistics leave 3,535 of the 3,545 pages that show them today. The header pairs arammayhem's champion WR with ARAMGG's date. 15 `npm test` cases fail.
- **Promotion.** None. `approval.json` is written only when reconciliation passes, and it was not written. The real `data/internal` was never touched.

## Lifecycle as run

| Step | How | Evidence |
| --- | --- | --- |
| preflight | run 36759460271 (2 credits): release, identity and list gates and the roster gate, then the lane's intended stop at the per-champion loop (`CreditBudgetExceeded`, exit 3). The step reads "failure" because its shell ran with `-e` and ended at that exit before the check; `5e14619` fixed the capture. Its archive replayed offline (`--replay`, no key) at `ca3b00c` at 00:39Z, before the paid run: every pre-loop gate passed. The run's commit `6e6b4a6` changes only the trigger file | preflight artifact; `offline_gates.sh`: "GATES OK at ca3b00c" |
| fetch | `ARAMGG Full Ingest`, mode `paid`, run 36798238905 at `6e6b4a6` (= `main` `c6e62fc` merged + the trigger file): `fetch_aramgg_stats.py --enable --force --credit-budget 195 --expect-champions 173 --archive-dir run/archive --candidate-dir run/candidate` | `bundle/run/fetch.log` |
| archive | every raw payload kept (config before and after the loop, augments, champions, 173 per-champion payloads) | `archive-manifest.json` (sha256 of each) |
| normalize, build candidate | the lane, into `run/candidate` only (never `data/internal`) | `freeze.json` (`candidate/*` hashes; files not committed) |
| deterministic validation | inside the lane: release, identity, preflight, list checks and the roster gate before the paid loop; the release re-read after champion 173 | `bundle/run/fetch.log` |
| verifier hook | `aramgg_verify.py` on the runner: 24 checks, structured evidence; re-run on a second machine (macOS) at the same commit: byte-identical bundle | `verdict.json`, `evidence.json`, `local/second-machine-checks.json` |
| replay | no requests, key unset, `--as-of` the fetch start: on the runner byte-identical to the candidate; on the second machine identical except one gzip header byte of the two snapshots (see residuals) | `bundle/run/replay.log`, `local/second-machine-checks.json` |
| freeze | `aramgg_reconcile.py freeze`: sha256 of every bundle, candidate and archive file | digest `885b3dc2d3bf32d7e99564e0c80119fad199ebccf5e2f3a2d697f9fe9216b468` (197 files) |
| Astra High | `codex exec -m gpt-6-astra -c model_reasoning_effort=high --sandbox read-only --skip-git-repo-check -C <run directory>` (frozen bundle + a read-only `git archive` of `6e6b4a6`), 2026-10-01T01:01:31Z → 2026-10-01T01:11:13Z. Its review was sealed (mode 000) and not read until Herdr's review was written and hashed | `astra-high-review.md`, sha256 `b7fbd9eda3bc864de660f6ec4bfd82885f2d7a841b4b44de53f691398c7d6290` |
| Herdr | the Codex agent in herdr pane `w5:p1`, as the owner configured it (screen before the prompt: "GPT-6.1-Sol default · ~"), 2026-10-01T01:12:04Z → 2026-10-01T01:30:12Z. Its prompt never names the other reviewer. Every command it ran needed approval: 22 prompts. 19 were approved: 17 by a fixed policy (read-only programs, every path inside the run directory, writes only into `reviews/herdr/`) and 2 by the supervising Claude session after it read the whole command (a 90-line read-only check script, and the write of the review, whose text contains the denied word "rename"). 3 went to a decision instead: those two, and an `ls` that the first parser split where the screen wrapped (the same command passed the policy once wrapped lines were joined). 0 were refused. The log keeps each policy-approved command in full, and none names `~/.codex`, `~/.claude`, the sealed directory, a `.env` file or the network. For the two by-hand approvals it records what the full command did | `herdr-review.md`, sha256 `21f2efa52a3997dd8370951907ff57bab93ab19bd8639f13f00c0ec37380dfb2`; `herdr-approvals.jsonl` |
| reconciliation | `aramgg_reconcile.py reconcile`: the freeze re-checked, the reviews compared question by question, each one-reviewer blocker reproduced mechanically | `reconciliation.json`: **FAIL** |
| final gate, approval | the §12 gate from the verifier's evidence: all 14 conditions hold (over the feeds: the champion snapshot promoted with them keeps 20,082 measured WRs without their wins and games, astraHigh A2); `approval.json` is written only when every verdict is PASS | not written |
| promotion | not performed. `approval.json` does not exist (reconciliation FAIL), and `fetch_aramgg_stats.py --promote-candidate` needs one whose verdicts are all PASS. The proof worktree's `data/internal` is as committed at `6e6b4a6` | |
| §14 site, §16 suite | the candidate written into a scratch worktree by promotion's own write path; built, served, crawled; the full suite run there and, for comparison, at `ca3b00c` over the committed feeds | below |

## Git state

```text
main SHA:                        c6e62fc364e96334ccc05b6496e1d4428e127b2e
PR #77 SHA:                      b5884a6535ce81ee72b75e1e1f2db79a3d69e0a7
candidate SHA (runner checkout): 6e6b4a6de65b607797a8098288a69878518c44d9
workflow run:                    36798238905
freeze digest:                   885b3dc2d3bf32d7e99564e0c80119fad199ebccf5e2f3a2d697f9fe9216b468
frozen files:                    197
```

## Provider

`config.json` was read before and after the paid loop and named the same release both times. Each champion payload is `[championId, stats, gamePatch, date]`. Its rates, appearance, rank and tier are Tencent CN for 2026-09-26; each pair win rate, with its own wins and games, is an ARAMGG client upload (WORLD) with its own game patch and date. Both populations are kept on every row; nothing is relabelled.

```text
provider:                                aramgg (developer API)
dataVersion:                             16.19.2
game patch (release):                    16.19
feed patch:                              26.19
data date (champion payloads, earliest): 2026-09-26
champion payloads, latest:               2026-09-26
release published:                       2026-09-30T17:18:30.492Z
populations:                             rates, appearance, rank, tier: {'tencent/CN': 21644}; global: {'tencent/CN': 211}; pair WR (with wins/games): {'aramgg-client-upload/WORLD': 20082}
pair WR game patches (per row):          {'26.19': 15382, '26.18': 4142, '26.17': 486, 'unstated': 72}
pair WR dates (per row):                 {'2026-09-30': 15382, '2026-09-21': 4142, '2026-09-07': 486, 'unstated': 72}
fetch started:                           2026-10-01T00:51:59.150601+00:00
fetch completed:                         2026-10-01T00:59:15.435993+00:00
credits before (provider):               200
credits after (provider):                25
credits spent:                           175
requests (lane):                         177
```

## Champion coverage

```text
expected:                                    173
production roster:                           173
mapped (Riot id):                            173
fetched this run:                            173
resumed from archive:                        0
missing:                                     0
404:                                         0
not archived / malformed:                    0
duplicates:                                  0
ranked provider champions not in the roster: 0
```

## Pair coverage

```text
raw provider pair rows:                                21644
candidate pair rows:                                   21644
measured WR rows:                                      20082
denominator-backed rows (own wins + games):            20082
appearance rows:                                       21644
not-published rows:                                    1562
zero-game dropped:                                     0
partial triplets:                                      0
arithmetic mismatches:                                 0
max |wins/games - WR| (pp):                            0.005
duplicate champion+augment pairs:                      0
unresolved identity rows (all reviewed provider-only): 1193
  of which reviewed alias:unresolved:                  1193
```

### Augment identity

```text
global live:             211
resolved:                195
reviewed provider-only:  16
unreviewed:              0
duplicate identities:    0
by method (global rows): {'key': 195, 'alias:unresolved': 16}
by method (pair rows):   {'key': 20451, 'alias:unresolved': 1193}
```

### Appearance

```text
unitStatus:                unconfirmed
unitMeaning:               per-champion stats_json.augments[id].pick_rate: Tencent's 0-1 pick/appearance rate of the augment on this champion, published with its official rank and tier; denominator not defined by ARAMGG
rowsWithAppearance:        21644
rowsWithoutAppearance:     0
championsWithAppearance:   173
rowsEqualToGlobalPickRate: 0
uiSemantic:                Seen/appearance: denominator not defined by ARAMGG, never a champion pick rate
```

## Semantic proof

```text
winRate status:                            champion-specific
rows compared:                             20082
equal to global (within 0.005 pp):         7
different from global:                     20075
percent equal:                             0.0349
augments with one value on every champion: 0
comparison note:                           pair outcomes are ARAMGG client uploads (per row winRatePopulation); the global rate is the release's own population: a difference also reflects that
```

### Cross-champion examples (each recomputed from wins/games)

| augment | global WR | champion: pair WR (wins/games → recomputed) |
|---|---|---|
| Mad Scientist (`1053`, 173 champions, 162 distinct) | 57.67 | bard: 41.25 (264/640 → 41.25); cassiopeia: 53.02 (281/530 → 53.0189); hecarim: 65.11 (1963/3015 → 65.1078) |
| Transmute: Gold (`1237`, 173 champions, 166 distinct) | 57.29 | bard: 35.87 (118/329 → 35.8663); gragas: 48.21 (1010/2095 → 48.21); yasuo: 56.99 (1505/2641 → 56.986) |
| Transmute: Prismatic (`1238`, 173 champions, 160 distinct) | 65.41 | ksante: 39.58 (602/1521 → 39.5792); nautilus: 49.97 (1878/3758 → 49.9734); gwen: 58.84 (1547/2629 → 58.8437) |
| Transmute: Chaos (`1243`, 173 champions, 162 distinct) | 54.29 | akali: 37.92 (281/741 → 37.9217); lucian: 48.63 (1681/3457 → 48.626); yasuo: 58.7 (1700/2896 → 58.7017) |
| Biggest Snowball Ever (`1329`, 173 champions, 162 distinct) | 52.14 | ksante: 38.28 (250/653 → 38.2848); qiyana: 47.87 (585/1222 → 47.8723); yasuo: 55.79 (2333/4182 → 55.7867) |
| Shrink Engine (`1373`, 173 champions, 167 distinct) | 61.46 | ksante: 39.17 (284/725 → 39.1724); vladimir: 49.54 (3479/7023 → 49.5372); morgana: 59.2 (7309/12347 → 59.1966) |
| Donation (`1384`, 173 champions, 163 distinct) | 56.25 | ksante: 41.06 (186/453 → 41.0596); samira: 50.24 (744/1481 → 50.2363); yasuo: 61.88 (2258/3649 → 61.88) |
| Stats on Stats! (`1403`, 173 champions, 158 distinct) | 53.68 | ksante: 39.68 (125/315 → 39.6825); taric: 49.42 (127/257 → 49.4163); fiora: 60.78 (499/821 → 60.7795) |
| High Roller (`2095`, 173 champions, 161 distinct) | 52.77 | zoe: 39.21 (129/329 → 39.2097); tahmkench: 52.22 (1504/2880 → 52.2222); nilah: 64.82 (374/577 → 64.818) |
| Forged By The Master (`2127`, 173 champions, 159 distinct) | 55.29 | yorick: 39.19 (116/296 → 39.1892); corki: 49.18 (603/1226 → 49.1843); kindred: 57.81 (248/429 → 57.8089) |
| Pandora's Box (`12317`, 173 champions, 168 distinct) | 49.91 | leblanc: 37.74 (234/620 → 37.7419); janna: 45.86 (155/338 → 45.858); fiora: 56.71 (452/797 → 56.7127) |
| Urf's Champion (`1154`, 172 champions, 164 distinct) | 53.59 | ksante: 36.24 (212/585 → 36.2393); soraka: 49.21 (466/947 → 49.208); xinzhao: 58.76 (711/1210 → 58.7603) |

## Deterministic validation

```text
verifier verdict:        PASS
checks:                  PASS=24
feed validator errors:   0
feed validator warnings: 2
```

Feed validator warnings:

- champion-build-feed: champion augment win rates are now champion-specific (7/20082 equal to global); re-run scripts/model/interaction_spread.py and revisit the pooling fallback
- augment-kit-tags: 4 unreviewed (count as neutral): ['ARAM_ClownCollege', 'ARAM_ImTheJuggernaut', 'Overloaded', 'SurgeField']

### Verifier checks

| check | status | detail |
|---|---|---|
| inputs | PASS | archive holds 179 files, the candidate 4 |
| same-release | PASS | one release 16.19.2 everywhere |
| roster | PASS | expected = 173 / mapped = 173 / missing = 0 / duplicates = 0 |
| archive-coverage | PASS | 173 of 173 ranked champions archived with a payload |
| provider-lists-complete | PASS | every champion lists exactly its declared total, ranked 1..total |
| global-rows | PASS | 211 global rows equal augments.json |
| identities | PASS | 211 live identities decided ({'key': 195, 'alias:unresolved': 16}); pair rows inherit them |
| champion-rows | PASS | 173 champion rows equal champions.json |
| pair-accounting | PASS | 21644 raw rows = 21644 candidate rows + 0 dropped zero-game rows |
| pair-values | PASS | all 21644 pair rows equal their raw rows field by field |
| triplets | PASS | 20082 measured rows: wins/games reproduces win_rate (max 0.0050 pp) |
| zero-games | PASS | no measured row has zero games; 0 zero-game pair rows dropped and recorded |
| semantics | PASS | champion-specific: 7/20082 rows equal the global rate (0.035%), each with its own wins/games |
| appearance | PASS | 21644 appearance values, unit unconfirmed (Seen), 0 equal to the global pick rate |
| win-rate-provenance | PASS | per-row outcome provenance kept: {'aramgg-client-upload/WORLD': 20082}, patches {'26.19': 15382, '26.18': 4142, '26.17': 486, 'unstated': 72} |
| provenance | PASS | one provider, one release, dated by its earliest source row (2026-09-26) |
| legacy-leakage | PASS | no candidate file names the legacy provider; no champion carries legacy history |
| snapshots | PASS | both snapshots of 2026-09-26 are the candidate feeds' own |
| feed-validator | PASS | 0 errors, 2 warnings (each listed for review) |
| counts | PASS | the feeds' counts equal a recount |
| run-record | PASS | the run fetched 173 champions under the roster gate |
| run-identity | PASS | run 36798238905 at 6e6b4a6de65b |
| examples | PASS | 12 augments measured on 3+ champions, each example recomputed |
| candidate-files | PASS | 4 candidate files, hashed |


## Reviewer results

```text
Astra High: FAIL
Herdr: FAIL
reconciled blockers: 5 confirmed (both: Q18; astraHigh:A1 by reproduction; astraHigh:A2 by reproduction; herdr:B1 by reproduction; herdr:B2 by reproduction), 0 rejected, 0 unresolved
residual risks: 10 named by the reviewers (listed below), and the run's own (see Residual risks)
```

Astra High ran 2026-10-01T01:01:31Z → 2026-10-01T01:11:13Z (exit 0); Herdr ran 2026-10-01T01:12:04Z → 2026-10-01T01:30:12Z.
Herdr blind to Astra High (its recorded prompt never names it): **True**. Herdr's review was written and hashed before Astra's sealed review was opened; until then Astra's review sat in a mode-000 directory, and its `SHA256SUMS` verified on unsealing. Herdr's approved commands never named `~/.codex` (where Codex keeps session transcripts), `~/.claude`, the sealed directory or the network.

Per-question status (ok / risk / blocker):

```text
Astra High  Q1:ok Q2:ok Q3:ok Q4:ok Q5:blocker Q6:ok Q7:ok Q8:ok Q9:ok Q10:risk Q11:risk Q12:ok Q13:risk Q14:blocker Q15:ok Q16:ok Q17:risk Q18:blocker Q19:ok Q20:ok
Herdr       Q1:ok Q2:ok Q3:ok Q4:ok Q5:ok Q6:ok Q7:ok Q8:ok Q9:ok Q10:risk Q11:ok Q12:ok Q13:ok Q14:risk Q15:ok Q16:ok Q17:risk Q18:blocker Q19:ok Q20:ok
Herdr hunt  H1:ok H2:blocker H3:ok H4:risk H5:blocker H6:ok H7:ok H8:ok H9:ok H10:blocker
```

Astra High's confirmed blockers:

| id | refs | claim |
|---|---|---|
| A1 | Q14, Q18 | Production consumers discard outcome provenance and assert significant synergy across incompatible populations and outcome periods. |
| A2 | Q5, Q14 | The frozen champion snapshot retains measured WR while deleting every row's wins, games, and outcome provenance. |

Herdr's confirmed blockers:

| id | refs | claim |
|---|---|---|
| B1 | H10 | Champion-specific rankings retain an unlabeled global WR percentage. |
| B2 | Q18, H2, H5 | Promotion enables statistically unsupported cross-population synergy significance. |

Reconciliation (`reconciliation.json`):

- verdict **FAIL**; reasons: 5 confirmed blockers; astraHigh is FAIL; herdr is FAIL
- confirmed by both reviewers: Q18
- astraHigh:A1 (Q14, Q18) confirmed by reproduction: `cp repro-reviewer-blockers.test.ts <worktree at 6e6b4a6>/src/lib/__tests__/ && PROOF=<run>/proof FREEZE=<run>/freeze.json REPRO_OUT=repro-report.json npx vitest run src/lib/__tests__/repro-reviewer-blockers.test.ts` → The repo's computeSynergy over the frozen candidate (both feeds' sha256 checked against freeze.json first): 195 augments testable, 355 champion rows listed as synergy. Every one compares a pair WR from ['aramgg-client-upload/WORLD'] with an all-champion WR from ['tencent/CN']; pair game patches {'26.19': 335, '26.18': 20}. broadcast-stats.ts computeSynergy gates on semantics and games only (no population or outcome-patch check); messages/en.json bc.synNote: 'Listed when the gap is at least 2 points and significant at 95% confidence'. Zilean + ARAM_MountainSoul: 236/416 = 56.73 (aramgg-client-upload/WORLD, game patch 26.18, 2026-09-21) against 47.92 (tencent/CN): z 3.5969 >= criticalZ 3.3438 over 121 tested champions, listed: True. buildChampionAugmentPairStats(annie), sourceSlug 1002 (ARAM_ApexInventor): output keys ['appearanceRate', 'augmentId', 'games', 'name', 'population', 'rarity', 'sourceKey', 'sourceSlug', 'winRate', 'wins'], no winRatePopulation/winRatePatch/winRateDate; it reports population tencent/CN under patch 26.19 for a WR measured in aramgg-client-upload/WORLD, game patch 26.18, 2026-09-21.
- astraHigh:A2 (Q5, Q14) confirmed by reproduction: `python3: sha256 of proof/candidate/stats-snapshots/2026-09-26/champion-build-feed.json.gz == freeze.json; gunzip; count measured rows (winRate not null) without wins/games and without winRatePopulation/winRatePatch/winRateDate; compare the main feed; sed -n '47,53p' scripts/stats_snapshots.py` → snapshot sha256 matches freeze.json: True; snapshot measured rows: 20082; snapshot measured rows without wins or games: 20082; snapshot measured rows without winRatePopulation/winRatePatch/winRateDate: 20082; snapshot row keys: ['appearanceRate', 'augmentId', 'listPosition', 'rarity', 'sourceSlug', 'winRate']; snapshot semantics: "champion-specific" sampleSize: "per-row games"; main feed measured rows: 20082 with integer wins and games > 0: 20082. Cause: stats_snapshots.slim() keeps only rarity, sourceSlug, augmentId, listPosition, appearanceRate, winRate per pair (unchanged from main c6e62fc). The snapshot is one of the four files §13 promotes, so it carries 20,082 measured champion+augment WRs without their wins and games (§5: reject partial triplets). The verifier checked only that each snapshot equals slim(feed). No page reads the champion snapshot today (broadcast-stats.ts reads only the augment snapshot).
- herdr:B1 (H10) confirmed by reproduction: `cp repro-reviewer-blockers.test.ts <worktree at 6e6b4a6>/src/lib/__tests__/ && PROOF=<run>/proof FREEZE=<run>/freeze.json REPRO_OUT=repro-report.json npx vitest run src/lib/__tests__/repro-reviewer-blockers.test.ts ; rg -n 'byId.get\(aug.augmentId\)|all-champion win rate|winRate.toFixed' 'src/app/[locale]/champions/[slug]/page.tsx'` → page.tsx:715 passes augmentStats.byId.get(aug.augmentId).wr to AugmentRow (its prop is documented 'all-champion win rate', :762); :830-832 print it as a bare percentage under the heading 'Augments — Ranked for this champion' (en oracleRanked). Over the frozen candidate, for the 29 live augments measured on all of yasuo, jinx, lux, leona, yuumi: pair WRs differ on 29, and the value the page receives equals none of the five pair WRs on 29 of 29 (e.g. ARAM_ApexInventor: 49.74 on every page; pairs 49.83, 46.88, 43.4, 48.21, 47.35). The section is member-gated and needs Supabase to render, so this is the server value the page receives, not a member screenshot.
- herdr:B2 (Q18, H2, H5) confirmed by reproduction: `cp repro-reviewer-blockers.test.ts <worktree at 6e6b4a6>/src/lib/__tests__/ && PROOF=<run>/proof FREEZE=<run>/freeze.json REPRO_OUT=repro-report.json npx vitest run src/lib/__tests__/repro-reviewer-blockers.test.ts` → The repo's computeSynergy over the frozen candidate (both feeds' sha256 checked against freeze.json first): 195 augments testable, 355 champion rows listed as synergy. Every one compares a pair WR from ['aramgg-client-upload/WORLD'] with an all-champion WR from ['tencent/CN']; pair game patches {'26.19': 335, '26.18': 20}. broadcast-stats.ts computeSynergy gates on semantics and games only (no population or outcome-patch check); messages/en.json bc.synNote: 'Listed when the gap is at least 2 points and significant at 95% confidence'. Twisted Fate + Echo Cast (Ability_SelfAOE_DoubleCast, sourceSlug 2062): 8504/12105 = 70.25 (aramgg-client-upload/WORLD, game patch 26.19, 2026-09-30) against 51.98 (tencent/CN, no published counts): lift +18.27, z 40.23 >= criticalZ 3.045 over 43 tested champions, listed: True.
- contradictions (ok against blocker on one question): Q5 (astraHigh blocker, herdr ok): astraHigh A2 (Q5, Q14) confirmed by reproduction
- final gate: verifier PASS ✓, 173 production champions ✓, 173 mapped ✓, 0 missing ✓, 0 duplicate champion ids ✓, 0 duplicate pairs ✓, 0 unreviewed identities ✓, 0 partial triplets ✓, 0 measured zero-game rows ✓, 0 arithmetic mismatches ✓, 0 validator errors ✓, semantics champion-specific ✓, one release ✓, one provider ✓ (over the feeds: the champion snapshot promoted with them keeps 20,082 measured WRs without their wins and games, astraHigh A2)

Residual risks named by the reviewers:

- Astra High (Q10): Sixteen reviewed unresolved identities affect 1193 pairs and cannot be attached to canonical catalog cards.
- Astra High (Q11): Stable before/after dataVersion supports release consistency, but detail tuples lack individual release IDs; stronger per-response attestation remains NEEDS_REVIEW.
- Astra High (Q13): Global appearance values still render as PR with an unconfirmed denominator; the correctly labeled pair Seen path does not resolve this separate labeling concern.
- Astra High (Q17): Journal recovery protects recoverability, not simultaneous multi-file visibility. Recover and verify an interrupted transaction before committing or building.
- Astra High (Q15, Q18): Removing legacy histories is correct, but the candidate has no replacement history: estimateVolume returns null and score-pack-dependent surfaces become unavailable.
- Herdr (Q10): 16 reviewed unresolved live identities, covering 1,193 pairs, cannot join catalog cards; preserve null IDs and disclose reduced visible coverage.
- Herdr (Q14, H4, Q11): 4,628 measured outcomes are from older game patches and 72 lack patch/date. Raw detail tuples name only game patch, so release consistency relies partly on before/after config and the recorded loop; no per-detail apiRelease token exists.
- Herdr (Q17): Journal recovery protects final file sets, not concurrent readers across sequential renames. Publish through one completed validated git commit/deployment; promotion was not executed in this review.
- Herdr (Q14): stats_snapshots.slim drops pair wins/games and per-row outcome provenance. Historical snapshots must not be reused as denominator-backed pair measurements; frozen raw archive remains the audit source.
- Herdr (Q13): score/engine.ts:133-168 still uses a documented hypothesis about global appearance mass divided by 10 and inferred unlisted shares. These are model assumptions, not established provider denominators.

Acceptance conditions the reviewers set:

- Astra High: Suppress significant-synergy output for incompatible populations or outcome periods unless a defensible comparability model is established; preserve outcome population, patch, date, wins, and games in consumer projections.
- Astra High: Retain wins, games, and outcome provenance in every snapshot row retaining measured WR, and add an independent snapshot completeness gate rather than relying only on equality with slim.
- Astra High: Keep all independently verified roster, identity, null-outcome, Seen-label, provider-isolation, and disclosure invariants intact.
- Astra High: Regenerate and freeze corrected artifacts under a new digest; do not treat this frozen bundle as approved.
- Astra High: Require verifier, astraHigh, herdr, and reconciliation PASS with zero confirmed blockers, then complete all-file promotion readback and the repository's required pre-publish gates.
- Herdr: Resolve B1: champion-context WR must use a validated pair outcome, with unavailable outcomes shown as unavailable; any intentionally retained global WR must be explicitly labeled global and not substituted for pair WR.
- Herdr: Resolve B2: disable significance/synergy for incompatible or unknown populations and outcome patches, or supply a justified comparable baseline and statistical method; test the frozen WORLD-pair/CN-global example and null global counts.
- Herdr: Re-run deterministic verification and all required production gates after consumer fixes, review the champion-specific model warning, and obtain every required PASS verdict. Do not waive either blocker.
- Herdr: Preserve all 173 exact Riot-ID joins, raw row accounting, null suppression, reviewed unresolved identities, per-row provenance, appearance denominator uncertainty, same-provider deltas and disclosure gates.
- Herdr: Promote only the approved hashed four-file candidate through a complete validated commit/deployment; re-read feeds/snapshots and confirm matching provider/dataVersion. Re-freeze and re-review any changed candidate.

The full reviews are in the evidence directory (`astra-high-review.md`, `herdr-review.md`).

## Absolute stop conditions

| stop condition | observed | result |
|---|---|---|
| roster != 173 | roster 173 | clear |
| mapped production champions != 173 | mapped 173 | clear |
| provider release changes mid-run | one release 16.19.2 (PASS) | clear |
| insufficient credits | 173 fetched; provider remaining before the loop 198 | clear |
| auth failure | credits HEAD before/after: True/True | clear |
| unreviewed live augment identity | unreviewed 0 | clear |
| duplicate champion ID | duplicates 0 | clear |
| duplicate champion+augment pair | duplicate pairs 0 | clear |
| partial WR/wins/games triplet | feeds: partial 0; champion snapshot (promoted with the feeds): 20082 measured rows without their own wins and games (astraHigh A2, confirmed) | **STOP** |
| arithmetic mismatch | mismatches 0 | clear |
| measured row has zero games | zero-game measured rows 0 | clear |
| semantics is global-copy, mixed or unknown | semantics champion-specific | clear |
| candidate mixes providers | one provider, one release, dated by its earliest source row (2026-09-26) | clear |
| candidate mixes dataVersions | tuple versions {'16.19': 173} | clear |
| candidate uses global values as champion values | the candidate data: 7 of 20082 equal to global, each with its own wins and games; 0 augments with one value everywhere. (The site over the candidate does show the global WR in a champion's ranking: herdr B1, confirmed; §14.) | clear |
| appearance strengthened into PR without denominator proof | pair rows: Seen/appearance: denominator not defined by ARAMGG, never a champion pick rate. All-champion pickRate: the feed keeps it `unconfirmed` (augments.json stats.pickRate, the augment's 0-1 登场率 (appearance rate); denominator not defined by ARAMGG); the site labels the all-champion value 'PR' on Home and Augments, as it labels arammayhem's unconfirmed value on main today (astraHigh Q13, residual) | clear for pair rows; **open** for the all-champion 'PR' label (owner decision) |
| deterministic feed validator has an error | errors 0 | clear |
| Astra High != PASS | Astra High FAIL | **STOP** |
| Herdr != PASS | Herdr FAIL | **STOP** |
| reviewer disagreement cannot be mechanically resolved | unresolved 0; contradictions 1: Q5 resolved by reproduction (confirmed) | clear |
| replay does not reproduce the candidate | runner: `--replay` (no key, no requests) reproduces the candidate byte for byte (replay.log); second machine: feeds byte-identical, snapshots identical except the gzip header OS byte; verifier re-run after reconciliation: bundle byte-identical | clear |
| disclosure boundary fails | verify_public_bundle_boundary over the candidate build: 61 files scanned, 0 leaks; rendered-HTML lint 0 problems in 7237 pages | clear |
| generated statistics are manually edited | candidate = the lane's output on the runner; replay reproduces it; freeze digest (197 files) re-checked by reconciliation; the four files in the scratch worktree hash to freeze.json | clear |


## §14 site checks

How: the candidate was written into a scratch worktree (`proof-77-whatif2`, detached at
`6e6b4a6`) by promotion's own write path: `atomic_write_many` of both feeds and both
snapshots, re-read identical, `stats_snapshots.prune` (nothing pruned),
`validate_stats_feeds` (0 errors, the same 2 warnings). The site was built there
(`npm run build`, 7,281 pages), served with `next start`, crawled in full by
`verify_kill_switch.py`, and the five representative champion pages were fetched. A
what-if test (not committed) called the site's own server functions over the same data.
The proof worktree's `data/internal` was never touched.

Where augment statistics render (anonymous visitor; the crawler's detectors find an
augment's own current win rate next to its name, and grade chips), pages with detections:

| page family (5 locales) | committed feeds (`ca3b00c`) | candidate |
|---|---|---|
| champion pages | 865 | 0 |
| champion plan pages | 865 | 0 |
| Pick pages | 865 | 0 |
| augment pages | 920 | 0 |
| tier-list pages (by rarity) | 15 | 0 |
| tier list | 5 | 0 |
| home | 5 | 5 |
| augments index | 5 | 5 |
| **all pages** | **3545 of 7235** | **10 of 7235** |

Over the candidate the champion, plan, pick, tier-list and augment pages render no
augment statistic at all:

- The public champion page's decision hub (Plan card, graded augments, boots, build
  orders) needs the score pack. `loadScorePack()` is null over an ARAMGG feed, so the
  hub is replaced by "Grades are unavailable right now." The fetched HTML of
  `/champions/{yasuo,jinx,lux,leona,yuumi}` contains no augment name and no augment
  percentage.
- The page header still shows the champion catalog's win rate (`champions.json`,
  arammayhem.com: Yasuo 57.36, printed "57.4 % WR") above "Stats measured Sep 26", the
  date of the ARAMGG feed (`readStatsMeasuredOn` reads `champion-build-feed.json`).
  ARAMGG's own Yasuo rate in the candidate is 57.27 (Tencent CN). One header, two providers.
- Members (not renderable locally: no Supabase) get the "Augments — Oracle Ranked" list,
  which prints `loadAugmentStats().byId.get(augmentId).wr`, the all-champion rate, as a
  bare percentage. The what-if test reproduces that value for 12 shared augments on 5
  champions: one number on every champion page while the champions' own pair rates differ.
- The champion's own pair row is exposed only by `loadChampionAugmentPairStats`
  (`src/lib/champions/augment-pair-stats.ts`: champion-specific WR with its own wins and
  games, appearance as "Seen", never PR). It has no non-test caller.
- Synergy turns on: `GET /api/augments/synergy` answers `available: true` over the
  candidate (`no-champion-rates` over the committed feeds). It compares each pair WR
  (ARAMGG client uploads, WORLD, game patch per row) with the all-champion rate (Tencent
  CN, 16.19): part of every gap is population, not synergy (C22 of the 2026-09-27 review).

| §14 requirement | Observed | Result |
| --- | --- | --- |
| build against the promoted candidate | built at `6e6b4a6` over the candidate written by promotion's write path, in a scratch worktree (nothing was promoted into the real worktree: the run has no approval) | done |
| melee carry, ADC, mage, tank/support, off-meta | Yasuo, Jinx, Lux, Leona, Yuumi | checked |
| ≥ 10 shared augments on two or more champions | 12 augments × 5 champions | checked |
| the displayed champion WR comes from the pair row | no page renders a pair WR; members see the all-champion WR | **FAIL** |
| A+X ≠ B+X where the provider data differs | the pair rates differ for all 12; the rendered value is one number on every page (members) or absent (public) | **FAIL** |
| appearance renders as Seen/appearance | not rendered anywhere (never as PR either) | not shown |
| no global WR presented as the champion's WR | the members' champion ranking prints the all-champion WR without a label | **FAIL** |

### What-if: the site's own server functions over the candidate

| role | champion | augment | pair WR (wins/games) | appearance | champion page value (members' ranked list) |
|---|---|---|---|---|---|
| melee carry | yasuo | Soul Siphon | 60.5 (12436/20554) | 24.61 | 58.66 |
| melee carry | yasuo | Upgrade Infinity Edge | 56.22 (9692/17240) | 21.15 | 57.25 |
| melee carry | yasuo | Mystic Punch | 64.58 (8588/13298) | 15.66 | 55.35 |
| ADC | jinx | Critical Missile | 53.5 (10724/20046) | 28.69 | 59.09 |
| ADC | jinx | Upgrade Infinity Edge | 51.61 (7248/14044) | 19.99 | 57.25 |
| ADC | jinx | Vulnerability | 50.69 (6579/12980) | 19.27 | 57.75 |
| mage | lux | Shrink Engine | 49.89 (3678/7372) | 15.96 | 61.46 |
| mage | lux | Skilled Sniper | 46.01 (3346/7272) | 15.69 | 53.02 |
| mage | lux | Eureka | 49.98 (3512/7027) | 15.61 | 58.37 |
| tank/support | leona | Tank Engine | 48.76 (4226/8667) | 25.49 | 59.87 |
| tank/support | leona | Dropkick | 46.55 (3006/6458) | 17.97 | 56.23 |
| tank/support | leona | Steel Your Heart | 51.46 (3092/6008) | 17.65 | 59.15 |
| off-meta | yuumi | All For You | 51.87 (2761/5323) | 21.6 | 50.74 |
| off-meta | yuumi | Sonata | 53.96 (2894/5363) | 20.87 | 54.04 |
| off-meta | yuumi | First-Aid Kit | 51.35 (2427/4726) | 18.35 | 51.61 |

| shared augment | pair WR per champion | champion page value (members' ranked list) | pair rates differ | page values differ | synergy |
|---|---|---|---|---|---|
| `ARAM_ApexInventor` | yasuo 49.83 (445/893); jinx 46.88 (301/642); lux 43.4 (227/523); leona 48.21 (728/1510); yuumi 47.35 (268/566) | 49.74 | True | False | 0 rows |
| `ARAM_BacktoBasics` | yasuo 55.37 (722/1304); jinx 45.44 (543/1195); lux 50.93 (220/432); leona 47.8 (141/295); yuumi 49.31 (284/576) | 57.78 | True | False | 3 rows |
| `ARAM_Firefox` | yasuo 56.41 (330/585); jinx 46.36 (255/550); lux 45.82 (384/838); leona 47.87 (259/541); yuumi 50.76 (266/524) | 50.18 | True | False | 3 rows |
| `ARAM_HighRoller` | yasuo 62.17 (1001/1610); jinx 56.53 (1403/2482); lux 48.36 (281/581); leona 52.08 (238/457); yuumi 51.47 (560/1088) | 52.77 | True | False | 12 rows |
| `ARAM_InfernalSoul` | yasuo 57.68 (154/267); jinx 46.36 (242/522); lux 46.95 (547/1165); leona 46.65 (237/508); yuumi 45.54 (276/606) | 50.17 | True | False | 1 rows |
| `ARAM_JeweledGauntlet` | yasuo 53.08 (1311/2470); jinx 49.71 (1044/2100); lux 48.3 (2539/5257); leona 40.51 (126/311); yuumi 43.84 (146/333) | 57.56 | True | False | 0 rows |
| `ARAM_MadScientist` | yasuo 59.51 (1255/2109); jinx 53.43 (725/1357); lux 52.05 (814/1564); leona 52.22 (648/1241); yuumi 53.12 (179/337) | 57.67 | True | False | 2 rows |
| `ARAM_OceanSoul` | yasuo 57.82 (233/403); jinx 51.51 (307/596); lux 48.34 (669/1384); leona 50.39 (387/768); yuumi 49.21 (217/441) | 53.47 | True | False | 1 rows |
| `ARAM_OmniSoul` | yasuo 58.96 (441/748); jinx 52.45 (343/654); lux 49.47 (327/661); leona 50.79 (160/315); yuumi 48.67 (220/452) | 53.01 | True | False | 1 rows |
| `ARAM_PandorasBox` | yasuo 52.37 (1026/1959); jinx 47.81 (599/1253); lux 47.26 (475/1005); leona 42.29 (277/655); yuumi 43.41 (181/417) | 49.91 | True | False | 1 rows |
| `ARAM_Quest_UrfsChampion` | yasuo 57.29 (1045/1824); jinx 56.83 (815/1434); lux 48.25 (303/628); leona 47.83 (474/991); yuumi 47.18 (276/585) | 53.59 | True | False | 1 rows |
| `ARAM_Stats` | yasuo 56.81 (171/301); jinx 46.35 (146/315); lux 46.1 (183/397); leona 40.58 (125/308); yuumi 50.38 (329/653) | 49.17 | True | False | 3 rows |

Grading over the candidate: score pack null = True, champion letters null = True.


## §15 grading semantics

Grading was not changed in this run, and no scoring path reads a pair WR. Scoring stays
on global posteriors. Over the candidate it does not move to pair WRs; it switches off,
and the page says so ("Grades are unavailable right now."):

- The score pack's grades and letters (`loadScorePack`, `loadChampionLetters`,
  `loadChampionHistory` in `src/lib/score/pack.ts`) are global-posterior grades whose
  noise scale comes from each champion's WR history. Only arammayhem publishes that
  history, so all three return null over an ARAMGG feed. In the crawl, at least 3,535 pages
  show a grade letter over the committed feeds and none over the candidate. This is C1 of the
  2026-09-27 review, still an open human decision.
- The champion page's Oracle ranking (`computeOracleScore`) takes no augment win rate.
  It keeps `champions.json`'s champion WR, which the lane does not write.

Pair-aware grading, and a grading source that needs no arammayhem history, are separate
model changes that need their own review. Neither was proposed or made here.

## Test results

Every command of §16, at `ca3b00c` over the committed feeds (the baseline) and at
`6e6b4a6` (same code + the trigger file) over the candidate. Python 3.11 (CI's version,
with pytest and numpy); Node as installed. Each kill-switch crawl ran against
`next start` of that build.

#### baseline (ca3b00c, committed feeds)

Commit `ca3b00cf7e9459171070854e51e074b9f8e1fcf5`; data/internal: as committed. Each kill-switch crawl ran against `next start` of that build.

| command | exit | secs | result |
|---|---|---|---|
| `npm test` | 0 | 21 | Test Files  93 passed (93); Tests  759 passed (759) |
| `npm run lint` | 0 | 6 | ✖ 2 problems (0 errors, 2 warnings) |
| `python3 scripts/validate_stats_feeds.py` | 0 | 0 | stats feeds: 0 error(s), 1 warning(s) |
| `npm run build` | 0 | 60 | Generating static pages using 9 workers (7281/7281) |
| `python3 scripts/verify_public_bundle_boundary.py` | 0 | 0 | {'scanned_files': 61, 'leaks': 0} |
| `python3 scripts/lint_rendered_html.py` | 0 | 20 | rendered-HTML lint: 0 problem(s) across 7237 page(s) |
| `python3 scripts/verify_kill_switch.py --base http://localhost:PORT --expect on` | 0 | 1199 | verdict **pass**: 7235 pages + 17 API/data + 27 scripts; 3545 with detections; 0 5xx; 0 404; stats APIs: POST /api/decision/evaluate 500, POST /api/decision/champion-matrix 500, GET /api/overlay/bootstrap 500, GET /api/augments/synergy 200 |
| `WASFUN_AUGMENT_STATS=off npm run build` | 0 | 59 | Generating static pages using 9 workers (7281/7281) |
| `python3 scripts/verify_kill_switch.py --base http://localhost:PORT --expect off` | 0 | 773 | verdict **pass**: 7235 pages + 17 API/data + 27 scripts; 0 with detections; 0 5xx; 0 404; stats APIs: POST /api/decision/evaluate 503, POST /api/decision/champion-matrix 503, GET /api/overlay/bootstrap 503, GET /api/augments/synergy 503 |
| `cd overlay && npm test` | 0 | 0 | Test Files  5 passed (5); Tests  27 passed (27) |
| `cd overlay && npm run build` | 0 | 2 | ✓ built in 403ms |
| `cd overlay && npm run audit:windows-artifact` | 0 | 0 | Windows artifact audit passed: public/data, dist, src-tauri/capabilities |
| `cd scripts && python3 -m unittest discover -p "test_*.py"` | 0 | 29 | Ran 594 tests in 28.702s; OK (skipped=1) |
| `python3 -m pytest scripts/model/tests -q` | 0 | 3 | 26 passed in 3.10s |

#### candidate (6e6b4a6, frozen candidate written in)

Commit `6e6b4a6de65b607797a8098288a69878518c44d9`; data/internal: the candidate written in (`data/internal/augment-stats-feed.json`, `data/internal/champion-build-feed.json`, `data/internal/stats-snapshots/2026-09-26/`). Each kill-switch crawl ran against `next start` of that build.

| command | exit | secs | result |
|---|---|---|---|
| `npm test` | 1 | 22 | Test Files  6 failed / 87 passed (93); Tests  15 failed / 744 passed (759) |
| `npm run lint` | 0 | 6 | ✖ 2 problems (0 errors, 2 warnings) |
| `python3 scripts/validate_stats_feeds.py` | 0 | 0 | stats feeds: 0 error(s), 2 warning(s) |
| `npm run build` | 0 | 122 | Generating static pages using 9 workers (7281/7281) |
| `python3 scripts/verify_public_bundle_boundary.py` | 0 | 0 | {'scanned_files': 61, 'leaks': 0} |
| `python3 scripts/lint_rendered_html.py` | 0 | 13 | rendered-HTML lint: 0 problem(s) across 7237 page(s) |
| `python3 scripts/verify_kill_switch.py --base http://localhost:PORT --expect on` | 0 | 777 | verdict **pass**: 7235 pages + 17 API/data + 27 scripts; 10 with detections; 0 5xx; 0 404; stats APIs: POST /api/decision/evaluate 500, POST /api/decision/champion-matrix 500, GET /api/overlay/bootstrap 500, GET /api/augments/synergy 200 |
| `WASFUN_AUGMENT_STATS=off npm run build` | 0 | 106 | Generating static pages using 9 workers (7281/7281) |
| `python3 scripts/verify_kill_switch.py --base http://localhost:PORT --expect off` | 0 | 737 | verdict **pass**: 7235 pages + 17 API/data + 27 scripts; 0 with detections; 0 5xx; 0 404; stats APIs: POST /api/decision/evaluate 503, POST /api/decision/champion-matrix 503, GET /api/overlay/bootstrap 503, GET /api/augments/synergy 503 |
| `cd overlay && npm test` | 0 | 1 | Test Files  5 passed (5); Tests  27 passed (27) |
| `cd overlay && npm run build` | 0 | 2 | ✓ built in 394ms |
| `cd overlay && npm run audit:windows-artifact` | 0 | 0 | Windows artifact audit passed: public/data, dist, src-tauri/capabilities |
| `cd scripts && python3 -m unittest discover -p "test_*.py"` | 0 | 42 | Ran 594 tests in 42.002s; OK (skipped=1) |
| `python3 -m pytest scripts/model/tests -q` | 0 | 3 | 26 passed in 3.00s |

`npm test` failures (15):

- src/lib/__tests__/broadcast-augment-stats.test.ts > synergy > says so for the live feed today (the provider's champion rows are global copies)
- src/lib/__tests__/phase4-member.test.ts > members only, flags off by default, no prompt on Pick > This game shows for members with the flag on, and for nobody else
- src/lib/__tests__/phase4-member.test.ts > rank ranges > on real data every champion's range contains its graded position
- src/lib/__tests__/pick-screen.test.ts > the Pick screen as rendered > every card on the grid carries a letter, as text
- src/lib/__tests__/pick-screen.test.ts > the Pick screen as rendered > no ads and no ad scripts in the DOM
- src/lib/__tests__/pick-screen.test.ts > the Pick screen as rendered > tap targets are at least 44 px
- src/lib/__tests__/pick-screen.test.ts > the Pick screen as rendered > win rates read as all-champion rates; nothing reads as the champion's own win rate
- src/lib/__tests__/score-pack.test.ts > score pack over the current feeds > a card's letter is the tier list's letter: graded across all champions, not within the pool
- src/lib/__tests__/score-pack.test.ts > score pack over the current feeds > builds for every champion with a letter on every card of its pool
- src/lib/__tests__/score-pack.test.ts > score pack over the current feeds > every augment the provider lists for a champion is on that champion's grid
- src/lib/__tests__/score-pack.test.ts > score pack over the current feeds > full pool: every graded augment of a rarity is on every champion's grid, unless the game can't offer it to that champion
- src/lib/__tests__/stats-provenance.test.ts > one statistics provider, named consistently > the champion catalog (Home/Champions win rates) comes from that provider too
- src/lib/__tests__/stats-provenance.test.ts > one statistics provider, named consistently > the source copy names that provider in every locale
- src/lib/__tests__/swap-check.test.ts > Swap check over the current feeds > champion letters stay on with the augment switch off
- src/lib/__tests__/swap-check.test.ts > Swap check over the current feeds > names the best of a clear pair, calls a near-tie close

The decision and overlay APIs answer 500 in both runs: they build a Supabase client and
no Supabase URL or key exists locally. The `--expect on` verdict does not read them; the
`--expect off` verdict requires 503, which the kill switch returns before any client is
built.

The 15 `npm test` failures over the candidate, by cause:

- 12 (score pack, Pick screen, Swap check, rank ranges, the member "This game" card):
  `loadScorePack()`, `loadChampionLetters()` and `loadChampionHistory()` are null over
  an ARAMGG feed (C1).
- 2 (`stats-provenance`): the champion catalog (Home/Champions win rates) still comes
  from arammayhem.com, and `common.dataSource` names arammayhem.com in every locale.
- 1 (`broadcast-augment-stats` synergy): the test pins today's feed, whose champion
  rows are global copies; the candidate's are champion-specific.

Other runs:

- GitHub Actions at the candidate commit `6e6b4a6`: CI 36798238895 success, and the ingest run itself (36798238905) success. At `ca3b00c`: CI 36797397916 and Windows Overlay 36797397904 success. `6e6b4a6` changes only the trigger file, which is outside the overlay workflow's paths.
- Post-reconciliation gate (§12), on this machine: `aramgg_verify.py` over copies of the frozen archive and candidate passes, every bundle file is byte-identical to the runner's, and the inputs are unchanged. `validate_stats_feeds.py` over the four frozen files (hashes checked against `freeze.json`) gives 0 errors and 2 warnings.
- Reconciliation reproductions: `repro-reviewer-blockers.test.ts` runs vitest over the frozen candidate, checking both feed hashes against `freeze.json` first: 1 passed. The output is `repro-report.json`.

## Human spot checks

The most-shared augment, `ARAM_ApexInventor`, on every representative: the raw and normalized pair rates differ by champion; the members' ranked list on each champion page gets one value for all of them (the all-champion WR).

#### yasuo (157) + Apex Inventor (`ARAM_ApexInventor`, provider id 1002)

| layer | where | value |
|---|---|---|
| raw pair row | `archive/details/157.json` payload[0][1].augments["1002"] (release 16.19, 2026-09-26) | win_rate '0.4983', num_win_games '445', num_games '893', pick_rate '0.012', rank '103', tier '4', win_rate_source 'aramgg-client-upload', win_rate_region 'WORLD', win_rate_game_patch '16.19', win_rate_date '2026-09-30' |
| normalized pair row | `candidate/champion-build-feed.json` champions.yasuo.augments[sourceSlug=1002] | winRate 49.83, wins 445, games 893 (wins/games = 49.832%), appearanceRate 1.2, aramgg-client-upload/WORLD 26.19 2026-09-30 |
| raw global row | `archive/global.json` data[id=1002].stats | winRate 0.4974, pickRate 0.1427, wins None, games None, tencent/CN 16.19 2026-09-26 |
| normalized global row | `candidate/augment-stats-feed.json` rows[sourceSlug=1002] | winRate 49.74, pickRate 14.27 |
| site: champion's own row | `loadChampionAugmentPairStats("yasuo")` (no page calls it) | winRate 49.83 (445/893), appearanceRate 1.2 |
| site: champion page, members' ranked list (anonymous visitors: no value) | `AugmentRow` winRate = `loadAugmentStats().byId.get("ARAM_ApexInventor").wr` | "49.7%" |

#### jinx (222) + Apex Inventor (`ARAM_ApexInventor`, provider id 1002)

| layer | where | value |
|---|---|---|
| raw pair row | `archive/details/222.json` payload[0][1].augments["1002"] (release 16.19, 2026-09-26) | win_rate '0.4688', num_win_games '301', num_games '642', pick_rate '0.0028', rank '92', tier '4', win_rate_source 'aramgg-client-upload', win_rate_region 'WORLD', win_rate_game_patch '16.18', win_rate_date '2026-09-21' |
| normalized pair row | `candidate/champion-build-feed.json` champions.jinx.augments[sourceSlug=1002] | winRate 46.88, wins 301, games 642 (wins/games = 46.8847%), appearanceRate 0.28, aramgg-client-upload/WORLD 26.18 2026-09-21 |
| raw global row | `archive/global.json` data[id=1002].stats | winRate 0.4974, pickRate 0.1427, wins None, games None, tencent/CN 16.19 2026-09-26 |
| normalized global row | `candidate/augment-stats-feed.json` rows[sourceSlug=1002] | winRate 49.74, pickRate 14.27 |
| site: champion's own row | `loadChampionAugmentPairStats("jinx")` (no page calls it) | winRate 46.88 (301/642), appearanceRate 0.28 |
| site: champion page, members' ranked list (anonymous visitors: no value) | `AugmentRow` winRate = `loadAugmentStats().byId.get("ARAM_ApexInventor").wr` | "49.7%" |

#### lux (99) + Apex Inventor (`ARAM_ApexInventor`, provider id 1002)

| layer | where | value |
|---|---|---|
| raw pair row | `archive/details/99.json` payload[0][1].augments["1002"] (release 16.19, 2026-09-26) | win_rate '0.434', num_win_games '227', num_games '523', pick_rate '0.0128', rank '73', tier '3', win_rate_source 'aramgg-client-upload', win_rate_region 'WORLD', win_rate_game_patch '16.19', win_rate_date '2026-09-30' |
| normalized pair row | `candidate/champion-build-feed.json` champions.lux.augments[sourceSlug=1002] | winRate 43.4, wins 227, games 523 (wins/games = 43.4034%), appearanceRate 1.28, aramgg-client-upload/WORLD 26.19 2026-09-30 |
| raw global row | `archive/global.json` data[id=1002].stats | winRate 0.4974, pickRate 0.1427, wins None, games None, tencent/CN 16.19 2026-09-26 |
| normalized global row | `candidate/augment-stats-feed.json` rows[sourceSlug=1002] | winRate 49.74, pickRate 14.27 |
| site: champion's own row | `loadChampionAugmentPairStats("lux")` (no page calls it) | winRate 43.4 (227/523), appearanceRate 1.28 |
| site: champion page, members' ranked list (anonymous visitors: no value) | `AugmentRow` winRate = `loadAugmentStats().byId.get("ARAM_ApexInventor").wr` | "49.7%" |

#### leona (89) + Apex Inventor (`ARAM_ApexInventor`, provider id 1002)

| layer | where | value |
|---|---|---|
| raw pair row | `archive/details/89.json` payload[0][1].augments["1002"] (release 16.19, 2026-09-26) | win_rate '0.4821', num_win_games '728', num_games '1510', pick_rate '0.0395', rank '24', tier '1', win_rate_source 'aramgg-client-upload', win_rate_region 'WORLD', win_rate_game_patch '16.19', win_rate_date '2026-09-30' |
| normalized pair row | `candidate/champion-build-feed.json` champions.leona.augments[sourceSlug=1002] | winRate 48.21, wins 728, games 1510 (wins/games = 48.2119%), appearanceRate 3.95, aramgg-client-upload/WORLD 26.19 2026-09-30 |
| raw global row | `archive/global.json` data[id=1002].stats | winRate 0.4974, pickRate 0.1427, wins None, games None, tencent/CN 16.19 2026-09-26 |
| normalized global row | `candidate/augment-stats-feed.json` rows[sourceSlug=1002] | winRate 49.74, pickRate 14.27 |
| site: champion's own row | `loadChampionAugmentPairStats("leona")` (no page calls it) | winRate 48.21 (728/1510), appearanceRate 3.95 |
| site: champion page, members' ranked list (anonymous visitors: no value) | `AugmentRow` winRate = `loadAugmentStats().byId.get("ARAM_ApexInventor").wr` | "49.7%" |

#### yuumi (350) + Apex Inventor (`ARAM_ApexInventor`, provider id 1002)

| layer | where | value |
|---|---|---|
| raw pair row | `archive/details/350.json` payload[0][1].augments["1002"] (release 16.19, 2026-09-26) | win_rate '0.4735', num_win_games '268', num_games '566', pick_rate '0.0233', rank '37', tier '2', win_rate_source 'aramgg-client-upload', win_rate_region 'WORLD', win_rate_game_patch '16.19', win_rate_date '2026-09-30' |
| normalized pair row | `candidate/champion-build-feed.json` champions.yuumi.augments[sourceSlug=1002] | winRate 47.35, wins 268, games 566 (wins/games = 47.3498%), appearanceRate 2.33, aramgg-client-upload/WORLD 26.19 2026-09-30 |
| raw global row | `archive/global.json` data[id=1002].stats | winRate 0.4974, pickRate 0.1427, wins None, games None, tencent/CN 16.19 2026-09-26 |
| normalized global row | `candidate/augment-stats-feed.json` rows[sourceSlug=1002] | winRate 49.74, pickRate 14.27 |
| site: champion's own row | `loadChampionAugmentPairStats("yuumi")` (no page calls it) | winRate 47.35 (268/566), appearanceRate 2.33 |
| site: champion page, members' ranked list (anonymous visitors: no value) | `AugmentRow` winRate = `loadAugmentStats().byId.get("ARAM_ApexInventor").wr` | "49.7%" |

Each representative's first measured augment:

*melee carry*

#### yasuo (157) + Soul Siphon (`ARAM_SoulSiphon`, provider id 1077)

| layer | where | value |
|---|---|---|
| raw pair row | `archive/details/157.json` payload[0][1].augments["1077"] (release 16.19, 2026-09-26) | win_rate '0.605', num_win_games '12436', num_games '20554', pick_rate '0.2461', rank '1', tier '1', win_rate_source 'aramgg-client-upload', win_rate_region 'WORLD', win_rate_game_patch '16.19', win_rate_date '2026-09-30' |
| normalized pair row | `candidate/champion-build-feed.json` champions.yasuo.augments[sourceSlug=1077] | winRate 60.5, wins 12436, games 20554 (wins/games = 60.504%), appearanceRate 24.61, aramgg-client-upload/WORLD 26.19 2026-09-30 |
| raw global row | `archive/global.json` data[id=1077].stats | winRate 0.5866, pickRate 0.3566, wins None, games None, tencent/CN 16.19 2026-09-26 |
| normalized global row | `candidate/augment-stats-feed.json` rows[sourceSlug=1077] | winRate 58.66, pickRate 35.66 |
| site: champion's own row | `loadChampionAugmentPairStats("yasuo")` (no page calls it) | winRate 60.5 (12436/20554), appearanceRate 24.61 |
| site: champion page, members' ranked list (anonymous visitors: no value) | `AugmentRow` winRate = `loadAugmentStats().byId.get("ARAM_SoulSiphon").wr` | "58.7%" |

*ADC*

#### jinx (222) + Critical Missile (`CriticalMissile`, provider id 1356)

| layer | where | value |
|---|---|---|
| raw pair row | `archive/details/222.json` payload[0][1].augments["1356"] (release 16.19, 2026-09-26) | win_rate '0.535', num_win_games '10724', num_games '20046', pick_rate '0.2869', rank '1', tier '1', win_rate_source 'aramgg-client-upload', win_rate_region 'WORLD', win_rate_game_patch '16.19', win_rate_date '2026-09-30' |
| normalized pair row | `candidate/champion-build-feed.json` champions.jinx.augments[sourceSlug=1356] | winRate 53.5, wins 10724, games 20046 (wins/games = 53.497%), appearanceRate 28.69, aramgg-client-upload/WORLD 26.19 2026-09-30 |
| raw global row | `archive/global.json` data[id=1356].stats | winRate 0.5909, pickRate 0.4171, wins None, games None, tencent/CN 16.19 2026-09-26 |
| normalized global row | `candidate/augment-stats-feed.json` rows[sourceSlug=1356] | winRate 59.09, pickRate 41.71 |
| site: champion's own row | `loadChampionAugmentPairStats("jinx")` (no page calls it) | winRate 53.5 (10724/20046), appearanceRate 28.69 |
| site: champion page, members' ranked list (anonymous visitors: no value) | `AugmentRow` winRate = `loadAugmentStats().byId.get("CriticalMissile").wr` | "59.1%" |

*mage*

#### lux (99) + Shrink Engine (`ShrinkEngine`, provider id 1373)

| layer | where | value |
|---|---|---|
| raw pair row | `archive/details/99.json` payload[0][1].augments["1373"] (release 16.19, 2026-09-26) | win_rate '0.4989', num_win_games '3678', num_games '7372', pick_rate '0.1596', rank '1', tier '1', win_rate_source 'aramgg-client-upload', win_rate_region 'WORLD', win_rate_game_patch '16.19', win_rate_date '2026-09-30' |
| normalized pair row | `candidate/champion-build-feed.json` champions.lux.augments[sourceSlug=1373] | winRate 49.89, wins 3678, games 7372 (wins/games = 49.8915%), appearanceRate 15.96, aramgg-client-upload/WORLD 26.19 2026-09-30 |
| raw global row | `archive/global.json` data[id=1373].stats | winRate 0.6146, pickRate 0.565, wins None, games None, tencent/CN 16.19 2026-09-26 |
| normalized global row | `candidate/augment-stats-feed.json` rows[sourceSlug=1373] | winRate 61.46, pickRate 56.5 |
| site: champion's own row | `loadChampionAugmentPairStats("lux")` (no page calls it) | winRate 49.89 (3678/7372), appearanceRate 15.96 |
| site: champion page, members' ranked list (anonymous visitors: no value) | `AugmentRow` winRate = `loadAugmentStats().byId.get("ShrinkEngine").wr` | "61.5%" |

*tank/support*

#### leona (89) + Tank Engine (`ARAM_TankEngine`, provider id 1353)

| layer | where | value |
|---|---|---|
| raw pair row | `archive/details/89.json` payload[0][1].augments["1353"] (release 16.19, 2026-09-26) | win_rate '0.4876', num_win_games '4226', num_games '8667', pick_rate '0.2549', rank '1', tier '1', win_rate_source 'aramgg-client-upload', win_rate_region 'WORLD', win_rate_game_patch '16.19', win_rate_date '2026-09-30' |
| normalized pair row | `candidate/champion-build-feed.json` champions.leona.augments[sourceSlug=1353] | winRate 48.76, wins 4226, games 8667 (wins/games = 48.7597%), appearanceRate 25.49, aramgg-client-upload/WORLD 26.19 2026-09-30 |
| raw global row | `archive/global.json` data[id=1353].stats | winRate 0.5987, pickRate 0.4305, wins None, games None, tencent/CN 16.19 2026-09-26 |
| normalized global row | `candidate/augment-stats-feed.json` rows[sourceSlug=1353] | winRate 59.87, pickRate 43.05 |
| site: champion's own row | `loadChampionAugmentPairStats("leona")` (no page calls it) | winRate 48.76 (4226/8667), appearanceRate 25.49 |
| site: champion page, members' ranked list (anonymous visitors: no value) | `AugmentRow` winRate = `loadAugmentStats().byId.get("ARAM_TankEngine").wr` | "59.9%" |

*off-meta*

#### yuumi (350) + All For You (`ARAM_AllForYou`, provider id 1141)

| layer | where | value |
|---|---|---|
| raw pair row | `archive/details/350.json` payload[0][1].augments["1141"] (release 16.19, 2026-09-26) | win_rate '0.5187', num_win_games '2761', num_games '5323', pick_rate '0.216', rank '1', tier '1', win_rate_source 'aramgg-client-upload', win_rate_region 'WORLD', win_rate_game_patch '16.19', win_rate_date '2026-09-30' |
| normalized pair row | `candidate/champion-build-feed.json` champions.yuumi.augments[sourceSlug=1141] | winRate 51.87, wins 2761, games 5323 (wins/games = 51.8692%), appearanceRate 21.6, aramgg-client-upload/WORLD 26.19 2026-09-30 |
| raw global row | `archive/global.json` data[id=1141].stats | winRate 0.5074, pickRate 0.0373, wins None, games None, tencent/CN 16.19 2026-09-26 |
| normalized global row | `candidate/augment-stats-feed.json` rows[sourceSlug=1141] | winRate 50.74, pickRate 3.73 |
| site: champion's own row | `loadChampionAugmentPairStats("yuumi")` (no page calls it) | winRate 51.87 (2761/5323), appearanceRate 21.6 |
| site: champion page, members' ranked list (anonymous visitors: no value) | `AugmentRow` winRate = `loadAugmentStats().byId.get("ARAM_AllForYou").wr` | "50.7%" |



## Residual risks and follow-ups

- **Pair WRs span three game patches.** 26.19 (15,382 rows, dated 2026-09-30), 26.18 (4,142, 2026-09-21) and 26.17 (486, 2026-09-07); 72 rows publish no patch or date and stay null. The feed patch is 26.19. Every row keeps its label, but the pair accessor drops it (A1).
- **Mixed populations in one row** (C22, now on real data): rates, appearance, rank and tier are Tencent CN; the WR with its wins and games is a WORLD client upload. The all-champion WR is Tencent CN with no published counts.
- **Unpublished and unresolved rows.** 1,562 pair rows have no published WR: they stay null and keep their appearance value. 16 provider-only augments (1,193 pair rows) are reviewed as unresolved, so no catalog card shows them.
- **Release attestation** rests on identical `config.json` before and after an uninterrupted loop. The detail tuples carry the game patch (16.19), not the `dataVersion` (astraHigh Q11, herdr H4).
- **Promotion** is a journal of sequential renames: recoverable, but not visible to concurrent readers as one version (both reviewers, Q17). Publish only through one commit.
- **The all-champion "PR" label** sits on an appearance rate whose denominator is undefined (astraHigh Q13). `main` already does this with arammayhem's value.
- **Validator warnings.** Champion-specific semantics mean `scripts/model/interaction_spread.py` should be re-run and the pooling fallback revisited. 4 unreviewed kit tags count as neutral (ClownCollege, ImTheJuggernaut, Overloaded, SurgeField). The scoring model keeps its documented appearance-mass hypothesis (herdr, Q13).
- **Verifier blind spots** found by the reviewers: snapshot triplets (A2), and consumers in general (synergy, the champion page). The verifier checks data, not what the site does with it. Follow-up: a snapshot completeness check, with the §14 checks as part of the gate.
- **Gzip OS byte.** The snapshot header's OS byte is 3 on the Linux runner and 19 on macOS; the content is identical. Follow-up: write the gzip header explicitly.
- **Herdr's session ended with "⚠ 1 warning · f2 to view"** in its footer (`herdr-screen-after.txt`). It was not opened, so what it says is unknown.
- **Member surfaces were not rendered as a member.** The decision and overlay APIs answer 500 locally (no Supabase), so synergy rows and the members' ranked list were checked through their server functions instead.
- **The raw archive** (179 files, 8.6 MB) exists only as the workflow artifact `aramgg-paid-36798238905` (4,045,832 bytes, expires 2026-10-15T00:59:25Z) and in this machine's scratch directory. It was never committed; `archive-manifest.json` holds each file's sha256.

## For the human decision-maker

- **Confirmed broken in this run:** synergy across populations (Q18, A1, B2); the champion ranking shows the all-champion WR (B1); the snapshot drops wins and games (A2). All three are code fixes (consumers and the snapshot projection), not data fixes. Each needs a regression test, then the whole proof again: candidate, freeze, both reviews, reconciliation, promotion and §14 against the promoted build.
- **Verified and unchanged by the reviews:** coverage (173/173), identities, wins/games arithmetic, champion-specific semantics, appearance as "Seen", one release, replay.
- **Product decisions still open:**
  1. Grades without arammayhem history (C1). Over this candidate the score pack is null, and no crawled page shows a grade letter (at least 3,535 do today). The lane cannot go on without an answer.
  2. How mixed populations are labelled (C22): CN rates and appearance next to a WORLD client-upload WR, with per-row game patches.
  3. Synergy: switch it off for a WR whose population or patch differs from its baseline, or find a comparable baseline. This release publishes no WORLD all-champion WR to compare against.
  4. The champion page: show the champion's own pair WR with its wins and games and its population and patch (`loadChampionAugmentPairStats` exists and has no caller), or name the all-champion value as such.
  5. The "PR" label on all-champion appearance rates (already on `main`).
  6. The champion header (catalog WR from arammayhem next to ARAMGG's date) moves with the catalog switch.
- **The next run's inputs:** replaying this archive through fixed code costs no credits but stays on release 16.19.2 (data 2026-09-26/30). A new fetch costs about 175 of the 200 daily credits.
- **Not done, by design:** #77 is not merged, `WASFUN_ARAMGG_LANE` stays off, nothing was promoted, and there was no production switch.
