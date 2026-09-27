"""ARAMGG developer-API JSON → NormalizedAramggBatch. The only module that may
know ARAMGG's response field names.

Units are converted here, exactly once, from the scale the contract documents
(`source_rate_scale`): downstream code only ever sees 0..100 percentages and
never guesses whether 0.524 or 52.4 was meant.

The field mapping itself (`AramggNormalizer.champion_ids` / `.normalize`)
needs the authenticated response schema and is written against it; the helpers
below are schema-independent and tested now.
"""

from __future__ import annotations

import math

from aramgg_adapter_contract import BatchValidationError, NormalizedAramggBatch, RateScale


def to_pct(value: object, scale: RateScale | None, where: str) -> float | None:
    """One source rate → 0..100. None stays None (not published). Anything that is
    not a finite number in the documented scale's range is a BatchValidationError."""
    if value is None:
        return None
    if isinstance(value, bool):
        raise BatchValidationError(f"{where}: {value!r} is not a rate")
    if isinstance(value, str):
        try:
            value = float(value.strip().rstrip("%"))
        except ValueError:
            raise BatchValidationError(f"{where}: {value!r} is not a number") from None
    if not isinstance(value, (int, float)) or not math.isfinite(value):
        raise BatchValidationError(f"{where}: {value!r} is not a finite number")
    if scale == "fraction-0-1":
        if not 0 <= value <= 1:
            raise BatchValidationError(f"{where}: {value!r} is outside the documented 0..1 scale")
        return round(value * 100, 4)
    if scale == "percent-0-100":
        if not 0 <= value <= 100:
            raise BatchValidationError(f"{where}: {value!r} is outside the documented 0..100 scale")
        return float(value)
    raise BatchValidationError(f"{where}: source rate scale {scale!r} is not documented")


def to_count(value: object, where: str) -> int | None:
    """games / wins: a non-negative integer, or None when not published."""
    if value is None:
        return None
    if isinstance(value, bool):
        raise BatchValidationError(f"{where}: {value!r} is not a count")
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    if isinstance(value, str) and value.strip().isdigit():
        value = int(value.strip())
    if not isinstance(value, int) or value < 0:
        raise BatchValidationError(f"{where}: {value!r} is not a non-negative integer")
    return value


def source_id(value: object, where: str) -> str:
    """Provider ids arrive as numbers or strings; ours are non-empty strings."""
    if isinstance(value, bool) or value is None:
        raise BatchValidationError(f"{where}: missing source id")
    text = str(value).strip()
    if not text:
        raise BatchValidationError(f"{where}: empty source id")
    return text


class AramggNormalizer:
    """Maps the documented response schema. Written against the authenticated docs."""

    def champion_ids(self, index_payload: object) -> list[str]:
        raise NotImplementedError("needs the ARAMGG developer response schema (champion index)")

    def normalize(self, version: object, global_augments: object, index: object,
                  details: dict[str, object]) -> NormalizedAramggBatch:
        raise NotImplementedError("needs the ARAMGG developer response schema")
