"""The contract the AramHex gap lane runs with.

AramHex (github.com/czgreat/aramhex-data) publishes China-server ARAM: Mayhem
statistics as static JSON in a public GitHub repository. `latest.json` names the
newest release (`seq`, `patch`, `path`, SHA-256 per file); every release is also
tagged `data-v<seq>`, so a refresh reads one tag and never mixes two releases.
Every fact below was read from the repository's README.md, AGENTS.md and
DATA-SOURCES-16.22.md on 2026-11-06 (seq 13, 16.22, 4,145,668 valid matches).

ROLE: a gap filler only (owner decision 2026-11-06 18:21Z, "Gap filler, ship
now"). It publishes while ARAMKit has no release for Riot's current patch and
AramHex does; the moment ARAMKit publishes that patch, the ARAMKit lane takes
the feeds back. Whole feeds from one provider, never mixed row by row.

RIGHTS: AramHex's licence is CC BY-NC 4.0 ("可以自由使用、转载、改编，需注明来源，
不能商用"). The owner chose to run the lane anyway as an accepted risk (the same
footing as ARAMKit's terms risk). The permission flags below record that owner
decision so the shared contract gate lets the lane run; they are NOT a licence
or a permission from the author. `rights.basis` says so.
"""

from __future__ import annotations

from aramgg_adapter_contract import UNDOCUMENTED, AramggApiContract, AramggEndpointContract, AramggRightsContract

REPO = "czgreat/aramhex-data"
REPO_URL = f"https://github.com/{REPO}"
RAW_HOST = "https://raw.githubusercontent.com"
LATEST_URL = f"{RAW_HOST}/{REPO}/main/latest.json"
LICENCE = f"{REPO_URL}/blob/main/LICENSE"
# the attribution AGENTS.md asks for, verbatim
ATTRIBUTION = f"github.com/{REPO}"
# only the regular ruleset; event rules (first-prismatic, ...) are not comparable
MODE = "normal"

ARAMHEX_CONTRACT = AramggApiContract(
    provider="aramhex",
    transport="public-static-files",
    lane_version=1,
    authority_lineage=f"AramHex public statistics files ({REPO_URL}, tag data-v<seq>)",
    secret_env_var="none",
    developer_portal=REPO_URL,
    provider_source_claim=(
        "AramHex: China-server ARAM: Mayhem (queue 2400) live-server matches it collects itself, seven regions "
        "merged without weighting; a match counts when it is on the release's patch, lasts at least 240 s, is "
        "GameComplete and has ten players split 5 wins / 5 losses (README, DATA-SOURCES-16.22.md)"
    ),
    base_url=RAW_HOST,
    auth_location="none",
    auth_name="none",
    auth_value_format="none",
    # GitHub raw serves static files; the lane reads six per release.
    rate_limit_requests=60,
    rate_limit_window_seconds=60,
    rate_limit_scope="self-imposed: one request a second; a release is six files",
    burst_limit=UNDOCUMENTED,
    max_concurrency=UNDOCUMENTED,
    retry_after_header="none",
    rate_limit_429_behavior="the client treats 403/429 as a failed refresh (nothing promoted)",
    credit_failure_charging_semantics="none: the files are public and cost nothing",
    source_rate_scale="fraction-0-1",
    global_augment_win_rate_denominator=(
        "derived by wasfun: the sum over champions of hero_augments.json wins / games (players holding the "
        "augment at the end of the match)"
    ),
    global_augment_pick_rate_denominator=(
        "derived by wasfun: those games / (valid matches x 10), the share of player-games holding the augment"
    ),
    champion_win_rate_denominator="heroes.json wins / games",
    champion_pick_rate_denominator=(
        "derived by wasfun: heroes.json games / valid matches (sums to 1000%, as ARAMKit's does); AramHex's own "
        "pick_rate is games / (matches x 10)"
    ),
    champion_augment_win_rate_denominator="hero_augments.json {champion}{augment} wins / games",
    champion_augment_pick_rate_denominator=(
        "derived by wasfun: the pair's games / the champion's games (share of the champion's games that held "
        "the augment)"
    ),
    champion_augment_games_semantics="games is the champion+augment pair's games (the augment held at match end)",
    global_augment_suppression_semantics="an augment no champion held has no row; absent is not zero",
    champion_augment_suppression_semantics=(
        "AramHex lists thin pairs too and flags them low_sample; the rows keep their games so our own "
        "thresholds decide"
    ),
    population_region="China server (国服), seven regions merged without weighting (README)",
    population_queue="ARAM: Mayhem, queue 2400, regular ruleset (mode 'normal')",
    observation_timestamp_semantics=(
        "latest.json snapshot_at is the collection cut-off with its zone (+08:00): observedAt; dataDate is its "
        "local date. fetchedAt is when we fetched it"
    ),
    patch_semantics="latest.json patch is the League client version (16.22); the year-based patch is major + 10",
    data_version_semantics="aramhex/<clientPatch>-<mode>-seq<seq>: a new seq is a new release (tag data-v<seq>)",
    endpoints=(
        AramggEndpointContract("version", path=f"/{REPO}/main/latest.json", method="GET",
                               credits_per_request=0, max_page_size=0, pagination="none",
                               response_schema_reference="{seq, patch, mode, path, release_status (absent since data-v14), window, snapshot_at, matches, files}"),
        AramggEndpointContract("global-augment-stats",
                               path=f"/{REPO}/data-v{{seq}}/{{path}}/augments.json + hero_augments.json",
                               method="GET", credits_per_request=0, max_page_size=0, pagination="none",
                               response_schema_reference=(
                                   "augments.json {id: {name, rarity}}; hero_augments.json "
                                   "{championId: {augmentId: {games, wins, win_rate, low_sample}}}")),
        AramggEndpointContract("champion-index", path=f"/{REPO}/data-v{{seq}}/{{path}}/heroes.json",
                               method="GET", credits_per_request=0, max_page_size=0, pagination="none",
                               response_schema_reference="{championId: {name, title, games, wins, win_rate, pick_rate, rank}}"),
        AramggEndpointContract("champion-detail",
                               path=f"/{REPO}/data-v{{seq}}/{{path}}/hero_augments.json[champion] + hero_spells.json[champion]",
                               method="GET", credits_per_request=0, max_page_size=0, pagination="none",
                               response_schema_reference="the champion's slices of the two files (no extra request)"),
    ),
    rights=AramggRightsContract(
        internal_persistent_storage_allowed=True,
        public_display_of_raw_rates_allowed=True,
        derived_statistics_allowed=True,
        historical_snapshots_allowed=True,
        required_attribution=f"credit {ATTRIBUTION} (AGENTS.md); wasfun.lol names AramHex and links it on every page",
        cache_ttl_seconds="none",
        prohibited_uses=("commercial use (CC BY-NC 4.0)",),
        redistribution_terms_reference=LICENCE,
        cache_policy="files under a data-v<seq> tag never change; refetch only when latest.json names a new seq",
        basis=(
            "OWNER-ACCEPTED LICENCE RISK, NOT PERMISSION (owner decision 'Gap filler, ship now', 2026-11-06 18:21Z). "
            "AramHex is CC BY-NC 4.0, which forbids commercial use; wasfun.lol carries ads/membership plans. The lane "
            "runs only while ARAMKit has no release for Riot's current patch, credits AramHex on every page, and "
            "never exposes AramHex's raw files (no /api/v1 rows, no download). An overlay release built while the "
            "lane holds the feeds bundles the catalog's win rates (overlay/scripts/sync-data.mjs): that table is part "
            "of this accepted risk. Riot policy on augment win rates is "
            "unchanged (owner-accepted risk 7D)."
        ),
    ),
)
