#!/usr/bin/env python3
"""Pre-staged augment removals for one patch release (26.21 plan P3).

On a release, the catalog's own signals turn an augment off only when CDragon
drops its name key, Tencent's notes list it removed, or the wiki marks it. For
26.21 that leaves 12 of the 14 leaked removals pickable until a source catches
up. A manifest lists the expected removals; from the moment the site's
structural patch reaches the manifest patch, each listed augment counts one
"release_manifest" removal source, unless real data on that patch shows it is
still offered:

- the statistics provider counts at least `undo.providerMinGames` games with it
  on the manifest patch or later, or
- Tencent's notes for the manifest patch or later list it as live.

While a manifest is active, a CDragon name-key removal of an augment it does not
list (26.21: Multishot) needs a second removed/disabled source before it wins.

Additions (owner decision 2026-10-21, "Riot list now"): a manifest may also list
the augments Riot's official notes add. The base-catalog scraper admits a listed
registry row only when its id, roster id, display name and rarity all match
(`scrape_mayhem_augments_cdragon.py`), and from the manifest patch on that row
counts one "release_manifest" live source. A listed addition that no other source
corroborates (provider games, Tencent live, a kiwi key or the wiki) within
`additions.corroborationWindowDays` of `additions.listedAt` stops counting as live
and parks as a registry candidate, mirroring the removals' auto-undo.

The manifest is reviewed data in `data/internal/augment-release-manifest.json`.
"""

from __future__ import annotations

import re
from datetime import date, datetime, timedelta

from data_paths import INTERNAL_DATA_DIR

RELEASE_MANIFEST_PATH = INTERNAL_DATA_DIR / "augment-release-manifest.json"
DEFAULT_PROVIDER_MIN_GAMES = 1000
DEFAULT_ADDITION_WINDOW_DAYS = 14

_PATCH_RE = re.compile(r"^(\d+)\.(\d+)")


def patch_key(value: object) -> tuple[int, int] | None:
    match = _PATCH_RE.match(str(value or ""))
    return (int(match.group(1)), int(match.group(2))) if match else None


def _at_or_after(value: object, target: tuple[int, int]) -> bool:
    key = patch_key(value)
    return key is not None and key >= target


def _as_date(value: object) -> date | None:
    """Calendar date of an ISO date or timestamp; None when unreadable."""
    text = str(value or "").strip()
    if not text:
        return None
    try:
        return datetime.fromisoformat(text.replace("Z", "+00:00")).date()
    except ValueError:
        return None


def provider_games(
    stats_feed: dict | None,
    augment_id: str | None,
    structural_patch: object,
    *,
    min_games: float = DEFAULT_PROVIDER_MIN_GAMES,
) -> int | None:
    """Games the statistics provider counts with an augment on the patch being played.

    None unless the feed is for the structural patch or later (a provider a
    patch behind still has games with what Riot just removed) and the row has at
    least `min_games`. Real play on the current patch is the strongest evidence
    an augment is offered, so it can undo a removal an earlier run left behind.
    """

    target = patch_key(structural_patch)
    if not augment_id or target is None or not isinstance(stats_feed, dict):
        return None
    if not _at_or_after(stats_feed.get("patch"), target):
        return None
    for row in stats_feed.get("rows") or []:
        if not isinstance(row, dict) or row.get("augmentId") != augment_id:
            continue
        games = row.get("games")
        if isinstance(games, (int, float)) and not isinstance(games, bool) and games >= min_games:
            return int(games)
    return None


def manifest_additions(manifest: dict | None) -> list[dict]:
    """The reviewed addition rows of a manifest (empty when it lists none)."""
    additions = (manifest or {}).get("additions") if isinstance(manifest, dict) else None
    rows = additions.get("rows") if isinstance(additions, dict) else None
    return [row for row in rows or [] if isinstance(row, dict) and row.get("augmentId")]


class ReleaseManifest:
    def __init__(
        self,
        manifest: dict | None,
        *,
        structural_patch: str | None,
        tencent_feed: dict | None = None,
        stats_feed: dict | None = None,
        as_of: object = None,
    ) -> None:
        manifest = manifest if isinstance(manifest, dict) else {}
        self.patch = str(manifest.get("patch") or "")
        target = patch_key(self.patch)
        self._target = target
        self.active = target is not None and _at_or_after(structural_patch, target)
        self._listed: set[str] = set()
        for row in manifest.get("removals") or []:
            if isinstance(row, dict):
                for key in (row.get("augmentId"), row.get("slug")):
                    if key:
                        self._listed.add(str(key))
        self._additions = {str(row["augmentId"]): row for row in manifest_additions(manifest)}
        additions = manifest.get("additions") if isinstance(manifest.get("additions"), dict) else {}
        self._listed_at = _as_date(additions.get("listedAt"))
        window = additions.get("corroborationWindowDays", DEFAULT_ADDITION_WINDOW_DAYS)
        self._window_days = int(window) if isinstance(window, (int, float)) else DEFAULT_ADDITION_WINDOW_DAYS
        self._as_of = _as_date(as_of)
        self._diff_needs_second_source = bool(manifest.get("cdragonDiffNeedsSecondSource"))
        undo = manifest.get("undo") if isinstance(manifest.get("undo"), dict) else {}
        min_games = undo.get("providerMinGames", DEFAULT_PROVIDER_MIN_GAMES)
        self._min_games = min_games if isinstance(min_games, (int, float)) else DEFAULT_PROVIDER_MIN_GAMES
        self._tencent = tencent_feed if isinstance(tencent_feed, dict) else {}
        self._stats = stats_feed if isinstance(stats_feed, dict) else {}

    def _is_listed(self, augment_id: str | None, slug: str | None) -> bool:
        return bool({augment_id, slug} & self._listed)

    def _undone_by(self, augment_id: str | None, slug: str | None) -> list[str]:
        assert self._target is not None
        evidence: list[str] = []
        stats_patch = self._stats.get("patch")
        if augment_id and _at_or_after(stats_patch, self._target):
            for row in self._stats.get("rows") or []:
                games = row.get("games") if isinstance(row, dict) else None
                if (
                    row.get("augmentId") == augment_id
                    and isinstance(games, (int, float))
                    and games >= self._min_games
                ):
                    evidence.append(f"provider:{stats_patch}")
                    break
        rows = self._tencent.get("augments") if isinstance(self._tencent.get("augments"), dict) else {}
        for key in (augment_id, slug):
            row = rows.get(key) if key else None
            if isinstance(row, dict):
                row_patch = row.get("patch") or self._tencent.get("patch")
                if row.get("tencent_status") == "live" and _at_or_after(row_patch, self._target):
                    evidence.append(f"tencent:{row_patch}")
                break
        return evidence

    def _addition_expires_on(self) -> date | None:
        if self._listed_at is None:
            return None
        return self._listed_at + timedelta(days=self._window_days)

    def _addition_expired(self) -> bool:
        """Past the corroboration window, by the catalog's own clock (never without one)."""
        expires_on = self._addition_expires_on()
        return expires_on is not None and self._as_of is not None and self._as_of > expires_on

    def availability_kwargs(self, augment_id: str | None, slug: str | None) -> dict:
        """Extra resolve_availability arguments for one catalog row."""
        if not self.active:
            return {}
        if self._is_listed(augment_id, slug):
            undone_by = self._undone_by(augment_id, slug)
            return {
                "release_removed": not undone_by,
                "release_signal": {"patch": self.patch, "listed": True, "undoneBy": undone_by},
            }
        kwargs: dict = {"diff_needs_second_source": self._diff_needs_second_source}
        if augment_id and augment_id in self._additions:
            corroborated_by = self._undone_by(augment_id, slug)
            expired = self._addition_expired()
            expires_on = self._addition_expires_on()
            kwargs["release_added"] = bool(corroborated_by) or not expired
            kwargs["release_signal"] = {
                "patch": self.patch,
                "listedAddition": True,
                "corroboratedBy": corroborated_by,
                "expired": expired,
                "listedAt": self._listed_at.isoformat() if self._listed_at else None,
                "expiresOn": expires_on.isoformat() if expires_on else None,
            }
        return kwargs
