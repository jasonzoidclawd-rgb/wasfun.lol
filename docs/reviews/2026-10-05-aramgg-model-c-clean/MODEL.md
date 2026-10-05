# Model C: champion augment boards

The compiler is `scripts/aramgg_present.py` (schema version 2), ported unchanged from `feature/aramgg-data-ready`
9c9c187. Its docstring is the normative statement of the model; this file explains it and why it replaced the first
data-ready review's Model A (88cfb95). Every number cited is in `CENSORING.md` or `KNOWN-CASES.md`, generated from
`analysis/analysis.json`.

## The defect it corrects

Model A put a row on a champion's board only when the provider published that champion's win rate (WR) for it on the
current patch. The provider lists, ranks and tiers every augment it offers for a champion whether or not it publishes
the WR, and it publishes the WR only above a declared game floor. So Model A read "WR not published" as "augment
absent": it omitted 5,949 of the 20,161 eligible listed rows, most of them in tier 4, including every listing of two
live augments (Poro Stampede and Flashbang). The rows it kept were the frequent ones, so every letter was re-scaled
over a biased subset.

## Membership is the champion's listing

An augment is on a champion x rarity board exactly when the provider lists it for that champion and the row is:

- resolved to the canonical catalog;
- unique in the champion;
- confirmed live;
- rarity-consistent with the catalog;
- in one valid, declared listing population;
- carrying a positive integer `sourceRank` and `sourceTier`.

Nothing about the outcome decides membership: not whether a WR is published, the WR's patch, the games count or Seen.
A row fails membership only for identity, catalog, availability or listing reasons (in this candidate:
unresolved-augment, not-live and catalog-conflict). A genuinely unlisted champion x augment pair is never added.

## The outcome is evidence

Each board row has one evidence state, reported to members only:

- `measured`: a champion-specific WR on the feed's patch whose whole wins/games reproduce it, in a declared, known
  population shared by the column's measured rows;
- otherwise censored, with every number null. The censored states, by the first reason that applies, are
  `not-published`, `invalid-outcome`, `rate-not-reproduced`, `invalid-patch`, `off-patch`, `invalid-population` and
  `mixed-population`.

No number is ever substituted for a censored row: not the global WR, not another champion's, not an older patch's, not
an imputed or prior value. Publishing a WR later enriches the same row; it does not change membership.

## Order and grade

1. Start from the provider's recommendation order, `sourceRank` ascending (ties by augmentId, UTF-16).
2. The places held by each `sourceTier`'s measured rows are reassigned among those rows, best first by posterior
   mean. The posterior is a leave-one-out lift against the column's other measured rows with a close-NPMLE normal
   prior: the TypeScript reference `buildChampionAugmentGrades` at 9831921, bit for bit.
3. A censored row keeps its place, and no row leaves its tier's places: a tier-3 row can never rise above a tier-1
   row, whatever its posterior.
4. Grade by position only. The k-th of n board rows sits at its Blom plotting position (k - 3/8)/(n + 1/4), banded
   S+ < 0.10 <= S < 0.30 <= A < 0.60 <= B < 0.85 <= C. There is no D. A censored row's grade is the grade of its
   provider place, never "N/A", null or a missing-data state.

## Disclosure

- Free artifact `champion-augment-grades.json`: augmentId, slug, grade and order per row; no rate, count, population,
  evidence state or model value. A visitor cannot tell a measured row from a censored one.
- Member artifact `champion-augment-evidence.json` (server-only): the same grade and order plus the evidence state.
  Measured rows carry the champion's own winRate, wins, games, patch and population; every row carries the appearance
  rate labelled `"Seen"` with its population. It is never called PR: its denominator is not defined.
- `presentation-report.json`: input hashes, coverage, the grade distribution and every source row not boarded, by
  reason.

None of the three is committed or read by production on this branch.

## What sourceRank, sourceTier and Seen mean here

On every champion of the feed `sourceRank` is a permutation of 1..n, `sourceTier` never decreases down the rank, and
inside a tier Seen never increases down the rank. So the provider's order is tier first, then Seen. In Model C:

- **Tier** is the provider's broad strength grouping (its derivation is not documented): a hard boundary. The
  compiler groups every column by tier, stronger first, whatever the ranks, and orders each tier's rows by
  rank: a listing whose ranks contradicted its tiers would still keep each tier's rows together (verifier
  check 31).
- **Inside a tier, measured rows**: the provider's Seen order is replaced by the measured outcome (the posterior).
- **Inside a tier, censored rows** keep the provider's place. The compiler never reads Seen; Seen reaches the board
  only through the provider's own rank, and only where no outcome exists to replace it. Seen decides no grade or
  order between two measured rows.

Because rows move only inside their own tier, each tier holds the same set of positions it holds in the provider's
order: the letters each tier receives are fixed by the listing, and the outcome decides which measured row of a tier
takes which of that tier's measured places.

## Why C, not A or B

Model B is the provider's order alone, graded by position, with no WR. `CENSORING.md` ("The three models") compares
the three on the frozen candidate: A omits every censored listing and puts a weaker tier above a stronger one in a
share of cross-tier pairs; B keeps every listing but orders measured rows of a tier against their posterior most of the
time (inside a tier the provider's order is occurrence, not performance); C keeps every listing and every tier
boundary, agrees with the posterior on every same-tier measured pair, and departs from it only across tiers, where the
provider's tier governs by design.

## What this does not claim

- The tier's derivation, Seen's denominator and the provider's tie-break are not documented by the provider. Model C
  uses the tier as a boundary and keeps the provider's place for censored rows; it does not interpret them further.
- The posterior is computed on the column's measured rows only; it orders measured rows among themselves and is never
  extrapolated to a censored row.
- An augment whose catalog entry is duplicated stays off every board while the conflict lasts (fail closed).
- Nothing here enables the provider lane, promotes a candidate or changes what production serves.
