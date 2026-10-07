# Handoff: aramgg ingest (Broadcast phase 4)

Branch `redesign/broadcast-phase4`, stacked on `brand/wasfun-migration` (#74) →
#73 → #72 → #71. Owner decisions are in
`docs/plans/2026-09-27-broadcast-redesign.md`. The contracts in
`docs/design/2026-09-27-prototype-baseline-red-team.md` apply: the prototype
governs the UI, and the repo contracts govern data, entitlements, i18n, the
kill switch and a11y.

## Verified API state (2026-09-27)

The previous handoff overstated the blocker. Public documentation is now
verifiable:

- ARAMGG's official open-source client points third-party integrations to
  `https://data.dtodo.cn/developer.html`.
- The official client example names the developer secret
  **`ARAMGG_DATA_API_KEY`**, not `ARAMGG_API_KEY`.
- ARAMGG documents two intentionally separate surfaces:
  - `/api/v1/zh-CN/*`: third-party/developer API, API key + credits;
  - `/api/client/v1/*`: official-client distribution API, no long-lived key,
    separately rate-limited and explicitly not the commercial/bulk API.
- Public `/api/client/v1/config` and versioned client files are not a license
  to bypass the developer API. The official client architecture says
  third-party commercial integrations belong on the keyed developer surface.
- ARAMGG's current About page says champion and augment rankings are based on
  Tencent China public-statistics snapshots, while builds use public
  third-party APIs. Treat that as provenance copy, not proof of redistribution
  rights for every developer endpoint.

Status (branch `claude/verify-environment-setup-gn7soq`, PR #77):

- **Developer contract:** done. ARAMGG's developer docs are public Markdown
  linked from the console; `CONFIRMED_CONTRACT` cites them field by field
  (research doc, "Developer contract").
- **Developer key:** still blocked. The configured key is rejected (HTTP 401
  `invalid_api_key`). Put a valid `hx_live_…` key in the environment and the
  Actions secret. Do not put the value in source or chat.
- **Legal/product check:** still open. The rights flags are a reading of the
  documented uses (`CONFIRMED_CONTRACT.rights.basis`); the owner signs it off,
  together with the paid-membership question, before switching the lane on.
- **Production switch:** the lane runs only with `WASFUN_ARAMGG_LANE=on` (or
  `--enable` for a manual run). The workflow does not set it, so production
  keeps the previous acquisition until the owner switches it on, and once
  ARAMGG feeds are promoted the legacy scrape can no longer replace them.

See `docs/research/2026-09-27-aramgg-api-verification.md` for the evidence and
implementation constraints.

## Scope

1. A fetcher next to the current `scripts/scrape_mayhem_stats.py` /
   `scrape_arammayhem.py` that writes the **same internal shapes** the site
   reads today:
   - `data/internal/*`: augment rows with `augmentId`, `winRate`, `pickRate`,
     `availability`;
   - per-champion augment rows **with `games`**;
   - `semantics["augments[].winRate"].status = "champion-specific"` only when the
     rates really are per-champion.

   Then `computeSynergy` (Bonferroni, one-sided 95%) and the Synergy panel
   light up with no UI change. Keep `stats-snapshots/` daily, so 24H arrows
   appear on the second day.
2. Never hand-edit `public/data`. The export step derives it, and
   `src/lib/__tests__/public-data-boundary.test.ts` must keep passing:
   augment WR/PR stay out of static catalogs, and synergy stays member-gated.
3. **Refresh:** `.github/workflows/update-data.yml` already runs at 22:00 and
   10:00 UTC. The 10:00 run is labelled a "redundant guard", so make both runs
   real refreshes, and only then let copy say "updated twice daily". Until
   then, freshness shows `meta.json`'s observed date.
4. **Provenance copy (done, 2026-10-07):** statistics copy now follows the
   promoted provider automatically. `src/lib/data/stats-provider.ts` reads
   `provenance.provider` from `augment-stats-feed.json` (and the
   `augments[].winRate` semantics from `champion-build-feed.json`) and every
   source sentence/link picks `<key>_aramgg` or `<key>_arammayhem` (unknown
   falls back to the legacy variant); no copy change is needed at the switch
   or on fallback. Attribution is "ARAMGG says ..." (Tencent China
   public-statistics snapshots, public third-party APIs), never our own claim.
   The per-champion augment WR sentence in `planMeter.footnote` renders only
   when the feed semantics prove it (`wrNote_globalCopy` /
   `wrNote_championSpecific`). Guarded by
   `src/lib/__tests__/stats-provider.test.ts`. Original note: rewrite `/method` and `/about` (all 5 locales), which
   still name arammayhem.com, and the C29 wording "collected via
   arammayhem.com until our direct feed is live". Do **not** reintroduce
   "Tencent public statistics" unless the API documentation states it.
5. **Kill switch:** after the ingest, run
   `python3 scripts/verify_kill_switch.py --base <build with WASFUN_AUGMENT_STATS=off> --expect off`.
   Its fingerprints come from the feed, so re-run it on the new data.

## Review state of the stack (2026-09-27)

Multi-axis review plus a separate fix verification were posted as comments on
#71, #72 and #73. The items still open for the owner are listed in the #73
comment: C2 residual, C6 deletion runbook, C31, C33, C36, C38, and legal
review of the terms and provenance copy.

## Built and tested without the API (2026-09-27)

Everything below runs today against fakes and real repo data; none of it needs the provider's field names.

| Piece | File | Tests |
|---|---|---|
| Authenticated transport, configured only from the contract: auth in header or query with the documented name/format, 401/403 fail at once, 429 honours the documented Retry-After (capped, bounded), 5xx and timeouts back off (bounded), malformed JSON fails, undocumented pagination fails closed, credit budget, rate-limit pacing, key never in errors, reprs or URLs | `scripts/aramgg_client.py` | `test_aramgg_client.py` (real local HTTP server) |
| Units converted once from the documented scale; count and id parsing | `scripts/aramgg_normalize.py` helpers | `test_aramgg_normalize.py` |
| Zero-game rows dropped before validation and reported in provenance | `drop_zero_game_rows` in the contract | same, plus the lane tests |
| Normalized batch → both feed shapes: CDragon identities, roster join, per-field endpoint and denominator provenance, champion-specific gate that rejects copies of the global rate | `scripts/aramgg_feeds.py` | `test_aramgg_lane.py` |
| Atomic lane: fetch to scratch → normalize → validate → build both → validate feeds → snapshots → one journaled promotion; failure injected at seven stages leaves the data dir byte-identical; a kill mid-promotion is rolled back next run | `scripts/fetch_aramgg_stats.py` | `test_aramgg_lane.py` |
| Two clocks: transport (`fetchedAt`) vs source (`observedAt`/`dataDate`, plus `observationFirstSeenAt` carried while the same observation repeats) | `scripts/stats_freshness.py`, `check_data_freshness.py` | `test_aramgg_normalize.py`, `test_check_data_freshness.py` |
| One patch grammar (`26.19`, hotfix `26.19.1`) for Python and TS | `scripts/patch_version.py`, `src/lib/patch.ts` | `test_patch_version.py` (compares both), `stats-provenance.test.ts` |
| Both scheduled runs: `ARAMGG_DATA_API_KEY` from Actions secrets; ARAMGG first, the legacy scrape only while ARAMGG is unconfigured (exit 2), never after an ARAMGG failure | `update-data.sh`, `update-data.yml` | `test_stats_v3_lane.py` |
| Gate: the feeds, the champion catalog and the source copy (5 locales) must name one provider | — | `stats-provenance.test.ts` |

## Owner decisions (2026-09-27)

- **Next step:** the owner fixes `ARAMGG_DATA_API_KEY` (a valid `hx_live_…` key
  in the cloud environment and the Actions secret) and continues in a new
  session on `claude/verify-environment-setup-gn7soq` (PR #77). The key was
  still rejected at the end of the previous session (zero-credit `HEAD`: 401).
- **Grades:** decided only after the probe, once real ARAMGG data has been
  inspected (ARAMGG's own tiers vs history rebuilt from our snapshots). Do not
  build either path before that.
- **Rights:** the owner asks ARAMGG in writing (support@aramgg.com) to confirm
  the documented-use reading. The lane stays off in production
  (`WASFUN_ARAMGG_LANE` unset) until that answer arrives; manual
  `--enable` runs on the branch are fine.

## What the API session must do

1. ~~Read the docs; fill `CONFIRMED_CONTRACT`~~ — done (branch
   `claude/verify-environment-setup-gn7soq`): every field cites ARAMGG's
   developer docs; see the research doc's "Developer contract" section.
2. ~~Write `AramggNormalizer`~~ — done against the documented schemas
   (`config.json`, `augments.json`, `champions.json`, raw
   `data/champion-augments/{id}.json`); `scripts/test_aramgg_mapping.py` runs the
   whole lane on documented shapes. Per-champion augment win rates are not
   published on the free-plan path, so the feed says `not-published` and
   Synergy stays off.
3. **Blocked:** the configured `ARAMGG_DATA_API_KEY` is rejected (HTTP 401
   `invalid_api_key` for both documented auth headers; not in the documented
   `hx_live_…` format). Put a valid key from the developer console into the
   cloud environment and the Actions secret, start a new session, then run
   `python3 scripts/probe_aramgg.py` (≤ 3 credits, writes nothing, prints only
   non-secret facts) and, if it exits 0, `python3 scripts/fetch_aramgg_stats.py`
   (≈ 175 credits; a second run on the same `dataVersion` spends 0 and only
   stamps `checkedAt`).
4. Decide how grades work without provider history (research doc, open item 3),
   then switch the champion catalog (Home/Champions win rates, from
   `public/data/champions.json`) and the source copy to ARAMGG. The provider gate
   fails until both match. Only then set `WASFUN_ARAMGG_LANE: on` in
   `.github/workflows/update-data.yml` (with the owner's sign-off on the rights
   basis), and update CLAUDE.md's "per-champion win rates are copies" line:
   ARAMGG's are not published.
5. Only after the ARAMGG lane passes validation, build, screenshots, the kill-switch crawl and one real run: retire `scrape_arammayhem.py` / `scrape_mayhem_stats.py` as statistics writers.

