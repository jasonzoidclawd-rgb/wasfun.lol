VERDICT: FAIL

Confirmed blockers:

- **A1 — Evidence is still dropped by projections** (Q3, Q4, Q16). Qualifying synergy results and member API rows retain WR and games but discard wins, outcome population, patch and date. The pair accessor also drops `winRateGeneratedAt` and `winRateMinimumGames`.
- **A2 — Count-inconsistent rates can reach the page** (Q3, Q11). The `0.06` percentage-point tolerance accepts `60.059` with `3000/5000` counts. The display model accepts it as champion-specific; the page prints **60.1%**, although the counts yield **60.0%**.
- **A3 — Partially unknown populations pass compatibility** (Q6). Equal `unstated/WORLD` or `aramgg-client-upload/unstated` strings permit significance testing. These are population representations the normalizer actually produces for incomplete provenance.
- **A4 — Replay depends on existing checkout snapshots** (Q19). Replay produces four matching files from the supplied production checkout, but only the two feeds when same-provider snapshots already exist.
- **A5 — The member page retains oracle scores with statistics off** (Q18). An independent member render with `WASFUN_AUGMENT_STATS=off` hides pair WRs but still prints augment scores, including **106**. The new kill-switch page test checks WR cells only.

Rejected concerns:

- No roster mismatch, changed provider measurement, or corruption of the current candidate snapshots was found.
- The frozen candidate produces no synergy claims: all 195 resolved augments return `population-mismatch`, including through 390 member/nonmember API executions.
- The five requested champion pages print their own measured pair WRs or unavailable: 64 measured cells and 36 unavailable cells across 100 rendered rows.
- The verifier was strengthened with snapshot completeness checks; its existing required checks were retained.

Residual risks:

- The 15 deferred candidate-suite failures remain failures; they are not waived.
- Older or unstated outcome patches remain unlabeled beside displayed pair WRs.
- Legacy catalog-based oracle scoring, source copy, global appearance-rate terminology, and the other expressly deferred product decisions remain outside this round’s approval.
- Full build and browser crawls were not rerun in this immutable workspace. Archived logs were inspected; consumer execution and server rendering were independently repeated in memory.

Evidence checked:

- All **306 frozen files** match their hashes and the supplied freeze digest; all **779 repository files** match the repository manifest.
- Independently reconciled **173 champions, 211 global rows, 21,644 pair rows and 20,082 measured pair outcomes** against raw payloads.
- Both feeds match the paid run byte for byte. Both current snapshots preserve the requested fields, including their absence, row by row.
- Executed all **25 verifier checks**, including its feed validator, with temporary filesystem operations redirected to memory: current candidate **PASS**; original snapshots fail completeness and validation.
- Executed **17 read-only snapshot tests** successfully.
- Executed the actual TypeScript accessor, display model, synergy computation/API and server-rendered champion rows. Actual candidate `loadScorePack()` returns `null`.
- Executed actual replay logic without a client and with network calls rejected, redirecting writes to memory. Rechecked the freeze afterward: unchanged.

Exact acceptance conditions:

1. Retain outcome evidence through every projection that retains its WR.
2. Reject count-inconsistent rates using the measurement’s supported rounding precision.
3. Treat partially unstated populations as unknown and fail closed.
4. Make candidate replay produce all four deterministic files independently of existing checkout snapshots and observation clocks.
5. Remove augment oracle scores and breakdown numbers from member surfaces when statistics are off; test an authenticated member render.
6. Preserve provider bytes, retain all verifier checks, and rerun the affected tests and original blocker reproductions. Deferred production gates must remain explicitly unresolved.

```json
{
  "reviewer": "astraHigh",
  "bundleDigest": "152323ed82a3a42f4e0bb700c5ea4d187c0fffb086d0ca0c719b684bd65a0c04",
  "verdict": "FAIL",
  "answers": {
    "Q1": {
      "status": "ok",
      "answer": "All 173 production champions map uniquely by Riot id. No candidate mapping uses positional, name or fuzzy fallback.",
      "evidence": [
        "repo/public/data/champions.json: independently counted 173 unique ids and 173 unique slugs; id set equals proof/archive/index.json data[].id.",
        "proof/candidate/champion-build-feed.json: every champions[slug].sourceSlug equals the production Riot id and every identity is riot-id.",
        "proof/archive/version.json, version-end.json, global.json and index.json identify release 16.19.2; all 173 detail tuples identify game patch 16.19.",
        "repo/scripts/fetch_aramgg_stats.py: roster_gate checks missing and duplicate ids before replay normalization."
      ]
    },
    "Q2": {
      "status": "ok",
      "answer": "Both feeds are byte-identical to the paid run. All global and pair measurements match their raw rows after documented percentage conversion; only the two snapshot files differ among the four candidate artifacts.",
      "evidence": [
        "augment-stats-feed.json SHA256: 80804590b1eec68b9f52b0bd64a0ce198953086cf5bbdc1b7cb591b3ffa3bc81; identical under proof/candidate and proof/bundle/frozen.",
        "champion-build-feed.json SHA256: e3c152d3528324f7d44462ae140ec75a4c0f4cda78e6761a29087143539e7a16; identical under both directories.",
        "Independent Decimal audit of proof/archive/global.json and details/*.json: 211 global rows, 21644 pair rows, 20082 measured outcomes; maximum counts-versus-WR error 0.005 percentage points.",
        "Raw outcome patch recount: 15382 on 26.19, 4142 on 26.18, 486 on 26.17, 72 unstated."
      ]
    },
    "Q3": {
      "status": "blocker",
      "answer": "The candidate accessor and display model retain counts, but qualifying synergy output drops wins. The shared measurement guard also accepts some WRs not reproduced at the provider's precision.",
      "evidence": [
        "Independent TypeScript audit: all 20082 measured candidate accessor outcomes retained their source wins and games.",
        "repo/src/lib/augments/broadcast-stats.ts:232 returns only slug, wr, lift and games.",
        "Executed compatible fixture returned {available:true,rows:[{slug:yasuo,wr:60,lift:10,games:5000}]}; the member API also omitted wins.",
        "repo/src/lib/champions/augment-pair-stats.ts:23 and :108 accept 60.059 with wins=3000 and games=5000."
      ]
    },
    "Q4": {
      "status": "blocker",
      "answer": "The accessor and champion display model correctly retain the candidate's population, patch and date without inventing missing values. Qualifying synergy results and API rows discard those fields.",
      "evidence": [
        "Independent comparison of all 21644 accessor rows matched winRatePopulation, winRatePatch and winRateDate to source values or null for absence.",
        "repo/src/lib/champions/augment-pair-stats.ts:134 keeps appearancePopulation separately; :187 carries outcome population, patch and date into DisplayWinRate.",
        "repo/src/lib/augments/broadcast-stats.ts:159 and :232 omit outcome provenance from SynergyRow.",
        "repo/src/lib/api/synergy.ts: member rows spread the already-stripped SynergyRow; executed qualifying response contained no population, patch or date."
      ]
    },
    "Q5": {
      "status": "ok",
      "answer": "For this candidate, synergy's global baseline preserves its stated population, patch and date and represents the absent game count as null.",
      "evidence": [
        "proof/archive/global.json: all 211 published stats rows state tencent/CN, gamePatch 16.19 and date 2026-09-26; wins and games are null.",
        "repo/src/lib/augments/broadcast-stats.ts:119 constructs wrOutcome.",
        "Independent TypeScript comparison of all 195 resolved baseline entries matched population=tencent/CN, patch=26.19, date=2026-09-26 and games=null."
      ]
    },
    "Q6": {
      "status": "blocker",
      "answer": "Absent populations fail closed and unequal strings are rejected, but identical partially unstated population strings are incorrectly treated as known and comparable.",
      "evidence": [
        "repo/scripts/aramgg_normalize.py:150 constructs source/unstated or unstated/region when one population component is absent.",
        "repo/src/lib/augments/broadcast-stats.ts:188 checks truthiness, then :189 checks string equality.",
        "Executed fixtures with both populations set to unstated/WORLD or aramgg-client-upload/unstated returned available=true and a qualifying Yasuo row."
      ]
    },
    "Q7": {
      "status": "ok",
      "answer": "For the feed's supported patch representation, significance requires equal nonempty outcome and baseline patches plus a positive baseline denominator.",
      "evidence": [
        "repo/src/lib/augments/broadcast-stats.ts:190-192 rejects absent patches, unequal patches and absent/nonpositive baseline games before adding a tested row.",
        "Independent fixtures returned patch-mismatch for 26.18 and 26.17 against 26.19, and missing-outcome-provenance for an absent outcome patch.",
        "proof/candidate/augment-stats-feed.json: no baseline row supplies games."
      ]
    },
    "Q8": {
      "status": "ok",
      "answer": "No synergy significance claim is produced over the frozen candidate through the computation, API or unavailable panel branch.",
      "evidence": [
        "Executed computeSynergy for all 195 resolved augment ids: 195 population-mismatch results, zero available results.",
        "Executed handleSynergy for all 195 ids with member=true and member=false: all 390 responses were {available:false,reason:population-mismatch}.",
        "Independent SynergyPanel render displayed synNotComparable and did not render synNone or qualifying rows.",
        "Actual candidate loadScorePack() returned null."
      ]
    },
    "Q9": {
      "status": "ok",
      "answer": "The older and unstated candidate outcome patches cannot be tested against the 26.19 baseline.",
      "evidence": [
        "Independent raw-row recount found 4142 measured 26.18 rows, 486 measured 26.17 rows and 72 measured rows without an outcome patch.",
        "repo/src/lib/augments/broadcast-stats.ts:190-192 enforces patch compatibility before testing.",
        "Same-population negative fixtures independently exercised old and absent patch rejection; the actual candidate is additionally rejected for population mismatch."
      ]
    },
    "Q10": {
      "status": "ok",
      "answer": "The requested pages print their own measured pair values or unavailable. General display-model checks found no global substitution.",
      "evidence": [
        "repo/src/app/[locale]/champions/[slug]/page.tsx:371-374 uses loadChampionAugmentWinRates; :842 renders its value.",
        "Independent member renders: yasuo 16 champion/4 unavailable; jinx 16/4; lux 13/7; leona 13/7; yuumi 6/14. Every printed measured value matched its raw candidate pair rounded to one decimal.",
        "Independent model audit across 173 champions x 195 resolved augments: 18942 champion outcomes, 14793 unavailable outcomes, zero global outcomes."
      ]
    },
    "Q11": {
      "status": "blocker",
      "answer": "Missing, unpublished and duplicate rows correctly become unavailable, but the overly broad count tolerance admits inconsistent measured values.",
      "evidence": [
        "Executed negative fixtures for absent rows, absent wins/games, unpublished WR, duplicate augment ids and a large counts mismatch all returned unavailable.",
        "repo/src/lib/champions/augment-pair-stats.ts:23 sets RATE_TOLERANCE_PCT=0.06.",
        "Executed championAugmentWinRates with winRate=60.059, wins=3000 and games=5000 returned scope=champion and value=60.059.",
        "repo/src/app/[locale]/champions/[slug]/page.tsx:843 formats that accepted value as 60.1%, while the counts yield 60.0%."
      ]
    },
    "Q12": {
      "status": "ok",
      "answer": "Global-copy, mixed, unknown and unstated semantics select explicitly global values; provider identity does not decide scope.",
      "evidence": [
        "repo/src/lib/champions/augment-pair-stats.ts:176-177 branches exclusively on augments[].winRate.status.",
        "Independent fixtures for global-copy, mixed, unknown and missing status returned {scope:global,value:52}.",
        "repo/src/app/[locale]/champions/[slug]/page.tsx:375 computes showsGlobalWr and the member list renders tbc(acrossAll) when it is true.",
        "proof/bundle/round/site/branch/member-render-rows.json records the global-copy page caption; candidate independent renders contained no acrossAll caption."
      ]
    },
    "Q13": {
      "status": "ok",
      "answer": "Pair appearance remains appearanceRate and is not converted into PR or Pick Rate in the changed paths.",
      "evidence": [
        "Independent audit of all 21644 candidate pair rows: appearanceRate matches raw pick_rate percentage conversion; no pair row contains pickRate.",
        "repo/src/lib/champions/augment-pair-stats.ts:139 retains appearanceRate under its own name.",
        "The champion WR display model and synergy comparison do not consume appearanceRate.",
        "The separately deferred global PR terminology is not evidence of pair appearance being renamed."
      ]
    },
    "Q14": {
      "status": "ok",
      "answer": "The current champion snapshot exactly retains all 20082 measured outcomes' wins and games. The original stripped snapshots fail both validation and verification.",
      "evidence": [
        "proof/candidate/stats-snapshots/2026-09-26/champion-build-feed.json.gz: independent row-by-row comparison found 20082 wins fields and 20082 games fields, all equal to the feed.",
        "Executed current verifier: snapshot-completeness PASS and feed-validator PASS.",
        "Executed verifier against proof/bundle/frozen: snapshot-completeness FAIL with 20082 rows whose counts cannot back their rates; feed-validator FAIL.",
        "repo/scripts/stats_snapshots.py:108 validates retained outcome evidence independently of slim()."
      ]
    },
    "Q15": {
      "status": "ok",
      "answer": "Both current snapshots preserve every requested provenance field exactly, including field absence.",
      "evidence": [
        "Independent comparison checked field presence and value equality for every source/snapshot row.",
        "Champion snapshot: population=21644, winRatePopulation=20082, winRatePatch=20010, winRateDate=20010, winRateGeneratedAt=20010, winRateMinimumGames=20082.",
        "Global snapshot: population=211; the other requested row-level outcome fields remain absent exactly as in the feed.",
        "repo/scripts/stats_snapshots.py:45-50 defines and copies OUTCOME_EVIDENCE only when present."
      ]
    },
    "Q16": {
      "status": "blocker",
      "answer": "Other retained-WR projections still discard evidence: the synergy result/API and the accessor's generated-at and minimum-games fields.",
      "evidence": [
        "repo/src/lib/augments/broadcast-stats.ts:232 strips wins and outcome provenance when constructing a qualifying result.",
        "repo/src/lib/api/synergy.ts preserves that stripped shape in member JSON.",
        "Executed Annie/sourceSlug 1002 accessor: WR=44.85, wins=292, games=651 retained, but source winRateGeneratedAt=2026-09-21T09:08:31.933Z and winRateMinimumGames=255 were absent from output.",
        "repo/src/lib/champions/augment-pair-stats.ts: PairRow, PairOutcome and ChampionAugmentPairStat omit those two metadata fields."
      ]
    },
    "Q17": {
      "status": "risk",
      "answer": "The candidate feeds, snapshots, changed pair-WR lookup and synergy baselines are isolated from legacy measurements. Legacy catalog-based oracle scoring remains on the member page and is recorded as a deferred grading dependency.",
      "evidence": [
        "Independently decoded all four candidate files: no arammayhem text and no champion history.",
        "Actual candidate loadAugmentStats(): 195 entries and zero known day deltas; broadcast-stats.ts:108 requires the previous snapshot's provider to match.",
        "Actual candidate loadScorePack() returned null.",
        "Independent member render found ARAM_TapDancer legacy catalog WR=52.54 contributing to oracleScore=96.276, while candidate global WR=52.39 and displayed pair WR=55.11.",
        "repo/src/lib/scoring/oracle-score.ts:143-158 uses augment.win_rate from the unchanged catalog; grading/catalog migration is not approved by this review."
      ]
    },
    "Q18": {
      "status": "blocker",
      "answer": "Executed member gating and pair-statistic kill paths work, but the universal statistics-off requirement fails on the touched member ranking surface because oracle scores and numeric breakdowns still render.",
      "evidence": [
        "Independent nonmember champion render contained zero AugmentRow elements.",
        "Actual off loaders returned stats=null, pairs=null, display=unavailable and synergy=kill-switch; the off API returned HTTP 503.",
        "Independent member Yasuo render with WASFUN_AUGMENT_STATS=off contained 20 ranked rows and displayed oracle scores; the first row printed 106.",
        "repo/src/app/[locale]/champions/[slug]/page.tsx:210 computes scoredAugments independently of the switch; :846-848 unconditionally renders Math.round(score).",
        "repo/src/lib/__tests__/champion-page-ranked-wr.test.ts: off test checks WR scope and caption only; archived public crawls do not exercise an authenticated member ranking."
      ]
    },
    "Q19": {
      "status": "blocker",
      "answer": "Replay matches all four frozen files from the supplied checkout, but it is not independent of existing checkout state.",
      "evidence": [
        "Executed actual run_refresh with client=None, fixed paid-run time, network rejected and writes redirected to memory: supplied repo/data/internal produced four byte-identical candidate artifacts.",
        "The same execution with existing proof/candidate files as data_dir produced only augment-stats-feed.json and champion-build-feed.json.",
        "The same execution with proof/bundle/frozen as existing state also produced only the two feeds.",
        "repo/scripts/fetch_aramgg_stats.py:479-481 omits snapshots from outputs when a readable same-provider snapshot already exists; :489 writes only outputs.",
        "repo/scripts/fetch_aramgg_stats.py:458-459 also carries observationFirstSeenAt from existing same-observation feeds."
      ]
    },
    "Q20": {
      "status": "ok",
      "answer": "The four supplied original reproductions are cleared over this frozen candidate without changing provider data or weakening the verifier. The additional failures found here prevent acceptance of the broader round requirements.",
      "evidence": [
        "proof/bundle/round/original/reproductions.json identifies the original cross-population/cross-patch synergy, champion-page global substitution and stripped snapshot cases.",
        "Independent execution now rejects all 195 candidate synergy comparisons and renders the requested champion pages with their own pair values.",
        "Independent snapshot comparison retains all 20082 measured outcomes' counts and source provenance.",
        "proof/bundle/round/diff/fix.diff adds snapshot-completeness to REQUIRED_CHECKS and retains the existing checks; test changes supply counts/provenance to previously comparable fixtures.",
        "The candidate's 15 npm-test failures remain visible in proof/bundle/round/site/candidate/npm-test.log and are not waived."
      ]
    }
  },
  "confirmedBlockers": [
    {
      "id": "A1",
      "refs": ["Q3", "Q4", "Q16"],
      "claim": "Retained-WR projections still discard outcome evidence.",
      "evidence": "broadcast-stats.ts:232 returns only slug/wr/lift/games; the executed qualifying member API omitted wins, population, patch and date. The actual candidate pair accessor also omits generated-at and minimum-games metadata.",
      "reproduce": "node -e 'const j=require(\"/Users/jason/Desktop/mayhem-oracle/node_modules/jiti\").createJiti(process.cwd()+\"/review.cjs\",{alias:{\"@\":process.cwd()+\"/repo/src\"},fsCache:false}); const {computeSynergy}=j(\"./repo/src/lib/augments/broadcast-stats.ts\"); const r={augmentId:\"A\",winRate:60,wins:3000,games:5000,winRatePopulation:\"aramgg-client-upload/WORLD\",winRatePatch:\"26.19\",winRateDate:\"2026-09-30\"}; console.log(computeSynergy({semantics:{\"augments[].winRate\":{status:\"champion-specific\"}},champions:{yasuo:{augments:[r]}}},\"A\",{wr:50,wrOutcome:{population:r.winRatePopulation,patch:r.winRatePatch,date:r.winRateDate,games:400000}}));'"
    },
    {
      "id": "A2",
      "refs": ["Q3", "Q11"],
      "claim": "The measurement guard accepts a WR inconsistent with its counts at the provider's precision, allowing an incorrect displayed percentage.",
      "evidence": "RATE_TOLERANCE_PCT=0.06 accepts 60.059 for 3000/5000. championAugmentWinRates returns scope=champion; the page's toFixed(1) prints 60.1% instead of the counts' 60.0%.",
      "reproduce": "node -e 'const j=require(\"/Users/jason/Desktop/mayhem-oracle/node_modules/jiti\").createJiti(process.cwd()+\"/review.cjs\",{alias:{\"@\":process.cwd()+\"/repo/src\"},fsCache:false}); const {championAugmentWinRates}=j(\"./repo/src/lib/champions/augment-pair-stats.ts\"); const f={patch:\"26.19\",dataDate:\"2026-09-26\",semantics:{\"augments[].winRate\":{status:\"champion-specific\"}},champions:{yasuo:{augments:[{sourceSlug:\"A\",augmentId:\"A\",winRate:60.059,wins:3000,games:5000}]}}}; const x=championAugmentWinRates(f,\"yasuo\")(\"A\",50); console.log(x, x.value.toFixed(1), (100*3000/5000).toFixed(1));'"
    },
    {
      "id": "A3",
      "refs": ["Q6"],
      "claim": "Matching partially unstated populations are accepted as known comparable populations.",
      "evidence": "aramgg_normalize._population emits unstated components. notComparable checks only truthiness and equality. Both unstated/WORLD and aramgg-client-upload/unstated fixtures produced qualifying significance rows.",
      "reproduce": "node -e 'const j=require(\"/Users/jason/Desktop/mayhem-oracle/node_modules/jiti\").createJiti(process.cwd()+\"/review.cjs\",{alias:{\"@\":process.cwd()+\"/repo/src\"},fsCache:false}); const {computeSynergy}=j(\"./repo/src/lib/augments/broadcast-stats.ts\"); for(const population of [\"unstated/WORLD\",\"aramgg-client-upload/unstated\"]){const r={augmentId:\"A\",winRate:60,wins:3000,games:5000,winRatePopulation:population,winRatePatch:\"26.19\"};console.log(population,computeSynergy({semantics:{\"augments[].winRate\":{status:\"champion-specific\"}},champions:{yasuo:{augments:[r]}}},\"A\",{wr:50,wrOutcome:{population,patch:\"26.19\",date:null,games:400000}}));}'"
    },
    {
      "id": "A4",
      "refs": ["Q19"],
      "claim": "Replay omits candidate snapshots when matching-provider snapshots exist in the checkout.",
      "evidence": "Actual run_refresh executions with writes redirected to memory produced four matching files from repo/data/internal but only two feed files from either current or original candidate state. The snapshot-selection branch does not distinguish candidate construction from write-once production history.",
      "reproduce": "PYTHONDONTWRITEBYTECODE=1 /private/tmp/claude-501/-Users-jason/86561ef0-14b5-4770-889d-0c3cddc3e3e0/scratchpad/venv311/bin/python -c 'import sys; from pathlib import Path; sys.path.insert(0,\"repo/scripts\"); import stats_snapshots as s; paths=list(Path(\"proof/candidate/stats-snapshots/2026-09-26\").glob(\"*.json.gz\")); print([(p.name, \"included by replay predicate\", not(p.exists() and s.readable(p)) or (s.read_snapshot(p).get(\"provenance\") or {}).get(\"provider\")!=\"aramgg\") for p in paths])'"
    },
    {
      "id": "A5",
      "refs": ["Q18"],
      "claim": "The touched member ranking surface still renders augment oracle scores and numeric breakdowns with WASFUN_AUGMENT_STATS=off.",
      "evidence": "Independent actual member-page execution produced 20 Yasuo rows with unavailable WRs but visible scores; ARAM_MasterofDuality printed 106. page.tsx:846-848 renders the score unconditionally. This is separate from the deferred null score-pack surfaces.",
      "reproduce": "node -e 'process.env.WASFUN_AUGMENT_STATS=\"off\";const fs=require(\"fs\"),dep=\"/Users/jason/Desktop/mayhem-oracle/node_modules\",ts=require(dep+\"/typescript\"),React=require(dep+\"/react\"),r=require(\"module\").createRequire(dep+\"/react/package.json\");const p=fs.readFileSync(\"repo/src/app/[locale]/champions/[slug]/page.tsx\",\"utf8\");const src=\"const Tooltip=(p:any)=>p.children,Image=()=>null,ScorePill=()=>null,localizedName=()=>\\\"A\\\",localizedDescription=()=>\\\"\\\",RARITY_DOT:any={},SCORE_COLOR=()=>\\\"\\\";\"+p.slice(p.indexOf(\"function AugmentRow(\"),p.indexOf(\"\\nfunction ScorePill\"))+\";module.exports=AugmentRow;\";const m={exports:{}};new Function(\"require\",\"module\",\"exports\",ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText)(r,m,m.exports);console.log(require(dep+\"/react-dom/server\").renderToStaticMarkup(React.createElement(m.exports,{rank:1,aug:{rarity:\"gold\"},score:106,breakdown:{},pillLabels:{},locale:\"en\",winRate:{scope:\"unavailable\"}})).replace(/<[^>]+>/g,\" \"));'"
    }
  ],
  "rejectedConcerns": [
    {
      "refs": ["Q1", "Q2"],
      "concern": "Roster identity or provider values changed during the fix.",
      "why": "Independent per-row reconciliation found 173 unique Riot-id mappings, unchanged feed hashes and matching raw measurements."
    },
    {
      "refs": ["Q8", "Q9"],
      "concern": "The frozen candidate still emits the original incompatible synergy claims.",
      "why": "All 195 candidate computations and all 390 member/nonmember API executions returned population-mismatch; separate fixtures confirmed old and absent patch rejection."
    },
    {
      "refs": ["Q10", "Q12", "Q13"],
      "concern": "The champion page still substitutes global WRs or relabels pair appearance as PR.",
      "why": "Independent member renders and the full display-model audit matched each measured pair value or unavailable. Global mode is semantics-driven and captioned; pair appearance remains appearanceRate."
    },
    {
      "refs": ["Q14", "Q15", "Q20"],
      "concern": "Snapshot completeness passes because the verifier was weakened.",
      "why": "The new check is additional, the current snapshots match source fields exactly, and the original stripped snapshots independently fail completeness and feed validation."
    }
  ],
  "residualRisks": [
    {
      "refs": ["Q10"],
      "risk": "The page still prints no outcome patch beside WRs measured on older or unstated patches; expressly deferred."
    },
    {
      "refs": ["Q17", "Q20"],
      "risk": "Legacy catalog-based oracle scoring, absent provider history, source copy and catalog migration remain unresolved. Actual candidate loadScorePack() is null; the archived candidate npm suite still has 15 failures."
    },
    {
      "refs": ["Q13"],
      "risk": "The global appearance-rate PR label remains an expressly deferred issue; the pair appearance path checked here does not use that label."
    },
    {
      "refs": ["Q18", "Q20"],
      "risk": "Full build and browser crawls were not rerun from the immutable snapshot. Their archived logs were inspected; independent verification used in-memory execution and server renders with entitlement and presentation dependencies mocked."
    }
  ],
  "evidenceChecked": [
    "proof/freeze.json: independently recomputed supplied digest and checked all 306 listed file hashes; repeated after verification with no changes.",
    "proof/bundle/round/identity/repo-snapshot.sha256: independently verified all 779 repository file hashes.",
    "proof/archive: raw version descriptors, global/index payloads, all 173 detail payloads and run record.",
    "proof/candidate and proof/bundle/frozen: byte comparisons and independent per-row measurement, count and provenance reconciliation.",
    "repo/src/lib/champions/augment-pair-stats.ts: executed all candidate rows, all 33735 champion/augment display lookups and malformed/duplicate/semantics fixtures.",
    "repo/src/lib/augments/broadcast-stats.ts and repo/src/lib/api/synergy.ts: executed candidate comparisons, 390 API cases, compatible outcomes, unknown populations and patch/count negative cases.",
    "repo/src/app/[locale]/champions/[slug]/page.tsx and SynergyPanel.tsx: independent in-memory server rendering with candidate feed reads; member/nonmember and kill-switch cases.",
    "repo/scripts/aramgg_verify.py: all 25 checks executed with scratch writes redirected to memory, including the unmodified feed-validator check.",
    "repo/scripts/fetch_aramgg_stats.py: actual offline run_refresh executed against three existing-data states with network rejected and writes redirected to memory.",
    "repo/scripts/test_stats_snapshots.py: 17 read-only tests passed, including frozen candidate and original-snapshot negative tests; disk-writing take_snapshot test was not run.",
    "proof/bundle/round/diff/fix.diff, original/reproductions.json, red/green evidence and site/candidate logs: reviewed for original blocker coverage, strengthened checks and unwaived failures.",
    "Actual loadScorePack() over candidate returned null; actual off loaders suppressed pair statistics and synergy."
  ],
  "acceptanceConditions": [
    "Retain wins, games and outcome provenance through qualifying synergy results and member API payloads; retain supplied generated-at and minimum-games metadata through retained-WR projections.",
    "Reject count-inconsistent rates using supported measurement precision; the 60.059 versus 3000/5000 fixture must become unavailable and must not enter significance testing.",
    "Reject population identities with unstated source or region components before significance testing.",
    "Make offline candidate replay output all four byte-identical artifacts independently of pre-existing same-provider snapshots and observationFirstSeenAt state.",
    "With WASFUN_AUGMENT_STATS=off, authenticated member renders must contain no augment oracle scores or numeric score breakdowns; extend the rendered test beyond WR cells.",
    "Keep both provider feed hashes unchanged, retain every deterministic verifier check, and rerun affected tests plus original reproductions without weakening assertions.",
    "Keep the 15 deferred candidate-suite failures and all expressly excluded production decisions unresolved and visible; this review grants no production approval."
  ]
}
```