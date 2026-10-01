VERDICT: FAIL

Confirmed blockers:

- **A1 — Outcome provenance is lost in production consumers (Q14, Q18).** Executing the repository’s `computeSynergy` against the candidate produces **355 qualifying results**, all comparing WORLD client-upload outcomes with Tencent/CN global rates; **20 use patch 26.18 outcomes**. The API and UI present these as significant synergy without population or outcome-date qualifications. Example: Zilean/Mountain Soul, 236/416 wins, 56.73% on 26.18, compared with 47.92% Tencent/CN globally. Its calculated z-score, 3.5969, exceeds the code’s threshold, 3.3438. The pair accessor also discards `winRatePopulation`, `winRatePatch`, and `winRateDate`.
- **A2 — Snapshots violate the denominator-bearing outcome requirement (Q5, Q14).** The candidate champion snapshot retains **20,082 measured WRs but zero corresponding wins/games fields or outcome provenance fields**. It still declares `champion-specific` semantics and `sampleSize: "per-row games"`. `scripts/stats_snapshots.py:slim` causes this loss. Snapshot equality with that function does not establish statistical completeness.

Rejected concerns:

- Coverage is genuinely **173/173 correctly mapped champions**, established by joining production Riot IDs to provider IDs, raw tuple IDs, and candidate slugs.
- No duplicate champion IDs, duplicate provider pairs, duplicate resolved pairs, positional mapping, or fallback mapping occurred.
- All **21,644 candidate pairs** match raw rows. The main feed’s **20,082 measured outcomes** reproduce from wins/games within **0.005 percentage points**; 1,562 unpublished outcomes remain null.
- Pair appearance values render as **Seen**, including all five locale strings.
- All 16 unresolved live identities have explicit reviews; none was silently assigned another catalog identity.
- No legacy statistics entered the candidate. The previous provider’s snapshot produces **zero 24H deltas** through the actual comparison function.

Residual risks:

- Sixteen reviewed unresolved identities affect 1,193 pairs.
- Detail tuples contain game patch `16.19`, but no individual `dataVersion`. Identical release descriptors bracket the loop; stronger per-response release attestation remains NEEDS_REVIEW.
- Promotion uses sequential file replacement with journal recovery, not simultaneous visibility to readers. Interrupted work must be recovered before committing or building.
- Empty candidate histories make `estimateVolume` return null, disabling score-pack-dependent surfaces.
- Global appearance values still receive PR labels despite an unconfirmed denominator; this is separate from the correctly labeled pair Seen path.

Evidence checked:

- All **197 frozen files** match their hashes; hashing the sorted file map reproduces the supplied digest. Rechecked after review.
- Independently parsed every raw champion tuple, including duplicate-key detection, and compared every candidate pair’s rates, counts, identity, rank, tier, and outcome provenance.
- Regenerated both feeds entirely in memory: full object equality with the candidates.
- Reran 23 read-only deterministic checks: all PASS. Separately ran the validator functions: **0 errors, 2 warnings**. Manifest and examples match.
- Executed the repository’s TypeScript consumer functions in memory. Inspected entitlement gates, localized labels, snapshots, and promotion recovery.
- No files modified. Full application builds, browser rendering, and transaction fault-injection tests were not run; their results are not claimed.

Exact acceptance conditions:

- Suppress significance/synergy claims for incomparable populations or outcome periods unless comparability is established. Preserve each outcome’s population, patch, date, and counts through consumer projections.
- Preserve wins, games, and outcome provenance in every snapshot row retaining measured WR; validate that invariant independently of `slim`.
- Retain the verified mapping, null-outcome, identity-review, Seen-label, provider-isolation, and disclosure protections.
- Produce a new frozen bundle after corrections. All required verdicts must PASS with zero confirmed blockers, followed by complete post-promotion readback and required pre-publish gates.

```json
{
  "reviewer": "astraHigh",
  "bundleDigest": "885b3dc2d3bf32d7e99564e0c80119fad199ebccf5e2f3a2d697f9fe9216b468",
  "verdict": "FAIL",
  "answers": {
    "Q1": {
      "status": "ok",
      "answer": "Yes: 173/173 production champions have correctly identified provider payloads and candidate entries.",
      "evidence": [
        "repo/public/data/champions.json: champions[].id and slug independently joined to proof/archive/index.json:data[].id, proof/archive/details/<id>.json:payload[0][0], and proof/candidate/champion-build-feed.json:champions.<slug>.sourceSlug.",
        "Independent audit output: roster/index/candidate/detail 173 173 173 173; errors 0."
      ]
    },
    "Q2": {
      "status": "ok",
      "answer": "No fallback was used. Every candidate champion maps by exact Riot ID. The resolver contains name/slug fallback branches, but none was taken in this run.",
      "evidence": [
        "proof/candidate/champion-build-feed.json: all 173 champions have identity=riot-id and sourceSlug equal to the production roster ID for that slug.",
        "repo/scripts/aramgg_feeds.py:champion_resolver checks numeric ID first; independent roster join found zero mismatches."
      ]
    },
    "Q3": {
      "status": "ok",
      "answer": "No duplicate champion IDs were found in the roster, provider index, candidate mappings, or raw tuple identities.",
      "evidence": [
        "Independent per-ID audit of repo/public/data/champions.json, proof/archive/index.json and all 173 detail files: zero duplicates or identity mismatches.",
        "Duplicate-aware JSON parsing, including nested stats_json strings: duplicate keys []."
      ]
    },
    "Q4": {
      "status": "ok",
      "answer": "No duplicate provider champion+augment pairs or duplicate resolved augment IDs within a champion were found.",
      "evidence": [
        "proof/archive/details/*.json: 21644 unique champion-ID/augment-ID pairs.",
        "proof/candidate/champion-build-feed.json: 21644 matching rows; independent checks found no repeated sourceSlug or non-null augmentId within any champion."
      ]
    },
    "Q5": {
      "status": "blocker",
      "answer": "The main feed satisfies the requirement, but the frozen champion snapshot does not: all 20082 measured snapshot WRs lack wins and games.",
      "evidence": [
        "proof/candidate/champion-build-feed.json: 20082 measured rows each carry integer wins and positive integer games.",
        "proof/candidate/stats-snapshots/2026-09-26/champion-build-feed.json.gz: measured=20082; missing wins/games=20082.",
        "repo/scripts/stats_snapshots.py:slim retains pair winRate but omits wins and games while retaining sampleSize=per-row games."
      ]
    },
    "Q6": {
      "status": "ok",
      "answer": "Yes for every measured main-feed row: wins/games reproduces WR within the source rounding precision.",
      "evidence": [
        "Independent Decimal recomputation over all 20082 measured pairs: maximum absolute error 0.005 percentage points; zero failures.",
        "proof/archive/details/136.json and candidate champions.aurelionsol: sourceSlug 1002 has wins=372, games=747, winRate=49.8."
      ]
    },
    "Q7": {
      "status": "ok",
      "answer": "No zero-game measured rows exist in this run. Unpublished triplets remain null rather than becoming zero or inferred outcomes.",
      "evidence": [
        "Independent raw audit: zero raw num_games=0 rows; 1562 all-null outcome triplets; candidate zero-game measured rows=0.",
        "repo/scripts/aramgg_adapter_contract.py:drop_zero_game_rows excludes games=0; repo/src/lib/champions/augment-pair-stats.ts:measuredOutcome rejects games<=0."
      ]
    },
    "Q8": {
      "status": "ok",
      "answer": "Champion-specific correctly describes the measured pair outcomes. It does not establish a common population or a common outcome patch.",
      "evidence": [
        "proof/candidate/champion-build-feed.json: 20082 measured pair triplets independently match their champion's raw payload; 1562 outcomes are unpublished.",
        "Independent recount: only 7 of 20082 measured pair WRs equal their global WR; all measured outcomes have their own counts."
      ]
    },
    "Q9": {
      "status": "ok",
      "answer": "Yes. Pair WRs and appearance values differ from global values, but their different populations prevent treating the differences alone as synergy.",
      "evidence": [
        "Independent comparison: 20075/20082 measured pair WRs differ from global WR; 21644/21644 pair appearance values differ from global pickRate.",
        "Source augment 1002: Aurelion Sol WR=49.8, Seen=0.85; Twisted Fate WR=55.41, Seen=1.04; global WR=49.74, pickRate=14.27."
      ]
    },
    "Q10": {
      "status": "risk",
      "answer": "There are 16 unresolved live identities, all explicitly reviewed, affecting 1193 pairs. No unreviewed or stale identity decision was found.",
      "evidence": [
        "proof/candidate/augment-stats-feed.json: 195 exact-key resolutions and 16 alias:unresolved rows.",
        "repo/data/internal/augment-stats-aliases.json: each unresolved provider ID has augmentId=null, a reason, and reviewedAt=2026-09-28.",
        "Independent catalog/key/rarity and alias checks: identity mismatches/unreviewed []."
      ]
    },
    "Q11": {
      "status": "risk",
      "answer": "The observed release stayed 16.19.2 across the loop. Stronger per-response release attestation is NEEDS_REVIEW because detail tuples identify only game patch 16.19.",
      "evidence": [
        "proof/archive/version.json and version-end.json are identical and name dataVersion=16.19.2; global.json and index.json metadata agree.",
        "All 173 detail tuples carry version=16.19 and correct champion IDs, but no individual dataVersion field.",
        "proof/archive/run.json: fetchStartedAt=2026-10-01T00:51:59.150601+00:00; fetchCompletedAt=2026-10-01T00:59:15.435993+00:00; resumedFromArchive=[]."
      ]
    },
    "Q12": {
      "status": "ok",
      "answer": "No candidate statistical rows or outcomes were silently synthesized. Unit conversion, ordering, and identity joins reproduce from the raw data.",
      "evidence": [
        "Independent audit: 21644 raw pairs equal 21644 candidate pairs; zero missing or extra pairs; all checked rate, count, rank, tier, and provenance fields match.",
        "In-memory normalization and feed construction reproduced both candidate feed objects exactly, including the recorded first-seen timestamp.",
        "proof/candidate/champion-build-feed.json: all champion items objects are empty and all 1562 unpublished outcomes remain null."
      ]
    },
    "Q13": {
      "status": "risk",
      "answer": "Pair appearance is correctly displayed as Seen, not PR. Separately, global appearance values still render under PR despite their unconfirmed denominator.",
      "evidence": [
        "proof/candidate/champion-build-feed.json: units.appearanceRate.status=unconfirmed; all 21644 raw pick_rate values map to appearanceRate.",
        "repo/src/lib/score/pack.ts:listed receives appearanceRate; pick-payload.ts passes it to cards; champion-plans/build.ts passes card.pick to PlanRow.pr.",
        "repo/messages/en.json: planMeter.colHead='WR · 24H · Seen', prShort='Seen {pr}%'; corresponding Seen translations exist in all five locale files.",
        "repo/src/components/augments/BroadcastAugmentList.tsx renders bc.pr='PR'; candidate augment-stats-feed.json declares units.pickRate.status=unconfirmed."
      ]
    },
    "Q14": {
      "status": "blocker",
      "answer": "Published outcome provenance is preserved in the main feed but lost in the snapshot and consumer projections. Production synergy then compares incompatible populations and periods without disclosing them.",
      "evidence": [
        "Independent main-feed recount: 20082 WORLD client-upload outcomes; patches 26.19=15382, 26.18=4142, 26.17=486, unstated=72. All 211 global rows are Tencent/CN.",
        "repo/src/lib/augments/broadcast-stats.ts:computeSynergy ignores outcome population, patch, and date; actual execution emitted 355 qualifying comparisons, including 20 patch-26.18 outcomes.",
        "repo/src/lib/champions/augment-pair-stats.ts:buildChampionAugmentPairStats drops winRatePopulation, winRatePatch and winRateDate; Annie/1002 returns population=tencent/CN beneath feed patch 26.19 despite a WORLD/26.18/2026-09-21 outcome.",
        "proof/candidate/stats-snapshots/2026-09-26/champion-build-feed.json.gz: all 20082 measured rows omit outcome provenance."
      ]
    },
    "Q15": {
      "status": "ok",
      "answer": "No legacy statistical leakage was found in this candidate.",
      "evidence": [
        "All four candidate files, including decompressed snapshots, contain no arammayhem string; candidate champion histories count=0.",
        "Every candidate statistical pair matches its ARAMGG raw row, and full in-memory feed regeneration equals the candidate."
      ]
    },
    "Q16": {
      "status": "ok",
      "answer": "The existing old-provider snapshots do not contaminate this candidate's 24H comparisons through the reviewed readers.",
      "evidence": [
        "repo/data/internal/stats-snapshots/2026-09-25/augment-stats-feed.json.gz: provenance.provider=arammayhem.com.",
        "repo/src/lib/augments/broadcast-stats.ts:buildAugmentStats requires matching providers; actual execution with the candidate and September 25 snapshot produced zero non-null WR/PR day deltas.",
        "Candidate champion histories are absent, so champion history-based comparisons have no legacy rows to use."
      ]
    },
    "Q17": {
      "status": "risk",
      "answer": "Successful promotion includes both feeds and both same-release snapshots with hash readback. Interrupted or concurrent filesystem readers can nevertheless encounter a mixed set until recovery; the operation is journaled, not simultaneously visible.",
      "evidence": [
        "All four frozen candidate artifacts carry provider=aramgg and dataVersion=16.19.2; snapshots equal the prescribed slim projections.",
        "repo/scripts/fetch_aramgg_stats.py:promote_candidate checks approved file hashes, writes all targets, rereads them and rolls back caught failures.",
        "repo/scripts/cdragon_snapshot_diff.py:_atomic_write_many_unlocked performs sequential os.replace calls; recover_pending_transaction restores the prior files on recovery.",
        "repo/AGENTS.md: promotion is the complete git commit; partial regeneration must not be committed."
      ]
    },
    "Q18": {
      "status": "blocker",
      "answer": "The champion-specific transition warning corresponds to a real production blocker: synergy becomes available without population/period compatibility checks. The four neutral kit-tag warnings are not blockers. Snapshot denominator loss is an additional blind spot in the passing gates.",
      "evidence": [
        "Independent validator-function execution: 0 errors, 2 warnings, matching proof/bundle/evidence.json:checks.feed-validator.",
        "repo/scripts/validate_stats_feeds.py:check_champion_builds warns that champion-specific semantics require revisiting the pooling fallback.",
        "Actual computeSynergy execution: 355 qualifying results across incompatible populations; 20 use 26.18 pair outcomes.",
        "repo/messages/en.json:bc.synNote asserts significance at 95% confidence; repo/src/lib/api/synergy.ts exposes qualifying member rows.",
        "repo/scripts/validate_stats_feeds.py:check_snapshots validates snapshot date/patch but not pair counts or outcome provenance."
      ]
    },
    "Q19": {
      "status": "ok",
      "answer": "The reviewed frozen-candidate paths retain the public/member/internal boundary: no raw feed publication or ungated named synergy rows was found.",
      "evidence": [
        "Candidate contains only the two internal feeds and two internal snapshots; no public/data artifacts.",
        "repo/CLAUDE.md:Disclosure ladder expressly permits public all-champion augment rates.",
        "repo/src/lib/api/synergy.ts: actual named rows require requireActiveEntitlement; nonmembers receive counts and randomized unnamed placeholders; responses are private,no-store.",
        "repo/src/app/[locale]/champions/[slug]/page.tsx: member detail loading follows the entitlement result.",
        "Candidate histories cause estimateVolume to return null, so the score-pack-dependent hub is unavailable for this candidate."
      ]
    },
    "Q20": {
      "status": "ok",
      "answer": "No. The 173 claim survives independent identity and content joins; it is not merely a fetch count.",
      "evidence": [
        "For every production champion, independently checked roster ID -> provider index ID -> detail filename -> tuple champion ID -> candidate sourceSlug and canonical slug.",
        "Checked each champion's complete augment-ID set, declared total, rank sequence, and candidate values: zero errors.",
        "proof/bundle/manifest-173.json matches the rerun manifest, but the independent joins were performed separately from its counts."
      ]
    }
  },
  "confirmedBlockers": [
    {
      "id": "A1",
      "refs": ["Q14", "Q18"],
      "claim": "Production consumers discard outcome provenance and assert significant synergy across incompatible populations and outcome periods.",
      "evidence": "Executing the repository's computeSynergy with the frozen candidate yields 355 qualifying rows, all WORLD client-upload pair outcomes versus Tencent/CN global rates; 20 use pair patch 26.18. Zilean/Mountain Soul is 236/416=56.73%, WORLD, 26.18, 2026-09-21, versus global 47.92%, Tencent/CN. z=3.5969026287707355 exceeds criticalZ=3.3437820798760245. broadcast-stats.ts ignores provenance; api/synergy.ts and messages/en.json:bc.synNote expose the result as significant.",
      "reproduce": "From the supplied workspace root: PYTHONDONTWRITEBYTECODE=1 /private/tmp/claude-501/-Users-jason/f9e367e6-467a-4a28-bb58-eca53b41b20a/scratchpad/venv311/bin/python -c 'import json,math; from statistics import NormalDist; b=json.load(open(\"proof/candidate/champion-build-feed.json\")); g=next(r for r in json.load(open(\"proof/candidate/augment-stats-feed.json\"))[\"rows\"] if r[\"augmentId\"]==\"ARAM_MountainSoul\"); a=[r for c in b[\"champions\"].values() for r in c[\"augments\"] if r[\"augmentId\"]==g[\"augmentId\"] and r[\"winRate\"] is not None and r.get(\"games\")]; r=next(r for r in b[\"champions\"][\"zilean\"][\"augments\"] if r[\"augmentId\"]==g[\"augmentId\"]); p=g[\"winRate\"]/100; z=(r[\"winRate\"]/100-p)/math.sqrt(p*(1-p)/r[\"games\"]); print(r); print(g); print(\"tests\",len(a),\"z\",z,\"criticalZ\",NormalDist().inv_cdf(1-0.05/len(a)))'"
    },
    {
      "id": "A2",
      "refs": ["Q5", "Q14"],
      "claim": "The frozen champion snapshot retains measured WR while deleting every row's wins, games, and outcome provenance.",
      "evidence": "proof/candidate/stats-snapshots/2026-09-26/champion-build-feed.json.gz contains 20082 measured WR rows; all 20082 lack wins/games and winRatePopulation/winRatePatch/winRateDate. It retains champion-specific semantics and sampleSize=per-row games. scripts/stats_snapshots.py:slim excludes these fields.",
      "reproduce": "From the supplied workspace root: PYTHONDONTWRITEBYTECODE=1 /private/tmp/claude-501/-Users-jason/f9e367e6-467a-4a28-bb58-eca53b41b20a/scratchpad/venv311/bin/python -c 'import json,gzip; s=json.load(gzip.open(\"proof/candidate/stats-snapshots/2026-09-26/champion-build-feed.json.gz\",\"rt\")); rows=[r for c in s[\"champions\"].values() for r in c[\"augments\"] if r[\"winRate\"] is not None]; print(\"measured\",len(rows),\"missing counts\",sum(\"wins\" not in r or \"games\" not in r for r in rows),\"missing outcome provenance\",sum(\"winRatePopulation\" not in r and \"winRatePatch\" not in r and \"winRateDate\" not in r for r in rows)); print(s[\"semantics\"],s[\"provenance\"][\"sampleSize\"])'"
    }
  ],
  "rejectedConcerns": [
    {
      "refs": ["Q1", "Q2", "Q3", "Q4", "Q20"],
      "concern": "173 fetched may conceal fallback mappings, duplicates, or missing production champions.",
      "why": "Independent ID-to-slug and raw-tuple joins establish 173/173 correctly mapped champions, with no duplicate IDs or pairs."
    },
    {
      "refs": ["Q6", "Q7", "Q8", "Q9", "Q12"],
      "concern": "Pair outcomes may be global copies, invented denominators, zero-game rates, or synthesized rows.",
      "why": "All 21644 main-feed pairs match raw rows; 20082 measured triplets reproduce within 0.005 percentage points, 1562 remain null, and only seven measured WRs equal global WR."
    },
    {
      "refs": ["Q10"],
      "concern": "Unresolved live identities were silently guessed or left unreviewed.",
      "why": "All 16 unresolved identities have explicit dated null-ID decisions; no stale resolution was found."
    },
    {
      "refs": ["Q13"],
      "concern": "The pair appearance rate is displayed as PR.",
      "why": "The rendered pair path uses Seen and equivalent translations in all five locales, despite legacy internal property names."
    },
    {
      "refs": ["Q15", "Q16"],
      "concern": "Legacy arammayhem data leaks into the candidate or its 24H deltas.",
      "why": "Exact raw-row equality and regeneration exclude substituted legacy values; candidate histories are empty; actual cross-provider comparison emits no deltas."
    }
  ],
  "residualRisks": [
    {
      "refs": ["Q10"],
      "risk": "Sixteen reviewed unresolved identities affect 1193 pairs and cannot be attached to canonical catalog cards."
    },
    {
      "refs": ["Q11"],
      "risk": "Stable before/after dataVersion supports release consistency, but detail tuples lack individual release IDs; stronger per-response attestation remains NEEDS_REVIEW."
    },
    {
      "refs": ["Q13"],
      "risk": "Global appearance values still render as PR with an unconfirmed denominator; the correctly labeled pair Seen path does not resolve this separate labeling concern."
    },
    {
      "refs": ["Q17"],
      "risk": "Journal recovery protects recoverability, not simultaneous multi-file visibility. Recover and verify an interrupted transaction before committing or building."
    },
    {
      "refs": ["Q15", "Q18"],
      "risk": "Removing legacy histories is correct, but the candidate has no replacement history: estimateVolume returns null and score-pack-dependent surfaces become unavailable."
    }
  ],
  "evidenceChecked": [
    "All 197 proof/freeze.json file hashes verified before and after review; SHA256 of json.dumps(files, sort_keys=True) equals the supplied bundle digest.",
    "All production roster rows, provider index rows, 211 global rows, 173 raw champion tuples, and 21644 candidate pair rows independently checked.",
    "Duplicate-aware parsing included JSON objects embedded inside raw tuple strings.",
    "In-memory regeneration of both complete candidate feeds produced exact object equality.",
    "23 read-only deterministic verifier checks rerun: all PASS; validator functions separately rerun: zero errors and two warnings.",
    "Rerun manifest and examples equal proof/bundle/manifest-173.json and examples.json.",
    "Both candidate snapshots decompressed and compared with their feed projections; measured-row count and provenance loss independently recounted.",
    "Actual TypeScript computeSynergy, buildChampionAugmentPairStats, estimateVolume, and buildAugmentStats functions executed in memory.",
    "Promotion implementation, journal recovery, provider isolation, entitlement paths, and five-locale Seen labels inspected.",
    "Run metadata, fetch/verify/replay records, archive manifest, and second-machine-checks.json inspected; supplied second-machine prose was not substituted for independent checks.",
    "No files modified; no full application build, browser rendering, or transaction fault-injection test performed."
  ],
  "acceptanceConditions": [
    "Suppress significant-synergy output for incompatible populations or outcome periods unless a defensible comparability model is established; preserve outcome population, patch, date, wins, and games in consumer projections.",
    "Retain wins, games, and outcome provenance in every snapshot row retaining measured WR, and add an independent snapshot completeness gate rather than relying only on equality with slim.",
    "Keep all independently verified roster, identity, null-outcome, Seen-label, provider-isolation, and disclosure invariants intact.",
    "Regenerate and freeze corrected artifacts under a new digest; do not treat this frozen bundle as approved.",
    "Require verifier, astraHigh, herdr, and reconciliation PASS with zero confirmed blockers, then complete all-file promotion readback and the repository's required pre-publish gates."
  ]
}
```