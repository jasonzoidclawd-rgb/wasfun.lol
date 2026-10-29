#!/usr/bin/env python3
"""Has Riot, CommunityDragon or ARAMKit moved past what main last published?

The scheduled refreshes run on the clock (22:00 and 10:00 UTC), so a patch
that lands between them waits up to half a day, longer when GitHub delays the
schedule. `patch-watch.yml` runs this hourly on the Mac runner and starts
`Update Data` only when one of these sources moved:

  riot      — the newest patch-notes article is newer than the published
              structural patch (`pipeline-status.json` `structural.patch`), or,
              for the published patch, its "Mid-Patch Updates" section differs
              from the one on the published card (`patch-notes.json`
              `midPatchUpdates.digest`). Riot edits after-release changes into
              the same article without a new date, and some of them are
              server-side, so the game files never show them.
  cdragon   — CommunityDragon `latest` serves a different game build than the
              committed live snapshots (`cdragon-*-latest.json`
              `source_version`). Any difference counts: a same-patch rebuild
              is a hotfix, and the snapshots only move when a refresh promotes.
  aramkit   — aramkit.com's page names a newer statistics release (dataPath)
              than the one our augment feed carries (`augment-stats-feed.json`
              `dataVersion`). One page read, only every third hour: ARAMKit's
              terms ban high-frequency automation, and it publishes about once
              a day, so a new release still lands within about three hours
              instead of waiting for the next scheduled refresh.

A source that cannot be read is reported and never triggers a refresh on its
own: an outage is not an update. Always exits 0; the JSON verdict on stdout is
the result.
"""

from __future__ import annotations

import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable

ROOT = Path(__file__).resolve().parent.parent
PUBLIC_DIR = ROOT / "public" / "data"
INTERNAL_DIR = ROOT / "data" / "internal"
SNAPSHOT_TYPES = ("augment", "champion", "item")
REPEAT_WINDOW = timedelta(hours=6)
ARAMKIT_EVERY_HOURS = 3


def _read_json(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None


def published_patch(public_dir: Path = PUBLIC_DIR) -> str | None:
    data = _read_json(public_dir / "pipeline-status.json")
    patch = ((data or {}).get("structural") or {}).get("patch") if isinstance(data, dict) else None
    return patch if isinstance(patch, str) and patch else None


def published_midpatch(patch: str | None, public_dir: Path = PUBLIC_DIR) -> str | None:
    """The digest of Riot's mid-patch section on the published card for `patch`, if it has one."""
    data = _read_json(public_dir / "patch-notes.json")
    for card in (data or {}).get("patches") or [] if isinstance(data, dict) else []:
        if isinstance(card, dict) and card.get("version") == patch:
            digest = (card.get("midPatchUpdates") or {}).get("digest")
            return digest if isinstance(digest, str) and digest else None
    return None


def published_builds(internal_dir: Path = INTERNAL_DIR) -> set[str]:
    builds: set[str] = set()
    for entity_type in SNAPSHOT_TYPES:
        data = _read_json(internal_dir / f"cdragon-{entity_type}-latest.json")
        version = data.get("source_version") if isinstance(data, dict) else None
        if isinstance(version, str) and version:
            builds.add(version)
    return builds


def published_aramkit(internal_dir: Path = INTERNAL_DIR) -> str | None:
    data = _read_json(internal_dir / "augment-stats-feed.json")
    version = data.get("dataVersion") if isinstance(data, dict) else None
    return version if isinstance(version, str) and version else None


def aramkit_due(now: datetime) -> bool:
    return now.hour % ARAMKIT_EVERY_HOURS == 0


def aramkit_is_newer(published: str | None, upstream: str | None) -> bool:
    from aramkit_normalize import DATA_PATH_RE, newest_data_path

    if not upstream or DATA_PATH_RE.fullmatch(upstream) is None:
        return False
    if not published or DATA_PATH_RE.fullmatch(published) is None:
        # The feed came from another provider (or none): any ARAMKit release is news.
        return True
    return upstream != published and newest_data_path([published, upstream]) == upstream


def riot_is_newer(published: str | None, upstream: str | None) -> bool:
    if not upstream:
        return False
    if not published:
        return True
    from patch_version import compare_patches

    try:
        return compare_patches(published, upstream) < 0
    except ValueError:
        # A label the grammar cannot order (e.g. "26.21b") is still news when
        # it differs from what we published.
        return published != upstream


def decide(
    *,
    published: str | None,
    builds: set[str],
    riot_patch: str | None,
    cdragon_build: str | None,
    aramkit_published: str | None = None,
    aramkit_release: str | None = None,
    riot_updates: str | None = None,
    published_updates: str | None = None,
) -> dict[str, Any]:
    reasons: list[str] = []
    signals: list[str] = []
    if riot_is_newer(published, riot_patch):
        reasons.append(f"riot: patch notes {riot_patch} newer than published {published}")
        signals.append(f"riot {riot_patch}")
    elif riot_patch and riot_patch == published and riot_updates and riot_updates != published_updates:
        reasons.append(f"riot: patch {riot_patch} mid-patch updates {riot_updates} differ from published {published_updates or 'none'}")
        signals.append(f"riot {riot_patch} mid-patch {riot_updates}")
    if cdragon_build and builds != {cdragon_build}:
        shown = ", ".join(sorted(builds)) or "none"
        reasons.append(f"cdragon: latest build {cdragon_build} differs from snapshots ({shown})")
        signals.append(f"cdragon {cdragon_build.split('+', 1)[0]}")
    if aramkit_is_newer(aramkit_published, aramkit_release):
        reasons.append(f"aramkit: release {aramkit_release} newer than published {aramkit_published}")
        signals.append("aramkit " + "-".join(aramkit_release.removeprefix("data/").split("-")[:2]))
    return {
        "refresh": bool(reasons),
        "reasons": reasons,
        # Names the change, not the time: the watcher starts one refresh per
        # signature, so Riot's notes (a day early) never hold back the game
        # files' roll, and a change that keeps failing retries only slowly.
        "signature": "; ".join(signals),
        "published_patch": published,
        "published_builds": sorted(builds),
        "riot_patch": riot_patch,
        "riot_updates": riot_updates,
        "published_updates": published_updates,
        "cdragon_build": cdragon_build,
        "aramkit_published": aramkit_published,
        "aramkit_release": aramkit_release,
    }


def fetch_riot_patch() -> tuple[str | None, str | None]:
    """The newest article's patch and the digest of its Mid-Patch Updates (None without one)."""
    import scrape_patch_notes

    paths = scrape_patch_notes.discover_patch_paths(1)
    if not paths:
        return None, None
    patch = scrape_patch_notes.patch_version(paths[0])
    try:
        updates = scrape_patch_notes.extract_midpatch_updates(scrape_patch_notes.fetch(paths[0]))
    except Exception:  # noqa: BLE001 - an unreadable article only hides the section, never the patch
        return patch, None
    return patch, (updates or {}).get("digest")


def fetch_cdragon_build() -> str | None:
    from cdragon_patch_pipeline import _cdragon_base, _fetch_json, _metadata_version

    return _metadata_version(_fetch_json(f"{_cdragon_base('latest')}/content-metadata.json"))


def fetch_aramkit_release() -> str | None:
    from aramkit_client import AramkitHttpClient

    return AramkitHttpClient().fetch_version_payload()["dataPath"]


def _attempt(read: Callable[[], Any], label: str, errors: list[str]) -> Any:
    try:
        return read()
    except Exception as exc:  # noqa: BLE001 - any failure means "unknown", never "changed"
        errors.append(f"{label}: {type(exc).__name__}: {exc}")
        return None


def main(
    *,
    fetch_riot: Callable[[], tuple[str | None, str | None] | str | None] = fetch_riot_patch,
    fetch_cdragon: Callable[[], str | None] = fetch_cdragon_build,
    fetch_aramkit: Callable[[], str | None] = fetch_aramkit_release,
    now: datetime | None = None,
    public_dir: Path = PUBLIC_DIR,
    internal_dir: Path = INTERNAL_DIR,
) -> dict[str, Any]:
    errors: list[str] = []
    aramkit_release = None
    if aramkit_due(now or datetime.now(timezone.utc)):
        aramkit_release = _attempt(fetch_aramkit, "aramkit", errors)
    published = published_patch(public_dir)
    riot = _attempt(fetch_riot, "riot", errors)
    # A reader may give the patch alone: then the section is unknown, never "changed".
    riot_patch, riot_updates = riot if isinstance(riot, tuple) else (riot, None)
    verdict = decide(
        published=published,
        builds=published_builds(internal_dir),
        riot_patch=riot_patch,
        riot_updates=riot_updates,
        published_updates=published_midpatch(riot_patch, public_dir),
        cdragon_build=_attempt(fetch_cdragon, "cdragon", errors),
        aramkit_published=published_aramkit(internal_dir),
        aramkit_release=aramkit_release,
    )
    verdict["errors"] = errors
    return verdict


def started_recently(
    runs: list[dict[str, Any]],
    signature: str,
    now: datetime | None = None,
) -> bool:
    """Did a dispatched Update Data run for this signature start in the window?

    `runs` is `gh run list --json createdAt,displayTitle`; Update Data's
    run-name puts the dispatch reason in parentheses after its name.
    """
    cutoff = (now or datetime.now(timezone.utc)) - REPEAT_WINDOW
    for run in runs:
        if f"({signature})" not in str(run.get("displayTitle", "")):
            continue
        try:
            created = datetime.fromisoformat(str(run.get("createdAt", "")).replace("Z", "+00:00"))
        except ValueError:
            continue
        if created > cutoff:
            return True
    return False


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "--started-recently":
        # Usage: --started-recently runs.json, with the signature on stdin.
        runs = json.loads(Path(sys.argv[2]).read_text(encoding="utf-8"))
        print("yes" if started_recently(runs, sys.stdin.read().strip()) else "no")
    else:
        json.dump(main(), sys.stdout, indent=2)
        sys.stdout.write("\n")
