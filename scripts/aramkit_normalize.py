"""ARAMKit public statistics files → NormalizedAramggBatch. The only module that
may know ARAMKit's field names.

Files (one release = one dataPath, see aramkit_contract.py):
  aramkit.com/en-US page config        aramKitDataVersions  → Observation
  stats/all/augment-rankings.json      {all: [...], stages}  → NormalizedGlobalAugment
  stats/all/champion-rankings.json     {rows: [...]}         → champion ids + rates
  stats/all/champion-details/{id}.json augments.all/stages   → NormalizedChampionAugment (+ stages)

Field names were read from ARAMKit's files on 2026-10-13
(docs/research/2026-10-13-aramkit-lane.md) and checked against the real
16.20 release on 2026-10-14 (the "ARAMKit file shapes" workflow): unlike the
two champion files, augment-rankings.json has no `rows` list; its rows are
`all`, with per-pick global rows under `stages` (not read yet). Rates are 0..1 fractions,
converted here exactly once. ARAMKit's augment ids are CommunityDragon roster
ids (DropBear = 2031), so identity comes from our own CDragon catalog
(augment-base-catalog.json `cdragon.rosterId`): the provider row's key is the
catalog's augmentNameId, never a name match. Anything this module does not
recognise fails closed with a BatchValidationError, or is left out and listed
in `report`, never filled in.
"""

from __future__ import annotations

import json
import re
from datetime import datetime
from pathlib import Path

from aramgg_adapter_contract import (
    MAX_AUGMENT_STAGE,
    PROFILE_UNITS,
    BatchValidationError,
    NormalizedAramggBatch,
    NormalizedAugmentStage,
    NormalizedBracket,
    NormalizedChampion,
    NormalizedChampionAugment,
    NormalizedGlobalAugment,
    Observation,
    RateScale,
)
from aramgg_normalize import _id_order, patch_from_client_version, source_id, to_count, to_pct
from mayhem_non_cards import PENTAKILL_UPGRADE_ROSTER_IDS

ROOT = Path(__file__).resolve().parent.parent
BASE_CATALOG = ROOT / "data" / "internal" / "augment-base-catalog.json"
PROVIDER = "aramkit"
SCALE: RateScale = "fraction-0-1"
RARITIES = ("prismatic", "gold", "silver")
# ARAMKit's letters, strongest first, onto the 1..5 tier the catalog maps to S+..C
# (the same ordinal mapping the ARAMGG lane uses).
TIER_ORDER = ("S", "A", "B", "C", "D")
DATA_PATH_RE = re.compile(r"data/(\d{2}\.\d{1,2})-(\d{8})-([0-9a-f]{6,64})")
# a release with more than this share of champions missing their file is broken, not thin
MAX_MISSING_DETAIL_SHARE = 0.05
# 26.21 Pentakill Headliner: the HEAVY/POWER/THRASH/DOOM ability-upgrade screen uses augment ids
# 3170-3173 (+ a blank 3176; 3174-3175 do not exist). Not offered cards, so never augment statistics,
# whatever the catalog says (plan wasfun-patch-26.21 section 1f).
HEADLINER_UPGRADE_IDS = PENTAKILL_UPGRADE_ROSTER_IDS
# champion.stats fields ARAMKit publishes as 0..1 fractions (damageShare 0.2096 seen 2026-10-13)
FRACTION_PROFILE_FIELDS = ("damageShare", "killParticipation")


def split_brackets(payload: object) -> tuple[object, object]:
    """The client returns {"all": ..., "high": ...} for the champion list and
    each champion file; a payload without that envelope is the main bracket."""
    if isinstance(payload, dict) and set(payload) == {"all", "high"}:
        return payload["all"], payload["high"]
    return payload, None


# ── the release ────────────────────────────────────────────────────────────
def data_paths_from_page(html: str) -> list[str]:
    """Every dataPath the page config names, in page order, without duplicates.
    The config may escape slashes ("data\\/16.20-…" or "data\\u002F16.20-…")."""
    if not isinstance(html, str):
        raise BatchValidationError("aramkit.com page: not text")
    text = html.replace("\\u002F", "/").replace("\\/", "/")
    seen: list[str] = []
    for match in DATA_PATH_RE.finditer(text):
        if match.group(0) not in seen:
            seen.append(match.group(0))
    return seen


def _path_key(path: str) -> tuple[int, int, str]:
    match = DATA_PATH_RE.fullmatch(path)
    if match is None:
        raise BatchValidationError(f"dataPath {path!r} is not data/<clientPatch>-<YYYYMMDD>-<hash>")
    major, minor = match.group(1).split(".")
    return int(major), int(minor), match.group(2)


def newest_data_path(paths: list[str]) -> str:
    """The newest release: highest client patch, then latest date."""
    if not paths:
        raise BatchValidationError("aramkit.com page: no dataPath found (the page config changed?)")
    return max(paths, key=_path_key)


def release(version: object) -> dict:
    """The version payload the client built: {"dataPath": ..., "dataPaths": [...]}."""
    if not isinstance(version, dict) or not isinstance(version.get("dataPath"), str):
        raise BatchValidationError("ARAMKit version payload: no dataPath")
    path = version["dataPath"]
    match = DATA_PATH_RE.fullmatch(path)
    if match is None:
        raise BatchValidationError(f"dataPath {path!r} is not data/<clientPatch>-<YYYYMMDD>-<hash>")
    game_patch, ymd = match.group(1), match.group(2)
    try:
        date = datetime.strptime(ymd, "%Y%m%d").date().isoformat()
    except ValueError:
        raise BatchValidationError(f"dataPath {path!r}: {ymd!r} is not a date") from None
    return {"gamePatch": game_patch, "patch": patch_from_client_version(game_patch, f"dataPath {path}"),
            "dataVersion": path, "dataDate": date}


# ── our CDragon catalog: roster id → augmentNameId, name, rarity ───────────
def load_catalog(path: Path = BASE_CATALOG) -> dict[str, dict]:
    doc = json.loads(path.read_text(encoding="utf-8"))
    out: dict[str, dict] = {}
    for row in doc.get("augments", []):
        roster = (row.get("cdragon") or {}).get("rosterId")
        if roster is None or row.get("rarity") not in RARITIES:
            continue
        out[str(roster)] = {"augmentId": row.get("augmentId"), "name": row.get("name") or row.get("augmentId"),
                            "rarity": row["rarity"]}
    return out


def _rows(payload: object, resource: str) -> list[dict]:
    if not isinstance(payload, dict) or not isinstance(payload.get("rows"), list):
        raise BatchValidationError(f"{resource}: no rows list")
    rows = payload["rows"]
    for i, row in enumerate(rows):
        if not isinstance(row, dict):
            raise BatchValidationError(f"{resource} rows[{i}]: not an object")
    if not rows:
        raise BatchValidationError(f"{resource}: no rows")
    return rows


def _augment_rows(payload: object) -> list[dict]:
    """augment-rankings.json: {"all": [rows], "stages": {"1": [rows], ...}}."""
    if not isinstance(payload, dict) or not isinstance(payload.get("all"), list):
        raise BatchValidationError("augment-rankings.json: no `all` list")
    return _rows({"rows": payload["all"]}, "augment-rankings.json all")


def _tier(value: object, where: str, unknown: list) -> int | None:
    if value is None:
        return None
    if isinstance(value, str) and value.strip().upper() in TIER_ORDER:
        return TIER_ORDER.index(value.strip().upper()) + 1
    unknown.append([where, value])
    return None


def _rank(value: object, where: str) -> int | None:
    count = to_count(value, where)
    if count == 0:
        raise BatchValidationError(f"{where}: rank 0")
    return count


def _available_stages(value: object, where: str) -> tuple[int, ...]:
    if value is None:
        return ()
    if not isinstance(value, list) or any(isinstance(v, bool) or not isinstance(v, int) for v in value):
        raise BatchValidationError(f"{where}: availableStages {value!r} is not a list of pick numbers")
    # past the last K/DA extra pick nothing is known to exist; drop it rather than fail the release
    return tuple(sorted({v for v in value if v <= MAX_AUGMENT_STAGE}))


def _bracket(row: dict | None, where: str, games_all: int | None, unknown_tiers: list) -> NormalizedBracket | None:
    """A high-bracket row as a NormalizedBracket; None when absent or without an outcome."""
    if row is None:
        return None
    win = to_pct(row.get("winRate"), SCALE, f"{where} winRate")
    games = to_count(row.get("sampleCount"), f"{where} sampleCount")
    if win is None or not games:
        return None
    return NormalizedBracket(win_rate_pct=win, pick_rate_pct=to_pct(row.get("pickRate"), SCALE, f"{where} pickRate"),
                             games=games, source_tier=_tier(row.get("tier"), where, unknown_tiers))


def _high_augment_rows(cid: str, payload: object, found: dict) -> dict[str, dict]:
    if payload is None:
        return {}
    augments = payload.get("augments") if isinstance(payload, dict) else None
    rows = augments.get("all") if isinstance(augments, dict) else None
    if not isinstance(rows, list):
        raise BatchValidationError(f"champion-details/{cid} (high): augments.all is not a list")
    out: dict[str, dict] = {}
    for row in rows:
        if not isinstance(row, dict):
            raise BatchValidationError(f"champion-details/{cid} (high): augment row is not an object")
        out[source_id(row.get("id"), f"champion-details/{cid} (high) augment id")] = row
    return out


def _profile(cid: str, payload: object, found: dict) -> tuple[tuple[str, float], ...]:
    """champion.stats → (name, value) in PROFILE_UNITS names; fractions become percentages.
    Fields we do not know (or that are not plain numbers) are listed in the report, never guessed."""
    champion = payload.get("champion") if isinstance(payload, dict) else None
    stats = champion.get("stats") if isinstance(champion, dict) else None
    if not isinstance(stats, dict):
        return ()
    out: list[tuple[str, float]] = []
    for name, value in stats.items():
        if name in ("sampleCount", "winRate", "pickRate", "blueWinRate", "redWinRate"):
            continue  # carried by the ranking row
        if name not in PROFILE_UNITS or isinstance(value, bool) or not isinstance(value, (int, float)):
            found["profileFieldsNotRecognised"].append([cid, name])
            continue
        if name in FRACTION_PROFILE_FIELDS:
            if not 0 <= value <= 1:
                found["profileFieldsNotRecognised"].append([cid, name])
                continue
            value = round(value * 100, 2)
        out.append((name, float(value)))
    return tuple(out)


# Item builds kept per champion (champion-details `builds` / `items`, the "filtered" variant, which
# leaves out items granted by augments and, as read 2026-11-13, every item ARAMKit links to an
# augment; those are read from "unfiltered" by `_item_fits`). Caps keep the feed small; rows past them are the long tail.
BUILD_VARIANT = "filtered"
MAX_BUILD_ROUTES = 2
MAX_BUILD_STARTERS = 3
MAX_BUILD_BOOTS = 4
MAX_BUILD_LATER = 6
MAX_SLOT_ITEMS = 8
MAX_ALL_ITEMS = 60
ITEM_SLOTS = 6


def _item_id(value: object, where: str) -> str:
    """An item id as a string; 0 is ARAMKit's "no boots" and comes back as "0"."""
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise BatchValidationError(f"{where}: item id {value!r} is not a non-negative integer")
    return str(value)


def _rates(row: dict, where: str, share_key: str = "share") -> dict:
    games = to_count(row.get("sampleCount"), f"{where} sampleCount")
    win = to_pct(row.get("winRate"), SCALE, f"{where} winRate")
    share = to_pct(row.get("pickRate"), SCALE, f"{where} pickRate")
    if not games or win is None or share is None:
        raise BatchValidationError(f"{where}: games, win rate or pick rate missing")
    return {"games": games, share_key: share, "winRate": win}


def _ids(items: object, where: str) -> list[str]:
    if not isinstance(items, list) or not items:
        raise BatchValidationError(f"{where}: item list missing")
    return [_item_id(i.get("id") if isinstance(i, dict) else None, where) for i in items]


def _by_games(rows: list[dict]) -> list[dict]:
    return sorted(rows, key=lambda r: -r["games"])


def _builds(cid: str, payload: object, found: dict) -> dict | None:
    """champion-details `builds` + `items` → the champion's item builds (rates in percent):
    build families (lethality, crit, …) → core sets of three → the buy orders players used, each
    with its starters, boots and later items; plus the items bought in each of slots 1-6. Every
    share is of the row above it (family: of the champion's games; core: of its family; route: of
    its core; starters/boots/later: of the route; slot rows: of the games that reached the slot;
    `items`: every item the champion finished, as the provider lists it). A champion
    whose rows do not read is reported and left without builds, never guessed."""
    if not isinstance(payload, dict) or not isinstance(payload.get("builds"), dict):
        found["buildsMissing"].append(cid)
        return None
    where = f"champion-details/{cid} builds"
    try:
        variant = payload["builds"].get(BUILD_VARIANT)
        if not isinstance(variant, dict):
            raise BatchValidationError(f"{where}: no {BUILD_VARIANT} builds")
        families = []
        for fam in variant.get("archetypes") or []:
            fw = f"{where} {fam.get('key')!r}"
            cores = []
            for prof in fam.get("profiles") or []:
                routes = []
                for route in (prof.get("routes") or [])[:MAX_BUILD_ROUTES]:
                    rw = f"{fw} route"
                    routes.append({
                        "order": _ids(route.get("purchaseOrder"), f"{rw} purchaseOrder"), **_rates(route, rw),
                        "starters": [{"items": _ids(x.get("items"), f"{rw} starter"), **_rates(x, f"{rw} starter")}
                                     for x in (route.get("starters") or [])[:MAX_BUILD_STARTERS]],
                        "boots": [{"item": _item_id((x.get("item") or {}).get("id"), f"{rw} boots"), **_rates(x, f"{rw} boots")}
                                  for x in (route.get("boots") or [])[:MAX_BUILD_BOOTS]],
                        "later": [{"item": _item_id((x.get("item") or {}).get("id"), f"{rw} later"), **_rates(x, f"{rw} later")}
                                  for x in (route.get("laterItems") or [])[:MAX_BUILD_LATER]],
                    })
                cores.append({"items": _ids(prof.get("itemSet"), f"{fw} itemSet"), **_rates(prof, f"{fw} core"),
                              "routeCoverage": to_pct(prof.get("routeCoverageRate"), SCALE, f"{fw} routeCoverageRate"),
                              "routes": _by_games(routes)})
            if not isinstance(fam.get("key"), str) or not fam["key"]:
                raise BatchValidationError(f"{fw}: family key missing")
            families.append({"key": fam["key"], **_rates(fam, fw, "pickRate"), "cores": _by_games(cores)})
        slots: dict[str, list[dict]] = {}
        item_slots = ((payload.get("items") or {}).get(BUILD_VARIANT) or {}).get("slots") or {}
        for label in map(str, range(1, ITEM_SLOTS + 1)):
            rows = [{"item": _item_id(r.get("id"), f"{where} slot {label}"), **_rates(r, f"{where} slot {label}", "pickRate")}
                    for r in item_slots.get(label) or []]
            if rows:
                slots[label] = _by_games(rows)[:MAX_SLOT_ITEMS]
        every = [{"item": _item_id(r.get("id"), f"{where} item"), **_rates(r, f"{where} item", "pickRate")}
                 for r in ((payload.get("items") or {}).get(BUILD_VARIANT) or {}).get("all") or []]
    except BatchValidationError as exc:
        found["buildsNotRecognised"].append([cid, str(exc)[:160]])
        return None
    if not families and not slots:
        found["buildsMissing"].append(cid)
        return None
    total = variant.get("sampleCount")
    return {"variant": BUILD_VARIANT,
            "games": to_count(total, f"{where} sampleCount"),
            "pickRate": to_pct(variant.get("pickRate"), SCALE, f"{where} pickRate"),
            "families": _by_games(families), "slots": slots, "items": _by_games(every)[:MAX_ALL_ITEMS]}


# Items bought with each augment, per champion (champion-details `items.unfiltered.all[].augmentSpecific`).
FITS_VARIANT = "unfiltered"
MAX_FITS_PER_AUGMENT = 8
# "Upgrade <item>" augments need the item they upgrade, so their fits restate it (Yasuo 16.22:
# Upgrade_Ravenous → Ravenous Hydra in 76% of games). A precondition, not a reason to buy: dropped.
ITEM_UPGRADE_PREFIX = "Upgrade_"


def _lift(value: object, where: str) -> float:
    """ARAMKit's synergyDelta, a 0..1-scale difference, in points."""
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not -1 <= value <= 1:
        raise BatchValidationError(f"{where}: synergyDelta {value!r} is not a difference of rates")
    return round(value * 100, 2)


def _item_fits(cid: str, payload: object, catalog: dict[str, dict], found: dict) -> dict | None:
    """champion-details `items.unfiltered.all[].augmentSpecific` → for each augment (our
    augmentNameId), the items this champion's players bought while holding it: games, the share of
    the item's games that held the augment, the win rate of those games and ARAMKit's lift (points),
    most games first.

    ARAMKit's filtered variant leaves out every item that carries `augmentSpecific` (read
    2026-11-13, champions 157/266/22 on 16.22: 5-10 such items each, all of them absent from
    `filtered`), so filtered membership must not gate fits: it threw every fit away. Items an
    augment grants (Void Immolation, Ultra Hydra, Golden Spatula) carry no `augmentSpecific` in
    the same files, so they never become fits.
    Unreadable rows are reported and the champion keeps its builds without fits; an augment our
    catalog lacks (or a Headliner upgrade) is reported and dropped; linked rows that still yield no
    fit are reported as `itemFitsEmpty`."""
    items = (payload.get("items") or {}) if isinstance(payload, dict) else {}
    linked = (items.get(FITS_VARIANT) or {}).get("all")
    if not isinstance(linked, list):
        return None
    where = f"champion-details/{cid} items.{FITS_VARIANT}"
    fits: dict[str, list[dict]] = {}
    unknown: list[str] = []
    seen_linked = False
    try:
        for row in linked:
            if not isinstance(row, dict) or not row.get("augmentSpecific"):
                continue
            item = _item_id(row.get("id"), f"{where} item")
            seen_linked = True
            for fit in row["augmentSpecific"]:
                fw = f"{where} item {item} augment"
                if not isinstance(fit, dict):
                    raise BatchValidationError(f"{fw}: not a row")
                roster = source_id(fit.get("id"), f"{fw} id")
                augment = (catalog.get(roster) or {}).get("augmentId")
                if roster in HEADLINER_UPGRADE_IDS or not augment:
                    if roster not in unknown:
                        unknown.append(roster)
                    continue
                if augment.startswith(ITEM_UPGRADE_PREFIX):
                    continue
                fits.setdefault(augment, []).append(
                    {"item": item, **_rates(fit, fw), "lift": _lift(fit.get("synergyDelta"), fw)})
    except BatchValidationError as exc:
        found["itemFitsNotRecognised"].append([cid, str(exc)[:160]])
        return None
    if unknown:
        found["itemFitsNotInCatalog"].append([cid, unknown])
    if seen_linked and not fits:
        found["itemFitsEmpty"].append(cid)
    return {augment: _by_games(rows)[:MAX_FITS_PER_AUGMENT] for augment, rows in fits.items()}


# Builds per augment (champion-details/<id>-single-augments.json, attached by the client as
# `singleAugments`): for the champion's mainstream augments, the builds of the games that held
# it, in the champion builds' own layout cut short. Mainstream (`mainstream_augments`): its
# AUGMENT_BUILDS_BY_GAMES most played augments plus its AUGMENT_BUILDS_BY_WIN best by win rate
# among those with AUGMENT_BUILDS_STRONG_GAMES games (so Yasuo + BEES, 45,734 games at 75.4% on
# 16.22 but not among his 10 most played, is kept); each needs MIN_AUGMENT_BUILD_GAMES build games.
MIN_AUGMENT_BUILD_GAMES = 2000
AUGMENT_BUILDS_BY_GAMES = 8
AUGMENT_BUILDS_BY_WIN = 6
AUGMENT_BUILDS_STRONG_GAMES = 5000
MAX_AUGMENT_BUILDS = AUGMENT_BUILDS_BY_GAMES + AUGMENT_BUILDS_BY_WIN


def mainstream_augments(detail: object) -> list[str] | None:
    """Roster ids of the champion's mainstream augments (see above), from its champion file's
    `augments.all`; None when that list does not read."""
    rows = ((detail.get("augments") or {}).get("all") if isinstance(detail, dict) else None)
    if not isinstance(rows, list):
        return None
    good = [r for r in rows if isinstance(r, dict) and isinstance(r.get("sampleCount"), int)
            and not isinstance(r.get("sampleCount"), bool) and isinstance(r.get("winRate"), (int, float))]
    by_games = sorted(good, key=lambda r: -r["sampleCount"])[:AUGMENT_BUILDS_BY_GAMES]
    strong = [r for r in good if r["sampleCount"] >= AUGMENT_BUILDS_STRONG_GAMES]
    by_win = sorted(strong, key=lambda r: (-r["winRate"], -r["sampleCount"]))[:AUGMENT_BUILDS_BY_WIN]
    out: list[str] = []
    for r in by_games + by_win:
        if str(r.get("id")) not in out:
            out.append(str(r.get("id")))
    return out
AUGMENT_BUILD_FAMILIES = 2
AUGMENT_BUILD_CORES = 3
AUGMENT_BUILD_SLOTS = ("1", "2", "3")
AUGMENT_BUILD_SLOT_ITEMS = 4


def _augment_builds(cid: str, payload: object, catalog: dict[str, dict], found: dict) -> dict | None:
    """`singleAugments` → {augmentNameId: builds}, each read by `_builds` from the augment's own
    `builds` + `items` rows (so every share is of the games that held the augment) and cut to
    its top families, cores (one buy order each, its best two boots and starter) and the first
    three item slots. An augment our catalog lacks or a Headliner upgrade is dropped; a file that
    does not read is reported and the champion keeps its builds without these."""
    single = payload.get("singleAugments") if isinstance(payload, dict) else None
    if single is None:
        return None
    where = f"champion-details/{cid}-single-augments"
    if not isinstance(single, dict) or not isinstance(single.get("builds"), list):
        found["augmentBuildsNotRecognised"].append([cid, f"{where}: no builds list"])
        return None
    items_by = {str(r.get("augmentId")): r for r in single.get("items") or [] if isinstance(r, dict)}
    wanted = mainstream_augments(payload)
    out: dict[str, dict] = {}
    rows = [r for r in single["builds"] if isinstance(r, dict)]
    for row in sorted(rows, key=lambda r: -(r.get("sampleCount") if isinstance(r.get("sampleCount"), int) else -1)):
        roster = str(row.get("augmentId"))
        augment = (catalog.get(roster) or {}).get("augmentId")
        games = row.get("sampleCount")
        if roster in HEADLINER_UPGRADE_IDS or not augment or not isinstance(games, int) or games < MIN_AUGMENT_BUILD_GAMES:
            continue
        if wanted is not None and roster not in wanted:
            continue
        item_row = items_by.get(roster) or {}
        local = {"buildsMissing": [], "buildsNotRecognised": []}
        built = _builds(f"{cid} augment {roster}", {
            "builds": {BUILD_VARIANT: {k: row.get(k) for k in ("sampleCount", "pickRate", "archetypes")}},
            "items": {BUILD_VARIANT: {"all": [], "slots": item_row.get("slots") or {}}},
        }, local)
        if local["buildsNotRecognised"]:
            found["augmentBuildsNotRecognised"].extend(local["buildsNotRecognised"])
            continue
        if built is None:
            continue
        families = []
        for fam in built["families"][:AUGMENT_BUILD_FAMILIES]:
            cores = [{**core, "routes": [{**r, "starters": r["starters"][:1], "boots": r["boots"][:2], "later": []}
                                         for r in core["routes"][:1]]}
                     for core in fam["cores"][:AUGMENT_BUILD_CORES]]
            families.append({**fam, "cores": cores})
        slots = {k: v[:AUGMENT_BUILD_SLOT_ITEMS] for k, v in built["slots"].items() if k in AUGMENT_BUILD_SLOTS}
        out[augment] = {"variant": BUILD_VARIANT, "games": built["games"], "pickRate": built["pickRate"],
                        "families": families, "slots": slots}
        if len(out) == MAX_AUGMENT_BUILDS:
            break
    return dict(sorted(out.items(), key=lambda kv: -(kv[1]["games"] or 0)))


# Summoner spell pairs, skill max orders and augment pairs per champion (champion-details
# `summoners`, `skills`, `augmentCombinations`). ARAMKit lists at most a handful of each.
MAX_LOADOUT_ROWS = 10
SKILL_ORDER_RE = re.compile(r"[QWER](>[QWER])+")


def _loadout(cid: str, payload: object, catalog: dict[str, dict], found: dict) -> dict | None:
    """champion-details `summoners` / `skills` / `augmentCombinations` → the champion's summoner
    spell pairs (Riot spell keys), skill max orders ("Q>W>E" → ["Q", "W", "E"]) and best augment
    pairs (our augmentNameIds), each with games, the provider's pick rate and win rate, in percent. A section whose rows do not read is reported and left out, never guessed; a pair
    naming an augment our catalog lacks (or a Headliner upgrade screen) is reported and dropped."""
    if not isinstance(payload, dict):
        return None
    out: dict[str, list[dict]] = {}

    def section(key: str, read) -> None:
        rows = payload.get(key)
        if rows is None:
            return
        where = f"champion-details/{cid} {key}"
        try:
            if not isinstance(rows, list):
                raise BatchValidationError(f"{where}: not a list")
            got = [r for r in (read(row, f"{where} row") for row in rows) if r is not None]
        except BatchValidationError as exc:
            found["loadoutNotRecognised"].append([cid, str(exc)[:160]])
            return
        if got:
            out[key] = _by_games(got)[:MAX_LOADOUT_ROWS]

    def spells(row: object, where: str) -> dict:
        if not isinstance(row, dict) or not isinstance(row.get("spells"), list) or len(row["spells"]) != 2:
            raise BatchValidationError(f"{where}: not a pair of spells")
        ids = []
        for spell in row["spells"]:
            sid = spell.get("id") if isinstance(spell, dict) else None
            if isinstance(sid, bool) or not isinstance(sid, int) or sid <= 0:
                raise BatchValidationError(f"{where}: spell id {sid!r} is not a positive integer")
            ids.append(str(sid))
        return {"spells": ids, **_rates(row, where, "pickRate")}

    def skills(row: object, where: str) -> dict:
        order = row.get("order") if isinstance(row, dict) else None
        if not isinstance(order, str) or not SKILL_ORDER_RE.fullmatch(order.replace(" ", "")):
            raise BatchValidationError(f"{where}: skill order {order!r} is not like Q>W>E")
        return {"order": order.replace(" ", "").split(">"), **_rates(row, where, "pickRate")}

    def pairs(row: object, where: str) -> dict | None:
        ids = row.get("augmentIds") if isinstance(row, dict) else None
        if not isinstance(ids, list) or len(ids) != 2:
            raise BatchValidationError(f"{where}: not a pair of augments")
        roster = [source_id(i, f"{where} augment id") for i in ids]
        known = [(catalog.get(r) or {}).get("augmentId") for r in roster]
        if any(r in HEADLINER_UPGRADE_IDS for r in roster) or not all(known):
            found["augmentPairsNotInCatalog"].append([cid, roster])
            return None
        return {"augments": known, **_rates(row, where, "pickRate")}

    section("summoners", spells)
    section("skills", skills)
    section("augmentCombinations", pairs)
    if "augmentCombinations" in out:
        out["augmentPairs"] = out.pop("augmentCombinations")
    return out or None


class AramkitNormalizer:
    """Maps ARAMKit's files. See the module docstring."""

    def __init__(self, catalog: dict[str, dict] | None = None) -> None:
        self.catalog = catalog if catalog is not None else load_catalog()
        self.report: dict = {}

    # ── release ────────────────────────────────────────────────────────────
    def release_identity(self, version: object) -> str:
        return release(version)["dataVersion"]

    def release_patch(self, version: object) -> str:
        return release(version)["patch"]

    def check_lists(self, version: object, global_payload: object, index_payload: object) -> None:
        release(version)
        _augment_rows(global_payload)
        self._champion_rows(split_brackets(index_payload)[0])

    # ── champion-rankings.json ─────────────────────────────────────────────
    @staticmethod
    def _champion_rows(index_payload: object) -> dict[str, dict]:
        rows: dict[str, dict] = {}
        for i, row in enumerate(_rows(index_payload, "champion-rankings.json")):
            cid = source_id(row.get("id"), f"champion-rankings.json rows[{i}].id")
            if not cid.isdigit():
                raise BatchValidationError(f"champion-rankings.json rows[{i}]: id {cid!r} is not a Riot numeric key")
            if cid in rows:
                raise BatchValidationError(f"champion-rankings.json: champion {cid} listed twice")
            rows[cid] = row
        return rows

    def _high_champion_rows(self, index_high: object, missing: list) -> dict[str, dict]:
        if index_high is None:
            missing.append("champion-rankings.json (high)")
            return {}
        return self._champion_rows(index_high)

    def champion_ids(self, index_payload: object) -> list[str]:
        """Champions with a published win rate over games: one file each."""
        rows = self._champion_rows(split_brackets(index_payload)[0])
        return [cid for cid, row in rows.items() if row.get("winRate") is not None and row.get("sampleCount")]

    # ── augment-rankings.json ──────────────────────────────────────────────
    def _global_augments(self, payload: object, unknown_tiers: list) -> tuple[list[NormalizedGlobalAugment], dict[str, str]]:
        out: list[NormalizedGlobalAugment] = []
        rarity_of: dict[str, str] = {}
        not_in_catalog: list[str] = []
        not_published: list[str] = []
        upgrades: list[str] = []
        seen: set[str] = set()
        for i, row in enumerate(_augment_rows(payload)):
            where = f"augment-rankings.json all[{i}]"
            aid = source_id(row.get("id"), f"{where}.id")
            if aid in seen:
                raise BatchValidationError(f"augment-rankings.json: augment {aid} listed twice")
            seen.add(aid)
            if aid in HEADLINER_UPGRADE_IDS:
                upgrades.append(aid)
                continue
            card = self.catalog.get(aid)
            if card is None:
                not_in_catalog.append(aid)
                continue
            rarity_of[aid] = card["rarity"]
            win = to_pct(row.get("winRate"), SCALE, f"{where} winRate")
            pick = to_pct(row.get("pickRate"), SCALE, f"{where} pickRate")
            if win is None or pick is None:
                not_published.append(aid)
                continue
            out.append(NormalizedGlobalAugment(
                source_id=aid, source_name=card["name"], rarity=card["rarity"],  # type: ignore[arg-type]
                # every listed augment was played on this release
                availability="live", win_rate_pct=win, pick_rate_pct=pick,
                games=to_count(row.get("sampleCount"), f"{where} sampleCount"),
                source_key=card["augmentId"],
                source_rank=_rank(row.get("rank"), f"{where} rank"),
                source_tier=_tier(row.get("tier"), f"augment {aid}", unknown_tiers),
            ))
        # a card only our catalog lacks (a new augment before CDragon names it) still has a rarity
        # for the champion rows if ARAMKit is the only source; leave it out and say so
        self.report["augmentsNotInCatalog"] = sorted(not_in_catalog, key=_id_order)
        self.report["globalAugmentsNotPublished"] = sorted(not_published, key=_id_order)
        self.report["headlinerUpgradesExcluded"] = sorted(upgrades, key=_id_order)
        return out, rarity_of

    def global_rows(self, version: object, global_augments: object) -> tuple[NormalizedGlobalAugment, ...]:
        release(version)
        rows, _ = self._global_augments(global_augments, [])
        return tuple(rows)

    # ── champion-details/{id}.json ─────────────────────────────────────────
    def _stages(self, cid: str, augments: dict, found: dict) -> dict[str, list[NormalizedAugmentStage]]:
        stages = augments.get("stages")
        if stages is None:
            return {}
        if not isinstance(stages, dict):
            raise BatchValidationError(f"champion-details/{cid}: augments.stages is not an object")
        by_augment: dict[str, list[NormalizedAugmentStage]] = {}
        for label, rows in stages.items():
            where = f"champion-details/{cid} stage {label}"
            if not str(label).isdigit():
                raise BatchValidationError(f"{where}: stage label is not a pick number")
            if int(label) > MAX_AUGMENT_STAGE:
                # past the last K/DA extra pick nothing is known to exist; drop it rather than fail the release
                found["stagesBeyondLastPick"].append([cid, label])
                continue
            if not isinstance(rows, list):
                raise BatchValidationError(f"{where}: not a list")
            for row in rows:
                if not isinstance(row, dict):
                    raise BatchValidationError(f"{where}: row is not an object")
                aid = source_id(row.get("id"), f"{where} id")
                if aid in HEADLINER_UPGRADE_IDS:
                    continue
                games = to_count(row.get("sampleCount"), f"{where} augment {aid} sampleCount")
                win = to_pct(row.get("winRate"), SCALE, f"{where} augment {aid} winRate")
                if not games or win is None:
                    found["stageRowsWithoutOutcome"].append([cid, label, aid])
                    continue
                by_augment.setdefault(aid, []).append(NormalizedAugmentStage(
                    stage=int(label), win_rate_pct=win,
                    pick_rate_pct=to_pct(row.get("pickRate"), SCALE, f"{where} augment {aid} pickRate"),
                    games=games))
        return by_augment

    def _champion_augments(self, cid: str, payload: object, rarity_of: dict[str, str], found: dict,
                           unknown_tiers: list, high_payload: object = None) -> tuple[NormalizedChampionAugment, ...]:
        if payload is None:  # ARAMKit answered 404 for this champion's file
            found["perChampionFileMissing"].append(cid)
            return ()
        high_rows = _high_augment_rows(cid, high_payload, found)
        if not isinstance(payload, dict) or not isinstance(payload.get("augments"), dict):
            raise BatchValidationError(f"champion-details/{cid}: no augments object")
        champion = payload.get("champion")
        if isinstance(champion, dict) and champion.get("id") is not None and str(champion["id"]) != cid:
            raise BatchValidationError(f"champion-details/{cid}: the file is champion {champion['id']!r}")
        augments = payload["augments"]
        rows_all = augments.get("all")
        if not isinstance(rows_all, list):
            raise BatchValidationError(f"champion-details/{cid}: augments.all is not a list")
        stages = self._stages(cid, augments, found)
        out: list[NormalizedChampionAugment] = []
        seen: set[str] = set()
        for row in rows_all:
            if not isinstance(row, dict):
                raise BatchValidationError(f"champion-details/{cid}: augment row is not an object")
            aid = source_id(row.get("id"), f"champion-details/{cid} augment id")
            where = f"champion-details/{cid} augment {aid}"
            if aid in seen:
                raise BatchValidationError(f"{where}: listed twice")
            seen.add(aid)
            if aid in HEADLINER_UPGRADE_IDS:
                continue
            rarity = rarity_of.get(aid) or (self.catalog.get(aid) or {}).get("rarity")
            if rarity is None:
                found["championAugmentsNotInCatalog"].append([cid, aid])
                continue
            games = to_count(row.get("sampleCount"), f"{where} sampleCount")
            win = to_pct(row.get("winRate"), SCALE, f"{where} winRate")
            if not games or win is None:
                found["championAugmentOutcomesNotPublished"].append([cid, aid])
                continue
            out.append(NormalizedChampionAugment(
                source_augment_id=aid, rarity=rarity,  # type: ignore[arg-type]
                win_rate_pct=win, pick_rate_pct=to_pct(row.get("pickRate"), SCALE, f"{where} pickRate"),
                games=games, wins=None, win_rate_semantics="champion-specific",
                source_rank=_rank(row.get("rank"), f"{where} rank"),
                source_tier=_tier(row.get("tier"), where, unknown_tiers),
                stages=tuple(sorted(stages.get(aid, ()), key=lambda s: s.stage)),
                blue_win_rate_pct=to_pct(row.get("blueWinRate"), SCALE, f"{where} blueWinRate"),
                red_win_rate_pct=to_pct(row.get("redWinRate"), SCALE, f"{where} redWinRate"),
                available_stages=_available_stages(row.get("availableStages"), where),
                high=_bracket(high_rows.get(aid), f"champion-details/{cid} high augment {aid}", games, unknown_tiers),
            ))
        orphans = sorted(set(stages) - seen, key=_id_order)
        if orphans:
            found["stageRowsWithoutAllStagesRow"].append([cid, orphans])
        out.sort(key=lambda r: (r.source_rank is None, r.source_rank or 0, _id_order(r.source_augment_id)))
        return tuple(out)

    # ── the batch ──────────────────────────────────────────────────────────
    def normalize(self, version: object, global_augments: object, index: object,
                  details: dict[str, object]) -> NormalizedAramggBatch:
        self.report = {}
        rel = release(version)
        unknown_tiers: list = []
        glob, rarity_of = self._global_augments(global_augments, unknown_tiers)
        index_all, index_high = split_brackets(index)
        champion_rows = self._champion_rows(index_all)
        high_rows = self._high_champion_rows(index_high, found_high := [])
        wanted = self.champion_ids(index_all)
        if sorted(details) != sorted(wanted):
            raise BatchValidationError(
                f"per-champion files for {len(details)} champions, the ranking lists {len(wanted)}")
        found: dict[str, list] = {"perChampionFileMissing": [], "championAugmentsNotInCatalog": [],
                                  "championAugmentOutcomesNotPublished": [], "stageRowsWithoutOutcome": [],
                                  "stageRowsWithoutAllStagesRow": [], "stagesBeyondLastPick": [], "highBracketFileMissing": [],
                                  "profileFieldsNotRecognised": [], "highBracketListMissing": found_high,
                                  "buildsMissing": [], "buildsNotRecognised": [],
                                  "itemFitsNotRecognised": [], "itemFitsNotInCatalog": [], "itemFitsEmpty": [],
                                  "augmentBuildsNotRecognised": [],
                                  "loadoutNotRecognised": [], "augmentPairsNotInCatalog": []}
        champions: list[NormalizedChampion] = []
        for cid in wanted:
            row = champion_rows[cid]
            where = f"champion-rankings.json champion {cid}"
            detail, detail_high = split_brackets(details[cid])
            if detail is not None and detail_high is None and index_high is not None:
                found["highBracketFileMissing"].append(cid)
            games = to_count(row.get("sampleCount"), f"{where} sampleCount")
            builds = _builds(cid, detail, found) if detail is not None else None
            fits = _item_fits(cid, detail, self.catalog, found) if builds is not None else None
            if fits:
                builds["itemFits"] = fits
            per_augment = _augment_builds(cid, detail, self.catalog, found) if builds is not None else None
            if per_augment:
                builds["augmentBuilds"] = per_augment
            champions.append(NormalizedChampion(
                source_champion_id=cid,
                win_rate_pct=to_pct(row.get("winRate"), SCALE, f"{where} winRate"),  # type: ignore[arg-type]
                pick_rate_pct=to_pct(row.get("pickRate"), SCALE, f"{where} pickRate"),
                games=games,
                augments=self._champion_augments(cid, detail, rarity_of, found, unknown_tiers, detail_high),
                source_tier=_tier(row.get("tier"), where, unknown_tiers),
                source_rank=_rank(row.get("rank"), f"{where} rank"),
                blue_win_rate_pct=to_pct(row.get("blueWinRate"), SCALE, f"{where} blueWinRate"),
                red_win_rate_pct=to_pct(row.get("redWinRate"), SCALE, f"{where} redWinRate"),
                profile=_profile(cid, detail, found),
                builds=builds,
                loadout=_loadout(cid, detail, self.catalog, found) if detail is not None else None,
                high=_bracket(high_rows.get(cid), f"champion-rankings.json (high) champion {cid}", games,
                              unknown_tiers),
            ))
        if len(found["perChampionFileMissing"]) > MAX_MISSING_DETAIL_SHARE * max(1, len(wanted)):
            raise BatchValidationError(
                f"{len(found['perChampionFileMissing'])} of {len(wanted)} champion files are missing: "
                "the release is incomplete")
        self.report.update({
            "championsNotRanked": sorted((cid for cid in champion_rows if cid not in wanted), key=_id_order),
            **found,
            "unknownTierLabels": unknown_tiers[:20],
            "sourceDates": {"earliest": rel["dataDate"], "latest": rel["dataDate"], "spreadDays": 0},
            "dataPaths": (version.get("dataPaths") if isinstance(version, dict) else None) or [],
        })
        return NormalizedAramggBatch(
            observation=Observation(patch=rel["patch"], observed_at=None, data_date=rel["dataDate"],
                                    data_version=rel["dataVersion"], provider=PROVIDER,
                                    source_patch=rel["gamePatch"], published_at=None),
            global_augments=tuple(glob),
            champions=tuple(champions),
        )
