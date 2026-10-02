VERDICT: PASS

Confirmed blockers:
None for this frozen consumer-fix round. This verdict grants no production approval.

Rejected concerns:
- The round-2 patch blocker is cleared: 36 independently executed malformed-patch combinations refuse significance through both consumer and member API; valid controls still qualify. Six invalid baseline game counts are refused.
- Outcome evidence is retained through the accessor, champion display model, synergy rows, member API and both snapshots. Missing or duplicate champion outcomes cannot fall back to global WR.
- Replay no longer depends on existing snapshots or first-seen state: four independently exercised checkout-data states reproduce all four candidate files and leave their input data unchanged.

Residual risks:
- The full candidate npm gate still fails the same 15 named tests as rounds 1 and 2. Grades/history, source copy and champion catalog migration remain unresolved. This review does not waive that gate.
- The page retains but does not print outcome patch/date: 4,142 measured rows are from 26.18, 486 from 26.17, and 72 have no patch. Population labeling, global PR terminology, production synergy and rights/product decisions remain open.
- Ingest tolerance remains coarser than consumer/verifier tolerance; feed validation does not validate outcome patch syntax. Existing inference methods are not certified beyond the compatibility guarantees reviewed here.

Evidence checked:
Paths below are relative to the round-3 review directory: repo/ is the read-only repository, proof/ the frozen bundle, and work/ means reviews/herdr/work/.

All 510 frozen file hashes match. Independent raw-row checks establish 173 unique Riot-id mappings, 21,644 unchanged pair rows, 211 unchanged global rows, 20,082 count-backed outcomes and 1,562 unpublished outcomes. Both feed files equal the paid-run originals byte for byte; only the snapshots differ. Direct snapshot checks compare 196,695 field-presence/value pairs. All 100 recorded member-render rows for yasuo, jinx, lux, leona and yuumi match the corresponding pair or unavailable value.

The independently rerun verifier passes all 25 required checks with bundle/run/run-meta.json. Executing current consumer function bodies preserves all 20,082 measured outcomes and refuses all 195 resolved live baseline comparisons with population-mismatch. The snapshot suite passes 18 tests; the lane suite passes 85 tests, including deterministic replay and promotion refusals. Lane fixture copies required writable permissions because the unpacked source files are read-only; only temporary copies inside the review area were adjusted.

The CLI replay reproduced the four candidate files without a key, under the network-denying sandbox. A subsequent sandbox invocation was denied by the environment; the additional four-state replay used explicit socket-denial hooks and no client. All four states reproduce the exact hashes. No repository or frozen evidence file was changed.

The supplied full-site gates, kill-switch crawls, member render records, original/round-1/round-2 reproductions and negative controls were inspected against current code. The 15 candidate npm failure names were independently compared and are identical across rounds 1, 2 and 3. No fresh full npm/build/browser run was performed: the read-only unpack lacks node_modules. Supplied site logs remain supporting evidence, not a claim that these gates were rerun locally.

Exact acceptance conditions:
- Accept only this frozen consumer-fix replay at commit 96fe62ccf853a4fa7da4bf8a0a5d3ba4e3ae684a and the stated bundle digest.
- Preserve provider measurements, complete outcome evidence, fail-closed significance checks, scoped champion display, disclosure/kill-switch gates and deterministic replay/promotion rules.
- Production remains unapproved. Resolve the open migration/product decisions and satisfy every production gate, including the currently failing candidate npm gate.
- A substantive change requires a new freeze and independent review. No failed deterministic gate is waived.

```json
{
  "reviewer": "herdr",
  "bundleDigest": "cf877bd307ecd1a0d76bc09f00c80deb0e27a86bc87886a415a7fc6fe9ebb2fb",
  "verdict": "PASS",
  "answers": {
    "Q1": {
      "status": "ok",
      "answer": "173 unique production Riot ids equal the provider index and candidate champion ids; every slug maps to its own id with identity riot-id.",
      "evidence": [
        "repo/public/data/champions.json: id; proof/archive/index.json: data[].id; proof/candidate/champion-build-feed.json: champions[].sourceSlug, identity",
        "work/independent-data.json: roster=173; work/verifier/verdict.json: roster PASS"
      ]
    },
    "Q2": {
      "status": "ok",
      "answer": "Both feeds equal the paid-run files byte for byte. All 21,644 pair rows and 211 global rows match raw measurements; 20,082 outcomes reproduce their counts. Only the two snapshots differ.",
      "evidence": [
        "proof/bundle/frozen/{augment-stats-feed,champion-build-feed}.json versus proof/candidate/: direct byte comparisons",
        "work/independent-data.json: pairRows=21644, measured=20082, globalRows=211, maxCountErrorPP=0.005",
        "work/verifier/verdict.json: same-release, pair-values, global-rows PASS"
      ]
    },
    "Q3": {
      "status": "ok",
      "answer": "The common measuredOutcome guard requires finite WR, whole possible wins, positive whole games and precision-consistent reproduction. Accessor, display, synergy and member API retain counts.",
      "evidence": [
        "repo/src/lib/champions/augment-pair-stats.ts: measuredOutcome, championAugmentWinRates",
        "repo/src/lib/augments/broadcast-stats.ts: computeSynergy rows; repo/src/lib/api/synergy.ts: member rows spread r",
        "work/consumer-check.json: measuredConsumerRows=20082; malformed 60.059 with 3000/5000 refused"
      ]
    },
    "Q4": {
      "status": "ok",
      "answer": "Outcome population, patch and date survive separately from appearance population; absent provenance stays null rather than inheriting the appearance population or feed patch.",
      "evidence": [
        "repo/src/lib/champions/augment-pair-stats.ts: appearancePopulation, measuredOutcome, DisplayWinRate",
        "repo/src/lib/augments/broadcast-stats.ts: SynergyRow population/patch/date from winRate fields",
        "work/independent-data.json: 20082 WORLD outcomes; 72 null patches; work/consumer-check.json: all measured rows retained"
      ]
    },
    "Q5": {
      "status": "ok",
      "answer": "buildAugmentStats retains the baseline population, feed patch/date and row games or null. Candidate baselines are Tencent CN with no game denominator; absence is not accepted.",
      "evidence": [
        "repo/src/lib/augments/broadcast-stats.ts: buildAugmentStats wrOutcome and notComparable",
        "proof/candidate/augment-stats-feed.json: rows[].population=tencent/CN, games absent; patch=26.19",
        "work/consumer-check.json: invalidBaselineCounts=6; valid baseline control passes"
      ]
    },
    "Q6": {
      "status": "ok",
      "answer": "A population needs exactly two nonblank stated parts, neither unstated in any case; both must match exactly before testing. The API uses this same consumer.",
      "evidence": [
        "repo/src/lib/augments/broadcast-stats.ts: known, notComparable, computeSynergy",
        "work/consumer-check.mjs: malformed and partially unstated population cases refuse significance"
      ]
    },
    "Q7": {
      "status": "ok",
      "answer": "Both outcome patches must parse and match exactly; the baseline denominator must be a positive integer. Invalid equal strings and fractional counts fail closed through the consumer and member API.",
      "evidence": [
        "repo/src/lib/patch.ts: PATCH_RE, parsePatch; repo/src/lib/augments/broadcast-stats.ts: notComparable",
        "work/consumer-check.json: invalidPatchConsumerAndApiCases=36, invalidBaselineCounts=6, controls=passed",
        "proof/bundle/round/r3/diff/round3.diff: parsing and integer guards added; no checks removed"
      ]
    },
    "Q8": {
      "status": "ok",
      "answer": "Every resolved live baseline returns unavailable population-mismatch; there are no candidate synergy rows and the panel renders the unavailable explanation rather than a significance conclusion.",
      "evidence": [
        "work/consumer-check.json: candidateSynergyReasons.population-mismatch=195",
        "repo/src/components/augments/SynergyPanel.tsx: !data.available branch",
        "proof/bundle/round/r3/site/candidate/killswitch-on-fetches.log: synergy population-mismatch"
      ]
    },
    "Q9": {
      "status": "ok",
      "answer": "Other-patch and unstated outcomes cannot qualify. Population already excludes every candidate row; isolated same-population controls independently verify patch rejection.",
      "evidence": [
        "work/independent-data.json: 4142 rows 26.18, 486 rows 26.17, 72 null patches",
        "work/consumer-check.mjs: 26.18 against 26.19 yields patch-mismatch; absent/invalid patches refused",
        "repo/src/lib/augments/broadcast-stats.ts: notComparable exact patch equality"
      ]
    },
    "Q10": {
      "status": "ok",
      "answer": "The ranked champion page passes the scoped pair display model to each row. All 100 recorded rendered rows for yasuo, jinx, lux, leona and yuumi match their own candidate pair or unavailable; the general accessor also passes every measured row.",
      "evidence": [
        "repo/src/app/[locale]/champions/[slug]/page.tsx: winRateOf, topAugments, RankedAugmentRow data-wr-scope",
        "proof/bundle/round/r3/site/candidate/member-render-rows.json: five champions, 20 rows each",
        "work/independent-data.json: renderRowsChecked=100; work/consumer-check.json: measuredConsumerRows=20082"
      ]
    },
    "Q11": {
      "status": "ok",
      "answer": "Champion-specific lookup never uses its globalWr argument. Missing, unpublished, duplicate and count-inconsistent rows are unavailable.",
      "evidence": [
        "repo/src/lib/champions/augment-pair-stats.ts: own Map duplicate handling; return own.get(...) ?? UNAVAILABLE",
        "work/consumer-check.mjs: missing outcome, duplicate rows and 60.059 precision counterexample",
        "proof/bundle/round/r3/site/candidate/member-render-rows.json: unavailable prints em dash despite global WR"
      ]
    },
    "Q12": {
      "status": "ok",
      "answer": "Global-copy, mixed, unknown and absent semantics return scope global; the page derives the across-all-champions caption from that scope. Provider name does not decide.",
      "evidence": [
        "repo/src/lib/champions/augment-pair-stats.ts: championAugmentWinRates semantics branch",
        "repo/src/app/[locale]/champions/[slug]/page.tsx: showsGlobalWr and acrossAll translation caption",
        "work/consumer-check.mjs: four non-champion-specific semantics controls"
      ]
    },
    "Q13": {
      "status": "ok",
      "answer": "The pair field remains appearanceRate, the accessor explicitly separates appearancePopulation, and no touched display converts it to PR. Global pick rates are separate measurements.",
      "evidence": [
        "repo/src/lib/champions/augment-pair-stats.ts: appearanceRate contract",
        "proof/candidate/champion-build-feed.json: units.appearanceRate unconfirmed",
        "proof/bundle/round/r3/site/candidate/member-render-rows.json: printsPickRate=false on all 100 rows"
      ]
    },
    "Q14": {
      "status": "ok",
      "answer": "Every measured snapshot pair keeps its exact wins and games. Missing counts fail source-independent snapshot validation and the verifier completeness check.",
      "evidence": [
        "work/independent-data.json: 196695 snapshot field comparisons; measured=20082",
        "repo/scripts/stats_snapshots.py: _counts_back, validate_snapshot_outcomes; repo/scripts/aramgg_verify.py: check_snapshot_completeness",
        "Snapshot suite independently rerun: 18 tests OK, including original snapshot negative control"
      ]
    },
    "Q15": {
      "status": "ok",
      "answer": "Both snapshots preserve field presence and values for population and all outcome provenance fields; they do not add evidence absent from the source.",
      "evidence": [
        "repo/scripts/stats_snapshots.py: OUTCOME_EVIDENCE and _keep only present fields",
        "work/independent-data.json: snapshotFieldComparisons=196695",
        "proof/candidate/stats-snapshots/2026-09-26/: both gzip files compared directly with their feeds"
      ]
    },
    "Q16": {
      "status": "ok",
      "answer": "No additional active pair-WR projection was found dropping evidence. The accessor and display retain it, synergy retains it, the member API spreads it, and the panel keeps the complete response in state.",
      "evidence": [
        "repo/src/lib/champions/augment-pair-stats.ts: PairOutcome and DisplayWinRate",
        "repo/src/lib/augments/broadcast-stats.ts: SynergyRow; repo/src/lib/api/synergy.ts: {...r, name, icon}",
        "repo/src/components/augments/SynergyPanel.tsx: SynergyResponse state; repo/src/lib/score/pack.ts: no-volume returns null"
      ]
    },
    "Q17": {
      "status": "risk",
      "answer": "No legacy data or history enters these candidate feeds, snapshots, pair values or comparisons. The unchanged champion catalog/header still uses legacy-provider statistics, expressly outside this round.",
      "evidence": [
        "work/verifier/verdict.json: legacy-leakage PASS",
        "repo/src/lib/augments/broadcast-stats.ts: sameProvider gate for snapshot deltas",
        "proof/bundle/round/r3/site/candidate/npm-test.log: stats-provenance champion catalog failure; repo/src/components/champions/ChampionHeader.tsx: champ.win_rate"
      ]
    },
    "Q18": {
      "status": "ok",
      "answer": "Pair depth and real synergy identities remain server-member-gated. The changed ranking and pool highlights derive from an empty scoredAugments array with the switch off; stats readers and APIs fail closed.",
      "evidence": [
        "repo/src/app/[locale]/champions/[slug]/page.tsx: requireActiveEntitlement, isMember, scoredAugments guard",
        "repo/src/lib/api/synergy.ts: statsEnabled and isMember; nonmember teaser contains placeholders",
        "proof/bundle/round/r3/site/candidate/killswitch-off-report.json: 7235 pages, 17 API/data, 27 scripts, zero detections, stats APIs 503",
        "proof/bundle/round/r3/site/candidate/boundary.log: boundary gate; repo/src/lib/stats/kill-switch.ts: stripAugmentStats"
      ]
    },
    "Q19": {
      "status": "ok",
      "answer": "Independent replay reproduces all four candidate files. Four data-state simulations produce the same bytes and leave checkout data unchanged. Promotion refuses conflicting own snapshots and changed first-seen timestamps.",
      "evidence": [
        "work/replay-check.json: clean, holds-this-candidate, holds-paid-candidate, same-observation-seen-earlier and cli-replay identical",
        "repo/scripts/fetch_aramgg_stats.py: history = candidate_dir is None; promote_candidate write-once and carry_first_seen refusals",
        "work/mapping-tests.log: 85 tests OK, including deterministic candidate and both promotion refusal tests",
        "proof/bundle/round/r3/fixed/checkouts.log: four actual frozen-code checkouts, identical file sets and hashes"
      ]
    },
    "Q20": {
      "status": "risk",
      "answer": "The original four, round-1 eight and round-2 one blockers are cleared by the current paths and independent checks without changing provider measurements. The full candidate npm gate still fails its unchanged 15 tests; this review does not waive that gate or approve production.",
      "evidence": [
        "proof/bundle/round/r3/repro/{original-cleared,r1-cleared,r2-cleared}.json and negative controls",
        "work/consumer-check.json; work/independent-data.json; work/replay-check.json",
        "proof/bundle/round/r3/diff/round3.diff: only guards and four added tests; verifier unchanged this round",
        "Direct comparison of FAIL names in round-3, round-2 and round-1 candidate npm-test.log: 15 each, identical sets"
      ]
    },
    "H1": {
      "status": "ok",
      "answer": "No other active candidate surface passes global augment WR off as this champion pair WR; the scoped page lookup is authoritative, and score-pack surfaces return no grade when volume/history is unavailable.",
      "evidence": [
        "repo/src/app/[locale]/champions/[slug]/page.tsx: winRateOf",
        "repo/src/lib/score/pack.ts: if (!volume) return null; proof/bundle/round/r3/site/candidate/pages-summary.json"
      ]
    },
    "H2": {
      "status": "ok",
      "answer": "The search found no remaining active provenance-dropping pair consumer; successful member synergy uses an object spread and display rows carry complete outcome evidence.",
      "evidence": [
        "repo/src/lib/api/synergy.ts: member rows; repo/src/lib/champions/augment-pair-stats.ts: DisplayWinRate",
        "work/consumer-check.mjs: all candidate measured accessor rows and qualifying member control"
      ]
    },
    "H3": {
      "status": "ok",
      "answer": "The ordinary snapshot and lane snapshot paths share snapshot_bytes/slim; their outcome evidence is independently checked against source fields rather than only against slim itself.",
      "evidence": [
        "repo/scripts/stats_snapshots.py: take_snapshot, snapshot_bytes, OUTCOME_EVIDENCE",
        "repo/scripts/fetch_aramgg_stats.py: snapshot stage; repo/scripts/aramgg_verify.py: check_snapshot_completeness",
        "Snapshot suite: 18 tests OK; work/independent-data.json: 196695 direct field checks"
      ]
    },
    "H4": {
      "status": "risk",
      "answer": "Synergy has the population guard. The separate existing championMovers history screen does not carry explicit per-outcome population; over this candidate no history-based volume exists, so the score-pack path returns null.",
      "evidence": [
        "repo/src/lib/score/movers.ts: championMovers history and volume calculation",
        "repo/src/lib/score/pack.ts: estimateVolume and no-volume return; candidate champions have no history"
      ]
    },
    "H5": {
      "status": "ok",
      "answer": "The active pair significance calculation enforces exact known outcome patches. The separate history mover selects earlier patches explicitly and is inactive over this candidate.",
      "evidence": [
        "repo/src/lib/augments/broadcast-stats.ts: notComparable",
        "repo/src/lib/score/movers.ts: comparePatch history selection; repo/src/lib/score/pack.ts: no-volume return",
        "work/consumer-check.json: 36 malformed-patch cases refused"
      ]
    },
    "H6": {
      "status": "ok",
      "answer": "No missing-pair-to-global fallback remains under champion-specific semantics; global display requires a different feed semantics branch and explicit label.",
      "evidence": [
        "repo/src/lib/champions/augment-pair-stats.ts: championAugmentWinRates",
        "work/consumer-check.mjs: unpublished and duplicate controls; rendered unavailable rows checked against candidate"
      ]
    },
    "H7": {
      "status": "ok",
      "answer": "No pair Seen-to-PR conversion found in the changed consumers or snapshot path. Global PR remains an expressly open terminology issue.",
      "evidence": [
        "repo/src/lib/champions/augment-pair-stats.ts: appearanceRate; repo/scripts/stats_snapshots.py: separate appearanceRate key",
        "proof/bundle/round/r3/site/candidate/member-render-rows.json: no printed pick rate"
      ]
    },
    "H8": {
      "status": "risk",
      "answer": "Snapshot shape equality against slim is partly self-referential, but separate completeness checks, source-field comparisons and original-snapshot negative controls cover the semantics. One unchanged test still pins production global-copy semantics and fails visibly over the candidate.",
      "evidence": [
        "repo/scripts/aramgg_verify.py: check_snapshots versus independent check_snapshot_completeness",
        "repo/scripts/test_stats_snapshots.py: source-field and missing-evidence tests",
        "proof/bundle/round/r3/site/candidate/npm-test.log: broadcast-augment-stats live-feed assertion"
      ]
    },
    "H9": {
      "status": "ok",
      "answer": "All 1,562 unpublished pair outcomes remain null and are omitted from measured outcomes, not converted to a zero WR or zero-game significance sample.",
      "evidence": [
        "work/independent-data.json: suppressed=1562; raw num_win_games/num_games/win_rate checked",
        "repo/src/lib/champions/augment-pair-stats.ts: NO_OUTCOME; repo/src/lib/augments/broadcast-stats.ts: skip unmeasured outcomes"
      ]
    },
    "H10": {
      "status": "risk",
      "answer": "The changed champion ranked WR cells use the real pair. Existing scoring/source/catalog surfaces remain migration work; they are not evidence of a new pair-display fallback, and candidate score-pack surfaces remain unavailable.",
      "evidence": [
        "repo/src/app/[locale]/champions/[slug]/page.tsx: RankedAugmentRow winRate.value",
        "proof/bundle/round/r3/site/candidate/member-render-rows.json: 100 rows checked",
        "repo/src/lib/score/pack.ts: no-volume return; proof/bundle/round/r3/site/candidate/npm-test.log: unchanged score-pack and provenance failures"
      ]
    }
  },
  "confirmedBlockers": [],
  "rejectedConcerns": [
    {
      "refs": [
        "Q7"
      ],
      "concern": "Equal whitespace, sentinel or malformed outcome patches still permit significance.",
      "why": "36 independent consumer/member API cases fail closed; valid same-patch control qualifies and different-patch control refuses."
    },
    {
      "refs": [
        "Q3",
        "Q4",
        "Q16"
      ],
      "concern": "Successful synergy or display projections still discard outcome evidence.",
      "why": "All 20082 measured accessor outcomes preserve the feed fields; successful synergy/member API retain counts and provenance in current source."
    },
    {
      "refs": [
        "Q19"
      ],
      "concern": "An existing ARAMGG snapshot changes the replay candidate.",
      "why": "Four independent data-state runs reproduce the same complete file set and hashes; promotion refusal tests pass."
    },
    {
      "refs": [
        "Q10",
        "Q11"
      ],
      "concern": "Missing champion outcomes silently display the global augment WR.",
      "why": "Champion-specific lookup ignores globalWr; recorded unavailable cells print an em dash despite a global value."
    }
  ],
  "residualRisks": [
    {
      "refs": [
        "Q20",
        "H1",
        "H10"
      ],
      "risk": "The full candidate npm suite remains red: 15 failures, unchanged by name from rounds 1 and 2. No production approval or waiver of this gate is granted."
    },
    {
      "refs": [
        "Q4",
        "Q9",
        "Q10"
      ],
      "risk": "Champion WR cells omit outcome patch/date although the model retains them: 4142 measured rows are 26.18, 486 are 26.17, and 72 have no stated patch."
    },
    {
      "refs": [
        "Q17",
        "H10"
      ],
      "risk": "Legacy champion catalog/header and provider source copy remain unchanged; source/population labeling, global PR terminology, production synergy and rights/product decisions remain open."
    },
    {
      "refs": [
        "Q3",
        "Q7",
        "H8"
      ],
      "risk": "Ingest still tolerates 0.51 percentage points and feed validation does not validate outcome patch grammar. Current consumer/verifier checks are stricter and synergy fails closed."
    },
    {
      "refs": [
        "H4",
        "Q5"
      ],
      "risk": "The pre-existing statistical methods are not a general inference certification: champion history movers lack explicit outcome population, and synergy treats the baseline probability as fixed despite requiring a baseline count. Neither produces candidate pair significance."
    }
  ],
  "evidenceChecked": [
    "proof/freeze.json: all 510 listed file hashes verified twice, unchanged",
    "Independent raw audit: 173 Riot-id joins, 21644 pair rows, 211 global rows, 20082 count-backed rates, 1562 unpublished outcomes",
    "work/independent-data.json: 196695 snapshot-field comparisons and 100 member-render rows",
    "work/verifier/verdict.json: independently rerun verifier, all 25 required checks PASS using proof/bundle/run/run-meta.json",
    "node work/consumer-check.mjs from repo/: original TypeScript function bodies executed after stripping types; 20082 measured rows, 195 unavailable baselines, 36 invalid patch cases, 6 invalid denominator cases and controls",
    "Independent snapshot unittest suite: 18 tests OK; work/mapping-tests.log: 85 tests OK with review-only writable fixture copies",
    "work/replay-check.json: four independent checkout-data states and CLI replay, all four files identical",
    "Read current accessor, display page, broadcast/synergy, API, panel, kill switch, score-pack/mover, snapshot, lane, validator and verifier paths; read all three round diffs and reproduction evidence",
    "Frozen full-site gates inspected: candidate npm has 15 unchanged failures; build/lint/boundary/crawls pass in supplied evidence; no fresh npm/build/browser run because this read-only unpack has no node_modules"
  ],
  "acceptanceConditions": [
    "This PASS applies only to the frozen consumer-fix replay at 96fe62ccf853a4fa7da4bf8a0a5d3ba4e3ae684a and digest cf877bd307ecd1a0d76bc09f00c80deb0e27a86bc87886a415a7fc6fe9ebb2fb.",
    "Preserve exact provider feed bytes, denominator/provenance fields, fail-closed compatibility checks, truthful display scopes, member gates, kill switch, deterministic replay and promotion refusals.",
    "Do not promote on this review: resolve the independently named production/migration decisions and satisfy every required production gate, including the currently failing candidate npm gate.",
    "Any substantive change requires a new freeze and independent verification; no failed deterministic check may be waived."
  ]
}
```
