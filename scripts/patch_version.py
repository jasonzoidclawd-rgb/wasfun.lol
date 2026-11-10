"""One patch-version grammar for every statistics subsystem.

`26.19` is a release; `26.19.1` is a hotfix of that release. Hotfixes sort
after their release and before the next one, and belong to the same release
line: "same patch" (24H changes, snapshot grouping) and patch lag compare
release lines. The TypeScript twin is src/lib/patch.ts; tests pin both.
"""

from __future__ import annotations

import re

# ASCII digits, matched whole: `$` alone would accept a trailing newline and `\d`
# any Unicode digit, which the TypeScript twin rejects (scripts/fixtures/patch_grammar.json)
PATCH_RE = re.compile(r"(\d{1,2})\.(\d{1,2})(?:\.(\d{1,3}))?", re.ASCII)

# nominal releases per year, for the distance between two patches across a year boundary
# (26.24 -> 27.1 is 1); the minor number resets each year, so subtraction alone cannot span it
RELEASES_PER_YEAR = 24


def parse_patch(patch: object) -> tuple[int, int, int]:
    """(major, minor, hotfix); hotfix is 0 for a release. ValueError otherwise."""
    if not isinstance(patch, str):
        raise ValueError(f"patch is not a string: {patch!r}")
    m = PATCH_RE.fullmatch(patch)
    if not m:
        raise ValueError(f"unsupported patch format: {patch!r}")
    return int(m.group(1)), int(m.group(2)), int(m.group(3) or 0)


def is_patch(patch: object) -> bool:
    try:
        parse_patch(patch)
        return True
    except ValueError:
        return False


def patch_key(patch: str) -> tuple[int, int, int]:
    return parse_patch(patch)


def compare_patches(left: str, right: str) -> int:
    a, b = parse_patch(left), parse_patch(right)
    return (a > b) - (a < b)


def release_line(patch: str) -> str:
    """'26.19.1' -> '26.19'."""
    major, minor, _ = parse_patch(patch)
    return f"{major}.{minor}"


def same_release(left: str, right: str) -> bool:
    return parse_patch(left)[:2] == parse_patch(right)[:2]
