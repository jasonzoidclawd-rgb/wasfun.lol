#!/usr/bin/env python3
"""Minimal authenticated ARAMGG probe: prove the contract before a full ingest.

Spends at most 3 credits (config.json 0, augments.json 1, champions.json 1,
one per-champion file 1; enforced by the client's credit budget) and writes
nothing. It runs the real normalizer on one champion and prints only facts
that are safe to record: endpoint, HTTP outcome, the provider's credit
headers, patch, data version, observation time, population, and how many
augments join our CDragon ids by ARAMGG's key. The key is never printed (the
client keeps it out of every message).

Usage:
    python3 scripts/probe_aramgg.py            # exit 0 = the full ingest may run
"""

from __future__ import annotations

import json
import sys

from aramgg_adapter_contract import CONFIRMED_CONTRACT, BatchValidationError, validate_normalized_batch
from aramgg_normalize import AramggNormalizer

PROBE_CREDITS = 3


def probe(client, normalizer: AramggNormalizer, identity_ctx, now=None) -> dict:
    """Fetch the four documented resources once and normalize one champion."""
    out: dict = {"endpoints": {}}
    version = client.fetch_version_payload()
    out["endpoints"]["version"] = "GET /config.json: 200"
    glob = client.fetch_global_augment_payload()
    out["endpoints"]["global-augment-stats"] = "GET /augments.json: 200"
    index = client.fetch_champion_index_payload()
    out["endpoints"]["champion-index"] = "GET /champions.json: 200"
    ranked = normalizer.champion_ids(index)
    if not ranked:
        raise BatchValidationError("champions.json lists no ranked champion")
    first = ranked[0]
    detail = client.fetch_champion_detail_payload(first)
    out["endpoints"]["champion-detail"] = f"GET /data/champion-augments/{first}.json: 200"

    # the full augment list and one champion, through the unchanged mapping
    summary = normalizer.index_summary(index, glob)
    batch = normalizer.normalize(version, glob, normalizer.restrict_index(index, first), {first: detail})
    validate_normalized_batch(batch, CONFIRMED_CONTRACT, now=now)
    obs = batch.observation
    keys = [g for g in batch.global_augments if g.source_key]
    by_key = sum(1 for g in keys if g.source_key in identity_ctx.known_ids
                 and identity_ctx.rarity_of.get(g.source_key) == g.rarity)
    champion = batch.champions[0]
    out.update({
        "patch": obs.patch, "sourcePatch": obs.source_patch, "dataVersion": obs.data_version,
        "dataDate": obs.data_date, "observedAt": obs.observed_at, "publishedAt": obs.published_at,
        "sourceDates": normalizer.report.get("sourceDates"),
        "populations": {
            "augments": sorted({g.population or "unstated" for g in batch.global_augments}),
            "augmentWinRate": sorted({g.win_rate_population or g.population or "unstated" for g in batch.global_augments}),
            "champion": champion.population,
        },
        "augments": {"listed": summary["augmentsListed"], "withStats": len(batch.global_augments),
                     "notPublished": len(normalizer.report.get("globalAugmentsNotPublished", [])),
                     "withKey": len(keys), "keyEqualsCdragonAugmentId": by_key,
                     "pickRateSumPct": round(sum(g.pick_rate_pct for g in batch.global_augments), 1)},
        "champions": {"listed": summary["championsListed"], "ranked": summary["championsRanked"],
                      "pickRateSumPct": summary["championPickRateSumPct"]},
        "sampleChampion": {"sourceId": first, "winRatePct": champion.win_rate_pct, "games": champion.games,
                           "augmentRows": len(champion.augments),
                           "winRateSemantics": sorted({r.win_rate_semantics for r in champion.augments}),
                           "firstRows": [{"augment": r.source_augment_id, "rank": r.source_rank, "tier": r.source_tier,
                                          "pickRatePct": r.pick_rate_pct, "winRatePct": r.win_rate_pct}
                                         for r in champion.augments[:3]]},
        "normalizerReport": {k: v for k, v in normalizer.report.items() if k != "sourceDates"},
    })
    return out


def main() -> int:
    from aramgg_client import AramggError, AramggHttpClient, MissingKeyError
    from augment_stats_identity import load_identity_context
    try:
        client = AramggHttpClient(CONFIRMED_CONTRACT, credit_budget=PROBE_CREDITS)
    except MissingKeyError as exc:
        print(f"probe skipped: {exc}", file=sys.stderr)
        return 2
    try:
        result = probe(client, AramggNormalizer(), load_identity_context())
    except (AramggError, BatchValidationError) as exc:
        # these messages never carry the key (the client redacts URLs and refuses malformed keys)
        error = f"{type(exc).__name__}: {exc}"
    except Exception as exc:  # anything else: its message is not vetted, so only its type is shown
        error = f"{type(exc).__name__} (details withheld)"
    else:
        print(json.dumps({"ok": True, **result, "requests": client.requests_made,
                          "providerCredits": client.provider_credits}, indent=2, ensure_ascii=False))
        return 0
    print(json.dumps({"ok": False, "error": error, "requests": client.requests_made,
                      "providerCredits": client.provider_credits}, indent=2, ensure_ascii=False))
    return 1


if __name__ == "__main__":
    sys.exit(main())
