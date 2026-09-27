# ARAMGG API verification — 2026-09-27

Purpose: verify the Phase 4 source/API assumptions before writing an ingest adapter.

## Verified from ARAMGG-owned/public material

### Developer entry point and secret name

The official open-source `valkia/aramgg_client` repository links third-party integrations to:

- `https://data.dtodo.cn/developer.html`

Its checked-in `.env.local.example` uses:

```text
ARAMGG_DATA_API_KEY=hx_live_your_key_here
```

Therefore the wasfun.lol Phase 4 integration should use
`ARAMGG_DATA_API_KEY`. The earlier handoff name `ARAMGG_API_KEY` was wrong.

### Third-party API and official-client API are different products

ARAMGG's official client architecture documents two separate surfaces:

| Surface | Intended user | Auth / commercial boundary |
| --- | --- | --- |
| `/api/v1/zh-CN/*` | third-party developers / commercial integrations | API Key + credits; stable developer API |
| `/api/client/v1/*` | ARAMGG's official open-source desktop client | no long-lived key; separately rate-limited; deliberately bounded |

The same document explicitly says third-party commercial functionality stays
on the keyed developer API and the official-client API should not expose
high-value bulk/full export capability.

**Implementation consequence:** do not build wasfun.lol Phase 4 by scraping or
bulk-consuming `/api/client/v1/*` merely because it is public. Use the
developer surface and its contract.

### Public client configuration is useful only for discovery

The official-client contract documents a public endpoint:

```text
https://data.dtodo.cn/api/client/v1/config
```

It provides data/client version information and a manifest path for the
official desktop client. It is useful for understanding ARAMGG's versioning
model, but it is not the third-party ingest contract.

### Provenance currently stated by ARAMGG

ARAMGG's current About page says:
- champion and Augment rankings use Tencent China public-statistics snapshots;
- builds use public third-party APIs;
- data is normalized/validated before display;
- statistics are described as reference data.

This supports provenance wording such as "ARAMGG data based on Tencent China
public-statistics snapshots" only when it matches the fields actually consumed.
It does **not** by itself establish redistribution rights for every API field.

## Still requires the authenticated developer portal

Before production code maps responses into wasfun.lol's feeds, record:

1. exact third-party endpoint paths;
2. API-key header/query convention;
3. credit cost per endpoint;
4. request/rate limits and 429 behavior;
5. pagination/batch limits;
6. response schemas and field units;
7. whether percentages are 0..1 or 0..100;
8. patch/data-version semantics;
9. per-champion augment denominators / `games` semantics;
10. redistribution, caching, attribution, and derived-data terms.

Do not infer these from the public client API or from page HTML.

## Required wasfun.lol mapping

The adapter should produce the internal shapes already consumed by Phase 2:

- `augment-stats-feed.json`
  - source identity / augmentId
  - availability
  - global win rate
  - global pick rate
  - patch + observation time + provenance

- `champion-build-feed.json`
  - champion win/pick rate
  - per-champion augment rows
  - per-row `games` when the source truly publishes a denominator
  - per-champion augment win rate only when it is genuinely champion-specific
  - items/build rows when covered by the selected endpoint

The adapter must set semantic status based on evidence, not desired UI:
- `champion-specific` only for real champion-specific augment rates;
- never relabel a copied global augment win rate as champion-specific;
- missing denominators stay missing rather than estimated.

## Failure behavior

The statistics lane is optional relative to structural Riot/CDragon truth, but
one ARAMGG refresh is atomic:

1. fetch into temporary/scratch files;
2. validate schema, units, coverage, patch/version and provenance;
3. snapshot only validated feeds;
4. promote all validated statistics files together;
5. on auth/rate/schema failure, keep the previous statistics files;
6. report the lane degraded/stale rather than publishing partial new data.

Never fail open by stamping old rows with a new patch/date.

## Twice-daily wording

The workflow already has 10:00 and 22:00 UTC schedules. Do not claim "updated
twice daily" until both scheduled runs actually execute the ARAMGG developer
ingest and the published freshness metadata reflects the observation time.

## Analytics note discovered during Phase 4 verification

The site already has a narrow Plausible allowlist for page views, entity opens
and search-result counts, and it deliberately does not send search text.
However, that runtime currently reuses the ads-consent key, while the consent
prompt is only mounted when ads are enabled. Therefore a deployment with ads
off can collect no analytics even though the analytics runtime exists.

If product wants behavior data for prototype optimization, fix this with an
explicit analytics-consent path (or a clearly worded combined optional-services
consent) before assuming telemetry is being collected. Do not silently turn on
tracking by weakening the existing consent gate.
