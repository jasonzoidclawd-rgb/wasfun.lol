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

The manifest is reviewed data in `data/internal/augment-release-manifest.json`.
"""

from __future__ import annotations

import re

from data_paths import INTERNAL_DATA_DIR

RELEASE_MANIFEST_PATH = INTERNAL_DATA_DIR / "augment-release-manifest.json"
DEFAULT_PROVIDER_MIN_GAMES = 1000

_PATCH_RE = re.compile(r"^(\d+)\.(\d+)")


def patch_key(value: object) -> tuple[int, int] | None:
    match = _PATCH_RE.match(str(value or ""))
    return (int(match.group(1)), int(match.group(2))) if match else None


def _at_or_after(value: object, target: tuple[int, int]) -> bool:
    key = patch_key(value)
    return key is not None and key >= target


class ReleaseManifest:
    def __init__(
        self,
        manifest: dict | None,
        *,
        structural_patch: str | None,
        tencent_feed: dict | None = None,
        stats_feed: dict | None = None,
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

    def availability_kwargs(self, augment_id: str | None, slug: str | None) -> dict:
        """Extra resolve_availability arguments for one catalog row."""
        if not self.active:
            return {}
        if not self._is_listed(augment_id, slug):
            return {"diff_needs_second_source": self._diff_needs_second_source}
        undone_by = self._undone_by(augment_id, slug)
        return {
            "release_removed": not undone_by,
            "release_signal": {"patch": self.patch, "listed": True, "undoneBy": undone_by},
        }
