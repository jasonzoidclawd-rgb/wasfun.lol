"""The contract the own-data statistics lane (wasfun) runs with.

The rows are counted from our own match store: the games wasfun.app players
upload (telemetry_matches / telemetry_participants in Supabase), read through
psql with SUPABASE_DB_URL. Nothing is fetched from another site.

ROLE (owner decision 2026-12-11, Jason: "use our own data 去重", option A
"分段換，自家為主"): stage one is a gap lane that runs before AramHex while
ARAMKit has no release for Riot's patch, whole feeds, and only once our own
games pass the readiness gate (fetch_own_stats.READY_*). ARAMKit takes the feeds
back when it publishes the patch, exactly as with AramHex. Whole feeds from one
provider, never mixed row by row (owner decisions 2026-10-27, 2026-11-06).

POPULATION: games of wasfun.app players and of the players found around them
(the snowball crawl, privacy s2Body), on whatever servers they play. The
server split is unknown for every game stored before the platform_id column
(Dec 9); it is NOT a China-server sample like ARAMKit's or AramHex's. Every
number this lane publishes is ours only: unverified (CLAUDE.md claim labels).

RIGHTS: our own data. Publishing aggregates is covered by privacy s5Body
("only de-identified aggregates are kept long-term"). Riot's policy on
augment win rates is unchanged and applies to these rows exactly as to
ARAMKit's (owner-accepted risk 7D; status quo chosen 2026-11-28).
"""

from __future__ import annotations

from aramgg_adapter_contract import UNDOCUMENTED, AramggApiContract, AramggEndpointContract, AramggRightsContract

PROVIDER = "wasfun"
SITE_URL = "https://wasfun.lol"
# a valid game: ten players, ten different champions, one winning team of five, at least 8 minutes
# (aggregate_lcu_games.py / transform.ts MIN_DURATION). Shorter games leave the win-rate tables.
MIN_DURATION_SECONDS = 480

WASFUN_CONTRACT = AramggApiContract(
    provider=PROVIDER,
    transport="own-match-store-psql",
    lane_version=1,
    authority_lineage="wasfun.lol match store (Supabase telemetry_matches + telemetry_participants, read with psql)",
    secret_env_var="SUPABASE_DB_URL",
    developer_portal=SITE_URL,
    provider_source_claim=(
        "wasfun.lol: ARAM: Mayhem games uploaded by wasfun.app players and the snowball crawl around them, any "
        "server; a game counts once (content fingerprint over duration and every player's champion, K/D/A, gold "
        "and damage) when it is on the patch, lasts at least 480 s and has ten players, ten different champions "
        "and one winning team of five"
    ),
    base_url="postgres",
    auth_location="none",
    auth_name="none",
    auth_value_format="none",
    rate_limit_requests=1,
    rate_limit_window_seconds=60,
    rate_limit_scope="self-imposed: one aggregate query per refresh",
    burst_limit=UNDOCUMENTED,
    max_concurrency=UNDOCUMENTED,
    retry_after_header="none",
    rate_limit_429_behavior="a failed query is a failed refresh (nothing promoted)",
    credit_failure_charging_semantics="none: our own database",
    source_rate_scale="fraction-0-1",
    global_augment_win_rate_denominator=(
        "the sum over champions of wins / games of players holding the augment at the end of the game"
    ),
    global_augment_pick_rate_denominator="those games / (valid games x 10)",
    champion_win_rate_denominator="the champion's wins / games in valid games",
    champion_pick_rate_denominator="the champion's games / valid games (sums to 1000%, as ARAMKit's does)",
    champion_augment_win_rate_denominator="the champion+augment pair's wins / games",
    champion_augment_pick_rate_denominator="the pair's games / the champion's games",
    champion_augment_games_semantics="games is the champion+augment pair's games (the augment held at game end)",
    global_augment_suppression_semantics="an augment no player held has no row; absent is not zero",
    champion_augment_suppression_semantics="thin pairs are kept with their games so our own thresholds decide",
    population_region="any server; the split is unknown before platform_id (2026-12-09)",
    population_queue="ARAM: Mayhem games read from the League client's match history",
    observation_timestamp_semantics=(
        "observedAt is the newest collected_at among the counted games; dataDate is its UTC date. fetchedAt is "
        "when the query ran"
    ),
    patch_semantics="telemetry_matches.patch is the year-based patch (26.24) the overlay derived from the game version",
    data_version_semantics="wasfun/<patch>-g<valid games>-<observedAt compact>: more games is a new release",
    endpoints=(
        AramggEndpointContract("version", path="aggregate query (release)", method="GET",
                               credits_per_request=0, max_page_size=0, pagination="none",
                               response_schema_reference="{provider, patch, matches, observedAt, dataVersion, quality}"),
        AramggEndpointContract("global-augment-stats", path="aggregate query (pairs, summed)", method="GET",
                               credits_per_request=0, max_page_size=0, pagination="none",
                               response_schema_reference="{augments: {rosterId: {rarity}}, heroAugments: {key: {rosterId: {games, wins}}}}"),
        AramggEndpointContract("champion-index", path="aggregate query (champions)", method="GET",
                               credits_per_request=0, max_page_size=0, pagination="none",
                               response_schema_reference="{championKey: {games, wins, rank}}"),
        AramggEndpointContract("champion-detail", path="aggregate query (one champion's slice)", method="GET",
                               credits_per_request=0, max_page_size=0, pagination="none",
                               response_schema_reference="{champion, augments, spells}"),
    ),
    rights=AramggRightsContract(
        internal_persistent_storage_allowed=True,
        public_display_of_raw_rates_allowed=True,
        derived_statistics_allowed=True,
        historical_snapshots_allowed=True,
        required_attribution="none: our own data; the site names wasfun.lol as the source while this lane holds the feeds",
        cache_ttl_seconds="none",
        prohibited_uses=("per-player or per-game output: only aggregates leave the store (privacy s5Body)",),
        redistribution_terms_reference=f"{SITE_URL}/privacy",
        cache_policy="recomputed on every Update Data run while the lane holds the feeds",
        basis=(
            "OUR OWN DATA (owner decision 2026-12-11, 'use our own data 去重'). Aggregates only; Riot policy on "
            "augment win rates is unchanged (owner-accepted risk 7D). Every rate is ours only: unverified."
        ),
    ),
)
