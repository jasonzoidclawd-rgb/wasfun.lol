#!/usr/bin/env python3
"""Switch the champion and augment catalogs' statistics to the promoted production provider's feeds.

Owner decision 2026-10-07 ("Full switch"): once ARAMGG's feeds are promoted,
champion win rate, pick rate, tier and rank come from ARAMGG too, and
meta.json names it. The same holds for ARAMKit (owner decision "Switch now",
2026-10-13; an owner-accepted terms risk, see aramkit_contract.py), so no page shows one provider's champion numbers beside
the other's augment numbers. Whole catalog, never row by row: a champion
ARAMGG does not list gets null statistics, not arammayhem's.

The provider's champion tier is 1 (strongest) to 5 (weakest) in the feed
(ARAMGG's own numbers; ARAMKit's S..D letters, in order); it maps in order onto
the catalog's five letters. Rank is the provider's own (`sourceRank`; ARAMKit orders by a confidence-adjusted
win rate, so a thin sample sits lower than its raw win rate suggests). A feed without it falls back to tier,
then win rate.

The same holds for the catalog's augment win rates (augments.json, read by the
Oracle score and the damage sim): with ARAMGG's augment feed promoted, every
row's win_rate and its provenance come from that feed, and the win-rate feed
the catalog cites is rewritten from it, so no score mixes two providers.

A no-op while the build feed is arammayhem's (the legacy lane still owns the
catalog then). Reads and writes data/internal only; export_public_catalog.py
publishes the result.
"""

from __future__ import annotations

import json
import os
import sys

from data_paths import INTERNAL_DATA_DIR

# data/internal, or MAYHEM_DATA_DIR for an isolated run (the repo's one convention)
DATA_DIR = INTERNAL_DATA_DIR

# the providers whose promoted feeds own the catalog, and the source meta.json names
PROVIDERS = {
    "aramgg": {"name": "ARAMGG", "url": "https://aramgg.com"},
    "aramkit": {"name": "ARAMKit", "url": "https://aramkit.com"},
    # the gap filler while ARAMKit has no release for Riot's patch (aramhex_contract.py)
    "aramhex": {"name": "AramHex", "url": "https://github.com/czgreat/aramhex-data"},
    # our own deduplicated games, a gap lane before AramHex (wasfun_stats_contract.py, owner decision 2026-12-11)
    "wasfun": {"name": "wasfun.lol", "url": "https://wasfun.lol"},
}
TIER_BY_SOURCE_TIER = {1: "S+", 2: "S", 3: "A", 4: "B", 5: "C"}
STAT_FIELDS = ("tier", "rank", "win_rate", "pick_rate")


def _read(name: str) -> dict:
    return json.loads((DATA_DIR / name).read_text(encoding="utf-8"))


def _write(name: str, value: dict) -> None:
    path = DATA_DIR / name
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp, path)


def switch_catalog(build: dict, catalog: dict) -> dict:
    feed = build.get("champions") or {}
    ranked = sorted(
        (slug for slug, c in feed.items() if c.get("sourceTier") in TIER_BY_SOURCE_TIER),
        key=lambda slug: (feed[slug]["sourceTier"], -(feed[slug].get("winRate") or 0), slug),
    )
    rank = {slug: i for i, slug in enumerate(ranked, start=1)}
    # the provider's own rank wins whenever the whole feed carries one; a partial set would collide with the fallback
    own = {slug: feed[slug].get("sourceRank") for slug in ranked}
    if all(isinstance(r, int) and not isinstance(r, bool) for r in own.values()) and len(set(own.values())) == len(own):
        rank = own
    rows = []
    for row in catalog.get("champions", []):
        c = feed.get(row.get("slug"))
        stats = {
            "tier": TIER_BY_SOURCE_TIER.get(c.get("sourceTier")) if c else None,
            "rank": rank.get(row.get("slug")),
            "win_rate": c.get("winRate") if c else None,
            "pick_rate": c.get("pickRate") if c else None,
        }
        rows.append({**row, **stats})
    return {**catalog, "patch": build["patch"], "scraped_at": build["fetchedAt"], "champions": rows}


def switch_augment_win_rates(stats: dict, augments: dict, winrate_feed: dict,
                             provider: str = "aramgg") -> tuple[dict, dict]:
    win_rates: dict[str, float] = {}
    for row in stats.get("rows", []):
        if row.get("augmentId") and isinstance(row.get("winRate"), (int, float)):
            win_rates.setdefault(row["augmentId"], row["winRate"])
    rows = []
    for row in augments.get("augments", []):
        win_rate = win_rates.get(row.get("augmentId")) if row.get("augmentId") else None
        provenance = {**(row.get("provenance") or {}),
                      "win_rate": f"{provider}:augment-stats-feed" if win_rate is not None
                      else f"{provider}:augment-stats-feed:null"}
        rows.append({**row, "win_rate": win_rate, "provenance": provenance})
    covered = sum(1 for r in rows if r["win_rate"] is not None)
    # augments.json is assembled before this step from the previous meta.json, so it carries the previous
    # patch; the provider's feed names the patch these win rates belong to
    catalog = {**augments, "augments": rows, "patch": stats.get("patch") or augments.get("patch"),
               "counts": {**(augments.get("counts") or {}), "winRateCoverage": covered}}
    ids = {r.get("augmentId") for r in rows if r.get("augmentId")}
    feed = {
        **winrate_feed,
        "source": provider,
        "generated_at": stats["fetchedAt"],
        "win_rates": {k: v for k, v in win_rates.items() if k in ids},
        "missingAugmentIds": sorted(i for i in ids if i not in win_rates),
        "unmatched": [],
        "counts": {"sourceRows": len(stats.get("rows", [])), "matchedAugmentIds": covered,
                   "baseCatalogAugmentIds": len(ids), "missingWinRateAugmentIds": len(ids) - covered},
        "notes": [f"Rewritten from {PROVIDERS[provider]['name']}'s promoted augment-stats-feed "
                  "(scripts/champion_catalog_provider.py); "
                  "CDragon remains augment definition authority."],
    }
    return catalog, feed


def main() -> int:
    build = _read("champion-build-feed.json")
    provider = (build.get("provenance") or {}).get("provider")
    if provider not in PROVIDERS:
        print("champion catalog: build feed is not a production provider's; the legacy catalog stands")
        return 0
    name = PROVIDERS[provider]["name"]
    catalog = switch_catalog(build, _read("champions.json"))
    _write("champions.json", catalog)
    _write("meta.json", {"patch": build["patch"], "scraped_at": build["fetchedAt"], "source": PROVIDERS[provider]["url"]})
    stats = _read("augment-stats-feed.json")
    # both feeds from one provider, or the catalog's augment win rates stay as they are (never mixed)
    if (stats.get("provenance") or {}).get("provider") == provider:
        augments, feed = switch_augment_win_rates(stats, _read("augments.json"), _read("augment-winrate-feed.json"),
                                                  provider)
        _write("augments.json", augments)
        _write("augment-winrate-feed.json", feed)
        print(f"augment catalog: {name} win rates on {augments['counts']['winRateCoverage']} augments")
    listed = sum(1 for r in catalog["champions"] if r["win_rate"] is not None)
    print(f"champion catalog: {name} {build['patch']}, {listed}/{len(catalog['champions'])} champions with statistics")
    return 0


if __name__ == "__main__":
    sys.exit(main())
