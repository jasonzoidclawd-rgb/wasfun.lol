# ARAM Mayhem — Game Mechanics Reference

**Status** — CURRENT STANDING CONTRACT for durable mechanics. Individual
observations and patch notes are dated. Read `public/data/pipeline-status.json`
for the current patch and [champion pages](docs/agents/data-and-contracts.md#champion-pages)
for the implementation of the web pool.

The original player corrections date to 2026-04-02. Older `[VERIFIED]`
headings include player reports and source citations. Retain their dates and
scope. For new game numbers follow the [evidence rules](AGENTS.md#claims-about-correctness-owner-rule-2026-11-17).
Only in-game measurements qualify as verified; a value or whole formula
Riot's live game files state for the patch counts as matched an official
source. Controlled Mayhem testing
is unavailable (AGENTS.md rule 6): use real-game or replay evidence when it
exists, and record unresolved questions as gaps without requiring a specific
match. Code documents the model, and a historical observation alone cannot
establish current behavior.

Earlier references to "Oracle Score" mean the fit score
(`oracleScore` in `src/lib/scoring/oracle-score.ts`).

---

## 1. Augment Selection Timing [VERIFIED 2026-04-02 player corrections + official wiki, pre-26.12; see §8]

Four selection rounds, triggered by **level thresholds**:

| Round | Level | Usually waits for respawn? | Notes |
|-------|-------|-----------------|-------|
| 1     | 3     | **No**          | Opens at game start for all players |
| 2     | 7     | **Yes**         | Queued until next death |
| 3     | 11    | **Yes**         | Queued until next death |
| 4     | 15    | **Yes**         | Queued until next death |

**Extra screens** — [Riot's 26.21 notes](https://www.leagueoflegends.com/en-gb/news/game-updates/league-of-legends-patch-26-21-notes/)
describe a bonus augment for collecting four K/DA cards. A player reported
six screens on 2026-10-22, four level rounds plus two extra screens.
`AugmentRound` in `src/lib/contracts/decision.ts` accepts rounds 1–6.
That limit describes the decision schema. The number of cards **on one
screen** is a separate observation (see section 3).

**Shop-gate mechanic** (official wiki): Selection screens only appear when
**the shop is enabled** — which means the player is either:
- **Dead** (waiting to respawn), OR
- **At the spawn platform** after respawning or completing a Recall
  (including via the "Cheating" augment which grants Recall)

If the level threshold is met while the shop is disabled (mid-combat),
the selection is queued and presented as soon as the shop re-enables.
If multiple selections queue up (e.g., you hit 11 and 15 before dying),
they are offered **sequentially in order** upon your next shop-enabled state.

The level unlock and the time the cards become visible can therefore differ.

---

## 2. Tier Synchronization (全場同步)

**Player account, 2026-04-02, before 26.12.** The original notes describe a
shared random starting tier for each regular round and say the first two
rounds could not both be Silver. They give no measured round weights.
Do not infer the tier of each player's final choices from a single screen.

- The April notes described a Golden Reroll that could upgrade one slot.
  [Riot's 26.21 notes](https://www.leagueoflegends.com/en-gb/news/game-updates/league-of-legends-patch-26-21-notes/)
  separately describe Command Line granting a higher-tier reroll at each
  selection. A changed tier alone cannot identify the cause.
- The old progression guarantee applied to eligible newly unlocked cards
  in a matching draft and excluded Silver. The track has changed since
  April. Current unlock odds, tier weights and exceptions remain unverified.

---

## 3. Reroll Mechanism (獨立重骰)

### Per-Slot Independent Reroll

The 2026-04-02 player report described the following three-card screen
with an independent reroll button under each card.

```
┌─────────┐  ┌─────────┐  ┌─────────┐
│ Augment │  │ Augment │  │ Augment │
│    A    │  │    B    │  │    C    │
└─────────┘  └─────────┘  └─────────┘
  [Reroll]     [Reroll]     [Reroll]
```

One reroll per slot would allow six card presentations, including the
original three. An extra reroll per slot would allow nine under the same
assumptions. These counts do not establish how many unique cards appear.
The player chooses one of the visible cards.

### Four-card screens

`overlay/src-tauri/src/calibration.rs` records a four-card first pick on
2026-11-19. Check both `CARD_NAME_REGIONS` and `CARD_NAME_REGIONS_FOUR`
when changing recognition. `overlay/src/model/takenAugment.ts` also has
separate pointer regions. How often each layout occurs remains unknown.

### Reroll rarity

The April account described same-tier rerolls with a Golden Reroll exception
and no duplicates on the screen. Treat those as dated observations.
Recorded `rerollRarity` counts can include rarity changes. They cannot
identify the cause. The owner's keep-or-reroll estimate in
`overlay/src/model/rerollEv.ts` uses a separate upgrade probability
(`pUp`). With a four-round table and no upgrade setting supplied by
`Overlay.tsx`, it defaults to zero. This is a model assumption. The
older path without a joint table can still use the recorded counts.
See [the model inputs](docs/agents/data-and-contracts.md#augment-offer-odds).

---

## 4. Champion augment pools (智慧篩選)

A card held at game end is evidence for a champion–card pair. It does not
reveal the other cards on the screen, their weights or the complete set of
possible offers. A card missing from one provider's list may be rare.

- **Member Overview and Pick** use `observedChampionPool` from
  `src/lib/champions/augment-pool.ts` ([#684](https://github.com/jasonzoidclawd-rgb/wasfun.lol/pull/684)).
  The live catalog, provider rows and matching end-of-game observations
  determine the candidate set. A card unmeasured across the feed can remain
  a candidate. Pick additionally requires a grade. See the
  [pool contract](docs/agents/data-and-contracts.md#champion-pages).
- **Kit rules** in `src/lib/scoring/pool-orchestrator.ts` still serve the
  decision evaluator. Their resource, tag and item filters are model
  assumptions. They cannot establish Riot's hidden offer rules. Earlier
  estimates by champion archetype have no measured basis.

## 5. Offer probability [UNVERIFIED — model assumptions]

For a uniform sample of `k` distinct cards from a fixed pool of `N` with
one target and `0 ≤ k ≤ N`, the chance of seeing it is `k / N`. This toy
calculation requires equal weights and sampling without replacement across
all draws. The Overview count does not satisfy those assumptions by itself.

For two required events the general rule is `P(A and B) = P(A) × P(B | A)`.
Using the second event's unconditional probability assumes independence.
Even the old illustrative independent scenario, with probabilities `6/40`
and `6/35`, gives only `1 − (1 − (6/40 × 6/35))^10 ≈ 23%` over ten independent
games. It is an arithmetic example with invented inputs, unsuitable for
player advice.

The owner preview uses `scripts/augment_offer_model.py`,
`overlay/src/model/offerOdds.ts`, `overlay/src/model/comboOdds.ts` and
`overlay/src/model/rerollEv.ts`. Keep estimates, observed picks and actual
offer screens separate. See [owner preview controls](docs/agents/data-and-contracts.md#data-and-statistics).

---

## 6. Qualitative Change Augments (質變增幅)

The fit score uses a **model flag**. `scripts/classify_augments.py` lists
the slugs in `SYSTEM_BREAKERS`. The web and overlay scoring paths pass
`flags.system_breaker` to `computeOracleScore`, which adds
`SYSTEM_BREAKER_BONUS` when the input is true. See `oracle-score.ts`
in both scoring directories and the weights in `src/lib/types.ts` and
`overlay/src/scoring/types.ts`. A flag alone cannot establish a grade,
mechanical interaction or performance in a game.

For the [26.24 snapshot](https://github.com/jasonzoidclawd-rgb/wasfun.lol/commit/b82f97ef587a88264484fa6b281cda20bb84d307),
filter `public/data/augments.json` by `availability.status == "confirmed_live"`
and `flags.system_breaker == true`. The resulting seven rows are catalog
data. In-game effects remain unverified here.

| Catalog rarity | Flagged live entries |
| --- | --- |
| Gold | Marksmage, Vulnerability |
| Prismatic | Draw Your Sword, Jeweled Gauntlet, Master of Duality, Mystic Punch, Tap Dancer |

The old list also included Earthwake, which lacks the flag, and Slow And
Steady, which is flagged but marked removed in this snapshot.

---

## 7. Mayhem-Specific Mechanics (vs Arena) [UNVERIFIED — no per-claim evidence recorded; sets subsection is HISTORICAL]

| Feature              | Arena (2v2v2v2)     | Mayhem (5v5 ARAM)       |
|----------------------|---------------------|-------------------------|
| Map                  | Small circular arenas | Howling Abyss / Butcher's Bridge / Koeshin's Crossing |
| Team size            | 2                   | 5                       |
| Win condition        | HP elimination       | Destroy Nexus           |
| Augment sets         | No                  | Removed in 26.12 (historical: 9 named sets) |
| Augment selection    | Between rounds       | On shop-enable (dead or at spawn) |
| Runes                | Enabled             | **Disabled** (some keystones via augments) |
| Summoner spells      | Selectable          | Flash mandatory, Exhaust disabled |
| Tier sync            | Per round            | Reported for starting tiers in April, see section 2 |
| Reroll style         | Different            | Independent slots reported in April, three- and four-card layouts recorded |
| 5th/6th augment slot | N/A                 | Six screens reported with extra rewards, see section 1 |

### Augment Sets (9 Named Sets, Patch 26.3–26.11) [HISTORICAL 26.3–26.11]

**Removed in 26.12** — Riot removed the Trait/Set system entirely ("homogenized
builds"). Former set effects return as standalone augments. Set labels survive
in the data as historical metadata only and must never affect scores.

Official sets with escalating bonuses at 2-4 augments collected:

| Set Name          | Theme / Effect                                              |
|-------------------|-------------------------------------------------------------|
| Dive              | Death and True Damage synergy                               |
| Firecracker       | Missiles bounce extra times to nearby enemies               |
| Factory           | Reduce costs, grow the Mayhem factory                       |
| Stackosaurus Rex  | Stack-based growth mechanics                                |
| Archmage          | Cast a spell → refund a random spell's cooldown             |
| Snowday           | Snowball (Mark/Dash) ability haste and damage               |
| Gold Rush         | Gold generation and gold-based bonuses                      |
| Autocast          | Autocast cooldown scaling with ability haste                |
| Wee Woo Wee Woo   | Support/frontline bonuses for allies below 50% HP           |

Set bonus tiers scaled at 2, 3, and 4 augments from the same set (historical).

**Bread Sandwich (historical, pre-26.12)**: acquiring all three "Bread"
augments (Bread and Butter, Bread and Cheese, Bread and Jam) granted a hidden
"Bread Sandwich" buff: **250 ultimate haste** and **50 ability haste on each
basic ability**. Not re-verified against live 26.12 (as of 2026-06; see
"Historical gates and TODOs"); verify before citing.

### Hidden Combos (Official Wiki)

**Burn Stacking**: When a Burn stack is inflicted, all different Burn sources
stack the first source's effect and credit damage to the first source's owner.
(e.g., Tormentor inflicted first will be stacked by Slow Cooker)

### Transmuted Augments

Certain augments exist in "transmuted" form (e.g., "Transmuted: Jeweled
Gauntlet"). These are modified versions that may behave differently from
the original. Transmuted augments state this in their title.

### Special Items (Mayhem-Exclusive)

| Item                     | Notes                                    |
|--------------------------|------------------------------------------|
| Atma's Reckoning         | 10 ability haste                         |
| The Golden Spatula       | From Quest: Urf's Champion augment       |
| Jarvan I's               | Mayhem exclusive                         |
| Rite of Ruin             | Mayhem exclusive                         |
| Stormrazor               | Mayhem version                           |
| Sword of Blossoming Dawn | Upgraded via set bonus                   |

### Game Balance Overrides

- Attack speed cap: **5.0** (higher than normal)
- Every 1% crit chance over 100% grants **0.45 bonus AD or 0.75 AP** (adaptive)
- Anti-CC mechanic: 5+ seconds of CC in last 7 seconds → full cleanse + 3s immunity
- Nexus HP: 3000 (reduced from 5500 in 26.5)
- Nexus Tower HP: 3000 (increased from 1800 in 26.5)

---

## 8. Patch 26.12 — Structural Changes [HISTORICAL 26.12; as of 2026-06 it was live since 2026-06-09; set removal also recorded in docs/agents/data-and-contracts.md]

- **Traits / Augment Sets removed.** No active set bonuses; named set
  progression is gone. Historical set labels remain in scraped data.
- **New augment classes:** Ability Augments (significantly enhance one ability;
  the player chooses which; Riot pool-gates them: "You'll only ever receive
  Ability Augments that are usable for your champion") and Quest Augments
  (repeatable objective → reward). Corpus turnover: 40 removed, 59 added (live
  badge counts; official notes said 41/57).
- **Selection mechanics unchanged (as of 26.12, 2026-06):** official notes are
  silent on rounds / slots / rerolls / tier sync / Golden Reroll — rounds at
  levels 3/7/11/15, 3 slots, 1 independent reroll per slot presumed intact.
  In-game confirmation was never recorded; see "26.12 Live Verification Gate"
  under "Historical gates and TODOs" below for the unclosed checklist.

---

## 9. Urgot W Interactions [HISTORICAL player report, patch and date unknown]

These notes preserve a player test case from the Gemini session.
Before publishing any of them as current behavior, find direct game
evidence for that interaction in existing matches or replays; leave the
unsupported ones unpublished, particularly ones that depend on removed
augments such as Slow And Steady.

### W — Purge Mechanics
- Locks attack speed at **3.0** (fixed, ignores bonus AS)
- **Cannot crit** (fundamental limitation)
- Triggers on-hit effects at **50% effectiveness**
- Grants ghosting through minions/non-epic monsters
- After level 9: toggleable (no cooldown)

### Reported Augment Synergies
- **Tap Dancer**: 3.0 fixed AS → extreme movement speed
- **Jeweled Gauntlet**: Bypasses "W can't crit" limitation
- **Marksmage**: AP stacking via Phenomenal Evil → W bullet damage
- **Slow and Steady**: Converts wasted AS bonuses into AD
- **Master of Duality**: W toggle exploit → infinite AD stacking
- **Vulnerability**: On-hit effects can now crit

### Advanced Tech: 3W+1A Toggle
After W is maxed (lv9+), cycle: W fires 3 shots → cancel W → 1 normal auto
attack (CAN crit, benefits from AS items) → re-activate W. High skill ceiling.

---

## Historical gates and TODOs [HISTORICAL 26.12]

> **HISTORICAL — never formally closed; the repo advanced past 26.12 without
> recording completion. Closing or waiving it is an owner decision. It is not a
> current release gate.** The checklists below are kept as written for history.
> The `26.12-phase2-complete` tag never existed (existing tags:
> `26.12-phase0-complete`, `26.12-phase1-complete`, `26.12-phase3-complete`).

### Data Collection TODO [HISTORICAL — status by evidence in the repo, 2026-10-05]

Items are kept as originally written; the status note after each is what the
repo shows, not a new mechanics claim.

- [ ] Scrape complete augment list with tier + tags from arammayhem.com
  → Status: scrape exists — step 6/19 of `scripts/update-data.sh` runs `scripts/scrape_arammayhem.py`; completeness of tier + tags not re-audited here.
- [ ] Build champion→tag mapping from CommunityDragon data
  → Status: pipeline exists — `scripts/update-data.sh` steps 8–9 (CDragon abilities) and 17/19 (`scripts/classify_champions.py` → `kit_tags`); not re-audited here.
- [ ] Crowdsource or data-mine actual tier probability distribution per round
  → Status: no evidence in the repo of completion (still UNVERIFIED, see §2).
- [ ] Verify "item influence on smart tailoring" claim
  → Status: no evidence of completion (still UNVERIFIED, see §4). Note: `scripts/generate_pool_rules.py` records `item_exclusions` (augment not offered if the player owns a specific item), which is a separate, narrower rule.
- [ ] Map all augment set memberships
  → Status: OBSOLETE — augment sets/traits were removed in 26.12 (§7, §8); set labels are historical metadata and never affect scoring.
- [ ] Calculate N_tailored per champion archetype from actual pool data
  → Status: no evidence of completion (§4 now distinguishes candidate lists from actual offers).

---

### 26.12 Live Verification Gate (Session 12 — was pending first live game) [HISTORICAL 26.12 — never closed; not a current release gate]

OCR benchmark re-run 2026-06-12 under regenerated 26.12 data: 100% (16/16
labeled crops, avg 221 ms). The corpus contains only pre-26.12 card names —
no newly added augment crop exists yet, because corpus crops come from real
selection-screen screenshots. Hold the phase-2 tag until both gates pass:

1. Corpus refresh: screenshot selection rounds showing NEW 26.12 augments
   (ideally an Ability and a Quest augment), label them in
   `overlay/corpus/ground_truth.json`, run `scripts/build_ocr_corpus.py`,
   then `scripts/benchmark_ocr.py` — recognition must stay >= the pre-26.12
   rate (100%).
2. Live checklist (one game, overlay running):
   - [ ] Rounds trigger at levels 3 / 7 / 11 / 15
   - [ ] 3 cards per round; 1 independent reroll per slot
   - [ ] Tier sync holds across players
   - [ ] NEW chip + EV annotation render on badges (no set paths)
   - [ ] A NEW 26.12 augment name OCR-matches with the correct badge
   - [ ] Ability Augment pick flow: note whether the player chooses the
         ability in-game (record for fit-model refinement)

Any drift in rounds/slots/rerolls/tier-sync means CARD_NAME_REGIONS in
`overlay/src-tauri/src/lib.rs` may need a Rust rebuild — tag first, release
build, and verify the binary timestamp (`cargo check` alone is insufficient).
