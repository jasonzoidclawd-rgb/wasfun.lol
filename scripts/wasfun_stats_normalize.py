"""Own match-store payloads → NormalizedAramggBatch.

wasfun_stats_client shapes our counts exactly as AramHex publishes its own
(games and wins per champion, per champion+augment pair, per spell pair), so
every count-to-row rule is AramhexNormalizer's: global rows summed over
champions, tiers cut at TIER_SHARES, pair order smoothed. Only the release,
the provider id and the population label differ.
"""

from __future__ import annotations

from datetime import datetime, timezone

from aramgg_adapter_contract import BatchValidationError
from aramhex_normalize import AramhexNormalizer
from patch_version import parse_patch
from wasfun_stats_contract import PROVIDER

POPULATION = "wasfun/overlay"


def release(version: object) -> dict:
    """The client's release: one patch, its valid-game count and the newest counted game's time."""
    if not isinstance(version, dict) or version.get("provider") != PROVIDER:
        raise BatchValidationError(f"own release: not a {PROVIDER} release")
    patch = version.get("patch")
    try:
        major, minor, _ = parse_patch(str(patch))
    except ValueError:
        raise BatchValidationError(f"own release: patch {patch!r}") from None
    matches = version.get("matches")
    if isinstance(matches, bool) or not isinstance(matches, int) or matches < 1:
        raise BatchValidationError(f"own release: {matches!r} valid games")
    try:
        observed = datetime.fromisoformat(str(version.get("observedAt")).replace("Z", "+00:00"))
    except ValueError:
        raise BatchValidationError(f"own release: observedAt {version.get('observedAt')!r}") from None
    if observed.tzinfo is None:
        raise BatchValidationError("own release: observedAt has no zone")
    observed = observed.astimezone(timezone.utc)
    data_version = version.get("dataVersion")
    if not isinstance(data_version, str) or not data_version.startswith(f"{PROVIDER}/{major}.{minor}-"):
        raise BatchValidationError(f"own release: dataVersion {data_version!r}")
    return {"gamePatch": f"{major}.{minor}", "patch": f"{major}.{minor}", "seq": None, "path": None,
            "matches": matches, "dataVersion": data_version, "observedAt": observed.isoformat(),
            "dataDate": observed.date().isoformat()}


class WasfunNormalizer(AramhexNormalizer):
    provider = PROVIDER
    population = POPULATION

    @staticmethod
    def _release(version: object) -> dict:
        return release(version)
