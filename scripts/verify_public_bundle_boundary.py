#!/usr/bin/env python3
"""Fail if what the production build ships to browsers contains internal patch/PBE lineage data."""

from __future__ import annotations

import argparse
import re
from pathlib import Path


FORBIDDEN_MARKERS = (
    b"data/internal/",
    b"patch-events.json",
    b"pbe-preview-history",
    b"cdragon-augment-",
    b"cdragon-champion-",
    b"cdragon-item-",
    b"first_seen_cycle",
    b"last_seen_cycle",
    b"observed_cycles",
    b"landed_at",
    b"comparison",
    b"scoreBreakdown",
    b"oracleScore",
    b"modelWeights",
)


# a page's HTML and RSC payload carry translated prose, where a bare word such as
# "comparison" is a word; there these names count only as a JSON key (quoted, maybe
# escaped inside the RSC string, followed by a colon)
def _as_key(marker: bytes) -> re.Pattern[bytes]:
    return re.compile(rb'\\*"' + re.escape(marker) + rb'\\*"\s*:')


PAGE_PATTERNS = tuple(
    (marker, _as_key(marker) if re.fullmatch(rb"[A-Za-z_]+", marker) else re.compile(re.escape(marker)))
    for marker in FORBIDDEN_MARKERS
)


def verify_bundle_boundary(root: Path) -> dict[str, int]:
    static_dir = root / ".next" / "static"
    route_dir = root / ".next" / "server" / "app" / "[locale]" / "patch-notes"
    if not static_dir.is_dir() or not route_dir.is_dir():
        raise ValueError("production build artifacts are missing; run npm run build first")

    # what the browser receives: static chunks, everything of the patch-notes route, and
    # every prerendered page's HTML and RSC payload and static route body (server-rendered
    # props land there, not in a chunk); server code (.js) itself is never shipped
    app_dir = root / ".next" / "server" / "app"
    bundles = {p for d in (static_dir, route_dir) for p in d.rglob("*") if p.is_file()}
    pages = {p for p in app_dir.rglob("*") if p.is_file() and p.suffix in (".html", ".rsc", ".body")} - bundles

    scanned = 0
    leaks: list[str] = []
    for path in sorted(bundles | pages):
        scanned += 1
        payload = path.read_bytes()
        if path in bundles:
            found = [m for m in FORBIDDEN_MARKERS if m in payload]
        else:
            found = [m for m, pattern in PAGE_PATTERNS if m in payload and pattern.search(payload)]
        for marker in found:
            leaks.append(f"{path.relative_to(root)} contains {marker.decode()}")
    if leaks:
        raise ValueError("production public-boundary violation: " + "; ".join(sorted(leaks)))
    return {"scanned_files": scanned, "leaks": 0}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parent.parent)
    args = parser.parse_args()
    print(verify_bundle_boundary(args.root))


if __name__ == "__main__":
    main()
