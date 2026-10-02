VERDICT: PASS

Confirmed blockers:
None within this frozen consumer-fix round. This is not production approval.

Rejected concerns:

- The feeds were altered to obtain passing results: both match the paid run byte for byte.
- Outcome evidence still disappears: all 20,082 measured pairs retain their counts and provenance through the reviewed projections.
- Equal malformed patches or fractional baseline counts still permit significance: adversarial probes fail closed; valid controls still qualify.
- The kill switch merely hides win rates: rendered member rankings and pool-highlight scores also disappear.
- Checkout history changes the candidate: the replay reconstructs all four files exactly without reading checkout history.

Residual risks:

- The candidate’s full suite still has the same 15 failures. They are neither cleared nor waived.
- Earlier-patch and unstated-patch pair rates remain unlabeled beside the champion-page percentage.
- Legacy catalog/header data and Oracle ranking inputs remain outside this migration.
- The unchanged, currently inactive score-pack path maps pair appearance into `pick`/`pr`. Re-enabling that path needs separate review.
- The ingest tolerance, feed-validator patch validation, source copy, population labels, statistical-method/product decisions, and rights questions remain open.

Evidence checked:

- Recomputed the freeze digest; verified all 510 frozen file hashes and all 779 repository-manifest entries.
- Independently compared all 173 champions, 211 global rows, 21,644 pairs, and both snapshots against their sources.
- Executed actual TypeScript consumers: 20,082 measured accessor rows, 18,942 mapped measured display rows, 390 API checks, and 77 adversarial guard probes.
- Executed the champion page with mocked entitlement and presentation components: 200 rendered percentage cells checked across candidate/production feeds; 40 combinations of champion, membership, and switch state checked.
- Rebuilt both feeds and gzip snapshots in memory; exercised replay with captured writes and promotion refusal paths.
- Ran 58 read-only Python tests successfully, 24 verifier checks directly, and the feed/snapshot validator checks directly: zero errors.
- Inspected all three diffs and historical blocker reproductions. Full builds and crawls were inspected as frozen evidence, not rerun.

Exact acceptance conditions:

- Acceptance applies only to commit `96fe62ccf853a4fa7da4bf8a0a5d3ba4e3ae684a` and the specified freeze.
- Preserve the verified provider bytes, complete outcome evidence, fail-closed guards, member boundaries, kill switch, and deterministic replay/promotion rules.
- Any substantive change requires a new freeze and review.
- Production remains unapproved; the known failing gates and deferred decisions remain outstanding.

```json
{
  "reviewer": "astraHigh",
  "bundleDigest": "cf877bd307ecd1a0d76bc09f00c80deb0e27a86bc87886a415a7fc6fe9ebb2fb",
  "verdict": "PASS",
  "answers": {
    "Q1": {
      "status": "ok",
      "answer": "All 173 production champions map uniquely by Riot id to published provider rows. No missing, duplicate, positional, or name-fallback mapping occurs in this candidate.",
      "evidence": [
        "repo/public/data/champions.json champions[].id/slug, proof/archive/index.json data[].id, and proof/candidate/champion-build-feed.json champions: independently compared exact sets of 173 ids and slugs.",
        "Every candidate champion.sourceSlug equals its roster Riot id and every champion.identity is riot-id.",
        "proof/archive/version.json, version-end.json, global.json, index.json, meta.json and run.json all state release 16.19.2; all 173 detail tuples identify the expected champion and client patch 16.19."
      ]
    },
    "Q2": {
      "status": "ok",
      "answer": "Both feeds are byte-identical to the paid run. All 211 global rows and 21,644 pair rows match their raw measurements; 20,082 pair rates reproduce from their own counts. Only the two snapshot files differ.",
      "evidence": [
        "Direct byte comparisons: proof/candidate/augment-stats-feed.json and champion-build-feed.json equal proof/bundle/frozen/ equivalents; both gzip snapshots differ.",
        "Independent Decimal checks against proof/archive/global.json and details/*.json: 211 global rows, 21,644 pairs, 20,082 measured outcomes, 1,562 unpublished outcomes, zero value mismatches.",
        "Maximum absolute counts-versus-published-rate difference is 0.005 percentage points; every row meets its precision-derived tolerance.",
        "Feed SHA256 values: 80804590b1eec68b9f52b0bd64a0ce198953086cf5bbdc1b7cb591b3ffa3bc81 and e3c152d3528324f7d44462ae140ec75a4c0f4cda78e6761a29087143539e7a16."
      ]
    },
    "Q3": {
      "status": "ok",
      "answer": "Measured pair outcomes retain their wins and games through the accessor, display model, qualifying synergy rows, and member API. Invalid or missing counts suppress the outcome.",
      "evidence": [
        "repo/src/lib/champions/augment-pair-stats.ts measuredOutcome requires integer wins/games, positive games, possible counts, and rateTolerance agreement.",
        "Actual-function audit: all 20,082 measured accessor rows retain exact counts; all 18,942 mapped measured display rows retain the same counts.",
        "A comparable synthetic pair returns wins=3000 and games=5000 through computeSynergy and handleSynergy.",
        "Adversarial probes for missing, zero, fractional, impossible counts and winRate=60.059 from 3000/5000 return unavailable."
      ]
    },
    "Q4": {
      "status": "ok",
      "answer": "Outcome population, patch, date, generation time, and minimum games survive the reviewed projections. Appearance population remains separate; missing outcome provenance is not invented.",
      "evidence": [
        "repo/src/lib/champions/augment-pair-stats.ts maps population to appearancePopulation and keeps winRatePopulation separately; DisplayWinRate maps the outcome fields explicitly.",
        "Actual-function comparisons over all 20,082 measured rows matched every outcome field.",
        "The 72 measured rows without winRatePatch also lack winRateDate/winRateGeneratedAt; actual measuredOutcome calls preserve all three as null.",
        "repo/src/lib/augments/broadcast-stats.ts SynergyRow population/patch/date/generatedAt/minimumGames carry the outcome values; repo/src/lib/api/synergy.ts preserves the row with object spread."
      ]
    },
    "Q5": {
      "status": "ok",
      "answer": "The baseline carries its stated population, patch, date, and game-count absence. The candidate's absent baseline denominator remains null.",
      "evidence": [
        "Independent raw comparisons: all 211 proof/archive/global.json stats rows are tencent/CN, client patch 16.19, date 2026-09-26, with no wins or games.",
        "proof/candidate/augment-stats-feed.json retains population=tencent/CN, feed.patch=26.19 and feed.dataDate=2026-09-26; zero rows contain games or wins.",
        "repo/src/lib/augments/broadcast-stats.ts buildAugmentStats.wrOutcome uses the row's outcome population override or population, feed patch/date, and r.games ?? null."
      ]
    },
    "Q6": {
      "status": "ok",
      "answer": "Synergy requires two stated source/region populations with exact equality. Missing, blank, extra-part, and unstated-component forms fail closed.",
      "evidence": [
        "repo/src/lib/augments/broadcast-stats.ts known requires exactly two slash-separated, nonblank, non-unstated parts; notComparable then requires exact population equality.",
        "Actual-function probes rejected equal unstated/WORLD, ARAMGG/UnStAtEd, blank components, one-part and three-part populations.",
        "computeSynergy is the sole significance path used by loadSynergy and the production synergy API route."
      ]
    },
    "Q7": {
      "status": "ok",
      "answer": "Both outcome patches must parse and match exactly, and baseline games must be a positive integer. Malformed patches and fractional denominators no longer qualify.",
      "evidence": [
        "repo/src/lib/augments/broadcast-stats.ts notComparable calls parsePatch on both patches and Number.isInteger on baseline games.",
        "repo/src/lib/patch.ts parsePatch supplies the patch grammar.",
        "Actual consumer/API probes rejected blanks, unstated, v26.19, 26, surrounding spaces, trailing line terminators, null and missing patches; valid 26.19 retained a qualifying control.",
        "Actual denominator probes rejected absent, zero, negative, fractional, NaN, infinite and string game counts."
      ]
    },
    "Q8": {
      "status": "ok",
      "answer": "No candidate augment produces a synergy significance claim through the consumer or API; the panel's unavailable branch displays no significance result.",
      "evidence": [
        "Actual computeSynergy calls for all 195 mapped candidate augment ids returned available=false, reason=population-mismatch.",
        "Actual handleSynergy calls for those 195 ids in both member and nonmember modes: 390 identical unavailable responses.",
        "repo/src/components/augments/SynergyPanel.tsx renders synNotComparable for this reason; rows and synNote occur only under data.available."
      ]
    },
    "Q9": {
      "status": "ok",
      "answer": "Other-patch and unstated pair outcomes cannot be tested against the 26.19 baseline.",
      "evidence": [
        "Independent raw/candidate recount: 15,382 measured rows on 26.19, 4,142 on 26.18, 486 on 26.17, and 72 with no outcome patch.",
        "Actual comparable-population controls returned patch-mismatch for 26.18, 26.17 and 26.19.1 against 26.19; absent patches returned missing-outcome-provenance.",
        "repo/src/lib/augments/broadcast-stats.ts notComparable runs before any row enters tested."
      ]
    },
    "Q10": {
      "status": "risk",
      "answer": "The ranked list now prints the champion's own pair value or unavailable. The acknowledged absence of an adjacent outcome-patch label remains.",
      "evidence": [
        "repo/src/app/[locale]/champions/[slug]/page.tsx obtains loadChampionAugmentWinRates(slug), passes DisplayWinRate to AugmentRow, and prints winRate.value.toFixed(1).",
        "Independent page execution and React rendering checked 100 candidate cells across yasuo, jinx, lux, leona and yuumi; every cell matched that champion's raw-backed pair or unavailable.",
        "Actual Apex Inventor display values: yasuo 49.83, jinx 46.88, lux 43.4, leona 48.21, yuumi 47.35; global value is 49.74.",
        "Jinx's example retains outcome patch 26.18 in the model, but AugmentRow prints no patch beside the percentage."
      ]
    },
    "Q11": {
      "status": "ok",
      "answer": "Champion-specific missing, unpublished, duplicate and arithmetically inconsistent rows cannot fall back to the global rate.",
      "evidence": [
        "repo/src/lib/champions/augment-pair-stats.ts championAugmentWinRates returns own.get(augmentId) ?? UNAVAILABLE in champion-specific mode and invalidates repeated augment ids.",
        "Actual probes with absent rows, two and three duplicates, missing counts and winRate=60.059 from 3000/5000 returned scope=unavailable despite a supplied global value of 99.",
        "Actual candidate audit checked 1,509 mapped unpublished rows as unavailable."
      ]
    },
    "Q12": {
      "status": "ok",
      "answer": "Non-champion-specific semantics select explicitly global display values; the page supplies the across-all-champions caption. Provider name does not decide the mode.",
      "evidence": [
        "repo/src/lib/champions/augment-pair-stats.ts championAugmentWinRates branches solely on semantics['augments[].winRate'].status.",
        "Actual controls for global-copy, mixed, unknown and absent semantics returned scope=global for the supplied global value.",
        "Independent production-feed page renders checked 100 cells across the five champions and confirmed the acrossAll caption; candidate renders had no global caption."
      ]
    },
    "Q13": {
      "status": "risk",
      "answer": "The changed pair paths preserve appearanceRate without calling it PR. An unchanged score-pack projection still maps appearance into pick/pr, but that path is inactive over this candidate and was not worsened by this round.",
      "evidence": [
        "Independent raw comparison: all 21,644 candidate pair appearanceRate values equal raw pick_rate times 100; no pair row contains pickRate.",
        "repo/src/lib/champions/augment-pair-stats.ts exposes appearanceRate and appearancePopulation; the changed ranked page and synergy panel do not render pair PR.",
        "Unchanged repo/src/lib/score/pack.ts maps appearanceRate into listed; score/pick-payload.ts maps listed into pick; champion-plans/build.ts maps card.pick into pr.",
        "repo/src/lib/score/pack.ts returns null before that projection because this candidate has no usable history-derived volume."
      ]
    },
    "Q14": {
      "status": "ok",
      "answer": "All 20,082 measured snapshot pairs retain exact wins and games. Removing them is rejected by the validator logic shared with the verifier.",
      "evidence": [
        "Independent per-row comparison of proof/candidate/stats-snapshots/2026-09-26/champion-build-feed.json.gz against its feed: 20,082 exact wins/games pairs.",
        "Executed negative control removing counts: 20,082 rows whose counts cannot back their rate and 40,164 dropped outcome fields.",
        "Executed negative control using the paid run's original snapshot: 20,082 invalid measured rows and 162,002 dropped outcome fields.",
        "repo/scripts/validate_stats_feeds.py check_snapshots and repo/scripts/aramgg_verify.py check_snapshot_completeness call validate_snapshot_outcomes."
      ]
    },
    "Q15": {
      "status": "ok",
      "answer": "Both snapshots preserve exact field values and field absence for all requested provenance fields.",
      "evidence": [
        "Independent presence-and-value comparisons covered 211 global snapshot rows and 21,644 champion snapshot rows.",
        "Champion feed and snapshot counts match: population 21,644; winRatePopulation 20,082; winRatePatch/date/generatedAt 20,010 each; winRateMinimumGames 20,082.",
        "Global feed and snapshot retain population on all 211 rows and invent none of the absent outcome-specific fields.",
        "repo/scripts/stats_snapshots.py OUTCOME_EVIDENCE and _keep retain only fields present in the source."
      ]
    },
    "Q16": {
      "status": "ok",
      "answer": "No additional active projection in the reviewed feed-to-consumer/storage paths retains a pair win rate while dropping its counts or outcome provenance.",
      "evidence": [
        "Traced repo/scripts/aramgg_feeds.py, stats_snapshots.py, src/lib/champions/augment-pair-stats.ts, src/lib/augments/broadcast-stats.ts, src/lib/api/synergy.ts and the champion page.",
        "Read-feed caching preserves the complete parsed feed; the display model carries all outcome fields; member API mapping spreads the complete SynergyRow.",
        "Actual qualifying control retained wins, games, population, patch, date, generatedAt and minimumGames through the API.",
        "Repository-wide searches of champion-build-feed and pair-accessor references found no additional active pair-WR serializer over this candidate."
      ]
    },
    "Q17": {
      "status": "risk",
      "answer": "The candidate feeds and snapshots contain no legacy-provider measurements or history, and legacy snapshots cannot supply augment day changes. Existing catalogs, header values and Oracle ranking inputs remain a separate legacy dependency.",
      "evidence": [
        "All candidate measurements were independently matched to proof/archive; in-memory reconstruction from that archive reproduced all four candidate files.",
        "Direct verifier legacy-leakage check passed; candidate champions carry no legacy history.",
        "Actual buildAugmentStats call with the legacy 2026-09-25 snapshot produced null wrDay/prDay for all 195 mapped augments because providers differ.",
        "repo/src/lib/champions/detail-data.ts still reads champions.json and augments.json catalogs; the champion page still uses those inputs for its Oracle ranking."
      ]
    },
    "Q18": {
      "status": "ok",
      "answer": "The changed pair surfaces remain server/member gated, and the kill switch removes their statistics, Oracle scores, breakdowns and rankings.",
      "evidence": [
        "Independent champion-page execution covered five champions, candidate/production feeds, member/nonmember states and switch on/off: 40 combinations; off or nonmember produced zero ranked rows and zero score/highlight values.",
        "On/member controls produced 20 rows and 26 score values per champion, proving the off checks were not vacuous.",
        "Actual handleSynergy off-path returned 503 before its synergy dependency could execute.",
        "repo/src/lib/api/synergy.ts uses requireActiveEntitlement and private,no-store responses; SynergyPanel imports only its response type.",
        "Independent scans found no pair-provenance/appearance/oracle-score keys in public/data and no pair-feed/synergy references under src/app/api/v1.",
        "Frozen site/candidate/boundary.log reports 61 scanned files and zero leaks; killswitch-off-report.json records zero detections. These build/crawl artifacts were inspected, not rerun."
      ]
    },
    "Q19": {
      "status": "ok",
      "answer": "For the frozen code, roster, identities and clock, candidate generation is independent of checkout history and reproduces all four bytestrings. Promotion rejects conflicting same-provider snapshots and earlier first-seen observations.",
      "evidence": [
        "Python 3.11 in-memory normalization/build/serialization from proof/archive reproduced both candidate feeds and both gzip snapshots exactly.",
        "Executed actual run_refresh with client=None, captured in-memory writes, and history readers set to raise if called: four exact candidate files, 173 champions, no history read.",
        "Actual promote_candidate against proof/bundle/frozen refused the existing same-provider snapshot with different bytes before writing.",
        "Actual promotion control with observationFirstSeenAt=2026-09-24T00:00:00+00:00 refused restamping it to 2026-10-01T00:51:59.150601+00:00.",
        "repo/scripts/fetch_aramgg_stats.py history=candidate_dir is None controls history reads and snapshot omission; proof/bundle/round/r3/fixed/checkouts.log supplies the separately recorded physical four-checkout runs."
      ]
    },
    "Q20": {
      "status": "risk",
      "answer": "The original and prior-round consumer blockers are cleared without changing provider data or weakening their checks. The separately deferred full candidate suite remains red with the same 15 failures.",
      "evidence": [
        "Inspected proof/bundle/round/original/reproductions.json, round/r2/previous/reconciliation.json and round/r3/previous/reconciliation.json, then exercised the corresponding current consumer, snapshot, switch and replay behaviors.",
        "proof/bundle/round/r3/diff/round3.diff changes only the patch/count guards and adds four tests; it changes neither provider data nor verifier expectations.",
        "Earlier verifier diff adds snapshot-completeness without removing the prior checks; prior test changes strengthen evidence, precision and switch assertions.",
        "Executed 58 read-only Python tests: OK. Executed 24 verifier methods directly: all PASS. Executed feed and snapshot validator checks directly: zero errors, two warnings.",
        "Independent comparison of FAIL test-name sets in round 1, round 2 and round 3 candidate npm-test.log files found the same 15 names. Those failures are not waived by this scoped PASS."
      ]
    }
  },
  "confirmedBlockers": [],
  "rejectedConcerns": [
    {
      "refs": ["Q1", "Q2"],
      "concern": "Passing evidence depends on altered provider rows or incorrect roster mapping.",
      "why": "Exact Riot-id set comparisons, every-row raw comparisons, paid-feed byte comparisons and archive-only reconstruction all passed."
    },
    {
      "refs": ["Q3", "Q4", "Q14", "Q15", "Q16"],
      "concern": "Outcome evidence still disappears in a retained-WR projection.",
      "why": "Every candidate measured accessor row and snapshot was checked; a qualifying synthetic synergy row retained the complete evidence through the member API."
    },
    {
      "refs": ["Q6", "Q7", "Q8", "Q9"],
      "concern": "Equal unknown provenance, malformed patches or fractional baseline games still permit significance.",
      "why": "Actual-function adversarial controls failed closed, valid controls still qualified, and all candidate mapped augments were unavailable for population mismatch."
    },
    {
      "refs": ["Q10", "Q11", "Q12"],
      "concern": "The champion page still substitutes or silently falls back to the global win rate.",
      "why": "Rendered candidate cells matched their champion pair rows; invalid and missing-row controls were unavailable; global-copy renders carried the explicit caption."
    },
    {
      "refs": ["Q18"],
      "concern": "Switch-off member pages retain Oracle scores or their ordered rankings.",
      "why": "Actual page execution produced zero ranked rows, score props and pool-highlight scores with the switch off, with nonempty on-state controls."
    },
    {
      "refs": ["Q19"],
      "concern": "Existing same-provider history still suppresses candidate snapshots or permits incompatible promotion.",
      "why": "The replay generated both snapshots without history reads; promotion rejected conflicting snapshots and first-seen timestamps."
    }
  ],
  "residualRisks": [
    {
      "refs": ["Q10", "Q4"],
      "risk": "The display model retains older or unstated outcome provenance, but the percentage cell still omits an adjacent patch/date label. Independently counted 4,142 measured rows on 26.18, 486 on 26.17 and 72 without patch/date/generation time."
    },
    {
      "refs": ["Q17", "Q20"],
      "risk": "Legacy catalogs, header values, Oracle ranking inputs and source copy remain outside the consumer fix. The candidate's score pack remains unavailable because the provider supplies no history."
    },
    {
      "refs": ["Q13"],
      "risk": "The unchanged score-pack path maps pair appearanceRate through listed to pick and plan pr. It is inactive over this candidate because loadScorePack returns null; restoring grades/history should not activate it without reviewing the appearance denominator and labels."
    },
    {
      "refs": ["Q3", "Q7", "Q20"],
      "risk": "The ingest batch tolerance remains 0.51 percentage points, and the feed validator still does not validate outcome-patch grammar. The reviewed consumer guards and frozen-candidate checks are stricter."
    },
    {
      "refs": ["Q20"],
      "risk": "The full candidate npm suite still fails the same 15 tests. Production approval, population/source labeling, global PR terminology, synergy shipment, statistical-method decisions and rights decisions remain outstanding."
    },
    {
      "refs": ["Q18", "Q19", "Q20"],
      "risk": "Verification was read-only: full builds, filesystem-writing suites and live crawls were not rerun. Direct consumer execution, rendered row checks, pure validators and in-memory replay were independently executed; frozen full-gate artifacts were supplementary evidence."
    }
  ],
  "evidenceChecked": [
    "All paths are relative to the supplied review/r3 root.",
    "proof/freeze.json: digest independently recomputed as SHA256(json.dumps(files, sort_keys=True)); all 510 listed file hashes matched and were rechecked.",
    "proof/bundle/round/r3/identity/repo-snapshot.sha256: all 779 repository file hashes matched.",
    "Independent Python 3.11 Decimal audit of production roster, raw release descriptors, all 173 detail payloads, 211 global rows, 21,644 pairs and both snapshots.",
    "Node execution of actual patch, pair-accessor, broadcast-stats and synergy API modules, with only external entitlement infrastructure stubbed.",
    "Actual champion-page execution and React row rendering with mocked entitlement/presentation components and read-only feed redirection: 200 percentage cells, 40 page-state combinations.",
    "Python 3.11 archive normalization/build/snapshot reconstruction; actual run_refresh with I/O captured in memory; actual pre-write promotion refusal controls.",
    "58 selected read-only Python tests passed; 24 verifier checks passed; direct feed/snapshot validator checks produced zero errors and two warnings.",
    "All three round diffs, original and prior-round reconciliation/reproduction records, focused tests, and frozen build/boundary/kill-switch artifacts.",
    "Candidate npm-test failure-name sets independently compared across all three rounds: 15 identical failures.",
    "No repository, candidate, archive or evidence file was modified."
  ],
  "acceptanceConditions": [
    "This PASS is limited to the consumer-fix scope at commit 96fe62ccf853a4fa7da4bf8a0a5d3ba4e3ae684a and freeze digest cf877bd307ecd1a0d76bc09f00c80deb0e27a86bc87886a415a7fc6fe9ebb2fb.",
    "Retain unchanged provider measurements and complete counts/outcome provenance through every retained-pair-WR projection.",
    "Retain strict measured-rate, population, patch and positive-integer baseline-denominator guards with passing negative and positive controls.",
    "Retain member disclosure boundaries, complete augment-statistics kill-switch behavior, deterministic candidate generation and promotion conflict refusals.",
    "Any substantive code or candidate change requires a new freeze and independent review.",
    "Do not interpret this result as production approval or a waiver of the 15 known candidate test failures and deferred product/data/rights decisions."
  ]
}
```