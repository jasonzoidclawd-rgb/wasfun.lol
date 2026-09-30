# ARAMGG tiers and our own data — report and plan (2026-09-30)

**Status:** recommendation; four owner items in section 9. **Read order:** the owner
(sections 1 to 3 and 9), then the next agent (4 to 8).
**Basis:** real data only. Release `16.19.1` (staged ingest `a30d7e4`, 173 champions,
21,644 pair rows), the probe of 2026-09-30 (Actions run 36678491702, 19 credits, its log
read in full), and the provider's docs and terms read the same day. Every number
reproduces offline with
`python3 docs/research/aramgg-real-data/analyze_own_data.py /tmp/aramgg-staged`
(section letters in brackets; setup in the script header), except the probe and terms
facts, which cite their source. Companions:
`docs/research/2026-09-30-aramgg-real-data-findings.md` (what the data is) and
`docs/plans/2026-09-30-aramgg-pr77-production-proof-run-prompt.md` (the ingest run).

**The instruction, as read.** "aramgg tiers / approve usage, give me a report on how we
should use these to construct our own data." Read as: (1) the grade-path decision is
**ARAMGG's tiers**, not history rebuilt from our snapshots; (2) **usage approved**: use
of the tiers and of ARAMGG's data to derive our own numbers, and the probe's 20 credits
(it used 19); (3) the deliverable is this report. If a reading is wrong, section 9 says
what changes.

Terms used: pp = percentage points; **lift** = a pair's win rate minus its champion's own
baseline (the engine's leave-one-out lift, `src/lib/score/lift.ts`); **firm** = the pair's
own standard error is at most 1.5 pp (the engine's `THIN_OWN_SE`); **counts** = the
pair rows that carry wins and games; **T1 to T5** = tier 1 (best) to 5.

## 1. Bottom line

Use the tiers in three roles, and never as our letters:

1. **A labelled external signal.** Where the site shows a grade today, show the
   provider's tier, named as such ("ARAMGG tier, Tencent CN, patch 16.19"). A pair's tier
   means *best available for this champion*, not *strong* (section 2).
2. **A calibrated prior.** A tier is worth a measurable number of points (section 3) and
   carries pair-specific information the augment's overall record misses: adding it cuts
   the held-out error of a pair's win-rate prediction from 2.11 to 1.45 pp (section 4).
   It is the prior for pairs with thin counts or none.
3. **An audit benchmark.** Where tier and counts disagree confidently, or disagree for
   one augment everywhere, something is stale or measured in a different frame
   (section 5): a check, never an override.

Build **our own numbers from the counts underneath the tiers**: 20,082 pair rows with
wins and games, 94.3 million pair-games. Baselines, lifts with standard errors, main
effects, a measured interaction spread, a tier calibration table, a coverage map.
Recompute them every release, keep them internal, and publish the smallest thing that
serves the product (sections 6 and 8). Over time the **first-party collector** replaces
ARAMGG as the evidence and ARAMGG becomes the prior (section 9, phase 6). What is
durably ours is the method and the first-party data, not the borrowed counts.

Seven measured facts carry this:

| # | Fact | Measured |
| --- | --- | --- |
| 1 | A tier is a rank bucket, not an absolute grade | Champion tiers 7 / 19 / 26 / 18 / 103 of 173 and augment tiers 9 / 23 / 32 / 21 / 126 of 211 have the same cumulative shares (about 4 / 15 / 30 / 40 %). A pair's tiers end at 21 / 53 / 81 % of that champion's own ranking (sd 3 points), whatever the champion's strength [0] |
| 2 | A tier step is worth 2.3 pp, and tiers overlap | Mean lift T1 +1.77, T2 −0.47, T3 −2.77, T4 −5.05 pp; steps −2.24 / −2.30 / −2.27; spread of true lift inside a tier about 2.1 pp [A] |
| 3 | T1 is not S | Of firmly measured T1 pairs, 17.5 % reach the S band, 30.4 % A, 49.5 % B, 2.5 % C [A] |
| 4 | The tier adds information the augment does not | Held-out error 2.11 → 1.45 pp on well-sampled rows: 53 % of the pair-specific variance; 62 % on rows under 700 games [E] |
| 5 | The counts identify the interaction spread τ | τ = 2.07 pp, 95 % interval 1.95 to 2.14 (200-replicate champion bootstrap); the engine assumes 2.0 pp [B] |
| 6 | Tier and counts come from different frames | Augment-level offsets between them: sd 1.40 pp. High Roller +7.50 pp on all 173 champions, changed in 26.19 (patch notes: balance) [D] |
| 7 | "No win rate" is not random | 1,562 rows; 70 % are T4, prior lift −4.9 pp; Spearman with champion pick rate −0.83 [F] |

## 2. What a tier is (measured)

All tiers are Tencent CN, patch 16.19, dated 2026-09-26 (`source tencent`, `region CN`).
The counts under them are a different sample (section 5).

| Object | Levels and sizes | What drives it | In our feeds today |
| --- | --- | --- | --- |
| Champion tier (`champions.json`) | 5: 7 / 19 / 26 / 18 / 103 of 173 | Win rate (Spearman −0.74) more than pick rate (−0.68) [0] | Yes, `sourceTier`. It equals our catalog's S+ / S / A / B / C for 170 of 173 champions [0] |
| Global augment tier (`augments.json`) | 5: 9 / 23 / 32 / 21 / 126 of 211 | Global win rate: Spearman −0.884; mean win rate by tier 60.82 / 57.59 / 54.86 / 53.13 / 49.65 (probe log) | **No.** The stats-feed rows have no tier field |
| Pair tier and rank (`champion-augments/{id}.json`) | 4: 4,558 / 6,831 / 6,180 / 4,075 of 21,644 | Rank, which follows pick order (within-champion Spearman with appearance: rank 0.93, tier 0.81) [0] | Yes, `sourceRank`, `sourceTier` |

Consequences:

- **Tiers are position labels.** The champion and augment tiers cut at the same shares,
  and a champion's T1 covers the same fifth of its list whether it is a T1 or a T5
  champion (0.208 to 0.221 across champion tiers) [0]. Nothing here says a T1 pair beats
  another champion's T3 pair; it says where the pair sits in its own champion's list.
  The pair tier is monotone in rank for all 173 champions, not an exact fixed fraction of
  it (the cut shares vary by 3 points).
- **Every augment's tier differs across champions** (0 of 211 constant; mean sd 0.77
  tiers) [0], so the pair tier is champion-specific information the legacy feed never
  had. That feed carried 3,114 rows (each champion's top six per rarity) with an
  appearance rate and a win rate that copied the global one; no rank, no tier.

## 3. What a tier is worth in points [A]

Lift is measured in the counts' frame (ARAMGG client uploads, WORLD, mostly patch 16.18).

| Tier | Pairs measured | Mean lift (pp) | True spread inside the tier (pp) | Pairs with no win rate | Own evidence would give S / A / B / C / D (firm rows) |
| --- | --- | --- | --- | --- | --- |
| T1 | 4,558 | +1.77 | 2.14 | 0 of 4,558 | 17.5 / 30.4 / 49.5 / 2.5 / 0.0 % |
| T2 | 6,712 | −0.47 | 2.09 | 119 of 6,831 (1.7 %) | 3.8 / 8.6 / 50.4 / 31.0 / 6.2 % |
| T3 | 5,834 | −2.77 | 1.92 | 346 of 6,180 (5.6 %) | 0.2 / 1.2 / 20.4 / 35.4 / 42.7 % |
| T4 | 2,978 | −5.05 | 2.24 | 1,097 of 4,075 (26.9 %) | 0.0 / 0.2 / 5.6 / 17.1 / 77.2 % |

Reading:

- **One tier step is about one within-tier standard deviation** (2.27 against 2.1 pp), so
  neighbouring tiers overlap heavily. A tier orders pairs; it does not settle any two.
- **Each tier's mean lands in a different engine band** (A, B, C, D for T1 to T4; the
  engine's bands are +3.5 / +1.5 / −1.5 / −3.5 pp), but only 30 to 77 % of a tier's firm
  rows fall in that band, and **S is unreachable from tiers**. Mapping T1 to S would
  overstate: half of T1 is B.
- The T4 mean is measured on the 73 % of T4 pairs that reached 255 games. If pairs that
  win less also reach the floor less often, the true T4 mean is lower (unverified).
- Tiers point the right way at the top: each champion's strongest firmly measured pair
  is a T1 pair for 109 of 173 champions, T2 for 61, T3 for 3, never T4 [C].

## 4. What the tier adds to the counts [E]

Predict a pair's win rate (pp) from the other rows, five-fold cross-validated over the
20,082 measured pairs, weights 1 / (sampling variance + τ²). Error = the model's miss with
the row's own sampling noise removed; lower is better.

| Model | Error, n ≥ 2000 | Error, 700 to 2000 | Error, n < 700 |
| --- | --- | --- | --- |
| M0 champion only | 2.88 pp | 2.90 pp | 3.62 pp |
| M1 champion + augment | 2.11 pp | 1.94 pp | 2.40 pp |
| M2 champion + tier | 1.98 pp | 1.94 pp | 2.24 pp |
| **M3 champion + augment + tier** | **1.45 pp** | **1.31 pp** | **1.47 pp** |
| M4 M3 + rank decile in the champion's list | 1.43 pp | 1.31 pp | 1.48 pp |

- The tier removes 53 % (n ≥ 2000), 55 % (700 to 2000) and 62 % (n < 700) of the
  pair-specific variance M1 leaves. Given champion and augment, the tiers still differ by
  T2 −2.46, T3 −4.33, T4 −6.05 pp against T1.
- The finer rank adds nothing over the tier (M4 against M3). The tier is enough.
- Why it works, as a reading not a proof: the tier is Tencent's own measurement of the
  same champion-augment pair in another sample and a patch later, so it is a second look
  that the augment's average over other champions cannot supply.
- The prior's spread is therefore about **1.45 pp** with the tier, against the 2.07 pp
  the champion + augment fit leaves without it. This is the number the pooled posterior
  needs (section 6, step 5).

## 5. What the counts give us that we did not have

- **The interaction spread τ is now measured** [B]. Phase 0 (2026-09-24) found it not
  identifiable because every champion row copied the global rate (residual 3 × 10⁻¹⁴
  pp). On the counts, the champion + augment fit leaves 2.50 pp. Paule–Mandel estimate
  **τ = 2.07 pp**, cluster-bootstrap 95 % interval 1.95 to 2.14; by sample size 1.98
  (n ≥ 2000), 1.50 (700 to 2000), 1.50 (n < 700); by rarity **silver 1.68, gold 1.90,
  prismatic 2.43**. The estimator recovers a planted τ of 0, 1, 2, 3 as 0.03, 1.01, 1.99,
  3.01 on the real design (`--selftest`). It is an upper bound on the true interaction: it
  also holds patch mix and population differences between rows, and no kit slope is
  fitted. `TAU_ASSUMED = 2.0` (`src/lib/score/config.ts`) sits inside the interval; the
  calibration promise it protects holds up to a true spread of 2.0 pp, so for prismatic
  (2.43) it may not hold: re-run the calibration test at the measured value before
  changing the constant.
- **An augment's record from real variance.** 211 augments, each on 6 to 173 champions,
  with the main effect (sd 2.10 pp) and the champion effect (sd 2.72 pp) fitted from
  counts. Pair counts carry their own n, so these rows need no volume estimated from
  history; the score pack is null today only because it estimates one from champion
  history that ARAMGG rows lack.
- **Two audit lists** [C]. Among firmly measured pairs, 9 of 4,177 in T3 and T4 beat
  their champion by 3 pp or more (four are High Roller), and 115 of 4,446 in T1 trail by
  1.5 pp or more (most often Transmute: Gold 9, Dropkick 6, Recursion 6; the largest is
  Master Yi Dashing, rank 6, −5.2 pp on 25,512 games). Tiers are a good coarse order, and
  rank mixes pick order with strength, so the official order can put a trap first.
- **Frame drift, seen once** [D]. Across 195 augments, the mean offset between an augment's
  lift and what its tiers predict has sd 1.40 pp. The largest, **High Roller +7.50 ±
  0.17 pp on all 173 champions**, is an augment `changed-augments.json` records for 26.19
  as a balance change (direction not checked). The counts are patch 16.18; the tier is
  16.19. Of the 20 augments with an offset of 2 pp or more, 3 changed this patch (11 of
  195 did overall); the others are unexplained (population WORLD against CN, or a change
  the patch notes do not name).
- **Older-patch rows exist** (probe). Of 900 measured rows on 8 sampled champions, 881
  (97.9 %) are patch 16.18 dated 2026-09-21, 13 (1.4 %) patch 16.17 dated 2026-09-07 and
  6 (0.7 %) have no patch or date. The 16.17 rows appear on 6 of the 8 champions, most on
  Ivern (5 of 74); Miss Fortune and Ashe, the two with a win rate on every pair, have none.
- **Trios exist, and are a trap** (probe; docs). Up to five per champion, emitted from
  151 games and "sorted by win rate and games": a top-five by win rate, so the winner's
  curse is built in (Ashe's leading trio is 138 of 172, 80.2 %). Leads, not measurements.
- **Missingness is informative** [F]. 1,562 pairs have no win rate: 1,097 are T4, 346 T3,
  119 T2, none T1. Four champions have 25 % or more of their rows missing (Ivern 42 %,
  Taric 37 %, Nilah 35 %, Evelynn 28 %); 41 have 10 % or more; 11 have none. The
  tier-plus-augment prior puts them at T2 +1.26, T3 −1.98, T4 −4.86 pp (measured rows of
  the same tiers: −0.47, −2.77, −5.05). Filling "no data" with neutral would overrate the
  70 % that are T4 by about 5 pp.

## 6. The recipe: how we build our own data

Layers, each labelled with its frame and patch:

| Layer | Content | Where | Disclosure | Refresh |
| --- | --- | --- | --- | --- |
| L0 raw | Provider payloads of one release | `.aramgg-raw-archive/` on the runner, kept as an Actions artifact | internal, never committed | per release |
| L1 feeds | Rows as ARAMGG states them, with per-row source, patch and date, tier, rank, appearance | `data/internal/*-feed.json` | internal | per release |
| L2 derived facts | Baselines, lifts ± SE, main effects, τ with interval, tier table, coverage map, disagreement lists | new `data/internal/aramgg-derived/<dataVersion>.json` (the name is a suggestion) | internal | per release, deterministic, golden-tested |
| L3 decision numbers | Posterior lift and letter per pair | the engine's pack | see section 8 | build time |
| L4 first-party | Offered, picked, outcome, from the collector | private calibration (NDJSON, later BigQuery) | internal | continuous |

The estimator, in order:

1. **Frames stay apart.** Counts (WORLD client uploads, per-row patch) and tiers (Tencent
   CN 16.19) are never subtracted or averaged. They meet only through a fitted
   relationship (step 4). Every derived field names its frame.
2. **Lift.** Pair win rate minus its champion's baseline over the champion's other
   measured pairs, weighted by games; own variance μ(1 − μ) / n. This is what
   `leaveOneOutLifts` already computes; feed it counts as the weights.
3. **Main effects and τ.** Weighted additive fit of champion and augment effects; τ by
   Paule–Mandel; both re-estimated every release and stored with their interval. The
   engine's τ comes from this table, not from a constant.
4. **Prior.** Fit champion + augment + tier jointly (M3). A pair's prior mean is the
   augment effect plus the tier effect, with spread about 1.45 pp. Fit it **leave-one-out**
   (without the pair's own row), or the shrinkage counts that row twice; the rarest
   augment has only 6 champions.
5. **Posterior.** Shrink the pair's own lift toward the prior by precision: with prior
   mean m0, prior variance v0 = 1.45² + var(augment effect) and own variance s2, weight
   w = v0 / (v0 + s2), posterior mean m0 + w (lift − m0), variance w × s2. This is
   `pooledPairPosterior` in `src/lib/score/engine.ts`, written for exactly this case
   ("prior gₐ + βk with variance τ² + var(gₐ), shrunk toward the champion's own lift by
   its precision. Unlisted pairs get the prior alone.") and unused while rows were
   global copies. A pair with no win rate gets the prior alone, is thin (outlined), and
   shows no win rate.
6. **Changed augments.** For an augment in `changed-augments.json` for the current patch,
   drop its counts as evidence (prior only, tier shown) until counts from the new patch
   exist. High Roller is the case.
7. **Letters.** The existing grader on the posteriors (`grade()`, bands ±1.5 / ±3.5 pp,
   thin means outlined). Nothing in the grader changes.
8. **Keep every release's L2 table.** It is small, and the raw archive keeps only one
   release. It is what the carry-over backtest (`CARRY_OVER_ENABLED = false` until one
   passes), forward validation and drift monitors need.
9. **First-party.** When the collector has outcomes for a pair, add them as a second
   likelihood term with its own frame label. Compare predictions made from ARAMGG with
   realised first-party results; if they are biased, fit a bridge before anything blends.
   ARAMGG has no offer sets, so it cannot say what players chose *among what they were
   offered*; only the collector can, and that is what a pick decision needs.

## 7. Guardrails (each with its number)

- **Never present a tier as our letter.** T1 is S for 17.5 % of firm pairs. If a chip
  must be a letter, use the calibrated map T1 A, T2 B, T3 C, T4 D, outlined, labelled
  "ARAMGG tier", never S.
- **Never read a pair tier across champions.** It is a position in one champion's list.
- **Never subtract global from pair.** The frames differ: pair − global has mean
  −4.46 pp; against the champion's own rate it is −0.11 (findings note section 4).
- **Never fill a not-published pair with a win rate.** The prior orders and grades it,
  outlined; it is an estimate.
- **Never show trio win rates as measured strength.** Top-five by win rate; shrink or
  leave them out.
- **Never let counts stand for the current patch on an augment that changed in it.**
- **Never let rank decide strength.** Order by the official rank where the provider says
  to, grade by evidence: 2.6 % of firm T1 pairs are traps.
- **Never publish counts, τ or priors.** Section 8.

## 8. Rights, terms and the ladder

- **Terms** (aramgg.com, read 2026-09-30): "Do not attack, disrupt, scrape at abusive
  rates, bypass access controls, resell the service, or use it to infringe rights or
  break the law." Footer: "Data from third-party APIs, for reference only."
- **Developer docs** (read 2026-09-30): advise caching results and checking the free
  `config.json` `dataVersion` before paying, and set 200 credits per UTC day. They are
  **silent on redistribution, attribution and derived data**.
- **Reading, not legal advice.** Fetching with our key inside the quota and caching the
  results is what the docs advise; deriving numbers from them internally is a small step
  beyond that. Public display of derived numbers is unaddressed. Re-serving their files, or a bulk pair table that reconstructs them, would
  look like reselling. The owner's approval is recorded above; **ARAMGG's written answer
  is still outstanding** and still gates public display of anything derived.
- **The ladder** (`AGENTS.md`, enforced by `export_public_catalog.py` and
  `public-data-boundary.test.ts`). Recommended placement, an owner decision (section 9):
  public: champion tier and global augment tier, labelled (the catalog already shows the
  champion tier); member: pair tier and rank, our pair letters and lifts; internal:
  counts, main effects, τ, priors, disagreement lists, trios. A pair-level field is a new
  public field, and a new public field is a deliberate ladder decision. The kill switch
  `WASFUN_AUGMENT_STATS=off` must remove every one of them.

## 9. Roadmap, cost and owner decisions

Nothing after phase 1 needs a credit: tiers, ranks, per-row provenance, global tier and
trios are all in payloads the sync already fetches. The paid sync is about 181 of 200
daily credits; poll the free `config.json` `dataVersion` and pay only when it changes.

| # | Phase | Output | Credits | Gate |
| --- | --- | --- | --- | --- |
| 1 | The PR #77 proof run, per the run prompt | Verified candidate feeds and the raw archive | about 181 (one UTC day) | Both reviewer passes; the owner approves the switch |
| 2 | Carry the fields | Feeds gain per-row win-rate provenance (gate G18), global augment tier, `topChampions`, `augment_trios`; `LANE_VERSION` bump | 0 | Red tests first; validator; digest differences listed |
| 3 | Derive | `scripts/aramgg_derive.py` writes the L2 table; a golden test on the staged feeds reproduces this report's numbers; `interaction_spread.py` gets a counts loader | 0 | `unittest`, `pytest scripts/model/tests`; no page reads it |
| 4 | Show tiers | Interim chips wherever a grade chip is missing, provenance labels, five locales | 0 | `npm test`, key parity, rendered-HTML lint, boundary test |
| 5 | Own letters | Pooled posterior with the tier prior; champion sets from pair posteriors; pack without history; τ per rarity | 0 | Web and overlay twins edited together; cross-parity suite at budget 0; calibration test at the measured τ |
| 6 | First-party | Collector → private calibration; predicted against realised; ARAMGG demoted to prior | 0 | Compliance review (the overlay work is compliance-sensitive) |

Phase 2 depends on the raw archive from phase 1. Without it only the staged (derived)
feeds exist, and they lack the per-row provenance, the global tier and the trios.
**The session cannot download Actions artifacts** (probe artifact 11080019332 uploaded;
the CONNECT to `productionresultssa12.blob.core.windows.net:443` returns 403 under the
environment's network policy), so decision 4 unblocks the whole path.

Owner decisions:

1. **Chip form.** Recommended: tier chips named as the provider's; our letters only where
   our evidence is firm (70.6 % of rows). Fallback: the calibrated, outlined map.
   Champion chips need almost no change: the catalog tier is already ARAMGG's champion
   tier for 170 of 173 champions.
2. **Ladder placement** of pair tier, rank, our letters and lifts (section 8).
3. **Rights.** Ask ARAMGG in writing about derived statistics and public display.
4. **Network policy.** Add `productionresultssa*.blob.core.windows.net` (or broaden Network
   access) in the cloud environment's settings, so a session can fetch the run's artifacts.

## 10. Not verified

- The direction of the High Roller change (patch notes not read) and the cause of the
  other large offsets.
- Whether the 255-game floor selects for better win rates (survivorship in T4).
- Whether tiers are exact quantile buckets. The champion and augment cuts fit
  ceil(N × 4 / 15 / 30 / 40 %) on both populations; the pair cuts fit no fixed fraction.
- Whether older-patch rows are a fallback for thin samples. The patch mix rests on 8
  champions.
- Stability across releases: one release exists. τ, the tier table and the prior error
  must be re-estimated every release; a forward test needs a second one.
- Whether ARAMGG's client uploads represent the ARAM Mayhem population.
- The two raw endpoints `augments-stats-raw.json` and `champions-stats.json` (1 credit
  each, documented, never fetched). They might carry global counts.

## Reproduce

```bash
git fetch origin test/aramgg-full-proof-20260929
mkdir -p /tmp/aramgg-staged
git show origin/test/aramgg-full-proof-20260929:data/internal/champion-build-feed.json > /tmp/aramgg-staged/champion-build-feed.json
python3 docs/research/aramgg-real-data/analyze_own_data.py /tmp/aramgg-staged                 # about 10 s
python3 docs/research/aramgg-real-data/analyze_own_data.py /tmp/aramgg-staged --selftest      # planted-τ check
python3 docs/research/aramgg-real-data/analyze_own_data.py /tmp/aramgg-staged --bootstrap 200 # τ interval, about 2 min
```

The probe is `docs/research/aramgg-real-data/probe_tiers_expanded.py` (run 36678491702).
