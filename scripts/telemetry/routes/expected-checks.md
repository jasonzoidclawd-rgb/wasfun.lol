# Expected Checks for `routes.sql` Output (v2)

The reviewer can run the 5 checks below directly against `routes.sql` and its result set (`champion_slug text, routes jsonb` on patch `'26.23'`) to accept or reject v2.

---

## Check 1: Row Conservation, Route Support & Honest Single-Route Gap Reporting
**What to check:**
- For the default 3 champions, exactly 3 rows are returned (`draven`, `ezreal`, `gangplank`), each with `routes->>'patch' = '26.23'` and `row_accounting.total_rows` matching patch `'26.23'` participant counts (`gangplank = 2966`, `ezreal = 5318`, `draven = 2927`).
- Exact integer conservation holds on every champion:
  - `(row_accounting->>'routed_rows')::int + (row_accounting->>'unassigned_insufficient_items_rows')::int + (row_accounting->>'unassigned_other_builds_rows')::int == (row_accounting->>'total_rows')::int`
  - `(row_accounting->>'eligible_rows')::int + (row_accounting->>'unassigned_insufficient_items_rows')::int == (row_accounting->>'total_rows')::int`
  - `SUM((r->>'rows')::int)` across `routes->'routes'` equals `(row_accounting->>'routed_rows')::int`.
- Every emitted route has `(r->>'rows')::int >= 50` and `(r->>'share')::numeric >= 0.0300`, and `jsonb_array_length(routes->'routes') <= 4`.
- Whenever `jsonb_array_length(routes->'routes') < 2` (for example, if a champion such as `draven` has only 1 genuine Crit route after situational-swap twins are merged/dropped), `routes->'gaps'->>'route_discovery_gap'` is **non-null** (`'fewer_than_min_routes_discovered'`, `'no_routes_discovered'`, `'insufficient_eligible_rows'`, or `'no_rows_for_champion_on_patch'`), and if 1 valid route exists it is preserved in `routes->'routes'` rather than inventing a fake 2nd route.

**Reject if:** Any row identity is off by even 1 row, any route has `< 50` rows or `< 0.03` share, `> 4` routes are emitted, or `< 2` routes are emitted with `route_discovery_gap IS NULL`.

---

## Check 2: `items.cdragon.json` Catalog Accuracy & `>= 50%` Core-Item Majority Rule
**What to check:**
- Every item ID in every route's `core_items` is a genuine finished item from `items.cdragon.json` (including evolved Tear items such as `'3042'` Muramana and `'3040'` Seraph's Embrace; never boots, components, starters, consumables, trinkets, or Poro-Snax).
- `'220013'` and `'2052'` (Poro-Snax in `items.cdragon.json`) **do not** appear in `gaps.unknown_item_ids` and **do not** appear in any `core_items`. Any item ID genuinely absent from `items.cdragon.json` still appears in `gaps.unknown_item_ids` with exact `rows` and `share`.
- Every route has `2 <= jsonb_array_length(r->'core_items') <= 4`.
- **Core majority invariant:** For **every** item entry `d` in `r->'core_items_detail'` across **every** emitted route of **every** champion:
  - `(d->>'rows_on_route')::numeric / (r->>'rows')::numeric >= 0.50` (and `(d->>'share_on_route')::numeric >= 0.5000`).

**Reject if:** Any core item has `share_on_route < 0.50` (such as minority items at 3.4%, 17%, or 26%), `'3042'`/`'3040'`/`'220013'`/`'2052'` appear in `gaps.unknown_item_ids`, or any non-finished/unknown item appears in `core_items`.

---

## Check 3: Anti-Twin Distinctness (Core Jaccard, Signature Protection & Whole-Build Profiles)
**What to check:**
- For every pair of routes `(A, B)` of the same champion (also reported directly in `routes->'route_pair_similarities'`):
  - Canonical core Jaccard overlap `|core_A ∩ core_B| / |core_A ∪ core_B| <= 0.25` (two 2-item cores share **0** items; 3- or 4-item cores share at most **1** item; no subset cores).
  - Any single item shared between two route cores has champion eligible-row pick rate `>= 0.35` (`(d->>'champion_eligible_rows')::numeric / (row_accounting->>'eligible_rows')::numeric >= 0.35`); no `< 35%` signature item is shared across cores or absorbed as a minority item into another route's core.
  - Whole-build item-share profile cosine `(pair->>'full_profile_cosine')::numeric <= 0.85` **and** post-1-swap residual profile cosine `(pair->>'post_swap_profile_cosine')::numeric <= 0.90`.

**Reject if:** Any two routes of a champion exceed `core_jaccard > 0.25`, `full_profile_cosine > 0.85`, or `post_swap_profile_cosine > 0.90`, share a `< 35%` signature item, or represent the same build with a 1-item situational anti-heal / armor-pen / MR swap.

---

## Check 4: Domain Sanity on `gangplank`, `ezreal`, and `draven` (Patch `'26.23'`)
**What to check:**
- **`ezreal`**: Main route (`route_id = 1`) includes `'3042'` (`Muramana`) in `core_items` with `share_on_route >= 0.50` (no 17% `Maw of Malmortius` in core), alongside genuinely distinct secondary archetype(s) (e.g., AP `Lich Bane` / `Luden's` / `Shadowflame` / `Seraph's`, or another non-twin build).
- **`gangplank`**: Discovers both a mainstream Crit barrel route (`Trinity Force`, `The Collector`, `Infinity Edge`) **without** `Axiom Arc` inside the Crit core, and a separate Ultimate / Lethality (`Axiom Arc`) and/or AP Ultimate (`Malignance` / `Liandry's`) route; ultimate-oriented augments over-index on the ultimate route(s) rather than plain Crit.
- **`draven`**: Route 1 is a clean Crit core where every core item has `share_on_route >= 0.50` (no 3.4% `Endless Hunger`). There is **no** `Mortal Reminder + Infinity Edge` (or similar 1-item Crit swap) twin route; either a genuinely distinct non-Crit route (e.g., pure Lethality) passes all thresholds, or only 1 route is emitted with `gaps.route_discovery_gap = 'fewer_than_min_routes_discovered'`.

**Reject if:** Ezreal misses `3042` Muramana, Gangplank absorbs `Axiom Arc` into its Crit core and blocks an Axiom Arc route, or Draven emits a situational Crit-swap twin as Route 2.

---

## Check 5: Policy Compliance, Eligible-Row Augment Math, `key_augments >= 30` & Speed
**What to check:**
- **Policy & hygiene:** `routes.sql` is a single read-only `WITH ... SELECT` statement with zero references to `won` / win rate, no DDL or temp tables, and zero `^roster-` slugs anywhere in the output JSON.
- **`key_augments` support:** Every entry in every route's `key_augments` has `(ka->>'rows_on_route')::int >= 30` and `(ka->>'lift')::numeric >= 1.25`.
- **Eligible-row lift recomputation:** Spot-check entries in `core_items_detail`, `key_augments`, and `augment_routing`:
  `((rows_on_route::numeric / route.rows) / (champion_eligible_rows::numeric / row_accounting.eligible_rows))` matches the reported `lift_on_route` / `lift` / `top_route_lift` within `0.002` rounding tolerance.
- **Runtime:** Executing `routes.sql` on local PostgreSQL 16 finishes in `<= 3 minutes` for `['gangplank', 'ezreal', 'draven']` and `<= 60 minutes` when `target_champions` is set to `NULL::text[]` (all ~173 champions).

**Reject if:** Any `key_augments` entry has `< 30` rows, any lift fails recomputation using `eligible_rows` on both sides, `^roster-` or `won` appears anywhere, or runtime exceeds the 3-minute / 60-minute limits.
