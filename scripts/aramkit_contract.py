"""The contract the ARAMKit statistics lane runs with.

ARAMKit (aramkit.com) publishes its statistics as static, keyless JSON files
under https://data.aramkit.com/{dataPath}/stats/{all|high}/…, served with
`access-control-allow-origin: *` and immutable caching. There is no developer
API and no documentation: every fact below was read from ARAMKit's own pages
and files on 2026-10-13 (docs/research/2026-10-13-aramkit-lane.md), and
anything it does not state stays stated as such.

RIGHTS: ARAMKit's terms (https://aramkit.com/en-US/terms) prohibit
"high-frequency automation, bulk scraping" and say "You may not copy the
overall brand, pages, or data product and represent it as an official source
without permission". The owner chose to switch the statistics lane to ARAMKit
anyway ("Switch now", decision card 2026-10-13 22:03Z). The permission flags
below record that owner decision so the shared contract gate lets the lane run;
they are NOT a licence or a permission from ARAMKit. `rights.basis` says so.
"""

from __future__ import annotations

from aramgg_adapter_contract import UNDOCUMENTED, AramggApiContract, AramggEndpointContract, AramggRightsContract

SITE_URL = "https://aramkit.com"
DATA_HOST = "https://data.aramkit.com"
TERMS = "https://aramkit.com/en-US/terms"
# the "all brackets" population; "high" is ARAMKit's high bracket (a fixed 25% of matches)
BRACKET = "all"
HIGH_BRACKET = "high"
NOT_DEFINED = "denominator not defined by ARAMKit"

ARAMKIT_CONTRACT = AramggApiContract(
    provider="aramkit",
    transport="public-static-files",
    lane_version=1,
    authority_lineage=f"ARAMKit public statistics files ({DATA_HOST})",
    secret_env_var="none",
    developer_portal=SITE_URL,
    provider_source_claim=(
        "ARAMKit: 'Data comes from match samples, public game resources, and automated processing' (terms). "
        "It names no server or region for its statistics; its zh-CN MMR page covers '国服全大区' (every China "
        "server region), so the matches are most likely China-server matches (inferred, not stated)"
    ),
    base_url=DATA_HOST,
    auth_location="none",
    auth_name="none",
    auth_value_format="none",
    # No rate is published. The client is sequential and paced to one request a second.
    rate_limit_requests=60,
    rate_limit_window_seconds=60,
    rate_limit_scope="self-imposed: ARAMKit publishes no rate limit; the lane paces itself to 1 request/second",
    burst_limit=UNDOCUMENTED,
    max_concurrency=UNDOCUMENTED,
    retry_after_header="none",
    rate_limit_429_behavior="undocumented; the client treats 429 as a failed refresh (nothing promoted)",
    credit_failure_charging_semantics="none: the files are public and cost nothing",
    # champion-rankings.json: {"winRate":0.4878,"pickRate":0.0327}
    source_rate_scale="fraction-0-1",
    global_augment_win_rate_denominator="augment-rankings.json rows[].winRate over rows[].sampleCount games",
    global_augment_pick_rate_denominator=f"augment-rankings.json rows[].pickRate; {NOT_DEFINED}",
    champion_win_rate_denominator="champion-rankings.json rows[].winRate over rows[].sampleCount games",
    champion_pick_rate_denominator=(
        "champion-rankings.json rows[].pickRate: champion games / matches (the 173 rates sum to 1000%, "
        "and sampleCount sums to 10 x the version's allMatches; checked 2026-10-13 on 16.19)"
    ),
    champion_augment_win_rate_denominator=(
        "champion-details/{id}.json augments.all[].winRate over augments.all[].sampleCount games of the "
        "champion with that augment"
    ),
    champion_augment_pick_rate_denominator=(
        f"champion-details/{{id}}.json augments.all[].pickRate: the augment's share of the champion's "
        f"augment picks (sums to ~350% over a champion's rows, ~100% within one stage); {NOT_DEFINED} beyond that"
    ),
    champion_augment_games_semantics=(
        "sampleCount is the champion+augment pair's games; the per-stage rows (augments.stages['1'..'4']) split "
        "it by the pick the augment was taken at"
    ),
    global_augment_suppression_semantics="rows under ARAMKit's own threshold are absent, not zero",
    champion_augment_suppression_semantics=(
        "ARAMKit drops thin pairs (smallest all-stage row seen: 240 games; per-stage rows down to ~50) and "
        "warns under 200 games; absent rows are not zero"
    ),
    population_region=(
        "not stated by ARAMKit; most likely the China server (its MMR page covers '国服全大区'), unverified"
    ),
    population_queue="ARAM: Mayhem (ARAMKit is an ARAM Mayhem statistics site; no queue id is named)",
    observation_timestamp_semantics=(
        "the dataPath names the release date (data/{clientPatch}-{YYYYMMDD}-{hash}); no time of day or zone, "
        "so observedAt stays null and dataDate is that date. fetchedAt is when we fetched it"
    ),
    patch_semantics=(
        "the dataPath's patch is the League client version (16.20); the year-based patch is client major + 10 "
        "and the minor (16.20 -> 26.20), as for ARAMGG"
    ),
    data_version_semantics="the dataPath itself (data/16.20-20261013-cc5824b85cfd): a new path is a new release",
    endpoints=(
        AramggEndpointContract("version", path="/en-US (aramkit.com page config: the dataPath list)", method="GET",
                               credits_per_request=0, max_page_size=0, pagination="none",
                               response_schema_reference="aramKitDataVersions in the page config"),
        AramggEndpointContract("global-augment-stats", path=f"/{{dataPath}}/stats/{BRACKET}/augment-rankings.json",
                               method="GET", credits_per_request=0, max_page_size=0, pagination="none",
                               response_schema_reference="{rows: [{id, rank, tier, sampleCount, winRate, pickRate}]}"),
        AramggEndpointContract("champion-index", path=f"/{{dataPath}}/stats/{BRACKET}/champion-rankings.json",
                               method="GET", credits_per_request=0, max_page_size=0, pagination="none",
                               response_schema_reference=(
                                   "{rows: [{id, rank, tier, sampleCount, winRate, pickRate, blueWinRate, "
                                   "redWinRate}]}")),
        AramggEndpointContract("champion-detail",
                               path=f"/{{dataPath}}/stats/{BRACKET}/champion-details/{{source_champion_id}}.json",
                               method="GET", credits_per_request=0, max_page_size=0, pagination="none",
                               response_schema_reference=(
                                   "{champion, summoners, skills, augments: {all: [...], stages: {'1'..'4': [...]}}, "
                                   "augmentCombinations, items, builds}")),
    ),
    rights=AramggRightsContract(
        internal_persistent_storage_allowed=True,
        public_display_of_raw_rates_allowed=True,
        derived_statistics_allowed=True,
        historical_snapshots_allowed=True,
        required_attribution="none stated; wasfun.lol credits ARAMKit (aramkit.com) as its source on every page",
        cache_ttl_seconds="none",
        prohibited_uses=(
            "high-frequency automation, bulk scraping (Terms)",
            "copying the overall brand, pages, or data product and representing it as an official source "
            "without permission (Terms)",
        ),
        redistribution_terms_reference=TERMS,
        cache_policy="files under a dataPath are immutable; refetch only when a new dataPath appears",
        basis=(
            "OWNER-ACCEPTED TERMS RISK, NOT PERMISSION OR A LICENCE (owner decision 'Switch now', 2026-10-13 "
            "22:03Z). ARAMKit's terms prohibit bulk scraping and copying its data product; the lane reads every "
            "champion file once per new release, paced, with an identifying User-Agent, credits ARAMKit on every "
            "page, and never exposes ARAMKit's raw or bulk data on the site (no /api/v1 rows, no download). The overlay "
            "installer bundles the catalog's champion and augment win rates at release build time "
            "(overlay/scripts/sync-data.mjs), as it does for ARAMGG (ledger #21 addendum): that table is part of "
            "this accepted risk. ARAMKit can block the lane at any time; a failed refresh keeps the last feeds. "
            "Riot policy on augment win rates is unchanged (owner-accepted risk 7D)."
        ),
    ),
)
