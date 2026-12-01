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

Riot's own lists: every patch whose notes carry a Mayhem section
(`patch-metadata.json` `modeNotes.mayhem`, scraped from Riot's article) also
yields a manifest in the same shape, so a patch's new and removed augments
need no hand-made list (`riot_release_manifests`). A Riot name becomes a row
only when exactly one registry row carries that display name (and, for an
addition, that rarity); anything else is reported, never guessed. The
base-catalog scraper writes them to `augment-riot-releases.json`;
`ReleaseManifests` reads the reviewed manifest and those together, the newest
patch that lists an augment deciding for it.
"""

from __future__ import annotations

import re
from datetime import date, datetime, timedelta

from data_paths import INTERNAL_DATA_DIR

RELEASE_MANIFEST_PATH = INTERNAL_DATA_DIR / "augment-release-manifest.json"
RIOT_RELEASES_PATH = INTERNAL_DATA_DIR / "augment-riot-releases.json"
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


def provider_covers_patch(stats_feed: dict | None, structural_patch: object) -> bool:
    """Whether the provider's statistics are for the patch being played and have rows.

    Only then does a missing row say anything: a feed a patch behind, or an
    empty one, is silent about every augment alike.
    """

    target = patch_key(structural_patch)
    return (
        target is not None
        and isinstance(stats_feed, dict)
        and _at_or_after(stats_feed.get("patch"), target)
        and bool(stats_feed.get("rows"))
    )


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


def _name_key(value: object) -> str:
    return re.sub(r"[^0-9a-z]+", "", str(value or "").lower())


def riot_release_manifests(
    patch_metadata: dict | None,
    registry_rows: list[dict],
) -> tuple[list[dict], dict]:
    """One manifest per patch whose Riot notes list Mayhem augments.

    `registry_rows` are CommunityDragon roster rows reduced to
    {"augmentNameId", "id", "name", "rarity"} (rarity already normalized).
    Returns (manifests, report); the report names every listed augment that
    found no single registry row, so a gap is visible rather than guessed.
    """
    by_name: dict[str, list[dict]] = {}
    for row in registry_rows:
        key = _name_key(row.get("name"))
        if key and row.get("augmentNameId"):
            by_name.setdefault(key, []).append(row)

    manifests: list[dict] = []
    report: dict[str, dict] = {}
    for entry in (patch_metadata or {}).get("patches") or []:
        if not isinstance(entry, dict):
            continue
        mayhem = ((entry.get("modeNotes") or {}).get("mayhem")) if isinstance(entry.get("modeNotes"), dict) else None
        patch = str(entry.get("version") or "")
        if not isinstance(mayhem, dict) or patch_key(patch) is None:
            continue
        unmatched: list[dict] = []
        additions: list[dict] = []
        for listed in mayhem.get("newAugments") or []:
            name = listed.get("name") if isinstance(listed, dict) else listed
            rarity = listed.get("rarity") if isinstance(listed, dict) else None
            # No rarity in the notes (26.22): the display name alone must pick exactly one row.
            candidates = [
                row for row in by_name.get(_name_key(name), [])
                if rarity is None or row.get("rarity") == rarity
            ]
            ids = {str(row["augmentNameId"]) for row in candidates}
            if len(candidates) != 1 or len(ids) != 1:
                unmatched.append({"kind": "added", "name": name, "rarity": rarity, "registryRows": len(candidates)})
                continue
            row = candidates[0]
            additions.append({
                "augmentId": str(row["augmentNameId"]),
                "rosterId": row.get("id"),
                "name": str(row.get("name") or ""),
                "rarity": rarity or row.get("rarity"),
                "listedName": name,
            })
        removals: list[dict] = []
        for listed in mayhem.get("removedAugments") or []:
            name = listed.get("name") if isinstance(listed, dict) else listed
            ids = {str(row["augmentNameId"]) for row in by_name.get(_name_key(name), [])}
            if len(ids) != 1:
                unmatched.append({"kind": "removed", "name": name, "registryIds": sorted(ids)})
                continue
            removals.append({"augmentId": ids.pop(), "listedName": name})
        if not additions and not removals:
            if unmatched:
                report[patch] = {"unmatched": unmatched}
            continue
        listed_at = _as_date(entry.get("publishedAt"))
        manifests.append({
            "schemaVersion": 1,
            "patch": patch,
            "source": "riot-notes",
            "sourceUrl": entry.get("sourceUrl") or "",
            "cdragonDiffNeedsSecondSource": True,
            "undo": {"providerMinGames": DEFAULT_PROVIDER_MIN_GAMES},
            "additions": {
                "listedAt": listed_at.isoformat() if listed_at else None,
                "corroborationWindowDays": DEFAULT_ADDITION_WINDOW_DAYS,
                "rows": additions,
            },
            "removals": removals,
        })
        report[patch] = {"additions": len(additions), "removals": len(removals), "unmatched": unmatched}
    manifests.sort(key=lambda manifest: patch_key(manifest["patch"]) or (0, 0))
    return manifests, report


def as_manifest_list(manifests: dict | list | None) -> list[dict]:
    """A single manifest, a list of them, or the scraper's riot-releases file, as a list."""
    if isinstance(manifests, dict):
        if isinstance(manifests.get("manifests"), list):
            return [m for m in manifests["manifests"] if isinstance(m, dict)]
        return [manifests]
    return [m for m in manifests or [] if isinstance(m, dict)]


def manifest_introductions(manifests: dict | list | None) -> dict[str, str]:
    """{augment id: the earliest patch a manifest lists it as added}."""
    introduced: dict[str, str] = {}
    for manifest in as_manifest_list(manifests):
        patch = str(manifest.get("patch") or "")
        key = patch_key(patch)
        if key is None:
            continue
        for row in manifest_additions(manifest):
            augment_id = str(row["augmentId"])
            current = introduced.get(augment_id)
            if current is None or key < (patch_key(current) or key):
                introduced[augment_id] = patch
    return introduced


def manifest_latest_additions(manifests: dict | list | None) -> dict[str, str]:
    """{augment id: the newest patch a manifest lists it as added}.

    Riot's notes date the site's "added in" label: an augment a later patch's
    notes list as new again (it shipped but was not playable yet) moves with it.
    """
    latest: dict[str, str] = {}
    for manifest in as_manifest_list(manifests):
        patch = str(manifest.get("patch") or "")
        key = patch_key(patch)
        if key is None:
            continue
        for row in manifest_additions(manifest):
            augment_id = str(row["augmentId"])
            current = latest.get(augment_id)
            if current is None or key > (patch_key(current) or key):
                latest[augment_id] = patch
    return latest


class ReleaseManifests:
    """Several release manifests read together (the reviewed one and Riot's lists).

    For one augment, the newest active manifest that lists it decides (a patch
    that adds back what an older one removed wins). A CDragon-diff removal
    needs a second source while any active manifest asks for it.
    """

    def __init__(self, manifests: dict | list | None, **kwargs: object) -> None:
        self._manifests = sorted(
            (ReleaseManifest(manifest, **kwargs) for manifest in as_manifest_list(manifests)),
            key=lambda manifest: manifest._target or (0, 0),
            reverse=True,
        )

    @property
    def active(self) -> bool:
        return any(manifest.active for manifest in self._manifests)

    def availability_kwargs(self, augment_id: str | None, slug: str | None) -> dict:
        active = [manifest for manifest in self._manifests if manifest.active]
        if not active:
            return {}
        needs_second = any(manifest._diff_needs_second_source for manifest in active)
        for manifest in active:
            kwargs = manifest.availability_kwargs(augment_id, slug)
            if "release_signal" in kwargs:
                if "diff_needs_second_source" in kwargs:
                    kwargs["diff_needs_second_source"] = needs_second
                return kwargs
        return {"diff_needs_second_source": needs_second}
