"""ARAMGG developer-API JSON → NormalizedAramggBatch. The only module that may
know ARAMGG's response field names.

Units are converted here, exactly once, from the scale the contract documents
(`source_rate_scale`): downstream code only ever sees 0..100 percentages and
never guesses whether 0.524 or 52.4 was meant.

`AramggNormalizer` maps the documented schemas (the docs are cited in
aramgg_adapter_contract.CONFIRMED_CONTRACT):
  config.json                              DataApiConfig      → Observation
  augments.json                            PublicAugment[]    → NormalizedGlobalAugment
  champions.json                           PublicChampion[]   → champion ids + rates
  data/champion-augments/{id}.json         raw tuples         → NormalizedChampionAugment

Anything the documentation does not describe fails closed with a
BatchValidationError. Rows the source does not publish are left out and
listed in `report`, never filled in.
"""

from __future__ import annotations

import json
import math
import re
from datetime import datetime

from aramgg_adapter_contract import (
    BatchValidationError,
    NormalizedAramggBatch,
    NormalizedChampion,
    NormalizedChampionAugment,
    NormalizedGlobalAugment,
    Observation,
    RateScale,
)


def to_pct(value: object, scale: RateScale | None, where: str) -> float | None:
    """One source rate → 0..100. None stays None (not published). Anything that is
    not a finite number in the documented scale's range is a BatchValidationError.
    A "%"-suffixed string is a percent, so it is refused where fractions are documented."""
    if value is None:
        return None
    if isinstance(value, bool):
        raise BatchValidationError(f"{where}: {value!r} is not a rate")
    if isinstance(value, str):
        text = value.strip()
        if text.endswith("%") and scale == "fraction-0-1":
            raise BatchValidationError(f"{where}: {value!r} is a percent where 0..1 fractions are documented")
        try:
            value = float(text.rstrip("%"))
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


SERVICE = "aramgg-data-api"
SCHEMA_VERSION = 1  # DataApiConfig / ApiEnvelope meta.schemaVersion
SCALE: RateScale = "fraction-0-1"  # CONFIRMED_CONTRACT.source_rate_scale
CLIENT_PATCH_RE = re.compile(r"^(\d{2})\.(\d{1,2})$")
RARITY_NAMES = ("silver", "gold", "prismatic")  # PublicAugment.rarity 0 | 1 | 2
# Rows labelled with another game patch than the release are left out; more than
# this share of a resource (augments, or champions) left out means the release is
# mid-rollover: nothing is promoted.
MAX_OTHER_PATCH_SHARE = 0.05


def patch_from_client_version(value: object, where: str) -> str:
    """ARAMGG's gamePatch is the League client version ("16.19"); aramgg.com labels
    the same release "Version 26.19". Year-based patch = client major + 10."""
    if not isinstance(value, str) or not CLIENT_PATCH_RE.match(value):
        raise BatchValidationError(f"{where}: game patch {value!r} is not a client version like '16.19'")
    major, minor = CLIENT_PATCH_RE.match(value).groups()  # type: ignore[union-attr]
    if not 15 <= int(major) <= 30:
        raise BatchValidationError(f"{where}: client version {value!r} is outside the year-based range (15.x = 2025)")
    return f"{int(major) + 10}.{int(minor)}"


def _positive_int(value: object, where: str) -> int | None:
    """rank / tier: a positive integer (ARAMGG may send "1" .. "5"), or None."""
    count = to_count(value, where)
    if count == 0:
        raise BatchValidationError(f"{where}: {value!r} is not a positive integer")
    return count


def _date(value: object, where: str) -> str | None:
    """A real calendar date YYYY-MM-DD, or None."""
    if value is None:
        return None
    if not isinstance(value, str):
        raise BatchValidationError(f"{where}: date {value!r} is not YYYY-MM-DD")
    try:
        datetime.strptime(value, "%Y-%m-%d")
    except ValueError:
        raise BatchValidationError(f"{where}: date {value!r} is not a YYYY-MM-DD date") from None
    return value


def _timestamp(value: object, where: str) -> str | None:
    """An ISO-8601 time with a zone, kept as the source wrote it, or None."""
    if value is None:
        return None
    if not isinstance(value, str):
        raise BatchValidationError(f"{where}: {value!r} is not an ISO-8601 time")
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        raise BatchValidationError(f"{where}: {value!r} is not an ISO-8601 time") from None
    if parsed.tzinfo is None:
        raise BatchValidationError(f"{where}: {value!r} has no zone")
    return value


def _population(source: object, region: object) -> str | None:
    if source is None and region is None:
        return None
    return f"{source or 'unstated'}/{region or 'unstated'}"


def _rarity(row: dict) -> str | None:
    rarity = row.get("rarityName")
    code = row.get("rarity")
    # the numeric code only when the name is missing; a bool or float is not a documented code
    if rarity is None and type(code) is int and 0 <= code < len(RARITY_NAMES):
        rarity = RARITY_NAMES[code]
    return rarity if rarity in RARITY_NAMES else None


def _ranked(row: dict) -> bool:
    """A champion the ranking publishes a win rate for (an all-null stats object is not ranked)."""
    stats = row.get("stats")
    return isinstance(stats, dict) and stats.get("winRate") is not None


def _envelope(payload: object, resource: str, release: dict) -> list:
    """An expanded endpoint's {meta, data}: same service, schema and data release as
    config.json (a deployment between two requests would mix releases)."""
    if not isinstance(payload, dict) or not isinstance(payload.get("meta"), dict):
        raise BatchValidationError(f"{resource}: not an ApiEnvelope (no meta)")
    meta = payload["meta"]
    if meta.get("service") != SERVICE or meta.get("apiVersion") != "v1" or meta.get("schemaVersion") != SCHEMA_VERSION:
        raise BatchValidationError(
            f"{resource}: meta names service {meta.get('service')!r} / api {meta.get('apiVersion')!r} "
            f"/ schema {meta.get('schemaVersion')!r}")
    for key in ("gamePatch", "dataVersion"):
        if meta.get(key) != release[key]:
            raise BatchValidationError(
                f"{resource}: meta.{key} {meta.get(key)!r} differs from config.json {release[key]!r} "
                "(the data release changed during the sync)")
    data = payload.get("data")
    if not isinstance(data, list):
        raise BatchValidationError(f"{resource}: data is not a list")
    total = meta.get("total")
    if total is not None and total != len(data):
        raise BatchValidationError(f"{resource}: meta.total {total!r} but {len(data)} rows (truncated response?)")
    return data


class AramggNormalizer:
    """Maps the documented response schema. See the module docstring."""

    def __init__(self) -> None:
        # what the source did not publish or what could not be placed; goes into provenance
        self.report: dict = {}

    # ── config.json ────────────────────────────────────────────────────────
    @staticmethod
    def _release(version: object) -> dict:
        if not isinstance(version, dict):
            raise BatchValidationError("config.json: not an object")
        if version.get("service") != SERVICE or version.get("apiVersion") != "v1" \
                or version.get("schemaVersion") != SCHEMA_VERSION:
            raise BatchValidationError(
                f"config.json: service {version.get('service')!r} / api {version.get('apiVersion')!r} "
                f"/ schema {version.get('schemaVersion')!r}")
        game_patch, data_version = version.get("gamePatch"), version.get("dataVersion")
        patch = patch_from_client_version(game_patch, "config.json gamePatch")
        if not isinstance(data_version, str) or not data_version.startswith(f"{game_patch}."):
            raise BatchValidationError(f"config.json: dataVersion {data_version!r} is not {game_patch}.<apiRelease>")
        published = version.get("publishedAt") or version.get("generatedAt")
        if not isinstance(published, str):
            raise BatchValidationError("config.json: neither publishedAt nor generatedAt is a string")
        return {"gamePatch": game_patch, "dataVersion": data_version, "patch": patch, "publishedAt": published}

    def release_identity(self, version: object) -> str:
        """The data release config.json names (its dataVersion): the same identity
        means ARAMGG has deployed no new data since, so nothing needs refetching."""
        return self._release(version)["dataVersion"]

    def release_patch(self, version: object) -> str:
        """The year-based patch of the release (for checks made before any paid request)."""
        return self._release(version)["patch"]

    def check_lists(self, version: object, global_payload: object, index_payload: object) -> None:
        """Everything about the two list responses that can fail, checked before the
        per-champion requests spend any credits: same release, same schema, complete."""
        release = self._release(version)
        _envelope(global_payload, "augments.json", release)
        self._champion_rows(index_payload, release)

    # ── champions.json ─────────────────────────────────────────────────────
    def _champion_rows(self, index_payload: object, release: dict | None) -> dict[str, dict]:
        if release is None:  # champion_ids runs before config.json is joined in
            if not isinstance(index_payload, dict) or not isinstance(index_payload.get("data"), list):
                raise BatchValidationError("champions.json: not an ApiEnvelope")
            data = index_payload["data"]
        else:
            data = _envelope(index_payload, "champions.json", release)
        rows: dict[str, dict] = {}
        for i, row in enumerate(data):
            if not isinstance(row, dict):
                raise BatchValidationError(f"champions.json data[{i}]: not an object")
            cid = source_id(row.get("id"), f"champions.json data[{i}].id")
            if cid in rows:
                raise BatchValidationError(f"champions.json: champion {cid} listed twice")
            rows[cid] = row
        if not rows:
            raise BatchValidationError("champions.json: no champions")
        return rows

    def index_summary(self, index_payload: object, global_payload: object) -> dict:
        """Counts for a probe report: listed/ranked champions, listed augments and
        the observed champion pick-rate sum (percent)."""
        rows = self._champion_rows(index_payload, None)
        ranked = [row["stats"] for row in rows.values() if _ranked(row)]
        pick = [to_pct(stats.get("pickRate"), SCALE, "champions.json pickRate") or 0.0 for stats in ranked]
        listed = global_payload.get("data") if isinstance(global_payload, dict) else None
        return {"championsListed": len(rows), "championsRanked": len(ranked),
                "championPickRateSumPct": round(sum(pick), 1),
                "augmentsListed": len(listed) if isinstance(listed, list) else None}

    @staticmethod
    def restrict_index(index_payload: object, champion_id: str) -> dict:
        """champions.json cut to one champion (meta.total with it), for a probe
        that normalizes a single champion through the unchanged mapping."""
        if not isinstance(index_payload, dict) or not isinstance(index_payload.get("data"), list) \
                or not isinstance(index_payload.get("meta"), dict):
            raise BatchValidationError("champions.json: not an ApiEnvelope")
        one = [row for row in index_payload["data"] if isinstance(row, dict) and str(row.get("id")) == champion_id]
        return {**index_payload, "meta": {**index_payload["meta"], "total": len(one)}, "data": one}

    def champion_ids(self, index_payload: object) -> list[str]:
        """Champions to fetch per-champion rows for: every listed champion the
        ranking publishes a win rate for (the docs: take ids from the list, never a
        fixed enumeration). Unranked champions cost no credits."""
        rows = self._champion_rows(index_payload, None)
        return [cid for cid, row in rows.items() if _ranked(row)]

    # ── augments.json ──────────────────────────────────────────────────────
    def _global_augments(self, payload: object, release: dict, dates: list[str], other_patch: list) -> tuple[
            list[NormalizedGlobalAugment], dict[str, str]]:
        data = _envelope(payload, "augments.json", release)
        rarity_of: dict[str, str] = {}
        out: list[NormalizedGlobalAugment] = []
        seen: set[str] = set()
        not_published, no_rarity = [], []
        for i, row in enumerate(data):
            where = f"augments.json data[{i}]"
            if not isinstance(row, dict):
                raise BatchValidationError(f"{where}: not an object")
            aid = source_id(row.get("id"), f"{where}.id")
            if aid in seen:
                raise BatchValidationError(f"augments.json: augment {aid} listed twice")
            seen.add(aid)
            rarity = _rarity(row)
            if rarity is None:
                no_rarity.append(aid)
                continue
            rarity_of[aid] = rarity
            stats = row.get("stats")
            if row.get("statsAvailable") is not True or not isinstance(stats, dict):
                not_published.append(aid)
                continue
            win = to_pct(stats.get("winRate"), SCALE, f"{where} winRate")
            pick = to_pct(stats.get("pickRate"), SCALE, f"{where} pickRate")
            if win is None or pick is None:
                not_published.append(aid)
                continue
            if stats.get("gamePatch") not in (None, release["gamePatch"]):
                other_patch.append(("augment", aid, stats.get("gamePatch")))
                continue
            date = _date(stats.get("date"), f"{where} date")
            if date:
                dates.append(date)
            name = row.get("name")
            if not isinstance(name, str) or not name.strip():
                raise BatchValidationError(f"{where}: no name")
            enabled = row.get("enabled")
            other_population = stats.get("winRateSource") is not None
            out.append(NormalizedGlobalAugment(
                source_id=aid, source_name=name.strip(), rarity=rarity,  # type: ignore[arg-type]
                availability="live" if enabled is True else "retired" if enabled is False else "unknown",
                win_rate_pct=win, pick_rate_pct=pick,
                games=to_count(stats.get("games"), f"{where} games"),
                wins=to_count(stats.get("wins"), f"{where} wins"),
                source_key=row.get("key") if isinstance(row.get("key"), str) and row["key"].strip() else None,
                population=_population(stats.get("source"), stats.get("region")),
                win_rate_population=_population(stats.get("winRateSource"), stats.get("winRateRegion"))
                if other_population else None,
                win_rate_min_games=to_count(stats.get("winRateMinimumGames"), f"{where} winRateMinimumGames")
                if other_population else None,
            ))
        self.report["globalAugmentsNotPublished"] = sorted(not_published, key=_id_order)
        self.report["augmentsWithoutRarity"] = sorted(no_rarity, key=_id_order)
        return out, rarity_of

    # ── data/champion-augments/{id}.json ───────────────────────────────────
    @staticmethod
    def _raw_champion_tuple(payload: object, cid: str) -> tuple[dict, str | None, str | None]:
        """[champion_id, stats_json, version, date] (docs: raw[0] is the tuple)."""
        rows = payload if isinstance(payload, list) else None
        if rows and isinstance(rows[0], str):  # a bare tuple
            rows = [rows]
        if not rows or not all(isinstance(r, list) and len(r) >= 2 for r in rows):
            raise BatchValidationError(f"champion-augments/{cid}: not a list of tuples")
        mine = [r for r in rows if str(r[0]) == cid]
        if len(mine) != 1:
            raise BatchValidationError(f"champion-augments/{cid}: {len(mine)} tuples for this champion")
        tup = mine[0]
        if not isinstance(tup[1], str):
            raise BatchValidationError(f"champion-augments/{cid}: stats_json is not a string")
        try:
            stats = json.loads(tup[1])
        except ValueError:
            raise BatchValidationError(f"champion-augments/{cid}: stats_json is not JSON") from None
        if not isinstance(stats, dict) or not isinstance(stats.get("augments"), dict):
            raise BatchValidationError(f"champion-augments/{cid}: stats_json has no augments object")
        version = tup[2] if len(tup) > 2 and isinstance(tup[2], str) else None
        date = _date(tup[3], f"champion-augments/{cid} date") if len(tup) > 3 else None
        return stats, version, date

    def _champion_augments(self, cid: str, payload: object, release: dict, rarity_of: dict[str, str],
                           dates: list[str], other_patch: list, found: dict[str, list]) -> tuple[
            NormalizedChampionAugment, ...]:
        """Champion+augment rows from the 1-credit raw endpoint.

        The fields are nullable. A complete outcome triplet (win_rate, num_games,
        num_win_games) is a measured champion-specific outcome: the batch validator
        checks wins/games against win_rate. All three null means not published.
        Partial triplets fail closed instead of inferring a denominator."""
        if payload is None:  # the provider answered 404 for this champion's file
            found["perChampionFileMissing"].append(cid)
            return ()
        stats, version, date = self._raw_champion_tuple(payload, cid)
        # the tuple's version is the game patch the per-champion rows were measured on
        if version is not None and version.split(".")[:2] != release["gamePatch"].split("."):
            other_patch.append(("champion", cid, version))
            return ()
        if date:
            dates.append(date)
        pair_population = _population(stats.get("source"), stats.get("region"))
        rows: list[NormalizedChampionAugment] = []
        for key, row in stats["augments"].items():
            where = f"champion-augments/{cid} augment {key}"
            aid = source_id(key, where)
            if not isinstance(row, dict):
                raise BatchValidationError(f"{where}: not an object")
            rarity = rarity_of.get(aid)
            if rarity is None:
                found["championAugmentsNotInAugmentList"].append([cid, aid])
                continue
            pick = to_pct(row.get("pick_rate"), SCALE, f"{where} pick_rate")
            if pick is None:
                found["championAugmentsWithoutPickRate"].append([cid, aid])
                continue

            outcome_names = ("win_rate", "num_games", "num_win_games")
            present = [name for name in outcome_names if row.get(name) is not None]
            if not present:
                win = games = wins = None
                semantics = "not-published"
                found["championAugmentOutcomesNotPublished"].append([cid, aid])
            elif len(present) == len(outcome_names):
                win = to_pct(row.get("win_rate"), SCALE, f"{where} win_rate")
                games = to_count(row.get("num_games"), f"{where} num_games")
                wins = to_count(row.get("num_win_games"), f"{where} num_win_games")
                semantics = "champion-specific"
                found["championAugmentOutcomesPublished"].append([cid, aid])
            else:
                raise BatchValidationError(
                    f"{where}: win_rate, num_games and num_win_games must be all published or all null; "
                    f"published: {present}"
                )

            # the triplet's own provenance, per row: never the snapshot's population, patch or date
            win_patch = row.get("win_rate_game_patch")
            rows.append(NormalizedChampionAugment(
                source_augment_id=aid, rarity=rarity,  # type: ignore[arg-type]
                win_rate_pct=win, pick_rate_pct=pick, games=games, wins=wins, win_rate_semantics=semantics,
                source_rank=_positive_int(row.get("rank"), f"{where} rank"),
                source_tier=_positive_int(row.get("tier"), f"{where} tier"),
                population=pair_population,
                win_rate_population=_population(row.get("win_rate_source"), row.get("win_rate_region")),
                win_rate_patch=None if win_patch is None else
                patch_from_client_version(win_patch, f"{where} win_rate_game_patch"),
                win_rate_date=_date(row.get("win_rate_date"), f"{where} win_rate_date"),
                win_rate_generated_at=_timestamp(row.get("win_rate_generated_at"), f"{where} win_rate_generated_at"),
                win_rate_min_games=to_count(row.get("win_rate_minimum_games"), f"{where} win_rate_minimum_games"),
            ))
        # the official recommendation order first (docs: sort ascending by rank)
        rows.sort(key=lambda r: (r.source_rank is None, r.source_rank or 0, _id_order(r.source_augment_id)))
        return tuple(rows)

    def global_rows(self, version: object, global_augments: object) -> tuple[NormalizedGlobalAugment, ...]:
        """Parse just the global augment list for the cheap identity preflight.

        This is the same mapping used by normalize(); it lets the lane reject
        new unreviewed live identities before spending one credit per champion.
        """
        release = self._release(version)
        rows, _ = self._global_augments(global_augments, release, [], [])
        return tuple(rows)

    # ── the batch ──────────────────────────────────────────────────────────
    def normalize(self, version: object, global_augments: object, index: object,
                  details: dict[str, object]) -> NormalizedAramggBatch:
        """`details` maps every ranked champion id to its per-champion payload, or
        to None when the provider answered 404 for that file."""
        self.report = {}
        release = self._release(version)
        dates: list[str] = []
        other_patch: list = []
        glob, rarity_of = self._global_augments(global_augments, release, dates, other_patch)

        champion_rows = self._champion_rows(index, release)
        wanted = [cid for cid, row in champion_rows.items() if _ranked(row)]
        if sorted(details) != sorted(wanted):
            raise BatchValidationError(
                f"per-champion payloads for {len(details)} champions, the ranking lists {len(wanted)}")
        champions: list[NormalizedChampion] = []
        found: dict[str, list] = {"perChampionFileMissing": [], "championAugmentsNotInAugmentList": [],
                                  "championAugmentsWithoutPickRate": [], "championAugmentOutcomesPublished": [],
                                  "championAugmentOutcomesNotPublished": []}
        for cid in wanted:
            row = champion_rows[cid]
            stats = row["stats"]
            where = f"champions.json champion {cid}"
            if stats.get("gamePatch") not in (None, release["gamePatch"]):
                other_patch.append(("champion", cid, stats.get("gamePatch")))
                continue
            date = _date(stats.get("date"), f"{where} date")
            if date:
                dates.append(date)
            name = row.get("name") if isinstance(row.get("name"), str) else None
            champions.append(NormalizedChampion(
                source_champion_id=cid,
                win_rate_pct=to_pct(stats.get("winRate"), SCALE, f"{where} winRate"),  # type: ignore[arg-type]
                pick_rate_pct=to_pct(stats.get("pickRate"), SCALE, f"{where} pickRate"),
                games=to_count(stats.get("games"), f"{where} games"),
                augments=self._champion_augments(cid, details[cid], release, rarity_of, dates, other_patch, found),
                source_champion_name=(row.get("alias") if isinstance(row.get("alias"), str) else None) or name,
                population=_population(stats.get("source"), stats.get("region")),
                source_tier=_positive_int(stats.get("tier"), f"{where} tier"),
            ))

        # mid-rollover: judged per resource, each champion counted once
        other_augments = {x[1] for x in other_patch if x[0] == "augment"}
        other_champions = {x[1] for x in other_patch if x[0] == "champion"}
        for label, bad, total in (("augments", other_augments, len(glob) + len(other_augments)),
                                  ("champions", other_champions, len(wanted))):
            if bad and len(bad) > MAX_OTHER_PATCH_SHARE * total:
                raise BatchValidationError(
                    f"{len(bad)} of {total} {label} are labelled with another game patch than release "
                    f"{release['gamePatch']}: the release is mid-rollover")
        if not dates:
            raise BatchValidationError("no row carries a source date: the observation date is unknown")
        earliest, latest = min(dates), max(dates)
        spread = (datetime.strptime(latest, "%Y-%m-%d") - datetime.strptime(earliest, "%Y-%m-%d")).days
        self.report.update({
            "championsNotRanked": sorted((cid for cid in champion_rows if cid not in wanted), key=_id_order),
            "otherPatchRows": [list(x) for x in other_patch],
            **found,
            "sourceDates": {"earliest": earliest, "latest": latest, "spreadDays": spread},
        })
        # Date-only source: the feed's date is the EARLIEST row date, so no row is
        # older than the feed claims; no exact time is invented.
        return NormalizedAramggBatch(
            observation=Observation(patch=release["patch"], observed_at=None, data_date=earliest,
                                    data_version=release["dataVersion"], source_patch=release["gamePatch"],
                                    published_at=release["publishedAt"]),
            global_augments=tuple(glob),
            champions=tuple(champions),
        )


def _id_order(value: str) -> tuple[int, str]:
    """Numeric ids in numeric order, anything else after them."""
    return (0, f"{int(value):012d}") if value.isdigit() else (1, value)
