#!/usr/bin/env python3
"""Pull a League game file's sound banks (voice lines, ability sounds, announcer) out as .wav for Shorts.

    GAME="/Applications/League of Legends.app/Contents/LoL/Game/DATA/FINAL"
    python3 scripts/shorts_game_audio.py "$GAME/Champions/TahmKench.zh_TW.wad.client" media/vo/tahmkench
    python3 scripts/shorts_game_audio.py "$GAME/Maps/Shipping/Map12.zh_TW.wad.client" media/announcer --list

A .wad.client holds sound banks stored uncompressed: voice lines in WPK files (magic
"r3d2"), ability sounds inside Wwise .bnk files (magic "BKHD", DIDX index + DATA).
Both hold Wwise .wem files, which vgmstream-cli (brew install vgmstream) turns into .wav.
Output: <out>/<bank hash>/<wem name>.wav. Banks are found by their magic, not by
path, because the file names inside a WAD are only hashes.
"""
from __future__ import annotations

import argparse
import shutil
import struct
import subprocess
import sys
import tempfile
from pathlib import Path


def wad_entries(blob: bytes) -> list[tuple[int, int, int, int]]:
    """(path hash, offset, stored size, type) for every entry of a v3 WAD."""
    if blob[:2] != b"RW" or blob[2] != 3:
        raise ValueError("not a v3 .wad.client")
    count, = struct.unpack_from("<I", blob, 4 + 256 + 8)
    rows = []
    for index in range(count):
        path_hash, offset, stored, _size, kind, *_ = struct.unpack_from("<QIIIBBHQ", blob, 272 + index * 32)
        rows.append((path_hash, offset, stored, kind & 0xF))
    return rows


def sound_banks(blob: bytes) -> dict[str, bytes]:
    """Every uncompressed WPK or .bnk in the WAD, keyed by its path hash in hex."""
    return {f"{h:016x}": blob[o:o + n] for h, o, n, kind in wad_entries(blob)
            if kind == 0 and blob[o:o + 4] in (b"r3d2", b"BKHD")}


def bank_files(bank: bytes) -> dict[str, bytes]:
    """The .wem files in a WPK or a .bnk (a .bnk with no DATA section holds none)."""
    return wpk_files(bank) if bank[:4] == b"r3d2" else bnk_files(bank)


def bnk_files(bank: bytes) -> dict[str, bytes]:
    """The .wem files embedded in a Wwise .bnk, named by their Wwise id."""
    sections, at = {}, 0
    while at + 8 <= len(bank):
        tag, size = bank[at:at + 4], struct.unpack_from("<I", bank, at + 4)[0]
        sections[tag] = (at + 8, size)
        at += 8 + size
    if b"DIDX" not in sections or b"DATA" not in sections:
        return {}
    index, index_size = sections[b"DIDX"]
    data = sections[b"DATA"][0]
    files = {}
    for entry in range(index, index + index_size, 12):
        wem_id, offset, size = struct.unpack_from("<III", bank, entry)
        files[f"{wem_id}.wem"] = bank[data + offset:data + offset + size]
    return files


def wpk_files(bank: bytes) -> dict[str, bytes]:
    """The .wem files inside one WPK, by name."""
    if bank[:4] != b"r3d2":
        raise ValueError("not a WPK")
    _version, count = struct.unpack_from("<II", bank, 4)
    files = {}
    for offset in struct.unpack_from(f"<{count}I", bank, 12):
        if not offset:
            continue
        data_offset, size, name_length = struct.unpack_from("<III", bank, offset)
        name = bank[offset + 12:offset + 12 + name_length * 2].decode("utf-16-le")
        files[name] = bank[data_offset:data_offset + size]
    return files


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("wad", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--list", action="store_true", help="only list the banks and their file counts")
    args = parser.parse_args(argv)
    banks = sound_banks(args.wad.read_bytes())
    if args.list:
        for name, bank in banks.items():
            print(f"{name}\t{bank[:4].decode()}\t{len(bank_files(bank))} files\t{len(bank)} bytes")
        return 0
    decoder = shutil.which("vgmstream-cli")
    if not decoder:
        raise SystemExit("vgmstream-cli not found: brew install vgmstream")
    failed = 0
    with tempfile.TemporaryDirectory() as scratch:
        for name, bank in banks.items():
            if not bank_files(bank):
                continue
            folder = args.out / name
            folder.mkdir(parents=True, exist_ok=True)
            for wem, data in bank_files(bank).items():
                source = Path(scratch) / wem
                source.write_bytes(data)
                done = subprocess.run([decoder, "-o", str(folder / (Path(wem).stem + ".wav")), str(source)],
                                      capture_output=True)
                failed += done.returncode != 0
            print(f"{name}\t{len(list(folder.glob('*.wav')))} wav")
    if failed:
        print(f"{failed} file(s) did not decode", file=sys.stderr)
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
