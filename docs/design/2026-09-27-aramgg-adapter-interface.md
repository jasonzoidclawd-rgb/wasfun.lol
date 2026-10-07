# ARAMGG internal adapter interface + validation rules

Status: **draft contract; no network implementation yet**  
Branch: `redesign/broadcast-phase4`  
Runtime skeleton: `scripts/aramgg_adapter_contract.py`

This document defines the internal seam between ARAMGG's developer API and
wasfun.lol. Provider JSON must stop at this boundary. Downstream scoring,
presentation and export code consume only the normalized records defined here.

Anything listed as **UNCONFIRMED** must come from authenticated ARAMGG developer
documentation or written confirmation. Do not infer it from the public
`/api/client/v1/*` distribution API or from page HTML.

## 1. Boundary

```text
ARAMGG developer API
        |
        |  provider-specific transport/auth/pagination
        v
AramggRawClient
        |
        |  parse + normalize using a fully confirmed AramggApiContract
        v
NormalizedAramggBatch
        |
        |  validate_normalized_batch()
        v
existing wasfun.lol feed builders
        |
        +--> data/internal/augment-stats-feed.json
        +--> data/internal/champion-build-feed.json
        +--> stats-snapshots/
```

The adapter does not write `public/data` directly.

## 2. Confirmed contract facts

These are not placeholders:

- secret environment variable: `ARAMGG_DATA_API_KEY`;
- developer portal: `https://data.dtodo.cn/developer.html`;
- third-party developer access is distinct from the public
  `/api/client/v1/*` official-client distribution API;
- normalized rates inside wasfun.lol use **0..100 percentages**;
- internal augment identity still resolves through
  `scripts/augment_stats_identity.py`;
- public/member/internal disclosure rules remain unchanged;
- one statistics refresh is atomic and failure preserves the previous validated
  feeds.

## 3. UNCONFIRMED provider contract placeholders

`AramggApiContract` intentionally starts with these fields unset.

### Transport and authentication

- `base_url`
- `auth_location`: header or query;
- `auth_name`: exact header/query parameter name;
- `auth_value_format`.

Example values such as `Authorization`, `X-API-Key`, `api_key`, or
`Bearer {key}` are **examples only** and must not be committed as facts until
confirmed.

### Endpoint map

Required internal capabilities:

- `version`
- `global-augment-stats`
- `champion-index`
- `champion-detail`

Each capability requires confirmed:

- HTTP path;
- method;
- credits/request;
- maximum page size, with `0` meaning explicitly non-paginated;
- pagination mechanism, or literal `none`;
- response-schema reference/version.

These are capability names, not claims about ARAMGG's endpoint naming.

### Limits and retry behavior

Required before enabling scheduled ingestion:

- request limit;
- limit window;
- scope: key / IP / account / other;
- burst limit, or explicit `none`;
- concurrency cap, or explicit `none`;
- Retry-After header name, or explicit `none`;
- documented 429 behavior;
- whether failed, cached, 304, 429 or retry requests consume credits.

### Source units and denominator semantics

Required exact definitions:

- source percentage scale: `fraction-0-1` or `percent-0-100`;
- global augment win-rate denominator;
- global augment pick-rate denominator;
- champion win-rate denominator;
- champion pick-rate denominator;
- champion-specific augment win-rate denominator;
- champion-specific augment pick/appearance denominator;
- exact meaning of per-row `games`;
- low-sample suppression / omission semantics for global augment rows;
- low-sample suppression / omission semantics for champion augment rows.

Do not replace any missing denominator with an estimate.

### Observation/version semantics

Required:

- population region;
- queue/mode;
- meaning of the observation timestamp;
- patch semantics;
- data-version semantics.

### Rights

Required explicit answers:

- persistent internal storage allowed?;
- public display of bounded raw WR/PR allowed?;
- derived statistics allowed?;
- historical snapshot storage allowed?;
- required attribution;
- cache policy/TTL;
- prohibited uses, even if the confirmed list is empty;
- source/reference for the redistribution terms.

A missing answer is not equivalent to permission.

## 4. Provider-facing interface

The raw client is intentionally narrow:

```python
class AramggRawClient(Protocol):
    def fetch_version_payload(self) -> object: ...
    def fetch_global_augment_payload(self) -> object: ...
    def fetch_champion_index_payload(self) -> object: ...
    def fetch_champion_detail_payload(self, source_champion_id: str) -> object: ...
```

It returns opaque payloads. Provider field names must not leak into scoring or
UI code.

If the authenticated API later supports a more efficient bulk endpoint, the
network implementation may use it internally without changing the normalized
interface, provided credit/rate/batch semantics are confirmed first.

## 5. Normalized interface

### Observation

Required:

- patch;
- timezone-aware observation timestamp;
- data version when the source supplies one;
- provider = `aramgg`.

### Global augment row

Required:

- provider source ID;
- provider source name;
- rarity;
- availability;
- normalized win rate in 0..100;
- normalized pick rate in 0..100.

Optional only when genuinely absent:

- games.

### Champion row

Required:

- provider champion ID;
- normalized champion win rate in 0..100;
- augment rows.

Optional only when genuinely absent:

- champion pick rate;
- champion games.

### Champion augment row

Required:

- provider augment ID;
- rarity;
- explicit win-rate semantics:
  - `champion-specific`
  - `global-copy`
  - `mixed`
  - `unknown`
  - `not-published` — the source publishes no champion win rate for the row
    (ARAMGG's per-champion file: null, "must not be converted to 0"). The row
    then carries no win rate, games or wins at all;
- normalized win rate, except for `not-published` rows.

Optional only when genuinely absent:

- pick/appearance rate;
- games;
- wins;
- the provider's own recommendation rank and tier.

## 6. Contract-readiness validation

`validate_contract_for_ingest()` must fail closed until every required
provider detail above is confirmed.

In particular:

1. no network ingest with an unknown endpoint;
2. no network ingest with unknown auth location/name/value format;
3. no scheduled ingest with unknown request/credit limits;
4. no rate normalization with unknown source percentage scale;
5. no statistical field with an unknown denominator definition;
6. no snapshot persistence without confirmed historical-storage rights;
7. no public WR/PR without confirmed public-display rights;
8. no grades, deltas or synergy without confirmed derived-statistics rights.

Items 6–8 are enforced together: until **all four** rights are explicitly
`True`, no ingest runs at all, including internal-only storage. A narrower
per-feature gate is a later product decision, not current behaviour.

A value counts as unknown when it is `None`, a blank string, `NaN`, or a
boolean standing in for a number or text; declaring a capability twice is also
unknown.

The validator distinguishes **unknown** from an explicit answer of "none".
For example, burst/concurrency/pagination may be absent only when ARAMGG
explicitly documents that absence.

## 7. Normalized-batch validation

These checks happen before identity resolution or feed promotion.

### Observation coherence

Reject when:

- provider is not `aramgg`;
- patch is not a patch number like `26.19`;
- observation timestamp is not ISO-8601, lacks a timezone, or is more than an
  hour in the future;
- the batch has no global augments or no champions, or a champion has no
  augment rows.

Once the developer contract defines patch/data-version relationships, add the
corresponding cross-field checks here.

### Percentages

Every normalized percentage must:

- be numeric, not boolean;
- be in `[0, 100]`.

Provider fractions must be converted exactly once at the adapter boundary.
Downstream feed builders never guess a scale. Because a forgotten conversion
still passes the `[0, 100]` range check, a batch of 20+ rows is also rejected
when every value of one win-rate field is `<= 1`, or the median win rate is
outside 30–70. Pick/appearance shares are not checked this way: 170 champions
sharing 100% legitimately all sit under 1%, so their scale must come from the
confirmed denominator definitions.

### Counts

`games` and `wins` must be:

- integer;
- non-negative;
- nullable only when absent from the source.

If `wins` exists:

- `games` must also exist;
- `wins <= games`;
- `wins / games` must match the stated win rate to within rounding.

A rate over `games = 0` is rejected, and a champion augment row may not have
more games than the champion.

Do not derive `games` from a rounded win rate and wins, or vice versa.

### Identity and duplicates

Reject:

- empty provider IDs;
- duplicate global augment source IDs;
- duplicate champion source IDs;
- duplicate `(rarity, source augment ID)` pairs inside one champion.

Provider IDs are source identity only. CDragon `augmentId` assignment remains
a separate reviewed join.

### Champion-specific semantics

A row may be marked `champion-specific` only when:

1. the source explicitly provides a champion-conditioned observation;
2. its `games` denominator is present;
3. the meaning of that denominator is confirmed in `AramggApiContract`.

If any condition fails, the row must remain `unknown` or the documented
`global-copy` / `mixed` state. A `global-copy` row may not carry `wins`, since
wins over games would be the champion's own rate.

The feed-level `semantics["augments[].winRate"].status` uses the same term,
`champion-specific` (also used by the scraper, `validate_stats_feeds.py` and the
site). The site's Synergy is an allow-list: it runs only on `champion-specific`
and treats every other value, or a missing one, as unavailable.

The adapter must never infer champion-specificity merely because a value is
nested beneath a champion object.

### Missing denominator behavior

Missing denominator data remains null.

It must not be:

- estimated from pick rate;
- estimated from global traffic;
- copied from another champion;
- reconstructed from rounded percentages.

Downstream Synergy remains unavailable for that row.

## 8. Post-normalization feed validation

The existing `scripts/validate_stats_feeds.py` remains the second validation
layer after provider normalization and CDragon identity resolution.

It continues to own:

- rarity vocabulary;
- rate range checks in the final feed;
- minimum champion coverage;
- live augment identity-resolution floor;
- duplicate resolved rows;
- provenance presence;
- final semantics field;
- snapshot metadata;
- provider failure reporting.

Phase 4 should extend it to additionally assert, once the adapter is wired:

1. feed provenance names ARAMGG developer API transport rather than
   `html-scrape`;
2. every field with source counts records denominator semantics;
3. `champion-specific` rows all carry valid source games;
4. no `global-copy` row is accepted by Synergy;
5. one promoted refresh has one coherent observation/version identity;
6. public fields remain within the Phase 2 disclosure decision.

## 9. Atomic refresh rules

A Phase 4 statistics refresh must follow:

1. validate the static `AramggApiContract`;
2. fetch to scratch storage only;
3. obey documented rate/credit behavior;
4. normalize all selected capabilities;
5. validate the normalized batch;
6. resolve internal augment identities;
7. build both internal feed files;
8. run `validate_stats_feeds.py`;
9. create snapshots only from validated feeds;
10. promote all statistics outputs together.

Any auth, rate-limit, schema, unit, denominator, rights, coverage or validation
failure:

- promotes nothing;
- keeps the previous validated statistics;
- marks the statistics lane degraded/stale;
- never stamps old observations with a new patch/date.

## 10. Deliberately not decided in this draft

Until authenticated developer documentation is available, this contract makes
no claim about:

- actual endpoint paths;
- HTTP auth location/name/value format;
- request limits or credits;
- page/batch sizes;
- raw JSON field names;
- source rate scale;
- any rate denominator;
- per-row games meaning;
- suppression thresholds;
- region/population details beyond what the eventual developer contract states;
- caching/redistribution/derived-data permission;
- attribution wording.

Those are the only placeholders intended to survive into the next Phase 4
implementation step.
