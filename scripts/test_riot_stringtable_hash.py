#!/usr/bin/env python3

import unittest

from riot_stringtable_hash import stringtable_key_hash, xxh3_64


class RiotStringtableHashTests(unittest.TestCase):
    def test_matches_the_hashed_keys_communitydragon_prints(self):
        # Entries read from CDragon latest lol.stringtable.json (26.21).
        self.assertEqual(stringtable_key_hash("Kiwi_Augment_JeweledBracelet_Tooltip"), "{024ba82c76}")
        self.assertEqual(stringtable_key_hash("Kiwi_Augment_JeweledBracelet_Name"), "{0ec642f386}")
        self.assertEqual(stringtable_key_hash("Kiwi_Augment_JeweledBracelet_Description"), "{128c13b714}")
        self.assertEqual(stringtable_key_hash("Kiwi_Augment_WeaponOfDestiny_Name"), "{14b3df7f18}")
        self.assertEqual(stringtable_key_hash("Kiwi_Augment_WeaponOfDestiny_Description"), "{2c5d3e500e}")
        self.assertEqual(stringtable_key_hash("Kiwi_Augment_WeaponOfDestiny_Tooltip"), "{0e1c302ea0}")

    def test_xxh3_64_reference_vectors_for_every_short_path(self):
        # Values from the reference implementation (python-xxhash 3.x), seed 0,
        # covering the 0, 1-3, 4-8, 9-16, 17-128 and 129-240 byte paths.
        vectors = {
            b"": 0x2D06800538D394C2,
            b"a": 0xE6C632B61E964E1F,
        }
        for data, expected in vectors.items():
            self.assertEqual(xxh3_64(data), expected, data)
        for length, expected in LENGTH_VECTORS.items():
            self.assertEqual(xxh3_64(bytes(range(length))), expected, length)

    def test_rejects_inputs_past_the_short_paths(self):
        with self.assertRaises(ValueError):
            xxh3_64(b"x" * 241)


LENGTH_VECTORS = {
    3: 0x5F4299FC161C9CBB,
    8: 0x3A1C2D7C85AF88F8,
    16: 0x8355E3A6F61770DB,
    64: 0x6187EB9089B0ED55,
    100: 0x004E4F921A64BD1C,
    128: 0x85C6174C7FF4C46B,
    200: 0xF42A8864FEAF0703,
    240: 0x375A384D957FE865,
}


if __name__ == "__main__":
    unittest.main()
