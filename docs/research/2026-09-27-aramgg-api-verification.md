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

> Superseded for Vercel's counting (2026-10-09): the owner chose "Yes,
> cookieless", so Vercel Web Analytics and Speed Insights now run without the
> consent banner and the privacy page says so in all five locales. The
> Plausible events described above still wait for granted consent. See the
> owner exception under "Data Ladder & Anti-Scraping" in `AGENTS.md`.

## Developer contract, verified from ARAMGG's documentation (2026-09-27, later session)

The "authenticated developer portal" turned out not to hide the contract: the
developer console (`/developer.html`, a SPA) links its "Open full docs" button to
a public Markdown document, and the console's own bundle contains no other terms.

- EN docs: `https://data.dtodo.cn/api/v1/en/docs/cf-data-api.md`
- ZH docs (fuller; the per-champion raw-file semantics are only here):
  `https://data.dtodo.cn/api/v1/zh-CN/docs/cf-data-api.md`
- Public release descriptor: `https://data.dtodo.cn/api/v1/{locale}/config.json`
- Terms: `https://aramgg.com/en/terms-of-service` (Last Updated 2026-08-06), linked from the console.

Every value in `scripts/aramgg_adapter_contract.py::CONFIRMED_CONTRACT` cites
one of these. Summary:

| Topic | Documented fact |
| --- | --- |
| Base URL | `https://data.dtodo.cn/api/v1/{locale}/` — locales `zh-CN`, `zh-TW`, `en`, `ja`, `ko`, `vi`; the lane uses `en` (statistics are identical across locales; each locale is charged separately) |
| Auth | `Authorization: Bearer hx_live_...`, or `x-api-key: hx_live_...`; `config.json` and the docs need no key |
| Methods | `GET` and `HEAD` only (others `405`, `Allow: GET, HEAD`); `HEAD` needs a key but costs no credits |
| Errors | `401` missing/invalid key or legacy path; `404` missing file; `429` quota exhausted **or** rate limit |
| Credits | free plan 200 credits/day per key, counted per UTC day (resets 00:00 UTC); `augments.json` 1, `champions.json` 1, `data/champion-augments/{id}.json` 1, expanded `champions/{id}.json` 2, `config.json` 0; upstream failures refund the reservation; response headers `x-credits-cost`, `x-credits-used-today`, `x-credits-daily`, `x-credits-remaining` |
| Rate limit | 60 requests/minute per key (default); no `Retry-After` documented; burst/concurrency caps not stated (the client is sequential and paced, so it cannot exceed any) |
| Pagination | none: whole lists, expanded endpoints report `meta.total` |
| Units | "win rate and pick rate use 0-1 decimals" |
| Release | `gamePatch` = League client version of the stats snapshot (`16.19`); `dataVersion` = `{gamePatch}.{apiRelease}`, `apiRelease` increments per data deployment; aramgg.com shows the same release as "Version 26.19" (so client `16.x` = 2026 patch `26.x`; the third part of `dataVersion` is never a game hotfix) |
| Recommended sync | read `champions.json`, `augments.json` and 173 raw per-champion files = 175 credits; "save progress, and cache results"; check the free `config.json` `dataVersion` first and refetch only when it changes |

### Statistical semantics

| Rate | Where | Population | Numerator / denominator |
| --- | --- | --- | --- |
| Global augment WR | `augments.json` `stats.winRate` | per row: `stats.source`/`stats.region` (`tencent`/`CN`, `iesdev`/`WORLD`); `winRateSource`/`winRateRegion`/`winRateMinimumGames` when ARAMGG fills the rate from its client uploads | `stats.wins`/`stats.games` where published; null for Tencent rows |
| Global augment PR | `augments.json` `stats.pickRate` | same row | "登场率" (appearance rate); **denominator not defined** |
| Champion WR | `champions.json` `stats.winRate` | Tencent China public snapshot | wins/games **not published** (null, "must not be converted to 0") |
| Champion PR | `champions.json` `stats.pickRate` | same snapshot | **denominator not defined** |
| Champion augment WR | raw `data/champion-augments/{id}.json` | Tencent | **not published**: `win_rate`, `num_win_games`, `num_games` are null ("不得转换为 0") |
| Champion augment WR (expanded, 2 credits) | `champions/{id}.json` `data.augments[].stats` | `aramgg-client-upload`, `WORLD` | real `wins`/`games` only for rows with ≥ 255 uploaded games; others null |
| Champion augment PR | raw per-champion `pick_rate`, with official `rank` (1 = first) and `tier` (1 strongest … 5) | Tencent | **denominator not defined**; callers should keep the official order, not re-sort by pick rate |
| Suppression | `augments.json` `statsAvailable: false` rows (announced, not yet in the snapshot) carry all-null stats | | |

Observation dating: `stats.date` is a date without a time or zone, so the feed
keeps `dataDate` = the EARLIEST row date (no row is older than the feed claims)
and `observedAt` stays null. A date counts as "not in the future" once it has
begun somewhere (UTC+14), because a China-local date is "tomorrow" in UTC for
eight hours a day. The feed's `observationKey` is that date, so a redeploy of
the same snapshot under a new `apiRelease` does not reset the repeat clock.

Consequences for wasfun.lol:

- The only champion-specific augment win rate ARAMGG offers is on the expanded
  2-credit endpoint (≥ 255 uploaded games). A full sync that way costs 348
  credits against a 200-credit day, so the lane reads the raw per-champion file
  and the feed's `augments[].winRate` semantics are `not-published`: **Synergy
  stays unavailable** (the TS allow-list requires `champion-specific`).
- Pick/appearance rates keep `units.*.status = "unconfirmed"` (scale known,
  denominator not). The feed records `observedPickRateSumPct` as an empirical
  check, not a definition.
- No row carries a source game count, so `sampleSize` stays null.

### Rights (docs + Terms): what is quoted and what is a reading

The flags in `CONFIRMED_CONTRACT.rights` are the one place the contract records
a reading rather than a quote (`rights.basis` says which is which). The owner
signs that reading off before the lane is switched on in production.

- Storage/caching: explicitly recommended ("save progress, and cache results"). No TTL, no retention limit.
- Display: the documented uses are leaderboards and display ("做海克斯胜率榜、登场率榜、强度榜"; "调用方应优先按 rank 升序展示；tier 和 pickRate 用于展示"), for third-party integrations.
- Derived statistics and snapshot history: **inferred**. The documented uses derive rankings/tier lists and recommend caching; no clause grants or restricts grades, 24H deltas or history.
- Attribution: none required by the docs or the Terms (wasfun.lol credits ARAMGG anyway).
- Redistribution: no clause in the docs. The Terms prohibit attacking/disrupting the service, abusive scraping, bypassing access controls, **reselling the service**, and infringing rights.
- **Owner/legal item (not decided here):** wasfun.lol sells memberships. Member-only
  features built on ARAMGG-derived data should be reviewed against "resell the
  service". With the free plan, no member-only feature uses ARAMGG champion
  augment win rates (Synergy is unavailable).

### Authenticated probe — BLOCKED on the key (2026-09-27 18:57 UTC)

- `config.json` (public): HTTP 200, `gamePatch 16.19`, `dataVersion 16.19.1`,
  `generatedAt`/`publishedAt` `2026-09-27T11:53:47.580Z`.
- Every keyed request (`HEAD` and `GET`, `augments.json` and `champions.json`,
  with `Authorization: Bearer` and with `x-api-key`) returned **HTTP 401
  `{"error": "invalid_api_key"}`**. No credits were consumed.
- The configured `ARAMGG_DATA_API_KEY` is present but is not in the documented
  `hx_live_…` format. The fix is a valid key from the developer console in the
  cloud environment's settings (and the `ARAMGG_DATA_API_KEY` Actions secret);
  environment variables reach a new session, not a running one.

### Production switch

`fetch_aramgg_stats.py` runs only with `WASFUN_ARAMGG_LANE=on` (or `--enable`
for a manual run). The update workflow does not set it, so production keeps the
previous acquisition until the owner switches the lane on, and once ARAMGG
feeds are promoted the legacy scrape can never replace them.

The multi-axis review of this lane (four reviewers, two independent verifiers)
and every finding's disposition: `docs/reviews/2026-09-27-pr77-aramgg-multi-axis-review.md`.

### Open items for the keyed session

1. Probe with `python3 scripts/probe_aramgg.py` (≤ 3 credits): `config.json`,
   `augments.json`, `champions.json`, one raw per-champion file, normalized by
   the real mapping. Confirm the documented shapes against
   `scripts/test_aramgg_mapping.py`'s fixtures, that `key` equals our CDragon
   `augmentNameId`, the observed pick-rate sums, and the `stats.date` values.
2. `python3 scripts/fetch_aramgg_stats.py` (≈ 175 credits) — the normalizer
   refuses anything undocumented.
3. **Grades depend on provider history.** `src/lib/score/volume.ts` fits the
   noise scale from the provider's dated per-champion snapshots
   (`champions.*.history`), which arammayhem published and ARAMGG does not (v1
   has no history endpoints). With an ARAMGG feed the score pack has no volume
   and grades nothing until a decision: rebuild history from our own daily
   `stats-snapshots` (only if Tencent's snapshot is cumulative within a patch —
   unverified) or show the source's own tiers.
4. Champion catalog: Home/Champions win rates come from `public/data/champions.json`
   (legacy `scrape_arammayhem.py`, step 6 of `update-data.sh`, still unconditional).
   Switch it to the ARAMGG feed and gate the legacy writer; the provider gate in
   `src/lib/__tests__/stats-provenance.test.ts` fails until feeds, catalog and
   copy (5 locales) name one provider.
