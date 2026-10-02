VERDICT: PASS

Confirmed blockers:
None in this frozen consumer-fix round. This is not production approval.

Rejected concerns:
- Pair evidence still disappears: direct execution retained all outcome fields on 20,082 measured accessor rows and 18,942 resolved champion display values; qualifying synergy rows retain the evidence and the member API spreads it.
- Round-one rate/population counterexamples still qualify: 60.059 and 60.004 from 3000/5000 are unavailable; malformed or partly unstated populations fail closed. Exact-count, comparable controls qualify.
- Replay still depends on checkout history: all four independently exercised states produced the same four candidate files without changing the checkout. Conflicting snapshot and first-seen promotion attempts were refused.
- Switch-off leaves the touched oracle ranking visible: scoredAugments is guarded centrally, emptying both ranked rows and pool highlights; the recorded member render verifies the off/on controls.

Residual risks:
- The candidate full test suite still fails the same 15 deferred tests. History-derived grades, old catalog/source labels and global-copy expectations remain unresolved. No failed gate is waived and no production promotion is approved.
- Earlier/unstated outcome patch labels remain absent beside displayed pair rates, although the display model preserves them. Deferred score/model paths require separate population and patch review before activation.
- Provider/population labeling, global PR terminology, catalog/header migration, synergy shipping, rights and product decisions remain open.
- Ingest uses its known coarser tolerance; standalone snapshot validation checks possible counts. The consumers and verifier require precise reproduction, and every measured candidate row passes.

Evidence checked:
- Rehashed all 407 frozen files: zero mismatches. Independently compared all 173 roster identities, 21,644 raw pair rows, 211 global rows and both snapshots. Both feeds equal the paid-run bytes; all 20,082 measured outcomes reproduce their counts; 1,562 suppressed outcomes stay null.
- Directly executed the reviewed TypeScript accessor/display/synergy functions: zero outcome-field differences; every one of 195 resolved augment IDs returns population-mismatch. Inspected member serialization, page rendering, entitlement gates, caches, alternate score paths and snapshot validation.
- Independently replayed the archive and exercised four checkout-history states with socket creation forbidden. All four file hashes match; conflicting promotion is refused. All writes for these checks stayed under reviews/herdr/work/.
- Independently ran the verifier with bundle/run/run-meta.json: all 25 checks PASS. The first invocation used the incomplete archive run record and returned NEEDS_REVIEW for run identity; supplying the specified complete record cleared that input issue.
- Inspected recorded red/green tests, original and round-one reproductions, rendered member rows, boundary checks and full site/switch gates. Python suite rerun was limited by read-only copied fixtures; the denied TMPDIR retry is not test evidence. Full npm/build gates were inspected as recorded runs, not claimed as independently rerun.

Exact acceptance conditions:
- Accept only this frozen fix round, commit 50f3575b413287a4cb51667ff79920ccbb0907bf and the stated bundle digest.
- Keep provider feed bytes unchanged, preserve all pair evidence, reject incompatible or unknown comparisons, preserve member/switch gates and deterministic replay with promotion conflict refusal. Substantive changes require a new freeze and review.
- Production requires its separate open decisions and passing required gates, including resolution of the candidate suite failures; this review grants no production approval.

```json
{
  "reviewer": "herdr",
  "bundleDigest": "4fe4dbf89d4c8a122ef8a71c7bb38d97f0afc2a7af703407f0e087b7c79296e1",
  "verdict": "PASS",
  "answers": {
    "Q1": {
      "status": "ok",
      "answer": "All 173 production champions map uniquely by Riot ID; no positional or fuzzy champion mapping.",
      "evidence": [
        "Independent Python comparison: public/data/champions.json id -> candidate champion sourceSlug -> archive/index.json id -> matching details tuple: 173/173, 173 unique IDs.",
        "scripts/aramgg_feeds.py champion mapping; independent verifier roster and champion-rows PASS."
      ]
    },
    "Q2": {
      "status": "ok",
      "answer": "Both feeds equal the paid-run feeds byte for byte. Raw measurements are unchanged; only snapshots differ.",
      "evidence": [
        "Independent byte comparison against proof/bundle/frozen/: both feeds True.",
        "Independent raw JSON/Decimal comparison: 21,644 pairs, 211 global rows, zero value differences; 1,562 unpublished pair outcomes remain null.",
        "reviews/herdr/work/verifier-complete/verdict.json: same-release 16.19.2, triplets 20,082, maximum arithmetic error 0.0050 percentage points."
      ]
    },
    "Q3": {
      "status": "ok",
      "answer": "Measured pair rates retain their own wins and games; inconsistent, missing and duplicate outcomes fail closed.",
      "evidence": [
        "Direct Node execution of buildChampionAugmentPairStats: 20,082 measured outcomes, zero field differences.",
        "Direct championAugmentWinRates: 18,942 resolved measured pair values; 60.059 and 60.004 with 3000/5000 unavailable; 60 accepted.",
        "src/lib/augments/broadcast-stats.ts computeSynergy emits wins/games; src/lib/api/synergy.ts member rows spread the complete row."
      ]
    },
    "Q4": {
      "status": "ok",
      "answer": "Outcome population, patch and date survive independently of appearance population; absent patch stays null.",
      "evidence": [
        "Direct Node accessor comparison over all measured rows: zero differences for winRatePopulation, winRatePatch, winRateDate, winRateGeneratedAt and winRateMinimumGames.",
        "src/lib/champions/augment-pair-stats.ts appearancePopulation maps row.population; measuredOutcome maps outcome fields separately.",
        "Direct raw recount: 72 measured rows have no outcome patch; snapshots preserve that absence."
      ]
    },
    "Q5": {
      "status": "ok",
      "answer": "Synergy baseline carries its feed population, patch and date and retains the absence of a denominator.",
      "evidence": [
        "src/lib/augments/broadcast-stats.ts buildAugmentStats.wrOutcome maps winRatePopulation ?? population, feed.patch, feed.dataDate, games ?? null.",
        "Candidate global rows: tencent/CN; no supplied game counts. notComparable rejects absent baseline games."
      ]
    },
    "Q6": {
      "status": "ok",
      "answer": "Known population requires exactly two nonblank, stated components; both populations must match before testing.",
      "evidence": [
        "src/lib/augments/broadcast-stats.ts known and notComparable, called for every tested row.",
        "Direct Node probes WORLD, unstated/WORLD, UNSTATED/WORLD, source/blank and source/WORLD/extra all returned missing-outcome-provenance; source/WORLD control qualified."
      ]
    },
    "Q7": {
      "status": "ok",
      "answer": "Absent or unequal outcome patch and absent baseline denominator prevent significance tests.",
      "evidence": [
        "src/lib/augments/broadcast-stats.ts notComparable checks both patch fields, exact equality and baseline games > 0 before tested.push.",
        "proof/bundle/round/r2/green/vitest-green.log and src/lib/__tests__/aramgg-synergy-provenance.test.ts: patch mismatch, missing provenance and denominator controls."
      ]
    },
    "Q8": {
      "status": "ok",
      "answer": "No candidate augment produces a synergy significance claim.",
      "evidence": [
        "Direct Node buildAugmentStats plus computeSynergy for every resolved candidate augment: population-mismatch 195, available 0.",
        "src/lib/api/synergy.ts handleSynergy returns unavailable before member/teaser serialization; SynergyPanel.tsx renders synNotComparable for that result."
      ]
    },
    "Q9": {
      "status": "ok",
      "answer": "Earlier and unstated outcome patches cannot be tested against the 26.19 baseline.",
      "evidence": [
        "Independent recount: 15,382 at 26.19, 4,142 at 26.18, 486 at 26.17, 72 unstated.",
        "broadcast-stats.ts notComparable enforces patch equality; candidate already fails population compatibility first."
      ]
    },
    "Q10": {
      "status": "ok",
      "answer": "The member champion list selects the champion pair value and prints it to one decimal place.",
      "evidence": [
        "src/app/[locale]/champions/[slug]/page.tsx winRateOf, topAugments and AugmentRow data-wr-scope use DisplayWinRate.",
        "proof/bundle/round/r2/site/candidate/member-render-rows.json: champion scopes yasuo 16, jinx 16, lux 13, leona 13, yuumi 6; other listed rows unavailable.",
        "Direct Node accessor/display enumeration: 18,942 resolved measured outcomes retained across all champions."
      ]
    },
    "Q11": {
      "status": "ok",
      "answer": "Under champion-specific semantics, missing, unpublished, duplicated or inconsistent pair rows cannot fall back to global WR.",
      "evidence": [
        "augment-pair-stats.ts championAugmentWinRates ignores globalWr in champion-specific mode; duplicate augment IDs become unavailable.",
        "Direct precision probes: 60.059 and 60.004 unavailable despite global fallback argument 99; 60 control measured.",
        "Independent raw check: all 1,562 unpublished outcomes remain null."
      ]
    },
    "Q12": {
      "status": "ok",
      "answer": "Non-champion-specific semantics produce global scope, which the page explicitly labels across all champions.",
      "evidence": [
        "augment-pair-stats.ts championAugmentWinRates branches on semantics, never provider.",
        "page.tsx showsGlobalWr and translated acrossAll caption; proof/bundle/round/r2/site/branch/member-render-rows.json records global-copy rendering."
      ]
    },
    "Q13": {
      "status": "ok",
      "answer": "Pair appearance remains appearanceRate/Seen; it is not renamed or computed as PR.",
      "evidence": [
        "augment-pair-stats.ts appearanceRate and appearancePopulation; stats_snapshots.py slim retains appearanceRate.",
        "Independent verifier appearance: 21,644 values, unit unconfirmed (Seen), zero equal to global pick rate.",
        "Member-render-rows.json printsPickRate false; global pr in broadcast-stats.ts remains the separate all-champion measurement."
      ]
    },
    "Q14": {
      "status": "ok",
      "answer": "All 20,082 measured snapshot pair rates preserve exact feed wins and games. Removing counts is rejected.",
      "evidence": [
        "Independent gzip/feed comparison: 21,644 pair rows, zero outcome differences.",
        "In-memory deletion of aurelionsol/2128 wins: validate_snapshot_outcomes returned one invalid-count row and one dropped outcome field.",
        "Independent verifier snapshot-completeness PASS; frozen original negative verifier records snapshots, snapshot-completeness and feed-validator FAIL."
      ]
    },
    "Q15": {
      "status": "ok",
      "answer": "Both snapshots preserve all listed outcome fields, including exact field presence and absence.",
      "evidence": [
        "Independent comparisons of winRate and eight evidence fields: champion snapshot 21,644 rows, global snapshot 211 rows, zero differences.",
        "scripts/stats_snapshots.py OUTCOME_EVIDENCE and _keep preserve only fields present in the source."
      ]
    },
    "Q16": {
      "status": "ok",
      "answer": "No additional active measured-pair WR projection drops counts or outcome provenance.",
      "evidence": [
        "Inspected accessor, DisplayWinRate, computeSynergy, member API spread, page props, snapshot slim and caches.",
        "Direct Node qualifying synergy control retained wins, games, population, patch, date, generatedAt and minimumGames.",
        "Score-pack paths inspected separately: pack.ts returns null before projecting candidate grades because no history-derived volume exists."
      ]
    },
    "Q17": {
      "status": "risk",
      "answer": "Candidate feeds and snapshots contain no legacy-provider data or history; old catalog/source-copy references remain outside this fix round.",
      "evidence": [
        "Independent verifier legacy-leakage PASS and direct replay matches candidate despite committed legacy data.",
        "broadcast-stats.ts day comparisons require same provider; pack.ts volume guard returns null over history-free candidate.",
        "proof/bundle/round/r2/site/candidate/npm-test.log retains legacy catalog/source-copy failures."
      ]
    },
    "Q18": {
      "status": "ok",
      "answer": "Pair depth remains server member-gated; switch-off removes the touched ranked rows, oracle scores and highlights.",
      "evidence": [
        "page.tsx requireActiveEntitlement gates pool/ranking and augmentStatsEnabled gates scoredAugments; tailoredHighlights derives from that empty list.",
        "api/synergy.ts member serialization follows entitlement; Cache-Control private, no-store; kill switch checked first.",
        "Recorded candidate boundary: 61 files, zero leaks; switch-off crawl zero detections and stats APIs 503. r1-cleared-report.json A5: zero ranked rows/highlights, no pool score; on control 20 rows/6 highlights."
      ]
    },
    "Q19": {
      "status": "ok",
      "answer": "Offline candidate construction is deterministic across checkout history states; conflicting promotion is refused.",
      "evidence": [
        "Independent run_refresh with socket creation forbidden and provider key removed: clean, candidate, paid-run snapshots, earlier first-seen states all produced identical four-file hashes and left checkout unchanged.",
        "Independent promote_candidate negative controls refused write-once snapshot replacement and first-seen restamping; all scratch writes confined to reviews/herdr/work/.",
        "Independent CLI replay --as-of 2026-10-01T00:51:59.150601+00:00: 173 mapped; four cmp commands against candidate had no differences."
      ]
    },
    "Q20": {
      "status": "ok",
      "answer": "The original four and round-one eight blockers are cleared by code changes with provider bytes and verifier expectations preserved.",
      "evidence": [
        "Independent counts/provenance, precision, population and replay probes reproduce the corrected behavior.",
        "proof/bundle/round/r2/diff/round2.diff adds controls and restores evidence; verifier absent from round-two changes.",
        "Recorded red/green, original-cleared.json and r1-cleared.json keep negative controls and all blocker decisions; candidate npm test still visibly fails the same 15 deferred tests."
      ]
    },
    "H1": {
      "status": "risk",
      "answer": "Score-pack global-WR surfaces still exist, explicitly global in design; candidate cannot activate them without history.",
      "evidence": [
        "src/lib/score/pack.ts tierLists and volume guard; src/lib/score/pick-payload.ts; candidate grade/history failures are deferred."
      ]
    },
    "H2": {
      "status": "ok",
      "answer": "The previously dropping synergy and member API projections now retain the complete outcome.",
      "evidence": [
        "Direct comparable synergy control includes eight outcome fields; api/synergy.ts spreads r; accessor comparison zero differences."
      ]
    },
    "H3": {
      "status": "ok",
      "answer": "The shared snapshot slim path preserves outcome evidence and the validator independently rejects loss.",
      "evidence": [
        "stats_snapshots.py slim/_keep/validate_snapshot_outcomes; independent snapshot comparison and removed-wins negative control."
      ]
    },
    "H4": {
      "status": "risk",
      "answer": "Legacy score/model calculations lack pair population contracts, but produce no candidate significance claim through the history-gated score pack.",
      "evidence": [
        "src/lib/score/engine.ts augmentPosteriors, stability.ts synergy; rg found no production caller of stability.synergy. scripts/model/interaction_spread.py is an analysis path, not the changed synergy API."
      ]
    },
    "H5": {
      "status": "risk",
      "answer": "The same deferred score/model paths lack per-pair outcome-patch contracts; do not reactivate them without separate review.",
      "evidence": [
        "src/lib/score/engine.ts and scripts/model/interaction_spread.py; pack.ts returns null over this candidate; active computeSynergy checks outcome patch."
      ]
    },
    "H6": {
      "status": "ok",
      "answer": "No champion-specific missing-pair fallback to global survives in the touched page.",
      "evidence": [
        "championAugmentWinRates returns own.get(id) ?? unavailable and ignores its global argument in this mode; page.tsx uses that lookup."
      ]
    },
    "H7": {
      "status": "ok",
      "answer": "No touched pair appearance path converts Seen into PR.",
      "evidence": [
        "Search of appearanceRate consumers, pair accessor and snapshot code; candidate member-render rows all printsPickRate false."
      ]
    },
    "H8": {
      "status": "risk",
      "answer": "Snapshot byte-identity checks alone share slim logic, but independent field checks and negative controls prevent that circular check from hiding the reviewed defect.",
      "evidence": [
        "stats_snapshots.py validate_snapshot_outcomes compares source fields independently of slim; test_stats_snapshots.py declares expected evidence fields; independent raw/gzip comparison.",
        "Full candidate npm test remains red in 15 deferred cases; it cannot authorize production."
      ]
    },
    "H9": {
      "status": "ok",
      "answer": "Suppression remains unavailable, never a zero win rate or fabricated denominator.",
      "evidence": [
        "Independent raw comparison: 1,562 null outcomes unchanged; measuredOutcome returns null outcome for missing counts; page renders an em dash."
      ]
    },
    "H10": {
      "status": "risk",
      "answer": "Deferred global score-pack fields and source labels remain; the changed member WR cells no longer read global WR as the champion value.",
      "evidence": [
        "page.tsx winRateOf uses champion display lookup; score/pack.ts and pick-payload.ts retain all-champion grades but are inactive over candidate; source-copy failures remain visible."
      ]
    }
  },
  "confirmedBlockers": [],
  "rejectedConcerns": [
    {
      "refs": [
        "Q3",
        "Q4",
        "Q16",
        "H2"
      ],
      "concern": "Synergy/accessor projections still discard outcome evidence.",
      "why": "Direct execution and source inspection show complete evidence on measured accessor/display values and qualifying synergy/member rows."
    },
    {
      "refs": [
        "Q6",
        "Q11"
      ],
      "concern": "Partly unstated populations or loosely reproduced pair rates still qualify.",
      "why": "The previous counterexamples now fail closed; comparable exact-count controls qualify."
    },
    {
      "refs": [
        "Q18",
        "Q19"
      ],
      "concern": "Switch-off retains oracle ranking, or checkout history changes replay output.",
      "why": "The shared scoredAugments guard empties rows/highlights; independent four-state replay hashes match and promotion refuses conflicting history."
    }
  ],
  "residualRisks": [
    {
      "refs": [
        "Q17",
        "H1",
        "H4",
        "H5",
        "H8",
        "H10"
      ],
      "risk": "No production approval: missing provider history leaves score-pack grades unavailable; candidate npm test fails the same 15 deferred grade/history, catalog/provenance and global-copy/source-copy tests. Existing global model paths require separate population/patch review before activation."
    },
    {
      "refs": [
        "Q9",
        "Q10"
      ],
      "risk": "The page preserves but does not print outcome patch/date beside pair WR: 4,142 measured rows are 26.18, 486 are 26.17 and 72 have no stated patch. This explicitly deferred behavior is unchanged."
    },
    {
      "refs": [
        "Q13",
        "Q17"
      ],
      "risk": "Tencent CN/WORLD labeling, global appearance PR terminology, source copy, catalog/header migration, synergy shipping, rights and product decisions remain open."
    },
    {
      "refs": [
        "Q3",
        "Q14"
      ],
      "risk": "The ingest adapter still accepts a 0.51-point rate tolerance, and standalone snapshot validation checks possible counts rather than reproducing WR numerically. Consumers and the verifier enforce the stricter precision; no candidate row fails it."
    }
  ],
  "evidenceChecked": [
    "Read repo/CLAUDE.md disclosure ladder and repo/AGENTS.md; inspected round-two diff and original/round-one blocker inputs.",
    "Rehashed all 407 files named in proof/freeze.json: zero mismatches.",
    "Independent Python raw-payload/Decimal checks and gzip comparisons: 173 roster IDs, 21,644 pairs, 211 globals; zero value/outcome-field differences.",
    "Direct Node v25 TypeScript execution using an in-memory alias resolver: 20,082 accessor outcomes, 18,942 champion display outcomes, zero differences; 195 unavailable synergy results; bad-rate and unknown-population controls.",
    "Independent replay and four-state run_refresh matrix under reviews/herdr/work/, with socket creation forbidden for the matrix; promotion negative controls.",
    "Independent aramgg_verify.py --archive ../proof/archive --candidate ../proof/candidate --out ../reviews/herdr/work/verifier-complete --run-meta ../proof/bundle/run/run-meta.json: 25 checks PASS. Initial invocation with archive/run.json alone reported incomplete run identity; corrected by supplying the specified complete run record.",
    "Inspected recorded red/green suites, checkouts positive/negative logs, member renders, full site gates, public bundle boundary and switch-off crawls.",
    "Attempted Python suite rerun could not execute filesystem-copy tests against read-only frozen files; initial relative candidate paths were also incorrect. The TMPDIR=/private/tmp retry was denied, not treated as a code failure or successful test. Did not rerun npm test/lint/build in the read-only packet; recorded gates remain attributed to their recorded runs."
  ],
  "acceptanceConditions": [
    "This PASS applies only to the frozen consumer-fix round at 50f3575b413287a4cb51667ff79920ccbb0907bf and digest 4fe4dbf89d4c8a122ef8a71c7bb38d97f0afc2a7af703407f0e087b7c79296e1.",
    "Preserve the paid-run feed bytes, complete pair evidence, fail-closed significance guards, member/switch gates and four-file deterministic replay; any substantive change requires a new freeze and review.",
    "Production remains unapproved: resolve or explicitly decide the separately open product/data issues and satisfy the required production gates, including the failing candidate test suite; do not waive a failed gate."
  ]
}
```
