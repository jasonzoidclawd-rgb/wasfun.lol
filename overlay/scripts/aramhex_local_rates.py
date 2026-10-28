#!/usr/bin/env python3
"""Local test only: turn aramhex's public dataset into the overlay's rates file.

aramhex (github.com/czgreat/aramhex-data) publishes China-server ARAM Mayhem
augment win rates per champion, under CC BY-NC 4.0: no commercial use, so it
is never part of the product, a release or the site. This writes
`aramhex-rates.json` into the overlay's data folder on this machine only; an
overlay built with `--features aramhex-test` then shows aramhex's numbers
instead of the site's (src-tauri/src/aramhex.rs). Builds stay ARAMKit's.

What it gives per champion, in the shape /api/overlay/champion-rates uses:
- `augments`: win rate over all picks (aramhex counts end-of-game holdings and
  has no per-pick split), `conf` solid at 2,000+ games, thin from 400, rows
  under 400 dropped, PBE stand-in rows (meta `provisional_augments`) dropped;
- `tier`: a letter derived from the lift over the champion's own average, cut
  at the midpoints of ARAMKit's median lift per letter (S+ +3.9, S +1.0,
  A -1.6, B -4.4, C -7.8pp; Fable, 2026-10-22). ARAMKit ranks within the
  champion too, but this is our cut, not ARAMKit's.
- `championWr`, `baselines.all` (games-weighted over the champion's rows),
  `pool` (letters for every live augment with 100+ games).

Augment ids are aramhex's numeric roster ids. They map to the site's slugs
through a wasfun.lol checkout's internal data when --repo has it (ARAMKit's
numeric ids and the release manifest), else by Simplified Chinese name and
rarity; the site's live catalog comes from wasfun.lol.

  python3 overlay/scripts/aramhex_local_rates.py --repo ~/Desktop/wasfun.lol
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.request
from pathlib import Path

ARAMHEX = "https://raw.githubusercontent.com/czgreat/aramhex-data/main/patches/{patch}/normal/{file}"
SITE = "https://wasfun.lol/data/{file}"
MIN_GAMES = 400
SOLID_GAMES = 2000
POOL_GAMES = 100
# Lift (pp over the champion's own average) at or above which each letter starts.
LETTER_CUTS = ((2.5, 1), (-0.3, 2), (-3.0, 3), (-6.1, 4))


def fetch_json(url: str) -> object:
    request = urllib.request.Request(url, headers={"User-Agent": "wasfun-overlay-local-test"})
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.loads(response.read().decode("utf-8-sig"))


def bundle_id() -> str:
    """The app's identifier, which names its data folder (tauri.conf.json)."""
    conf = Path(__file__).resolve().parent.parent / "src-tauri" / "tauri.conf.json"
    return json.loads(conf.read_text(encoding="utf-8"))["identifier"]


def default_out() -> Path:
    home = Path.home()
    BUNDLE_ID = bundle_id()
    if sys.platform == "darwin":
        return home / "Library" / "Application Support" / BUNDLE_ID / "aramhex-rates.json"
    if sys.platform.startswith("win"):
        return Path(os.environ.get("APPDATA", home)) / BUNDLE_ID / "aramhex-rates.json"
    return home / ".local" / "share" / BUNDLE_ID / "aramhex-rates.json"


def letter(lift: float) -> int:
    for cut, tier in LETTER_CUTS:
        if lift >= cut:
            return tier
    return 5


def id_map_from_repo(repo: Path | None) -> dict[str, str]:
    """aramhex/ARAMKit numeric augment id -> augmentId, from a wasfun.lol checkout."""
    ids: dict[str, str] = {}
    if repo is None:
        return ids
    internal = repo / "data" / "internal"
    feed_path = internal / "champion-build-feed.json"
    if feed_path.exists():
        feed = json.loads(feed_path.read_text(encoding="utf-8"))
        for champion in feed.get("champions", {}).values():
            for row in champion.get("augments", []):
                if str(row.get("sourceSlug", "")).isdigit() and row.get("augmentId"):
                    ids[str(row["sourceSlug"])] = row["augmentId"]
    manifest_path = internal / "augment-release-manifest.json"
    if manifest_path.exists():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        for row in (manifest.get("additions") or {}).get("rows", []):
            if row.get("rosterId") and row.get("augmentId"):
                ids.setdefault(str(row["rosterId"]), row["augmentId"])
    return ids


def build(
    patch: str,
    meta: dict,
    heroes: dict,
    hero_augments: dict,
    augments: dict,
    catalog: list[dict],
    champions: list[dict],
    id_map: dict[str, str],
) -> dict:
    live = [a for a in catalog if (a.get("availability") or {}).get("status") == "confirmed_live"]
    by_augment_id = {a["augmentId"]: a for a in live if a.get("augmentId")}
    by_name = {(a.get("name_zh_CN"), a.get("rarity")): a for a in live if a.get("name_zh_CN")}
    slug_of_champion = {str(c["id"]): c["slug"] for c in champions if c.get("id") and c.get("slug")}
    provisional = set((meta.get("provisional_augments") or {}).keys())

    def resolve(augment_id: str) -> dict | None:
        mapped = id_map.get(augment_id)
        if mapped and mapped in by_augment_id:
            return by_augment_id[mapped]
        info = augments.get(augment_id) or {}
        return by_name.get((info.get("name"), info.get("rarity")))

    out: dict[str, dict] = {}
    unmapped: set[str] = set()
    for hero_key, rows in hero_augments.items():
        slug = slug_of_champion.get(str(hero_key))
        hero = heroes.get(str(hero_key)) or {}
        if not slug or not isinstance(rows, dict):
            continue
        kept = []
        for augment_id, row in rows.items():
            if augment_id in provisional or not isinstance(row, dict):
                continue
            games, wr = row.get("games"), row.get("win_rate")
            if not isinstance(games, int) or not isinstance(wr, (int, float)) or games <= 0:
                continue
            known = resolve(augment_id)
            if known is None:
                unmapped.add(augment_id)
                continue
            kept.append((known, games, wr * 100))
        total = sum(games for _, games, _ in kept)
        if not total:
            continue
        baseline = sum(games * wr for _, games, wr in kept) / total
        rates, pool = {}, {}
        for known, games, wr in kept:
            tier = letter(wr - baseline)
            if games >= POOL_GAMES:
                pool[known["slug"]] = tier
            if games < MIN_GAMES:
                continue
            rates[known["slug"]] = {
                "wr": round(wr, 1),
                "pr": None,
                "rarity": known["rarity"],
                "tier": tier,
                "picks": {},
                "conf": "solid" if games >= SOLID_GAMES else "thin",
            }
        champion_wr = hero.get("win_rate")
        out[slug] = {
            "championWr": round(champion_wr * 100, 1) if isinstance(champion_wr, (int, float)) else None,
            "baselines": {"all": round(baseline, 1)},
            "augments": rates,
            "pool": pool,
        }
    game_patch = "26." + patch.split(".", 1)[1] if patch.startswith("16.") else patch
    return {
        "provider": "aramhex (local test, CC BY-NC)",
        "patch": game_patch,
        "dataDate": str(meta.get("snapshot_at") or "")[:10] or None,
        "champions": out,
        "unmappedAugmentIds": sorted(unmapped),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--patch", default="16.21", help="aramhex patch folder (default 16.21)")
    parser.add_argument("--repo", type=Path, default=None, help="a wasfun.lol checkout, for exact augment ids")
    parser.add_argument("--out", type=Path, default=default_out(), help="where the overlay reads it")
    args = parser.parse_args()

    meta = fetch_json(ARAMHEX.format(patch=args.patch, file="meta.json"))
    heroes = fetch_json(ARAMHEX.format(patch=args.patch, file="heroes.json"))
    hero_augments = fetch_json(ARAMHEX.format(patch=args.patch, file="hero_augments.json"))
    augments = fetch_json(ARAMHEX.format(patch=args.patch, file="augments.json"))
    catalog = fetch_json(SITE.format(file="augments.json"))["augments"]
    champions_file = fetch_json(SITE.format(file="champions.json"))
    champions = champions_file["champions"] if isinstance(champions_file, dict) else champions_file
    result = build(
        args.patch, meta, heroes, hero_augments, augments, catalog, champions, id_map_from_repo(args.repo)
    )
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
    rows = sum(len(c["augments"]) for c in result["champions"].values())
    print(f"aramhex {args.patch}: {len(result['champions'])} champions, {rows} augment rates -> {args.out}")
    if result["unmappedAugmentIds"]:
        print(f"not matched to a live augment: {', '.join(result['unmappedAugmentIds'])}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
