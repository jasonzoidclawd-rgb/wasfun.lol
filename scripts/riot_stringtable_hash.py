"""Riot stringtable key hashing, for CommunityDragon `lol.stringtable.json`.

Since 2025 Riot ships many stringtable keys hashed: CommunityDragon shows them as
"{0123456789}", the lower 38 bits of XXH3-64 (seed 0) of the lower-cased key,
as ten hex digits. The game bins (e.g. kiwi.bin.json AugmentData rows) still
name the readable key, so a hashed entry is found by hashing that key.

Pure Python so the pipeline stays dependency-free; only inputs up to 240 bytes
(XXH3's short paths) are supported, which covers every stringtable key.
Checked against the `xxhash` package in scripts/test_riot_stringtable_hash.py.
"""

from __future__ import annotations

_M64 = (1 << 64) - 1

_SECRET = bytes.fromhex(
    "b8fe6c3923a44bbe7c01812cf721ad1cded46de9839097db7240a4a4b7b3671f"
    "cb79e64eccc0e578825ad07dccff7221b8084674f743248ee03590e6813a264c"
    "3c2852bb91c300cb88d0658b1b532ea371644897a20df94e3819ef46a9deacd8"
    "a8fa763fe39c343ff9dcbbc7c70b4f1d8a51e04bcdb45931c89f7ec9d9787364"
    "eac5ac8334d3ebc3c581a0fffa1363eb170ddd51b7f0da49d316552629d4689e"
    "2b16be587d47a1fc8ff8b8d17ad031ce45cb3a8f95160428afd7fbcabb4b407e"
)

_P32_1 = 0x9E3779B1
_P64_1 = 0x9E3779B185EBCA87
_P64_2 = 0xC2B2AE3D27D4EB4F
_P64_3 = 0x165667B19E3779F9
_MX1 = 0x165667919E3779F9
_MX2 = 0x9FB21C651E98DF25

STRINGTABLE_HASH_BITS = 38


def _r32(b: bytes, i: int) -> int:
    return int.from_bytes(b[i:i + 4], "little")


def _r64(b: bytes, i: int) -> int:
    return int.from_bytes(b[i:i + 8], "little")


def _rotl64(x: int, r: int) -> int:
    return ((x << r) | (x >> (64 - r))) & _M64


def _swap64(x: int) -> int:
    return int.from_bytes(x.to_bytes(8, "little"), "big")


def _fold64(a: int, b: int) -> int:
    product = a * b
    return (product & _M64) ^ (product >> 64)


def _xxh64_avalanche(h: int) -> int:
    h ^= h >> 33
    h = (h * _P64_2) & _M64
    h ^= h >> 29
    h = (h * _P64_3) & _M64
    return h ^ (h >> 32)


def _avalanche(h: int) -> int:
    h ^= h >> 37
    h = (h * _MX1) & _M64
    return h ^ (h >> 32)


def _rrmxmx(h: int, length: int) -> int:
    h ^= _rotl64(h, 49) ^ _rotl64(h, 24)
    h = (h * _MX2) & _M64
    h ^= ((h >> 35) + length) & _M64
    h = (h * _MX2) & _M64
    return h ^ (h >> 28)


def _mix16(data: bytes, i: int, s: int) -> int:
    return _fold64(_r64(data, i) ^ _r64(_SECRET, s), _r64(data, i + 8) ^ _r64(_SECRET, s + 8))


def xxh3_64(data: bytes) -> int:
    """XXH3-64 with seed 0 for inputs of at most 240 bytes."""
    n = len(data)
    if n == 0:
        return _xxh64_avalanche(_r64(_SECRET, 56) ^ _r64(_SECRET, 64))
    if n <= 3:
        combined = (data[0] << 16) | (data[n >> 1] << 24) | data[n - 1] | (n << 8)
        return _xxh64_avalanche(combined ^ (_r32(_SECRET, 0) ^ _r32(_SECRET, 4)))
    if n <= 8:
        value = (_r32(data, n - 4) + (_r32(data, 0) << 32)) & _M64
        return _rrmxmx(value ^ (_r64(_SECRET, 8) ^ _r64(_SECRET, 16)), n)
    if n <= 16:
        lo = _r64(data, 0) ^ (_r64(_SECRET, 24) ^ _r64(_SECRET, 32))
        hi = _r64(data, n - 8) ^ (_r64(_SECRET, 40) ^ _r64(_SECRET, 48))
        return _avalanche((n + _swap64(lo) + hi + _fold64(lo, hi)) & _M64)
    acc = (n * _P64_1) & _M64
    if n <= 128:
        if n > 32:
            if n > 64:
                if n > 96:
                    acc += _mix16(data, 48, 96) + _mix16(data, n - 64, 112)
                acc += _mix16(data, 32, 64) + _mix16(data, n - 48, 80)
            acc += _mix16(data, 16, 32) + _mix16(data, n - 32, 48)
        acc += _mix16(data, 0, 0) + _mix16(data, n - 16, 16)
        return _avalanche(acc & _M64)
    if n <= 240:
        for i in range(8):
            acc += _mix16(data, 16 * i, 16 * i)
        acc = _avalanche(acc & _M64)
        for i in range(8, n // 16):
            acc += _mix16(data, 16 * i, 16 * (i - 8) + 3)
        acc += _mix16(data, n - 16, 136 - 17)
        return _avalanche(acc & _M64)
    raise ValueError("xxh3_64 here only supports inputs up to 240 bytes")


def stringtable_key_hash(key: str) -> str:
    """The "{0123456789}" form CommunityDragon prints for a hashed stringtable key."""
    value = xxh3_64(key.lower().encode("utf-8")) & ((1 << STRINGTABLE_HASH_BITS) - 1)
    return "{%010x}" % value
