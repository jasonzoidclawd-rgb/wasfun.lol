import struct
import unittest

import shorts_game_audio as audio


def wpk(files: dict[str, bytes]) -> bytes:
    """A WPK laid out the way League writes one: header, offset table, entries, data."""
    header = 12 + 4 * len(files)
    entries = [12 + len(name) * 2 for name in files]
    data_start = header + sum(entries)
    out_entries, out_data, data_offset, entry_offset, offsets = b"", b"", data_start, header, []
    for (name, data), size in zip(files.items(), entries):
        offsets.append(entry_offset)
        out_entries += struct.pack("<III", data_offset, len(data), len(name)) + name.encode("utf-16-le")
        out_data += data
        data_offset += len(data)
        entry_offset += size
    return b"r3d2" + struct.pack("<II", 1, len(files)) + struct.pack(f"<{len(files)}I", *offsets) + out_entries + out_data


def wad(entries: list[tuple[int, bytes, int]]) -> bytes:
    """A v3 WAD with (path hash, stored bytes, type) entries."""
    table_end = 272 + 32 * len(entries)
    table, body, offset = b"", b"", table_end
    for path_hash, data, kind in entries:
        table += struct.pack("<QIIIBBHQ", path_hash, offset, len(data), len(data), kind, 0, 0, 0)
        body += data
        offset += len(data)
    return b"RW\x03\x00" + bytes(256) + bytes(8) + struct.pack("<I", len(entries)) + table + body


def bnk(files: dict[int, bytes]) -> bytes:
    """A Wwise .bnk with a header, a DIDX index and a DATA section."""
    index, data = b"", b""
    for wem_id, body in files.items():
        index += struct.pack("<III", wem_id, len(data), len(body))
        data += body
    return (b"BKHD" + struct.pack("<I", 8) + bytes(8) + b"DIDX" + struct.pack("<I", len(index)) + index
            + b"DATA" + struct.pack("<I", len(data)) + data + b"HIRC" + struct.pack("<I", 0))


BANK = wpk({"111.wem": b"RIFFaaaa", "22.wem": b"RIFFbb"})
SFX = bnk({7: b"RIFFsfx1", 9: b"RIFFs2"})
BLOB = wad([(0xB6A9, BANK, 0), (0x1, SFX, 0), (0x3, b"TEX\x00....", 0), (0x2, b"r3d2-but-zstd", 3)])


class GameAudioTests(unittest.TestCase):
    def test_finds_only_uncompressed_banks(self):
        self.assertEqual(list(audio.sound_banks(BLOB)), ["000000000000b6a9", "0000000000000001"])

    def test_reads_wem_names_and_bytes(self):
        self.assertEqual(audio.wpk_files(BANK), {"111.wem": b"RIFFaaaa", "22.wem": b"RIFFbb"})

    def test_reads_wems_embedded_in_bnk(self):
        self.assertEqual(audio.bank_files(SFX), {"7.wem": b"RIFFsfx1", "9.wem": b"RIFFs2"})
        self.assertEqual(audio.bank_files(b"BKHD" + struct.pack("<I", 0)), {})

    def test_rejects_other_files(self):
        with self.assertRaises(ValueError):
            audio.wad_entries(b"PK\x03\x04" + bytes(300))


if __name__ == "__main__":
    unittest.main()
