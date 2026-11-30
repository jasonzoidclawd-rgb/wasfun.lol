# Expected Checks for `routes.sql` Output

The reviewer can run the 5 checks below directly against the query result (`champion_slug text, routes jsonb` for `gangplank`, `ezreal`, `draven` on patch `'26.23'`) to accept or reject the output.

---

## Check 1: Row & Share Conservation and Minimum Route Support
**What to check:**
- Exactly 3 rows are returned: `draven`, `ezreal`, `gangplank`, each with `routes->>'patch' = '26.23'`.
- For `gangplank`, `row_accounting.total_rows` matches the expected telemetry count (~2,930 rows on patch `26.23`), and `ezreal` / `draven` are in the same order of magnitude.
- Exact integer row conservation holds on every champion:
  `routed_rows + unassigned_insufficient_items_rows + unassigned_other_builds_rows == total_rows`, and `SUM((route->>'rows')::int)` across `routes->'routes'` equals `routed_rows`.
- Share conservation holds:
  `routed_share + unassigned_insufficient_items_share + unassigned_other_builds_share` is within `0.001` of `1.0000` (rounding tolerance only), and `SUM((route->>'share')::numeric)` is within `0.001` of `routed_share`.
- Unless `gaps->>'route_discovery_gap'` is non-null, `jsonb_array_length(routes->'routes')` is between `2` and `4` inclusive, and **every single route has `rows >= 50` and `share >= 0.0300`**.

**Reject if:** Any row count identity is off by even `1` row, any route has `< 50` rows or `< 0.03` share, route shares sum to `> 1.0`, or fewer than 2 routes are emitted without a non-null `gaps.route_discovery_gap`.

---

## Check 2: Genuine Route Distinctness & Valid Finished-Item Cores
**What to check:**
- Every route has `2 <= jsonb_array_length(route->'core_items') <= 4`.
- Every item ID in `route->'core_items'` exists in `items.json` as a finished item (never boots, starter items, components, consumables, or unknown item IDs).
- For every pair of routes `(A, B)` of the same champion, compute the Jaccard overlap of their `core_items` arrays:
  `|core_A ∩ core_B| / |core_A ∪ core_B| <= 0.25`.
  Concretely:
  - Two 2-item cores share **0** items.
  - Any 3- or 4-item cores share **at most 1** item, never 2 or 3 ("same core with one item swapped" such as `{Trinity, Collector, IE, LDR}` vs `{Trinity, Collector, IE, Mortal Reminder}` must not occur).
  - Neither route's `core_items` is a subset of another route's `core_items`.

**Reject if:** Any two routes of a champion violate `Jaccard <= 0.25`, share a niche signature item (`< 35%` eligible-row pick rate), or differ only by swapping one situational armor-penetration / defensive item on the same core.

---

## Check 3: Domain Archetype Check (Gangplank Axiom Arc Route, Ezreal, Draven)
**What to check:**
- **Gangplank (`gangplank`)**:
  - At least one discovered route is the mainstream Crit build (containing finished crit/spellblade items such as `Trinity Force` `3078`/`223078`, `The Collector` `6676`/`226676`, `Infinity Edge` `3031`/`223031`), and a **separate** discovered route contains `Axiom Arc` (`6696` or `226696`) in `core_items`.
  - On that Axiom Arc route, ultimate-focused augments (`ultimate-recursion`, `arcane-axiom`, `ultimate-revolution` — for whichever of these have `>= 25` rows on Gangplank) exhibit strong over-representation (`lift >= 1.25` in `key_augments` and/or `top_route_lift >= 1.18` pointing to the Axiom Arc route, or `ambiguous_with_runner_up` only if Gangplank also has a distinct AP ultimate route such as `Malignance`/`Liandry's` where the augment has similarly high lift).
- **Ezreal (`ezreal`) & Draven (`draven`)**:
  - Each discovers 2–4 distinct itemization archetypes (e.g., on Ezreal: AD Spellblade/Haste vs AP Burst vs Crit/Iceborn; on Draven: Crit Hypercarry vs Lethality/Hubris or On-Hit), with domain-consistent `key_augments` rather than random noise.

**Reject if:** Gangplank has no Axiom Arc / ultimate route despite sufficient Axiom Arc rows in `telemetry_participants`, or ultimate augments (`ultimate-recursion`, `arcane-axiom`, `ultimate-revolution`) are routed to standard Crit Gangplank over the Axiom Arc route.

---

## Check 4: Policy Compliance, Augment Hygiene & Deciding-Math Audit
**What to check:**
- **Zero win-rate usage:** `routes.sql` contains zero references to `won`, and the output JSON contains only counts, shares, and lifts.
- **No junk slugs:** Zero slugs matching `^roster-` appear anywhere in `key_augments`, `augment_routing`, or `gaps.unknown_augment_slugs`.
- **Exact arithmetic verification:** Spot-check any 5 entries in `key_augments` and `augment_routing`:
  - `augment_routing` contains only augments with `champion_rows >= 25`.
  - Recomputing `((rows_on_route / route.rows) / (champion_rows / total_rows))` from the integer counts in the JSON matches the reported `lift` / `top_route_lift` within `0.002` (rounding tolerance).
  - Every entry in `augment_routing` with a non-null `route_id` satisfies `top_route_rows >= 10`, `top_route_lift >= 1.18`, `gap_reason IS NULL`, and (`runner_up_lift IS NULL` OR `lift_ratio >= 1.15`).

**Reject if:** Any `^roster-` slug leaks into the output, `won` is referenced anywhere, any `lift` fails manual recomputation from its integer counts, or an augment is assigned a non-null `route_id` while violating `top_route_rows >= 10`, `top_route_lift >= 1.18`, or `lift_ratio >= 1.15`.

---

## Check 5: Honest Gap Reporting (Unknown Item IDs & Undecided Augments)
**What to check:**
- Any telemetry item ID not present in `items.json` (for example `220013`, empty-slot `'0'` if stored in arrays, or transformed Tear item IDs such as Muramana on `ezreal` that are absent from `items.json`) appears in `gaps.unknown_item_ids` with exact `rows` and `share`, and **never** appears inside any route's `core_items`.
- Every undecided augment in `augment_routing` (`route_id: null`) has a non-null `gap_reason` in `{'no_valid_routes_for_champion', 'insufficient_rows_on_any_route', 'below_min_lift', 'ambiguous_with_runner_up'}` alongside the exact numbers (`champion_rows`, `top_route_rows`, `top_route_lift`, `runner_up_lift`, `lift_ratio`) that caused it to remain undecided, and `gaps.undecided_augments_count` equals the exact count of `route_id: null` entries in `augment_routing`.

**Reject if:** Uncataloged item IDs are silently dropped or guessed into `core_items`, or undecided augments are forced onto Route 1 as a default instead of outputting `route_id: null` with a `gap_reason`.
