VERDICT: FAIL

Confirmed blockers:

- **A1 — Q7: unknown patches can pass compatibility checks.** In `repo/src/lib/augments/broadcast-stats.ts`, `notComparable()` checks patch truthiness and equality, not validity. Independently executing `computeSynergy()` with both patches `" "` or `"unstated"` returns a qualifying 60% row from 3,000/5,000 games against a 50% baseline. The feed validator also accepts these patch strings. This does not affect the frozen candidate, but violates the required fail-closed behavior.

Rejected concerns:

- Provider measurements changed: both feeds are byte-identical to the paid run.
- Outcome evidence remains dropped: all 20,082 measured accessor rows and 18,942 champion display values retain their evidence.
- Candidate synergy remains incompatible: all 195 resolved augments return `population-mismatch`.
- Kill-switch scores remain visible: independent page execution produces zero ranked rows, scores or highlights on all five requested champions.
- Checkout-dependent replay persists: all four tested checkout states produce the same four candidate files.

Residual risks:

- The candidate still has the same 15 acknowledged test failures. This review does not approve production promotion.
- Legacy catalog/header data, source copy, grades/history and unlabelled older outcome patches remain outside this fix.
- The consumer accepts fractional baseline game counts, although the ingest validator rejects them.
- Full builds and crawls were inspected from frozen evidence, not rerun. Independent execution used read-only source loading and in-memory temporary I/O.

Evidence checked:

- Recomputed freeze digest; all 407 frozen files and 779 repository manifest entries match.
- Independently matched 173 Riot identities, 21,644 pairs and 211 global rows to raw payloads.
- Recomputed all 20,082 measured pair rates and compared both snapshots field by field.
- Executed consumer guards, member API handling and the five champion pages.
- Executed all 25 verifier checks: PASS. Old snapshots fail independent snapshot checks and produce three validator errors.
- Executed offline replay across four checkout states; conflicting snapshots and first-seen timestamps are refused by promotion.

Exact acceptance conditions:

- Validate both outcome patches as known patch identifiers before significance testing; matching blank, whitespace, sentinel or malformed values must fail closed.
- Add negative tests through the consumer and member API, alongside valid same-patch and cross-patch controls.
- Preserve the verified data, provenance, kill-switch and replay behavior; rerun the deterministic gates and freeze a new review bundle.

```json
{
  "reviewer": "astraHigh",
  "bundleDigest": "4fe4dbf89d4c8a122ef8a71c7bb38d97f0afc2a7af703407f0e087b7c79296e1",
  "verdict": "FAIL",
  "answers": {
    "Q1": {
      "status": "ok",
      "answer": "All 173 production champions map uniquely by Riot id to provider-published rows. No fallback is used for this candidate.",
      "evidence": [
        "repo/public/data/champions.json, proof/archive/index.json and proof/candidate/champion-build-feed.json: independently compared id/slug sets; all contain 173 matching unique identities.",
        "Every candidate champion has sourceSlug equal to its production Riot id and identity=riot-id; every corresponding archive/details/<id>.json tuple names that id.",
        "repo/scripts/fetch_aramgg_stats.py:roster_gate checks missing and duplicate ids before the champion loop; independently rerun verifier same-release check passes."
      ]
    },
    "Q2": {
      "status": "ok",
      "answer": "Both feeds are byte-identical to the paid run. All 21,644 pair rows and 211 global rows match their raw measurements after the documented fraction-to-percent conversion. Only the two snapshot files differ.",
      "evidence": [
        "proof/candidate/augment-stats-feed.json equals proof/bundle/frozen/augment-stats-feed.json; SHA256 80804590b1eec68b9f52b0bd64a0ce198953086cf5bbdc1b7cb591b3ffa3bc81.",
        "proof/candidate/champion-build-feed.json equals proof/bundle/frozen/champion-build-feed.json; SHA256 e3c152d3528324f7d44462ae140ec75a4c0f4cda78e6761a29087143539e7a16.",
        "Independent Python raw-row comparison: pairs=21644, measured=20082, global=211; zero mismatches. All measured rates reproduce within their precision tolerance; maximum absolute error 0.005000000000009663 percentage points.",
        "proof/archive/version.json and provider envelopes state release 16.19.2; both candidate snapshots differ from the paid snapshots."
      ]
    },
    "Q3": {
      "status": "ok",
      "answer": "Measured pair rates retain their own wins and games through the accessor, champion display model, successful synergy rows and member API. Inconsistent rates are rejected.",
      "evidence": [
        "repo/src/lib/champions/augment-pair-stats.ts:measuredOutcome requires integer wins/games and checks the rate at half the last published place, with a two-decimal minimum precision and float slack.",
        "Independent Node execution over candidate: measured accessor rows=20082, champion display values=18942, evidence mismatches=0.",
        "Independent probes: 60.059 and 60.004 from 3000/5000 return unavailable and no-champion-rates; 60 returns the measured value.",
        "repo/src/lib/augments/broadcast-stats.ts:computeSynergy and repo/src/lib/api/synergy.ts:handleSynergy independently return wins=3000 and games=5000 with the positive-control WR."
      ]
    },
    "Q4": {
      "status": "ok",
      "answer": "Outcome population, patch and date survive the checked consumer paths without borrowing appearance provenance or inventing missing values.",
      "evidence": [
        "Independent comparison of every measured candidate accessor row and all 18942 champion display values found zero mismatches for winRatePopulation, winRatePatch and winRateDate.",
        "repo/src/lib/champions/augment-pair-stats.ts maps row.population separately to appearancePopulation.",
        "repo/src/lib/augments/broadcast-stats.ts maps outcome fields to SynergyRow.population/patch/date; handleSynergy spreads the row unchanged.",
        "Independent positive-control member API execution retained aramgg-client-upload/WORLD, 26.19 and 2026-09-30."
      ]
    },
    "Q5": {
      "status": "ok",
      "answer": "The candidate baseline preserves its stated population, feed patch/date and absent game count. Absence is not converted into a denominator.",
      "evidence": [
        "proof/archive/global.json: all 211 rows have Tencent CN measurements and null wins/games; independently matched to candidate global rows.",
        "repo/src/lib/augments/broadcast-stats.ts:buildAugmentStats builds wrOutcome from row outcome/population fields, feed.patch, feed.dataDate and r.games ?? null.",
        "Candidate baselines are tencent/CN, 26.19, 2026-09-26, games=null; direct same-population probes with games=null return baseline-without-denominator."
      ]
    },
    "Q6": {
      "status": "ok",
      "answer": "The population guard requires exactly two nonblank, stated components and equal outcome populations.",
      "evidence": [
        "repo/src/lib/augments/broadcast-stats.ts:known requires two slash-separated parts and rejects blank or case-insensitive unstated components.",
        "Independent probes rejected unstated/WORLD, aramgg-client-upload/unstated, WORLD, an extra component, a blank component and uppercase/mixed-case Unstated.",
        "The valid aramgg-client-upload/WORLD positive control remains testable; appearance population is not substituted."
      ]
    },
    "Q7": {
      "status": "blocker",
      "answer": "Unknown patches do not always fail closed. Equal whitespace or unstated strings pass notComparable and produce significance results.",
      "evidence": [
        "repo/src/lib/augments/broadcast-stats.ts:notComparable checks !pair.winRatePatch / !base.patch and string equality, without validating patch syntax.",
        "Independent execution: pair WR=60, wins=3000, games=5000; baseline WR=50, games=10000; equal WORLD populations; both patches=' ' or 'unstated' => available=true with one qualifying row.",
        "The same probe with patch=null returns missing-outcome-provenance; valid 26.19 remains a positive control.",
        "repo/scripts/validate_stats_feeds.py:check_augment_stats and check_champion_builds returned zero errors for full candidate-derived feed objects with matching whitespace or unstated patch strings."
      ]
    },
    "Q8": {
      "status": "ok",
      "answer": "The frozen candidate produces no cross-population synergy claim.",
      "evidence": [
        "Independent buildAugmentStats/computeSynergy execution across all 195 resolved global augment ids returned population-mismatch 195 times and no available result.",
        "Raw comparison confirmed measured pair outcomes are aramgg-client-upload/WORLD and global baselines are tencent/CN.",
        "repo/src/lib/api/synergy.ts returns unavailable before producing rows; repo/src/components/augments/SynergyPanel.tsx renders significance rows and synNote only for available results."
      ]
    },
    "Q9": {
      "status": "ok",
      "answer": "The candidate's older and unstated outcome patches cannot be tested against its 26.19 baseline.",
      "evidence": [
        "Independent raw-row tally: 15382 measured rows on 26.19, 4142 on 26.18, 486 on 26.17 and 72 without winRatePatch.",
        "Independent same-population probes against a fixed 26.19 baseline: 26.18 and 26.17 return patch-mismatch; omitted patch returns missing-outcome-provenance.",
        "Q7 concerns equal invalid strings on both sides, not acceptance of these candidate rows against 26.19."
      ]
    },
    "Q10": {
      "status": "ok",
      "answer": "The member champion page passes and prints the champion's measured pair value.",
      "evidence": [
        "repo/src/app/[locale]/champions/[slug]/page.tsx:winRateOf uses loadChampionAugmentWinRates; AugmentRow prints winRate.value.toFixed(1).",
        "Independent page execution over candidate: Yasuo 16 champion/4 unavailable, Jinx 16/4, Lux 13/7, Leona 13/7, Yuumi 6/14; zero measured-value mismatches.",
        "Independent all-champion display-model comparison: 18942 champion-scoped values, each equal to its own feed row and evidence."
      ]
    },
    "Q11": {
      "status": "ok",
      "answer": "Missing, unpublished, duplicate and arithmetically inconsistent pair rows remain unavailable under champion-specific semantics.",
      "evidence": [
        "repo/src/lib/champions/augment-pair-stats.ts:championAugmentWinRates marks duplicate augment ids unavailable and never substitutes globalWr in champion-specific mode.",
        "Independent probes supplied globalWr=99 with missing, unpublished, duplicated and winRate=60.059/counts=3000/5000 rows; every result was scope=unavailable.",
        "The valid 60/counts=3000/5000 control returns scope=champion."
      ]
    },
    "Q12": {
      "status": "ok",
      "answer": "Non-champion-specific semantics select explicitly global values, and the page supplies the across-all-champions caption.",
      "evidence": [
        "Independent probes for global-copy, mixed, unknown and omitted semantics each returned scope=global,value=50.",
        "repo/src/lib/champions/augment-pair-stats.ts:championAugmentWinRates branches on semantics, not provider.",
        "repo/src/app/[locale]/champions/[slug]/page.tsx:showsGlobalWr triggers tbc('acrossAll'); the cell carries data-wr-scope."
      ]
    },
    "Q13": {
      "status": "ok",
      "answer": "Pair appearance remains separately named appearanceRate and is not exposed as PR by the touched consumers.",
      "evidence": [
        "Independent raw-row comparison matched all 21644 raw pick_rate fields to candidate appearanceRate, not pair pickRate.",
        "repo/src/lib/champions/augment-pair-stats.ts exposes appearanceRate and appearancePopulation separately.",
        "The touched champion page and synergy row/API/panel paths do not render pair appearance as PR; repository search found no appearanceRate-to-PR mapping in those paths."
      ]
    },
    "Q14": {
      "status": "ok",
      "answer": "The champion snapshot preserves every measured pair's exact wins/games, and dropping them is detected.",
      "evidence": [
        "Independent field comparison of proof/candidate/stats-snapshots/2026-09-26/champion-build-feed.json.gz: all 20082 measured rows retain exact feed wins/games.",
        "Independent old-snapshot substitution makes verifier snapshots and snapshot-completeness checks FAIL.",
        "Independent validate_stats_feeds.check_snapshots run against paid snapshots reports 20082 rows whose wins/games cannot back their rate."
      ]
    },
    "Q15": {
      "status": "ok",
      "answer": "Both snapshots preserve the presence and value of every requested provenance field without inventing absent fields.",
      "evidence": [
        "Independent comparison covered 211 global snapshot rows and 21644 pair snapshot rows for population, winRatePopulation, winRatePatch, winRateDate, winRateGeneratedAt and winRateMinimumGames; zero presence/value mismatches.",
        "repo/scripts/stats_snapshots.py:OUTCOME_EVIDENCE and _keep retain fields only when present.",
        "snapshot_bytes independently regenerated both candidate gzip files byte for byte."
      ]
    },
    "Q16": {
      "status": "ok",
      "answer": "No remaining loss of pair outcome evidence was found in an active candidate projection.",
      "evidence": [
        "Accessor and display-model execution checked 20082 and 18942 measured values respectively, including generation time and minimum games; zero mismatches.",
        "Successful computeSynergy and member handleSynergy positive controls retain wins, games, population, patch, date, generatedAt and minimumGames.",
        "Repository searches traced champion-build-feed readers and pair accessor/synergy callers; score/pack.ts returns null over the candidate's absent history before constructing score surfaces.",
        "Both stored snapshots were checked independently against source rows."
      ]
    },
    "Q17": {
      "status": "risk",
      "answer": "No legacy measurements enter the candidate feeds, candidate snapshots or checked pair/baseline comparisons. Legacy catalog-derived surfaces remain an acknowledged separate risk.",
      "evidence": [
        "Every candidate pair/global measurement was matched to proof/archive; all four candidate files regenerated identically from that archive.",
        "repo/src/lib/augments/broadcast-stats.ts:buildAugmentStats requires sameProvider before using previous-day changes.",
        "repo/src/lib/champions/detail-data.ts still reads internal champions.json and augments.json; the champion page uses those catalog inputs for its header and oracle ranking.",
        "proof/bundle/round/r2/site/candidate/npm-test.log retains the known catalog-provider and source-copy failures."
      ]
    },
    "Q18": {
      "status": "ok",
      "answer": "The checked pair/synergy paths remain server-gated, and the corrected champion surfaces emit no statistic-derived ranking, score or highlight with the switch off.",
      "evidence": [
        "repo/src/app/[locale]/champions/[slug]/page.tsx uses requireActiveEntitlement and gates member data; scoredAugments now requires augmentStatsEnabled.",
        "Independent page execution for all five requested champions with WASFUN_AUGMENT_STATS=off: rows=0, scores=0, highlights=0; on controls have 20 rows and 6 highlights each.",
        "Independent anonymous Yasuo execution: rows=0, scores=0, highlights=0.",
        "Independent handleSynergy switch-off execution returns 503; member rows follow isMember, and the panel imports the response type only.",
        "Frozen site boundary/crawl logs record no public bundle leaks and zero off-switch detections; those builds were not independently rerun."
      ]
    },
    "Q19": {
      "status": "ok",
      "answer": "The replay output is independent of the four relevant checkout-history states, and promotion refuses the conflicting history cases.",
      "evidence": [
        "Independent run_refresh execution with replay=True, client=None, fixed paid-run clock and a socket constructor that raises: clean, holds-candidate, holds-paid and earlier-first-seen each produce four byte-identical files.",
        "All four virtual checkout states remain unchanged. Temporary writes and final serialization were captured in memory to comply with read-only access.",
        "Actual promote_candidate guards refuse holds-paid with a write-once snapshot error and earlier-first-seen with a restamping error.",
        "repo/scripts/fetch_aramgg_stats.py:history = candidate_dir is None controls both carry_first_seen and snapshot selection; frozen disk replay evidence is in proof/bundle/round/r2/fixed/checkouts.log."
      ]
    },
    "Q20": {
      "status": "ok",
      "answer": "The original and round 1 confirmed blockers are cleared without changing provider measurements or weakening the verifier. A newly reproduced Q7 gap prevents this round from passing.",
      "evidence": [
        "proof/bundle/round/original/reproductions.json and proof/bundle/round/r2/previous/reconciliation.json were checked against current consumer, snapshot, kill-switch and replay execution.",
        "Independent results clear incompatible candidate synergy, global-as-pair display, lost snapshot evidence, lost projections, loose measurement tolerance, malformed populations, off-switch oracle scores and checkout-dependent candidates.",
        "proof/bundle/round/r2/diff/round2.diff adds or strengthens regression assertions; it does not change aramgg_verify.py.",
        "Independent verifier execution passes all 25 checks; negative old snapshots fail.",
        "Compared candidate npm-test failure names with round 1: 15 versus 15, identical sets. These acknowledged failures remain visible and are not waived."
      ]
    }
  },
  "confirmedBlockers": [
    {
      "id": "A1",
      "refs": ["Q7"],
      "claim": "Matching invalid patch strings are treated as known compatible patches, allowing unsupported significance claims.",
      "evidence": "repo/src/lib/augments/broadcast-stats.ts:notComparable only tests patch truthiness and equality. Independent computeSynergy execution with equal ' ' or 'unstated' patches, WORLD populations, pair 3000/5000=60 and baseline 50 with 10000 games returns available=true and one qualifying row. Null patches fail closed. Full candidate-derived feed objects carrying these invalid patch strings pass check_augment_stats and check_champion_builds with zero errors. The frozen candidate itself does not trigger this defect.",
      "reproduce": "From the review root run: node -e 'const fs=require(\"node:fs\"),path=require(\"node:path\"),ts=require(\"/opt/homebrew/lib/node_modules/vercel/node_modules/typescript/lib/typescript.js\"),cache={};function load(f){f=path.resolve(f);if(cache[f])return cache[f];const m={exports:{}};cache[f]=m.exports;const req=s=>s.startsWith(\"node:\")?require(s):load((s.startsWith(\"@/\")?path.resolve(\"repo/src\",s.slice(2)):path.resolve(path.dirname(f),s))+\".ts\");new Function(\"require\",\"module\",\"exports\",ts.transpileModule(fs.readFileSync(f,\"utf8\"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText)(req,m,m.exports);return m.exports;}const {computeSynergy}=load(\"repo/src/lib/augments/broadcast-stats.ts\");for(const patch of [\"26.19\",\" \",\"unstated\",null]){const feed={semantics:{\"augments[].winRate\":{status:\"champion-specific\"}},champions:{yasuo:{augments:[{augmentId:\"A\",winRate:60,wins:3000,games:5000,winRatePopulation:\"aramgg-client-upload/WORLD\",winRatePatch:patch}]}}};const base={wr:50,wrOutcome:{population:\"aramgg-client-upload/WORLD\",patch,date:null,games:10000}};console.log(JSON.stringify({patch,result:computeSynergy(feed,\"A\",base)}));}'"
    }
  ],
  "rejectedConcerns": [
    {
      "refs": ["Q1", "Q2"],
      "concern": "The fix changes provider measurements or hides roster mapping errors.",
      "why": "Independent raw comparisons establish all 173 Riot identities, 21644 pairs and 211 global rows; both feeds equal the paid-run bytes."
    },
    {
      "refs": ["Q3", "Q4", "Q14", "Q15", "Q16"],
      "concern": "Measured rates still lose counts or outcome provenance.",
      "why": "Every candidate accessor and display value checked retains evidence; successful synergy/member API controls and both snapshots retain the required fields."
    },
    {
      "refs": ["Q8", "Q9"],
      "concern": "The frozen candidate still generates incompatible significance claims.",
      "why": "All 195 resolved augment requests return population-mismatch; fixed-26.19 controls reject older or omitted pair patches."
    },
    {
      "refs": ["Q10", "Q11", "Q12"],
      "concern": "Champion pages silently substitute global rates.",
      "why": "The five page executions match pair rows; missing, duplicate and inconsistent rows are unavailable; global-copy modes are explicitly scoped and captioned."
    },
    {
      "refs": ["Q18"],
      "concern": "Oracle scores and rankings remain visible with the kill switch off.",
      "why": "All five independently executed pages have zero ranked rows, scores and highlights when off, with populated on-controls."
    },
    {
      "refs": ["Q19"],
      "concern": "Existing snapshots or observation timestamps still change replay output.",
      "why": "Four independently executed checkout-history states produce the same four files; promotion rejects conflicting snapshots and first-seen timestamps."
    }
  ],
  "residualRisks": [
    {
      "refs": ["Q17", "Q20"],
      "risk": "The 15 acknowledged candidate test failures remain unchanged. Grades/history, source copy and legacy catalog/header migration remain unresolved; no production approval is implied."
    },
    {
      "refs": ["Q10"],
      "risk": "The display model preserves older or absent outcome patches, but the page still prints no adjacent outcome-patch label. This is explicitly outside the fix."
    },
    {
      "refs": ["Q7"],
      "risk": "notComparable accepts fractional or infinite positive baseline game counts in direct calls. The ingest validator rejects these values, so this is recorded as a defense-in-depth risk rather than an additional confirmed blocker."
    },
    {
      "refs": ["Q3", "Q20"],
      "risk": "The ingest arithmetic tolerance remains 0.51 percentage points; consumers and verifier enforce the stricter published-precision tolerance. This acknowledged difference was not changed."
    },
    {
      "refs": ["Q18", "Q19", "Q20"],
      "risk": "Full npm/build/browser gates were not independently rerun in the read-only checkout. Frozen logs were inspected; independent execution covered actual consumer/page code, all verifier checks and replay with temporary I/O captured in memory."
    }
  ],
  "evidenceChecked": [
    "proof/freeze.json: independently recomputed digest and checked all 407 file hashes; zero mismatches.",
    "proof/bundle/round/r2/identity/repo-snapshot.sha256: checked 779 repository entries; zero mismatches.",
    "proof/archive/version.json, version-end.json, global.json, index.json, run.json and all 173 details payloads.",
    "Both candidate feeds and both 2026-09-26 snapshots compared with raw rows and paid-run frozen files.",
    "Independent Node execution of measuredOutcome, buildChampionAugmentPairStats, championAugmentWinRates, buildAugmentStats, computeSynergy and handleSynergy.",
    "Independent champion-page execution with actual data/scoring modules and lightweight framework/auth/component adapters, using candidate feed reads in memory.",
    "Independent Python 3.11 execution of all 25 verifier checks and offline run_refresh across four checkout-history states; no network client and no filesystem writes.",
    "Independent negative snapshot checks: verifier snapshots/snapshot-completeness fail; validator reports three errors.",
    "repo/scripts/validate_stats_feeds.py patch-string probes: whitespace and unstated accepted with zero feed-check errors.",
    "Original and round 1 reproductions/reconciliation, round 2 diff, regression tests, site summaries and candidate failure-name comparison."
  ],
  "acceptanceConditions": [
    "Require both pair and baseline outcome patches to be valid known patch identifiers before significance testing. Equal empty, whitespace, unstated or malformed values must fail closed.",
    "Add regression tests for invalid matching patches through computeSynergy and the member API, with valid same-patch and cross-patch controls; unavailable results must not produce panel significance claims.",
    "Preserve feed byte identity, all outcome evidence, strict measurement arithmetic, population guards, kill-switch behavior and deterministic replay/promotion behavior.",
    "Rerun the deterministic verifier and focused regressions, retain the acknowledged candidate-suite failures visibly, and freeze a new bundle for independent reconciliation."
  ]
}
```