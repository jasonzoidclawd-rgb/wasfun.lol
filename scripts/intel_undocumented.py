#!/usr/bin/env python3
"""What the game files changed that Riot's notes did not say (intel pipeline, stage 2).

Two of our own records already exist for every patch: the CommunityDragon diffs
between client builds (`data/internal/patch-events.json`, written within the hour
the files move: patch-watch.yml → update-data.yml) and the augments Riot's
ARAM: Mayhem section names (`data/internal/changed-augments.json`). This joins
them, augment by augment, and writes `data/internal/undocumented-changes.json`.

Each CommunityDragon augment change gets `riot`, what Riot's article says about it:

- "listed":      named under Augments (with Riot's own lines), or in Riot's list
                 of new / removed augments for an addition / removal;
- "bugfix":      named only in a Bugfixes bullet (the values still changed: 26.23
                 Fire Fox's damage formula moved under "incorrect damage tooltips");
- "mid-patch":   named in the article's Mid-Patch Updates;
- "not-listed":  the Mayhem section was read and names it nowhere;
- "unknown":     the section was not read yet, or one of its names matched no
                 augment and could be this one. Never shown as "not listed"
                 (CLAUDE.md "Claims about correctness" 4: a gap, not a default).

Riot-listed balance changes with no file change are kept too (`listedNotInFiles`):
either the value lives outside the client files (server-side, or CommunityDragon
does not carry it), or the change did not ship.

What this does NOT know: whether a changed value is the one the game uses. A
tooltip calculation can change while the damage does not (or the reverse); only a
measurement in game settles that, so every row says `inGame: "untested"`.

Usage: python3 scripts/intel_undocumented.py [--check]
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

from augment_stats_identity import norm
from changed_augments import bare_token as _bare
from data_paths import INTERNAL_DATA_DIR

CHANGED_PATH = INTERNAL_DATA_DIR / "changed-augments.json"
EVENTS_PATH = INTERNAL_DATA_DIR / "patch-events.json"
CATALOG_PATH = INTERNAL_DATA_DIR / "augments.json"
METADATA_PATH = INTERNAL_DATA_DIR / "patch-metadata.json"
OUT_PATH = INTERNAL_DATA_DIR / "undocumented-changes.json"

FILE_KINDS = ("numeric", "text", "rarity", "added", "removed")
RIOT_VALUES = ("listed", "bugfix", "mid-patch", "not-listed", "unknown")
# CommunityDragon augment snapshots carry spell values and formulas since
# 2026-11-15 (commit 60e8384, "keep champion spell numbers ... name {hash} keys"),
# so 26.23 is the first patch whose augment VALUE changes we can see. For an
# earlier patch, a Riot-listed change with no file event is a gap in our record,
# not evidence that the change did not ship.
VALUE_DIFF_SINCE = (26, 23)


def _catalog_index(catalog: dict) -> dict[str, dict]:
    return {a["augmentId"]: a for a in catalog.get("augments", []) if a.get("augmentId")}


def _mid_patch_names(metadata: dict, patch: str) -> set[str]:
    entry = next((p for p in metadata.get("patches", []) if p.get("version") == patch), {})
    names = set()
    for update in (entry.get("midPatchUpdates") or {}).get("entries", []) or []:
        for change in update.get("changes", []) or []:
            if change.get("name"):
                names.add(_bare(norm(change["name"])))
    return names


def _mode_list_names(metadata: dict, patch: str) -> dict[str, set[str]]:
    """Riot's own lists of new and removed Mayhem augments (scrape_patch_notes.py)."""
    entry = next((p for p in metadata.get("patches", []) if p.get("version") == patch), {})
    mayhem = ((entry.get("modeNotes") or {}).get("mayhem")) or {}
    def names(rows: Any) -> set[str]:
        return {_bare(norm(r.get("name") if isinstance(r, dict) else r)) for r in rows or []} - {""}
    return {"added": names(mayhem.get("newAugments")), "removed": names(mayhem.get("removedAugments"))}


def _patch_key(patch: str) -> tuple[int, ...]:
    return tuple(int(x) for x in patch.split(".") if x.isdigit())


def _could_be(unmatched: set[str], aug: dict, augment_id: str) -> bool:
    """An unmatched Riot name that may be this augment (one name contains the other)."""
    tokens = {_bare(norm(v)) for v in (aug.get("name"), aug.get("displayName"), augment_id.removeprefix("ARAM_")) if v}
    return any(u and t and (u in t or t in u) for u in unmatched for t in tokens)


def cross_check(patch: str, entry: dict | None, events: dict, catalog: dict, metadata: dict) -> dict[str, Any]:
    """The join for one patch. Pure: same inputs, same output."""
    augments = _catalog_index(catalog)
    notes_read = bool(entry and (entry.get("sources") or {}).get("patchNotesMayhemSection"))
    riot: dict[str, set[str]] = {}
    for row in (entry or {}).get("changed", []):
        for ev in row.get("evidence", []):
            if ev.startswith("patch-notes:"):
                riot.setdefault(row["augmentId"], set()).add(ev.removeprefix("patch-notes:"))
    lines = (entry or {}).get("riotLines") or {}
    unmatched = {_bare(norm(u.get("name"))) for u in (entry or {}).get("unmatchedNames", []) if u.get("name")}
    mid_patch = _mid_patch_names(metadata, patch)
    mode_lists = _mode_list_names(metadata, patch)

    rows, changed_ids = [], set()
    for event in events.get("events", []):
        if (event.get("entity_type") != "augment" or event.get("source_patch_label") != patch
                or event.get("branch", "latest") != "latest" or event.get("change_kind") not in FILE_KINDS):
            continue
        augment_id = str(event.get("canonical_id") or "")
        aug = augments.get(augment_id, {})
        changed_ids.add(augment_id)
        said = riot.get(augment_id, set())
        name_token = _bare(norm(aug.get("name") or (event.get("names") or {}).get("en")))
        kind = event.get("change_kind")
        if "balance" in said or (kind in mode_lists and name_token and name_token in mode_lists[kind]):
            verdict = "listed"
        elif "bugfix" in said:
            verdict = "bugfix"
        elif name_token and name_token in mid_patch:
            verdict = "mid-patch"
        elif not notes_read or _could_be(unmatched, aug, augment_id):
            verdict = "unknown"
        else:
            verdict = "not-listed"
        rows.append({
            "augmentId": augment_id,
            "slug": aug.get("slug") or event.get("slug") or "",
            "name": aug.get("name") or (event.get("names") or {}).get("en") or augment_id,
            "nameZhTW": aug.get("name_zh_TW") or "",
            "changeKind": event.get("change_kind"),
            "fields": list(event.get("fields_changed") or []),
            "before": event.get("before") or {},
            "after": event.get("after") or {},
            "detectedAt": event.get("detected_at") or "",
            "isHotfix": bool(event.get("is_hotfix")),
            "riot": verdict,
            "riotLines": list(lines.get(augment_id, [])),
            "inGame": "untested",
        })
    rows.sort(key=lambda r: (r["augmentId"], r["changeKind"], r["fields"]))
    listed_not_in_files = [
        {"augmentId": aid, "slug": augments.get(aid, {}).get("slug", ""), "name": augments.get(aid, {}).get("name", aid),
         "riotLines": list(lines.get(aid, []))}
        for aid in sorted(riot) if "balance" in riot[aid] and aid not in changed_ids
    ]
    gaps = []
    values_tracked = _patch_key(patch) >= VALUE_DIFF_SINCE
    if listed_not_in_files and not values_tracked:
        gaps.append(f"{len(listed_not_in_files)} augment(s) Riot changed have no file event: our snapshots did not "
                    f"keep augment values before 26.23, so this patch's value changes were never diffed")
        listed_not_in_files = []
    if not entry:
        gaps.append("Riot's notes for this patch have not been parsed")
    elif not notes_read:
        gaps.append("Riot's article has no ARAM: Mayhem section we could read")
    gaps.extend(f"Riot names \"{u.get('name')}\", which matches no augment in our catalog"
                for u in (entry or {}).get("unmatchedNames", []) if u.get("name"))
    return {
        "patch": patch,
        "riotNotes": "read" if notes_read else "unread",
        "notesUrl": ((entry or {}).get("sources") or {}).get("patchNotes"),
        "valuesTracked": values_tracked,
        "counts": {v: sum(1 for r in rows if r["riot"] == v) for v in RIOT_VALUES},
        "rows": rows,
        "listedNotInFiles": listed_not_in_files,
        "gaps": gaps,
    }


def build(changed: dict, events: dict, catalog: dict, metadata: dict) -> dict[str, Any]:
    patches = sorted({*changed.get("patches", {}),
                      *(e.get("source_patch_label") for e in events.get("events", [])
                        if e.get("entity_type") == "augment" and e.get("source_patch_label"))}, key=_patch_key)
    return {
        "schemaVersion": 1,
        "sources": ["data/internal/patch-events.json", "data/internal/changed-augments.json",
                    "data/internal/patch-metadata.json"],
        "patches": {p: cross_check(p, changed.get("patches", {}).get(p), events, catalog, metadata) for p in patches},
    }


def riot_status_index(doc: dict | None) -> dict[tuple[str, str, str], str]:
    """{(patch, augment slug, change kind): "not-listed" | "bugfix"} for the patch page's labels.

    Only a patch whose Mayhem section was read, and that passes `validate`."""
    out: dict[tuple[str, str, str], str] = {}
    if not doc or validate(doc):
        return out
    for patch, entry in (doc.get("patches") or {}).items():
        if entry.get("riotNotes") != "read":
            continue
        for row in entry.get("rows", []):
            if row.get("riot") in ("not-listed", "bugfix") and row.get("slug"):
                out[(patch, row["slug"], str(row.get("changeKind") or ""))] = row["riot"]
    return out


def validate(doc: dict) -> list[str]:
    errors = []
    for patch, entry in (doc.get("patches") or {}).items():
        for row in entry.get("rows", []):
            if row.get("riot") not in RIOT_VALUES:
                errors.append(f"{patch} {row.get('augmentId')}: riot must be one of {RIOT_VALUES}")
            if row.get("riot") == "not-listed" and entry.get("riotNotes") != "read":
                errors.append(f"{patch} {row.get('augmentId')}: not-listed without reading Riot's notes")
            if row.get("inGame") != "untested":
                errors.append(f"{patch} {row.get('augmentId')}: inGame is set only by a measurement step")
    return errors


def _load(path: Path) -> dict:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true", help="validate the written file only")
    args = ap.parse_args()
    if args.check:
        errors = validate(_load(OUT_PATH))
        print("\n".join(errors) or "undocumented-changes: ok")
        return 1 if errors else 0
    doc = build(_load(CHANGED_PATH), _load(EVENTS_PATH), _load(CATALOG_PATH), _load(METADATA_PATH))
    errors = validate(doc)
    if errors:
        print("\n".join(errors), file=sys.stderr)
        return 1
    OUT_PATH.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    for patch, entry in doc["patches"].items():
        c = entry["counts"]
        print(f"undocumented {patch}: notes {entry['riotNotes']}; not listed {c['not-listed']}, "
              f"bugfix only {c['bugfix']}, unknown {c['unknown']}, listed {c['listed']}; "
              f"listed but no file change {len(entry['listedNotInFiles'])}; gaps {len(entry['gaps'])}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
