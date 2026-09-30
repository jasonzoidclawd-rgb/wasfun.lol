#!/usr/bin/env python3
"""A durable local cache of raw ARAMGG provider bytes, keyed by dataVersion.

Not promoted, not validated, not committed: its only job is to let a failed
refresh recover without paying again for per-champion credits already spent.
One dataVersion at a time; a different one wipes whatever was archived for
the last one (`ensure_version`) — reusing another release's per-champion
payloads under a new release would silently mix the two in one feed.

Every write is write-then-rename, so a process killed mid-write leaves the
old file or nothing, never a half-written one. `load_details` treats a
file that fails to parse the same as one that was never written: the next
run just re-fetches that one champion, rather than trusting torn bytes.
"""

from __future__ import annotations

import json
import shutil
from pathlib import Path


def _atomic_write(path: Path, value: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(json.dumps(value), encoding="utf-8")
    tmp.replace(path)


def _read_json(path: Path) -> object | None:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


class RawArchive:
    def __init__(self, root: Path):
        self.root = root

    def data_version(self) -> str | None:
        meta = _read_json(self.root / "meta.json")
        return meta.get("dataVersion") if isinstance(meta, dict) else None

    def clear(self) -> None:
        shutil.rmtree(self.root, ignore_errors=True)

    def ensure_version(self, data_version: str, version_payload: object) -> None:
        """Start archiving this dataVersion; wipe a stale one for a different one first."""
        if self.data_version() not in (None, data_version):
            self.clear()
        _atomic_write(self.root / "meta.json", {"dataVersion": data_version})
        _atomic_write(self.root / "version.json", version_payload)

    def set_global(self, payload: object) -> None:
        _atomic_write(self.root / "global.json", payload)

    def set_index(self, payload: object) -> None:
        _atomic_write(self.root / "index.json", payload)

    def set_detail(self, champion_id: str, payload: object) -> None:
        # payload is None for a confirmed 404, wrapped so that's distinct from "not archived"
        _atomic_write(self.root / "details" / f"{champion_id}.json", {"fetched": True, "payload": payload})

    def set_version_end(self, payload: object) -> None:
        """The release descriptor re-read after the last per-champion file (same-release evidence)."""
        _atomic_write(self.root / "version-end.json", payload)

    def set_run_record(self, record: dict) -> None:
        """When the fetch ran, what it fetched and what the provider reported (evidence, not input)."""
        _atomic_write(self.root / "run.json", record)

    def version_payload(self) -> object | None:
        return _read_json(self.root / "version.json")

    def version_end_payload(self) -> object | None:
        return _read_json(self.root / "version-end.json")

    def run_record(self) -> dict | None:
        record = _read_json(self.root / "run.json")
        return record if isinstance(record, dict) else None

    def global_payload(self) -> object | None:
        return _read_json(self.root / "global.json")

    def index_payload(self) -> object | None:
        return _read_json(self.root / "index.json")

    def load_details(self) -> dict[str, object]:
        """Every champion id archived so far: id -> payload (None for a confirmed 404)."""
        out: dict[str, object] = {}
        details_dir = self.root / "details"
        if not details_dir.is_dir():
            return out
        for path in details_dir.glob("*.json"):
            doc = _read_json(path)
            if isinstance(doc, dict) and doc.get("fetched") is True:
                out[path.stem] = doc.get("payload")
        return out
