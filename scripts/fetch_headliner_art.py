#!/usr/bin/env python3
"""Riot's own art for each Mayhem Headliner card, served from wasfun.lol.

Every image comes from the game client as CommunityDragon mirrors it; nothing is
drawn, generated or taken from fan sites. Two kinds of art exist in the client:

* `keyart`: the illustrated band poster on the client's Mayhem progression track
  (`plugins/rcp-be-lol-game-data/.../ux/kiwis32026/progression/<band>_bg...`).
  Only the five track bands have one.
* `stage`: the textures of the band's game-start announcement, the effect the
  game plays when a band headlines a match. `game/maps/modespecificdata/kiwi.bin`
  names it `Maps/Shipping/Map12/GuestOfHonor/<Band>/Particles/
  Kiwi_S3_MusicSet_BandAnnouncement_GameStart_<Band>` and lists the textures it
  draws. A band's card uses its background texture and/or its logo from there.

A band with neither stays a plain card (report it as a gap; never substitute).

Each file is trimmed of transparent margins, scaled down and saved as WebP in
`public/headliners/`; `src/lib/headliner-art.json` records the source path, the
CommunityDragon version it was read from, and the output size, so every pixel on
the page traces back to one Riot file.

    python3 scripts/fetch_headliner_art.py            # download from CommunityDragon
    python3 scripts/fetch_headliner_art.py --from DIR # use already downloaded files (same relative paths)
"""

from __future__ import annotations

import argparse
import io
import json
import sys
import urllib.request
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "public" / "headliners"
MANIFEST = ROOT / "src" / "lib" / "headliner-art.json"
CDRAGON = "https://raw.communitydragon.org/latest/"

PROGRESSION = "plugins/rcp-be-lol-game-data/global/default/assets/ux/kiwis32026/progression/"
STAGE = "game/assets/maps/particles/kiwi/"

# band id (public/data/headliners.json) -> layers. `art` fills the card, `logo`
# sits on top of it. `match` says how the file was tied to the band.
ART: dict[str, dict] = {
    "kda": {
        "kind": "keyart",
        "layers": {"art": PROGRESSION + "kda_bg.kiwi_s3_2026.png"},
        "match": "progression track `kda` = Kiwi_GoH_KDA",
    },
    "pentakill": {
        "kind": "keyart",
        "layers": {"art": PROGRESSION + "pentakill_bg.kiwi_s3_2026.png"},
        "match": "progression track `pentakill` = Kiwi_GoH_Pentakill",
    },
    "heartsteel": {
        "kind": "keyart",
        "layers": {"art": PROGRESSION + "heartsteel_bg.kiwi_s3_2026.png"},
        "match": "progression track `heartsteel` = Kiwi_GoH_Heartsteel",
    },
    "true-damage": {
        "kind": "keyart",
        "layers": {"art": PROGRESSION + "truedamage_bg.kiwi_s3_2026.png"},
        "match": "progression track `truedamage` = Kiwi_GoH_TrueDamage",
    },
    "superfans": {
        "kind": "keyart",
        "layers": {"art": PROGRESSION + "worlds_bg.kiwi_s3_2026_kda3.png"},
        "match": "progression track `worlds` = Kiwi_GoH_Worlds (client title Superfans)",
    },
    "command-line": {
        "kind": "stage",
        "layers": {
            "art": STAGE + "kiwi_s3_bandlogo_project_background.png",
            "logo": STAGE + "kiwi_s3_bandlogo_project_v2.png",
        },
        "match": "GameStart_CommandLine announcement draws BandLogo_PROJECT_Background + BandLogo_PROJECT_v2",
    },
    "cafe-cuties": {
        "kind": "stage",
        "layers": {"logo": STAGE + "kiwi_s3_bandlogo_cafecuties.png"},
        "match": "file name BandLogo_CafeCuties (the GameStart_CafeCuties announcement draws BandLogo_CafeCuties_* parts)",
    },
    "space-groove": {
        "kind": "stage",
        "layers": {"logo": STAGE + "kiwi_s3_bandlogo_spacegroove.png"},
        "match": "GameStart_Disco announcement draws BandLogo_SpaceGroove",
    },
    "bee-band": {
        "kind": "stage",
        "layers": {
            "art": STAGE + "kiwi_s3_bandlogo_bees_background.png",
            "logo": STAGE + "kiwi_s3_bandlogo_bees.png",
        },
        "match": "GameStart_Bees announcement draws BandLogo_Bees_Background + BandLogo_Bees",
    },
    "bit-rush": {
        "kind": "stage",
        "layers": {"logo": STAGE + "kiwi_s3_bandlogo_arcade.png"},
        "match": "GameStart_Arcade announcement draws BandLogo_Arcade (Kiwi_GoH_Arcade, client title Bit Rush)",
    },
    "debonair": {
        "kind": "stage",
        "layers": {"logo": STAGE + "kiwi_s3_bandlogo_debonair.png"},
        "match": "GameStart_Debonair announcement draws BandLogo_Debonair",
    },
    "la-ilusion": {
        "kind": "stage",
        "layers": {"logo": STAGE + "kiwi_s3_bandlogo_lailusion_logoonly_01.png"},
        "match": "GameStart_LaIlusion announcement draws BandLogo_LaIlusion_LogoOnly_01",
    },
    "maestro": {
        "kind": "stage",
        "layers": {"art": STAGE + "kiwi_s3_band_background_maestro.png"},
        "match": "GameStart_Maestro announcement draws Band_Background_Maestro",
    },
}

# Widest the art is ever drawn (a desktop card is ~360 css px, x2 for retina).
MAX_WIDTH = {"art": 720, "logo": 320}
QUALITY = {"art": 70, "logo": 80}


def _fetch(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "wasfun.lol build (headliner art)"})
    with urllib.request.urlopen(req, timeout=30) as res:  # noqa: S310 - fixed https origin
        return res.read()


def source_bytes(rel: str, local: Path | None) -> bytes:
    if local is not None:
        return (local / rel).read_bytes()
    return _fetch(CDRAGON + rel)


def cdragon_version(local: Path | None) -> str | None:
    try:
        raw = (local / "content-metadata.json").read_bytes() if local else _fetch(CDRAGON + "content-metadata.json")
        return json.loads(raw).get("version")
    except Exception:  # noqa: BLE001 - provenance only; the art itself is checked below
        return None


def convert(data: bytes, role: str) -> tuple[bytes, int, int]:
    """Trim transparent margins, cap the width, encode WebP (alpha kept)."""
    img = Image.open(io.BytesIO(data)).convert("RGBA")
    bbox = img.getchannel("A").getbbox()
    if bbox is None:
        raise ValueError("image is fully transparent")
    img = img.crop(bbox)
    if img.width > MAX_WIDTH[role]:
        img = img.resize((MAX_WIDTH[role], round(img.height * MAX_WIDTH[role] / img.width)), Image.LANCZOS)
    opaque = img.getchannel("A").getextrema() == (255, 255)
    out = io.BytesIO()
    (img.convert("RGB") if opaque else img).save(out, "WEBP", quality=QUALITY[role], method=6)
    return out.getvalue(), img.width, img.height


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--from", dest="local", type=Path, help="directory holding the CommunityDragon files")
    args = parser.parse_args()

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    bands: dict[str, dict] = {}
    failed: list[str] = []
    for band_id, spec in ART.items():
        layers = {}
        for role, rel in spec["layers"].items():
            try:
                body, width, height = convert(source_bytes(rel, args.local), role)
            except Exception as exc:  # noqa: BLE001 - one missing file leaves that card plain
                failed.append(f"{band_id} {role}: {rel}: {exc}")
                continue
            name = f"{band_id}-{role}.webp"
            (OUT_DIR / name).write_bytes(body)
            layers[role] = {"src": f"/headliners/{name}", "width": width, "height": height, "bytes": len(body), "source": rel}
        if layers:
            bands[band_id] = {"kind": spec["kind"], "match": spec["match"], **layers}

    manifest = {"cdragonVersion": cdragon_version(args.local), "bands": bands}
    MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    for line in failed:
        print("MISSING", line, file=sys.stderr)
    print(f"{len(bands)} of {len(ART)} bands have art; {len(failed)} layer(s) missing")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
