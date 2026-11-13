#!/usr/bin/env python3
"""The ARAMKit lane end to end over a fake aramkit.com: synthetic files in the
shape read from ARAMKit on 2026-10-13 go through the real client, normalizer
and refresh, and come out as both feeds with per-pick (stage) rows."""

import io
import json
import shutil
import tempfile
import unittest
from dataclasses import replace
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError

import fetch_aramgg_stats as lane
import fetch_aramkit_stats
from aramgg_adapter_contract import BatchValidationError, NormalizedAugmentStage, validate_normalized_batch
from aramgg_client import TransportError
from aramkit_client import AccessDenied, AramkitHttpClient
from aramkit_contract import ARAMKIT_CONTRACT, DATA_HOST
from aramkit_item_sections import item_sections
from aramkit_normalize import AramkitNormalizer, data_paths_from_page, load_catalog, newest_data_path, release
from augment_stats_identity import load_identity_context

ROOT = Path(__file__).resolve().parent.parent
REAL = ROOT / "data" / "internal"
NOW = datetime(2026, 10, 13, 12, 0, tzinfo=timezone.utc)
ROSTER = json.loads((ROOT / "public" / "data" / "champions.json").read_text(encoding="utf-8"))["champions"]
IDENTITY = load_identity_context()
CATALOG = load_catalog()
# roster ids of catalog cards the identity context knows, in a stable order
AUGMENTS = sorted((rid for rid, card in CATALOG.items() if card["augmentId"] in IDENTITY.known_ids), key=int)
OLD_PATH = "data/16.19-20261008-ab12cd34ef56"
NEW_PATH = "data/16.20-20261013-cc5824b85cfd"
NEWER_PATH = "data/16.20-20261014-0123456789ab"


def page(*paths: str) -> bytes:
    # the Next.js flight payload escapes slashes; both escapes occur in the wild
    escaped = [p.replace("/", "\\u002F", 1) for p in paths]
    versions = ",".join(f'{{\\"dataPath\\":\\"{e}\\"}}' for e in escaped)
    return f'<html><script>self.__next_f.push([1,"{{\\"aramKitDataVersions\\":[{versions}]}}"])</script></html>'.encode()


def augment_rankings() -> dict:
    # the real layout (16.20, 2026-10-14): rows under `all`, per-pick global rows under `stages`
    rows = [{"id": int(rid), "rank": n + 1, "tier": "SABCD"[n % 5], "sampleCount": 50_000 + n,
             "winRate": round(0.45 + (n % 10) / 100, 4), "pickRate": round(0.01 + (n % 7) / 100, 4),
             "blueWinRate": 0.5, "redWinRate": 0.5, "stageAgnostic": False, "availableStages": [1, 2, 3, 4]}
            for n, rid in enumerate(AUGMENTS)]
    stages = {str(s): [{k: v for k, v in r.items() if k not in ("stageAgnostic", "availableStages")}
                       | {"sampleCount": r["sampleCount"] // 4} for r in rows] for s in range(1, 5)}
    return {"all": rows, "stages": stages}


def champion_rankings() -> dict:
    return {"rows": [{"id": int(c["id"]), "rank": i + 1, "tier": "SABCD"[i % 5], "sampleCount": 40_000 + i,
                      "winRate": round(0.47 + (i % 7) / 100, 4), "pickRate": round(10 / len(ROSTER), 6),
                      "blueWinRate": 0.5, "redWinRate": 0.5} for i, c in enumerate(ROSTER)]}


def champion_detail(cid: str, i: int) -> dict:
    picked = AUGMENTS[i % 40:(i % 40) + 12]
    rows, stages = [], {str(s): [] for s in range(1, 5)}
    for j, rid in enumerate(picked):
        games = 1000 + 40 * j
        rows.append({"id": int(rid), "rank": j + 1, "tier": "SABCD"[j % 5], "sampleCount": games,
                     "pickRate": round(0.3 - j / 100, 4), "winRate": round(0.44 + ((i + j) % 9) / 100, 4),
                     "blueWinRate": 0.5, "redWinRate": 0.5, "augmentWinRate": 0.5, "augmentRank": 3,
                     "augmentTier": "A", "stageAgnostic": False, "availableStages": [1, 2, 3, 4]})
        for s in range(1, 5):
            stages[str(s)].append({"id": int(rid), "sampleCount": games // 4, "pickRate": 0.08,
                                   "winRate": round(0.42 + (s + j) % 8 / 100, 4)})
    stats = {"sampleCount": 40_000 + i, "winRate": 0.5, "pickRate": 0.05, "kda": 2.8, "damageToChampions": 42934,
             "damageShare": 0.2096, "gameDuration": 1044, "aFieldWeDoNotKnow": 7,
             "physicalDamageToChampions": 30100, "magicDamageToChampions": 11834, "trueDamageToChampions": 1000}
    # the real layout (Nocturne 16.20, read 2026-10-17): spell pairs by Riot key, "Q>W>E" max orders,
    # augment pairs by roster id; numbers differ per champion
    summoners = [{"rank": 1, "spells": [{"id": 4}, {"id": 32}], **_r(23_000 + i, 0.96, 0.4814)},
                 {"rank": 2, "spells": [{"id": 32}, {"id": 6}], **_r(600, 0.02, 0.47)}]
    skills = [{"rank": 2, "order": "Q>E>W", **_r(2000, 0.1, 0.49)},
              {"rank": 1, "order": "Q>W>E", **_r(8000 + i, 0.36, 0.4977)}]
    pairs = [{"rank": 1, "augmentIds": [int(picked[0]), int(picked[1])], **_r(1371 + i, 0.0015, 0.6543)},
             {"rank": 2, "augmentIds": [int(picked[2]), 999999], **_r(900, 0.001, 0.6)},
             {"rank": 3, "augmentIds": [int(picked[3]), 3170], **_r(800, 0.001, 0.6)}]
    return {"champion": {"id": int(cid), "rank": i + 1, "tier": "A", "stats": stats}, "summoners": summoners,
            "skills": skills, "augments": {"all": rows, "stages": stages}, "augmentCombinations": pairs,
            "items": item_slots(i), "builds": item_builds(i)}


def _r(games: int, pick: float, win: float) -> dict:
    return {"sampleCount": games, "pickRate": pick, "winRate": win}


def item_builds(i: int) -> dict:
    """The real layout (Nocturne 16.20, read 2026-10-17): families → profiles (core set) → routes
    (buy order) with starters, boots (id 0 = no boots) and later items. Numbers differ per champion."""
    core = [126697, 6696, (6676, 3031, 6699)[i % 3]]  # real item ids, so the catalog names them
    route = {"rank": 1, "purchaseOrder": [{"id": x} for x in core], **_r(7000 + i, 0.40, 0.4912),
             "starters": [{"rank": 1, "items": [{"id": 1036}, {"id": 3134}], **_r(2800, 0.38, 0.4985)},
                          {"rank": 2, "items": [{"id": 1036}, {"id": 3133}], **_r(1800, 0.25, 0.4961)}],
             "boots": [{"rank": 1, "item": {"id": 3008}, "kind": "boots", **_r(660, 0.09, 0.5056)},
                       {"rank": 2, "item": {"id": 0}, "kind": "boots", **_r(5000, 0.69, 0.492)}],
             "laterItems": [{"rank": r, "item": {"id": x}, "kind": "later", **_r(300 + 10 * r, 0.05, 0.53)}
                            for r, x in enumerate([3142, 2517, 6699, 6333, 3036, 3031, 3814], start=1)]}
    small = {**route, "rank": 2, "purchaseOrder": [{"id": x} for x in reversed(core)], **_r(1500, 0.08, 0.4903)}
    third = {**route, "rank": 3, **_r(900, 0.05, 0.47)}
    profile = {"rank": 1, "itemSet": [{"id": x, "augmentSpecific": []} for x in core], **_r(18000 + i, 0.4465, 0.485),
               "routeCoverageRate": 0.947, "routes": [small, route, third]}
    crit = {"rank": 1, "itemSet": [{"id": 6676}, {"id": 6696}, {"id": 3036}], **_r(7000, 0.14, 0.5083),
            "routeCoverageRate": 0.91, "routes": [route]}
    families = [{"key": "crit", "rank": 1, **_r(5000, 0.0775, 0.4825), "profiles": [crit]},
                {"key": "lethality", "rank": 2, **_r(40000 + i, 0.6372, 0.4831), "profiles": [profile]}]
    return {"filtered": {"sampleCount": 64000, "pickRate": 0.6768, "archetypes": families},
            "unfiltered": {"sampleCount": 64000, "pickRate": 0.6768, "archetypes": families}}


def item_slots(i: int) -> dict:
    slots = {str(s): [{"rank": r, "id": 3000 + 10 * s + r, **_r(100 * (12 - r) + i, 0.01 * (12 - r), 0.48 + r / 200)}
                      for r in range(1, 11)] for s in range(1, 7)}
    every = [{"rank": 1, "id": 3031, **_r(9000 + i, 0.15, 0.51)},  # Infinity Edge
             {"rank": 2, "id": 3006, **_r(4000 + i, 0.07, 0.50)},  # Berserker's Greaves (boots)
             {"rank": 3, "id": 3047, **_r(2500, 0.04, 0.49)}]  # Plated Steelcaps (boots)
    variant = {"sampleCount": 60000, "pickRate": 0.71, "all": every, "slots": slots}
    # The unfiltered variant also lists, per item, the augments its buyers held (the real layout,
    # Nocturne 16.20 read 2026-10-21): augment roster id, games, share of the item's games, win
    # rate and ARAMKit's lift. Item 9999 stands for one an augment grants: absent from `filtered`
    # and, as in the real files, without `augmentSpecific`. Item 3302 (Terminus) is the real layout read
    # 2026-11-13: ARAMKit's `filtered` leaves out every item it links to an augment.
    a, b, c = (int(AUGMENTS[(i + n) % len(AUGMENTS)]) for n in range(3))

    def fits(*rows):
        return [{"id": x, "sampleCount": g, "pickRate": p, "winRate": w, "synergyDelta": d} for x, g, p, w, d in rows]
    linked = [{**every[0], "augmentSpecific": fits((a, 5689 + i, 0.1884, 0.5959, 0.0781), (b, 300, 0.02, 0.6, -0.012),
                                                   (3170, 900, 0.1, 0.55, 0.02), (999999, 800, 0.1, 0.5, 0.01))},
              {**every[1], "augmentSpecific": fits((a, 4000, 0.2, 0.52, 0.01))},
              every[2],
              {"rank": 4, "id": 9999, **_r(66051, 0.5, 0.52)},
              {"rank": 5, "id": 3302, **_r(5000, 0.03, 0.55), "augmentSpecific": fits((a, 1200, 0.24, 0.57, 0.03))}]
    return {"filtered": variant, "unfiltered": {**variant, "all": linked}}


def single_augments(i: int) -> dict:
    """The real layout of champion-details/<id>-single-augments.json (Yasuo 16.22, read
    2026-11-13): one `builds` row and one `items` row per augment the champion took, each in the
    champion file's own builds/items layout. Here: a mainstream augment, a smaller one that still
    counts, one under MIN_AUGMENT_BUILD_GAMES, a Headliner upgrade and an augment our catalog lacks."""
    picked = AUGMENTS[i % 40:(i % 40) + 12][::-1][:3]  # the champion file's three most played
    families = item_builds(i)["filtered"]["archetypes"]
    rows = [(int(picked[0]), 34_591 + i), (int(picked[1]), 2_500), (int(picked[2]), 1_500), (3170, 9_000), (999999, 9_000)]
    return {"builds": [{"augmentId": a, "sampleCount": g, "pickRate": 0.01, "archetypes": families} for a, g in rows],
            "items": [{"augmentId": a, "sampleCount": g, "pickRate": 0.01, "all": [],
                       "slots": item_slots(i)["filtered"]["slots"]} for a, g in rows]}


def quarter(doc):
    """A high-bracket copy: every sampleCount a quarter, every win rate a point higher."""
    if isinstance(doc, list):
        return [quarter(v) for v in doc]
    if not isinstance(doc, dict):
        return doc
    out = {k: quarter(v) for k, v in doc.items()}
    if isinstance(out.get("sampleCount"), int):
        out["sampleCount"] //= 4
    if isinstance(out.get("winRate"), float):
        out["winRate"] = round(out["winRate"] + 0.01, 4)
    return out


class FakeSite:
    """data.aramkit.com + aramkit.com/en-US, by URL. Records every request."""

    def __init__(self, paths=(OLD_PATH, NEW_PATH)):
        self.files: dict[str, bytes] = {"https://aramkit.com/en-US": page(*paths)}
        self.status: dict[str, int] = {}
        self.requests: list[str] = []
        base = f"{DATA_HOST}/{NEW_PATH}/stats/all"
        self.files[f"{base}/augment-rankings.json"] = json.dumps(augment_rankings()).encode()
        self.files[f"{base}/champion-rankings.json"] = json.dumps(champion_rankings()).encode()
        for i, c in enumerate(ROSTER):
            self.files[f"{base}/champion-details/{c['id']}.json"] = json.dumps(champion_detail(str(c["id"]), i)).encode()
            if i < len(ROSTER) - 1:  # the last champion has no per-augment file (404)
                self.files[f"{base}/champion-details/{c['id']}-single-augments.json"] = json.dumps(single_augments(i)).encode()
        # the high bracket: the same files over a quarter of the games
        high = f"{DATA_HOST}/{NEW_PATH}/stats/high"
        for name, url in list(self.files.items()):
            if name.startswith(base) and "augment-rankings" not in name:
                self.files[high + name[len(base):]] = json.dumps(quarter(json.loads(url))).encode()

    def detail_url(self, cid) -> str:
        return f"{DATA_HOST}/{NEW_PATH}/stats/all/champion-details/{cid}.json"

    def open(self, request, timeout=None):
        url = request.full_url
        self.requests.append(url)
        if url in self.status:
            raise HTTPError(url, self.status[url], "status", {}, io.BytesIO(b""))
        if url not in self.files:
            raise HTTPError(url, 404, "not found", {}, io.BytesIO(b""))
        return io.BytesIO(self.files[url])


def client_for(site: FakeSite) -> AramkitHttpClient:
    return AramkitHttpClient(opener=site.open, sleep=lambda s: None, min_interval=0)


class Release(unittest.TestCase):
    def test_page_paths_unescape_and_newest_wins(self):
        paths = data_paths_from_page(page(OLD_PATH, NEW_PATH).decode())
        self.assertEqual(paths, [OLD_PATH, NEW_PATH])
        self.assertEqual(data_paths_from_page('"data\\/16.20-20261013-cc5824b85cfd"'), [NEW_PATH])
        self.assertEqual(newest_data_path([NEW_PATH, OLD_PATH, NEWER_PATH]), NEWER_PATH)

    def test_release_maps_client_patch_to_year_patch(self):
        rel = release({"dataPath": NEW_PATH})
        self.assertEqual((rel["patch"], rel["gamePatch"], rel["dataDate"]), ("26.20", "16.20", "2026-10-13"))

    def test_page_without_paths_fails_closed(self):
        with self.assertRaises(BatchValidationError):
            newest_data_path(data_paths_from_page("<html>redesigned</html>"))


class Client(unittest.TestCase):
    def test_paces_requests_one_a_second(self):
        site, clock, slept = FakeSite(), [100.0], []
        client = AramkitHttpClient(opener=site.open, sleep=slept.append, monotonic=lambda: clock[0])
        client.fetch_version_payload()
        client.fetch_champion_index_payload()  # stats/all, then stats/high
        self.assertEqual(slept, [1.0, 1.0])

    def test_access_denied_is_not_retried(self):
        site = FakeSite()
        client = client_for(site)
        client.fetch_version_payload()
        url = site.detail_url(ROSTER[0]["id"])
        for status in (403, 429):
            site.status[url] = status
            before = len(site.requests)
            with self.assertRaises(AccessDenied):
                client.fetch_champion_detail_payload(str(ROSTER[0]["id"]))
            self.assertEqual(len(site.requests) - before, 1)

    def test_server_error_backs_off_then_fails(self):
        site, slept = FakeSite(), []
        client = AramkitHttpClient(opener=site.open, sleep=slept.append, min_interval=0)
        client.fetch_version_payload()
        site.status[site.detail_url(ROSTER[0]["id"])] = 503
        with self.assertRaises(TransportError):
            client.fetch_champion_detail_payload(str(ROSTER[0]["id"]))
        self.assertEqual(slept, [2, 4])

    def test_the_first_page_read_fixes_the_release(self):
        site = FakeSite()
        client = client_for(site)
        client.fetch_version_payload()
        site.files["https://aramkit.com/en-US"] = page(NEW_PATH, NEWER_PATH)
        self.assertEqual(client.fetch_version_payload()["dataPath"], NEWER_PATH)
        self.assertEqual(client.data_path, NEW_PATH)


class Normalize(unittest.TestCase):
    def batch(self, mutate=None, catalog=None):
        site = FakeSite()
        client = client_for(site)
        version = client.fetch_version_payload()
        glob, index = client.fetch_global_augment_payload(), client.fetch_champion_index_payload()
        details = {str(c["id"]): client.fetch_champion_detail_payload(str(c["id"])) for c in ROSTER}
        if mutate:
            mutate(glob, index, details)
        normalizer = AramkitNormalizer(catalog or CATALOG)
        return normalizer.normalize(version, glob, index, details), normalizer.report

    def test_rates_are_percent_and_champion_specific_with_stages(self):
        batch, _ = self.batch()
        self.assertEqual(batch.observation.provider, "aramkit")
        row = batch.champions[0].augments[0]
        self.assertEqual(row.win_rate_semantics, "champion-specific")
        self.assertEqual([s.stage for s in row.stages], [1, 2, 3, 4])
        self.assertGreater(row.win_rate_pct, 1)
        validate_normalized_batch(batch, ARAMKIT_CONTRACT, now=NOW)

    def test_profile_sides_and_high_bracket_ride_along(self):
        batch, report = self.batch()
        champ = batch.champions[0]
        profile = dict(champ.profile)
        self.assertEqual(profile["damageShare"], 20.96)
        self.assertEqual(profile["kda"], 2.8)
        self.assertNotIn("winRate", profile)
        self.assertIn([champ.source_champion_id, "aFieldWeDoNotKnow"], report["profileFieldsNotRecognised"])
        # the damage-type split the overlay's team card reads (ARAMKit publishes it per champion)
        self.assertEqual(
            (profile["physicalDamageToChampions"], profile["magicDamageToChampions"], profile["trueDamageToChampions"]),
            (30100.0, 11834.0, 1000.0),
        )
        self.assertNotIn([champ.source_champion_id, "magicDamageToChampions"], report["profileFieldsNotRecognised"])
        self.assertEqual((champ.blue_win_rate_pct, champ.red_win_rate_pct, champ.source_rank), (50.0, 50.0, 1))
        self.assertEqual(champ.high.games, champ.games // 4)
        row = champ.augments[0]
        self.assertEqual(row.available_stages, (1, 2, 3, 4))
        self.assertEqual(row.high.games, row.games // 4)
        self.assertAlmostEqual(row.high.win_rate_pct, row.win_rate_pct + 1, places=6)
        self.assertTrue(all(g.source_rank and g.source_tier for g in batch.global_augments))
        validate_normalized_batch(batch, ARAMKIT_CONTRACT, now=NOW)

    def test_item_builds_keep_families_cores_routes_and_slots(self):
        batch, report = self.batch()
        builds = batch.champions[0].builds
        self.assertEqual(builds["variant"], "filtered")
        self.assertEqual([f["key"] for f in builds["families"]], ["lethality", "crit"])  # most games first
        lethality = builds["families"][0]
        self.assertEqual((lethality["pickRate"], lethality["winRate"]), (63.72, 48.31))
        core = lethality["cores"][0]
        self.assertEqual(core["items"], ["126697", "6696", "6676"])
        self.assertEqual((core["share"], core["routeCoverage"]), (44.65, 94.7))
        # at most two buy orders, most played first
        self.assertEqual([r["games"] for r in core["routes"]], [7000, 1500])
        route = core["routes"][0]
        self.assertEqual(route["order"], ["126697", "6696", "6676"])
        self.assertEqual([b["item"] for b in route["boots"]], ["3008", "0"])  # "0" is no boots
        self.assertEqual(route["starters"][0], {"items": ["1036", "3134"], "games": 2800, "share": 38.0, "winRate": 49.85})
        self.assertEqual(len(route["later"]), 6)
        self.assertEqual(sorted(builds["slots"]), [str(s) for s in range(1, 7)])
        slot = builds["slots"]["1"]
        self.assertEqual(len(slot), 8)
        self.assertEqual([r["games"] for r in slot], sorted((r["games"] for r in slot), reverse=True))
        self.assertEqual([r["item"] for r in builds["items"]], ["3031", "3006", "3047"])
        self.assertEqual((report["buildsMissing"], report["buildsNotRecognised"]), ([], []))
        self.assertNotEqual(batch.champions[0].builds, batch.champions[1].builds)

    def test_item_fits_list_the_items_bought_with_each_augment(self):
        batch, report = self.batch()
        champ = batch.champions[0]
        fits = champ.builds["itemFits"]
        a, b, c = (CATALOG[AUGMENTS[n]]["augmentId"] for n in range(3))
        # keyed by our augmentNameId, most games first; rates in percent, lift in points
        self.assertEqual(fits[a], [{"item": "3031", "games": 5689, "share": 18.84, "winRate": 59.59, "lift": 7.81},
                                   {"item": "3006", "games": 4000, "share": 20.0, "winRate": 52.0, "lift": 1.0},
                                   # absent from `filtered`, as every linked item is in ARAMKit's files
                                   {"item": "3302", "games": 1200, "share": 24.0, "winRate": 57.0, "lift": 3.0}])
        self.assertEqual(fits[b], [{"item": "3031", "games": 300, "share": 2.0, "winRate": 60.0, "lift": -1.2}])
        # an item an augment grants is not a buy: left out
        self.assertNotIn(c, fits)
        # a Headliner upgrade or an augment our catalog lacks is reported and dropped
        cid = champ.source_champion_id
        self.assertIn([cid, ["3170", "999999"]], report["itemFitsNotInCatalog"])
        self.assertNotEqual(batch.champions[0].builds["itemFits"], batch.champions[1].builds["itemFits"])
        self.assertEqual(report["itemFitsEmpty"], [])

    def test_item_fits_survive_when_filtered_lists_none_of_the_linked_items(self):
        # ARAMKit 16.22 (read 2026-11-13): no item with augmentSpecific appears in `filtered`.
        def real_layout(glob, index, details):
            for detail in details.values():
                items = detail["all"]["items"]
                linked = {r["id"] for r in items["unfiltered"]["all"] if r.get("augmentSpecific")}
                items["filtered"] = {**items["filtered"], "all": [r for r in items["filtered"]["all"] if r["id"] not in linked]}
        batch, report = self.batch(real_layout)
        a = CATALOG[AUGMENTS[0]]["augmentId"]
        fits = batch.champions[0].builds["itemFits"]
        self.assertEqual([r["item"] for r in fits[a]], ["3031", "3006", "3302"])
        self.assertEqual(report["itemFitsEmpty"], [])

    def test_upgrade_augments_do_not_restate_the_item_they_upgrade(self):
        upgrade = next(rid for rid, card in CATALOG.items() if card["augmentId"].startswith("Upgrade_"))

        def add_upgrade(glob, index, details):
            for detail in details.values():
                row = detail["all"]["items"]["unfiltered"]["all"][4]  # Terminus
                row["augmentSpecific"] = [*row["augmentSpecific"], {"id": int(upgrade), "sampleCount": 3800,
                                          "pickRate": 0.76, "winRate": 0.5443, "synergyDelta": 0.0079}]
        batch, report = self.batch(add_upgrade)
        self.assertNotIn(CATALOG[upgrade]["augmentId"], batch.champions[0].builds["itemFits"])
        self.assertEqual(report["itemFitsNotInCatalog"][0][1], ["3170", "999999"])  # dropped, not reported

    def test_builds_per_augment_keep_the_mainstream_augments_cut_short(self):
        batch, report = self.batch()
        champ = batch.champions[0]
        picked = [CATALOG[r]["augmentId"] for r in AUGMENTS[0:12][::-1][:3]]
        per = champ.builds["augmentBuilds"]
        # our augmentNameIds, most games first; under MIN_AUGMENT_BUILD_GAMES, Headliner and unknown left out
        self.assertEqual(list(per), picked[:2])
        top = per[picked[0]]
        self.assertEqual(top["games"], 34_591)
        self.assertLessEqual(len(top["families"]), 2)
        for fam in top["families"]:
            self.assertLessEqual(len(fam["cores"]), 3)
            for core in fam["cores"]:
                self.assertEqual(len(core["routes"]), 1)
                route = core["routes"][0]
                self.assertLessEqual(len(route["boots"]), 2)
                self.assertLessEqual(len(route["starters"]), 1)
                self.assertEqual(route["later"], [])
        self.assertEqual(top["families"][0]["cores"][0]["items"], ["126697", "6696", "6676"])
        self.assertEqual(sorted(top["slots"]), ["1", "2", "3"])
        self.assertTrue(all(len(v) <= 4 for v in top["slots"].values()))
        self.assertEqual(report["augmentBuildsNotRecognised"], [])
        # a champion without the file keeps its builds and gets none, without a report
        last = batch.champions[-1]
        self.assertTrue(last.builds["families"])
        self.assertNotIn("augmentBuilds", last.builds)

    def test_the_per_augment_file_is_read_once_per_champion_in_the_main_bracket(self):
        site = FakeSite()
        client = client_for(site)
        client.fetch_version_payload()
        cid = str(ROSTER[0]["id"])
        client.fetch_champion_detail_payload(cid)
        single = [u for u in site.requests if u.endswith("-single-augments.json")]
        self.assertEqual(single, [f"{DATA_HOST}/{NEW_PATH}/stats/all/champion-details/{cid}-single-augments.json"])

    def test_unreadable_builds_per_augment_are_reported_and_only_they_are_left_out(self):
        def break_one(glob, index, details):
            single = details[next(iter(details))]["all"]["singleAugments"]
            single["builds"][0] = {**single["builds"][0], "archetypes": [{"key": "crit", "sampleCount": 9, "pickRate": 0.1, "winRate": "high"}]}
        batch, report = self.batch(break_one)
        self.assertEqual(report["augmentBuildsNotRecognised"][0][0].split()[0], batch.champions[0].source_champion_id)
        picked = [CATALOG[r]["augmentId"] for r in AUGMENTS[0:12][::-1][:3]]
        self.assertEqual(list(batch.champions[0].builds["augmentBuilds"]), [picked[1]])
        self.assertIn("augmentBuilds", batch.champions[1].builds)

    def test_the_client_keeps_only_the_most_played_augments(self):
        from aramkit_client import SINGLE_AUGMENT_KEEP, keep_main_single_augments
        doc = {"builds": [{"augmentId": n, "sampleCount": n} for n in range(40)],
               "items": [{"augmentId": n, "sampleCount": n} for n in range(40)]}
        kept = keep_main_single_augments(doc)
        self.assertEqual([r["augmentId"] for r in kept["builds"]], list(range(39, 39 - SINGLE_AUGMENT_KEEP, -1)))
        self.assertEqual(sorted(r["augmentId"] for r in kept["items"]), sorted(r["augmentId"] for r in kept["builds"]))
        self.assertIsNone(keep_main_single_augments(None))
        self.assertEqual([r["augmentId"] for r in keep_main_single_augments(doc, ["3", "7"])["builds"]], [3, 7])

    def test_mainstream_augments_are_the_most_played_plus_the_strongest(self):
        from aramkit_normalize import AUGMENT_BUILDS_BY_GAMES, mainstream_augments
        rows = [{"id": n, "sampleCount": 100_000 - n * 1000, "winRate": 0.5} for n in range(20)]
        rows.append({"id": 99, "sampleCount": 45_734, "winRate": 0.7539})  # Yasuo + BEES, 16.22
        rows.append({"id": 98, "sampleCount": 900, "winRate": 0.9})  # too few games to count as strong
        got = mainstream_augments({"augments": {"all": rows}})
        self.assertEqual(got[:AUGMENT_BUILDS_BY_GAMES], [str(n) for n in range(AUGMENT_BUILDS_BY_GAMES)])
        self.assertIn("99", got)
        self.assertNotIn("98", got)
        self.assertEqual(len(got), len(set(got)))
        self.assertIsNone(mainstream_augments({}))

    def test_linked_rows_that_yield_no_fit_are_reported(self):
        def only_unknown(glob, index, details):
            for detail in details.values():
                items = detail["all"]["items"]
                first = items["unfiltered"]["all"][0]
                items["unfiltered"] = {**items["unfiltered"], "all": [
                    {**first, "augmentSpecific": [f for f in first["augmentSpecific"] if f["id"] in (3170, 999999)]}]}
        batch, report = self.batch(only_unknown)
        self.assertTrue(all("itemFits" not in c.builds for c in batch.champions))
        self.assertEqual(sorted(report["itemFitsEmpty"]), sorted(c.source_champion_id for c in batch.champions))

    def test_unreadable_item_fits_are_reported_and_only_they_are_left_out(self):
        def break_one(glob, index, details):
            details[next(iter(details))]["all"]["items"]["unfiltered"]["all"][0]["augmentSpecific"][0]["winRate"] = "high"
        batch, report = self.batch(break_one)
        broken = batch.champions[0]
        self.assertNotIn("itemFits", broken.builds)
        self.assertTrue(broken.builds["families"])
        self.assertEqual(report["itemFitsNotRecognised"][0][0], broken.source_champion_id)
        self.assertTrue(all("itemFits" in c.builds for c in batch.champions[1:]))

    def test_summoners_skill_orders_and_augment_pairs_ride_along(self):
        batch, report = self.batch()
        champ = batch.champions[0]
        loadout = champ.loadout
        self.assertEqual(loadout["summoners"][0], {"spells": ["4", "32"], "games": 23_000, "pickRate": 96.0, "winRate": 48.14})
        self.assertEqual([s["order"] for s in loadout["skills"]], [["Q", "W", "E"], ["Q", "E", "W"]])  # most games first
        # pairs name our augmentNameIds; an unknown augment or a Headliner upgrade drops its pair
        self.assertEqual(len(loadout["augmentPairs"]), 1)
        pair = loadout["augmentPairs"][0]
        self.assertEqual(pair["augments"], [CATALOG[AUGMENTS[0]]["augmentId"], CATALOG[AUGMENTS[1]]["augmentId"]])
        self.assertEqual((pair["games"], pair["winRate"]), (1371, 65.43))
        cid = champ.source_champion_id
        self.assertIn([cid, [AUGMENTS[2], "999999"]], report["augmentPairsNotInCatalog"])
        self.assertIn([cid, [AUGMENTS[3], "3170"]], report["augmentPairsNotInCatalog"])
        self.assertEqual(report["loadoutNotRecognised"], [])
        self.assertNotEqual(batch.champions[0].loadout, batch.champions[1].loadout)

    def test_an_unreadable_loadout_section_is_reported_and_only_it_is_left_out(self):
        def break_one(glob, index, details):
            details[next(iter(details))]["all"]["skills"][0]["order"] = "Q then W"
        batch, report = self.batch(break_one)
        broken = batch.champions[0]
        self.assertNotIn("skills", broken.loadout)
        self.assertIn("summoners", broken.loadout)
        self.assertEqual(report["loadoutNotRecognised"][0][0], broken.source_champion_id)
        self.assertTrue(all("skills" in c.loadout for c in batch.champions[1:]))

    def test_unreadable_builds_are_reported_and_left_out(self):
        def break_one(glob, index, details):
            cid = next(iter(details))
            details[cid]["all"]["builds"]["filtered"]["archetypes"][1]["profiles"][0]["winRate"] = "high"
            return cid
        batch, report = self.batch(break_one)
        broken = batch.champions[0]
        self.assertIsNone(broken.builds)
        self.assertEqual(report["buildsNotRecognised"][0][0], broken.source_champion_id)
        self.assertTrue(all(c.builds for c in batch.champions[1:]))
        validate_normalized_batch(batch, ARAMKIT_CONTRACT, now=NOW)

    def test_missing_high_bracket_is_reported_not_fatal(self):
        def drop_high(glob, index, details):
            index["high"] = None
            for cid in details:
                details[cid]["high"] = None
        batch, report = self.batch(drop_high)
        self.assertIsNone(batch.champions[0].high)
        self.assertIsNone(batch.champions[0].augments[0].high)
        self.assertEqual(report["highBracketListMissing"], ["champion-rankings.json (high)"])

    def test_high_bracket_with_more_games_than_all_fails(self):
        batch, _ = self.batch()
        champ = batch.champions[0]
        bad = replace(batch, champions=(replace(champ, high=replace(champ.high, games=champ.games + 1)),)
                      + batch.champions[1:])
        with self.assertRaises(BatchValidationError):
            validate_normalized_batch(bad, ARAMKIT_CONTRACT, now=NOW)

    def test_unknown_augment_is_reported_not_invented(self):
        def add_unknown(glob, index, details):
            glob["all"].append({"id": 999_999, "rank": 999, "tier": "C", "sampleCount": 5, "winRate": 0.5,
                                "pickRate": 0.01})
        batch, report = self.batch(add_unknown)
        self.assertIn("999999", report["augmentsNotInCatalog"])
        self.assertNotIn("999999", {g.source_id for g in batch.global_augments})

    def test_pentakill_ability_upgrades_never_become_augment_rows(self):
        # 26.21 Headliners: Pentakill's HEAVY/POWER/THRASH/DOOM upgrade screen uses augment ids
        # 3170-3173 (+ a blank 3176). Not offered cards: kept out even if the catalog admitted them.
        rid = AUGMENTS[0]
        catalog = dict(CATALOG) | {"3170": dict(CATALOG[rid], augmentId="Kiwi_Pentakill_Heavy", name="HEAVY")}

        def add_upgrade(glob, index, details):
            glob["all"].append({"id": 3170, "rank": 999, "tier": "S", "sampleCount": 9000, "winRate": 0.6,
                                "pickRate": 0.3})
            for doc in (d["all"] for d in details.values()):
                doc["augments"]["all"].append({"id": 3170, "rank": 99, "tier": "S", "sampleCount": 900,
                                               "winRate": 0.6, "pickRate": 0.3})
                doc["augments"]["stages"]["2"].append({"id": 3170, "sampleCount": 900, "pickRate": 0.3,
                                                       "winRate": 0.6})
        batch, report = self.batch(add_upgrade, catalog=catalog)
        self.assertNotIn("3170", {g.source_id for g in batch.global_augments})
        self.assertFalse(any(r.source_augment_id == "3170" for c in batch.champions for r in c.augments))
        self.assertEqual(report["headlinerUpgradesExcluded"], ["3170"])
        validate_normalized_batch(batch, ARAMKIT_CONTRACT, now=NOW)

    def test_kda_extra_picks_stay_their_own_stages_and_later_picks_are_dropped(self):
        # 26.21 K/DA: an extra pick for each photocard reward, up to six picks a game. A "5" or "6"
        # stays its own stage, never folded into 1-4; a label past 6 is reported and dropped, and a
        # pick past 6 in availableStages is dropped, not a failed refresh.
        def add_stages(glob, index, details):
            for doc in (d["all"] for d in details.values()):
                first = doc["augments"]["all"][0]
                first["availableStages"] = [1, 2, 3, 4, 5, 6, 7]
                doc["augments"]["stages"]["5"] = [{"id": first["id"], "sampleCount": 50, "pickRate": 0.1,
                                                   "winRate": 0.55}]
                doc["augments"]["stages"]["6"] = [{"id": first["id"], "sampleCount": 20, "pickRate": 0.1,
                                                   "winRate": 0.5}]
                doc["augments"]["stages"]["7"] = [{"id": first["id"], "sampleCount": 5, "pickRate": 0.1,
                                                   "winRate": 0.5}]
        batch, report = self.batch(add_stages)
        row = batch.champions[0].augments[0]
        self.assertEqual([s.stage for s in row.stages], [1, 2, 3, 4, 5, 6])
        self.assertEqual([s.games for s in row.stages[-2:]], [50, 20])
        self.assertEqual(row.available_stages, (1, 2, 3, 4, 5, 6))
        self.assertEqual(len(report["stagesBeyondLastPick"]), len(batch.champions))
        validate_normalized_batch(batch, ARAMKIT_CONTRACT, now=NOW)

    def test_stage_games_above_pair_games_fail_validation(self):
        batch, _ = self.batch()
        champ = batch.champions[0]
        bad_row = replace(champ.augments[0], stages=(NormalizedAugmentStage(1, 50.0, 10.0, champ.augments[0].games + 1),))
        bad = replace(batch, champions=(replace(champ, augments=(bad_row,) + champ.augments[1:]),) + batch.champions[1:])
        with self.assertRaises(BatchValidationError):
            validate_normalized_batch(bad, ARAMKIT_CONTRACT, now=NOW)

    def test_augment_rankings_without_an_all_list_fails_closed(self):
        # the synthetic layout the lane was first built on; the real file never had it
        def rows_layout(glob, index, details):
            glob["rows"] = glob.pop("all")
        with self.assertRaisesRegex(BatchValidationError, "no `all` list"):
            self.batch(rows_layout)

    def test_file_for_another_champion_fails_closed(self):
        def swap(glob, index, details):
            first, second = str(ROSTER[0]["id"]), str(ROSTER[1]["id"])
            details[first] = details[second]
        with self.assertRaises(BatchValidationError):
            self.batch(swap)


class Lane(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        for name in lane.FEEDS + lane.COMPANIONS:
            shutil.copy(REAL / name, self.dir / name)

    def tearDown(self):
        shutil.rmtree(self.dir)

    def refresh(self, site, **kw):
        return lane.run_refresh(client_for(site), AramkitNormalizer(CATALOG), ARAMKIT_CONTRACT,
                                data_dir=self.dir, identity_ctx=IDENTITY, roster=ROSTER, now=lambda: NOW,
                                structural_patch="26.20", **kw)

    def feed(self, name):
        return json.loads((self.dir / name).read_text(encoding="utf-8"))

    def test_clean_refresh_promotes_aramkit_feeds_with_stages(self):
        summary = self.refresh(FakeSite())
        stats, build = self.feed("augment-stats-feed.json"), self.feed("champion-build-feed.json")
        for doc in (stats, build):
            self.assertEqual(doc["provenance"]["provider"], "aramkit")
            self.assertEqual(doc["provenance"]["transport"], "public-static-files")
            self.assertEqual(doc["provenance"]["laneVersion"], 1)
            self.assertEqual(doc["dataVersion"], NEW_PATH)
        self.assertEqual(build["semantics"]["augments[].winRate"]["status"], "champion-specific")
        self.assertEqual(summary["champions"], len(ROSTER))
        row = next(iter(build["champions"].values()))["augments"][0]
        self.assertEqual(sorted(row["stages"]), ["1", "2", "3", "4"])
        self.assertEqual(row["availableStages"], [1, 2, 3, 4])
        self.assertEqual(row["sideWinRate"], {"blue": 50.0, "red": 50.0})
        self.assertEqual(row["high"]["games"], row["games"] // 4)
        champ = next(iter(build["champions"].values()))
        self.assertEqual(champ["profile"]["damageShare"], 20.96)
        self.assertEqual(build["profileUnits"]["damageShare"], "percent")
        self.assertEqual(champ["high"]["games"], champ["games"] // 4)
        self.assertIn("sourceRank", champ)
        self.assertEqual(champ["builds"]["families"][0]["cores"][0]["routes"][0]["boots"][1]["item"], "0")
        self.assertIn("champions.*.builds", build["fieldProvenance"])
        self.assertEqual(champ["summoners"][0]["spells"], ["4", "32"])
        self.assertEqual(champ["skills"][0]["order"], ["Q", "W", "E"])
        self.assertEqual(len(champ["augmentPairs"]), 1)
        self.assertTrue({"champions.*.summoners", "champions.*.skills", "champions.*.augmentPairs"} <= set(build["fieldProvenance"]))
        # the builds also fill the Pick screen's item sections, from ARAMKit's own numbers
        self.assertNotIn("itemIdsNotInCatalog", build)
        self.assertIn("aramkit_item_sections", build["fieldProvenance"]["champions.*.items"])
        for champ in build["champions"].values():
            items, games = champ["items"], champ["games"]
            self.assertEqual(sorted(items), ["boots", "core", "starting"])
            self.assertEqual([[i["name"] for i in r["items"]] for r in items["boots"]],
                             [["Berserker's Greaves"], ["Plated Steelcaps"]])
            for row in (r for rows in items.values() for r in rows):
                self.assertEqual(row["pickRate"], round(row["games"] * 100 / games, 2))
        first = next(iter(build["champions"].values()))["items"]
        # one buy order in two families is one row; the two games sets are disjoint
        self.assertEqual([(r["games"], r["items"][0]["sourceSlug"]) for r in first["core"]], [(14000, "hubris"), (1500, "the_collector")])
        self.assertEqual(first["starting"][0]["games"], 2800 * 3)
        self.assertTrue(all("sourceRank" in r and "sourceTier" in r for r in stats["rows"]))
        self.assertTrue(all(r["identity"] == "key" for r in stats["rows"]))
        self.assertEqual(lane.validate_stats_feeds.validate(self.dir).errors, [])

    def test_validator_rejects_a_broken_build_row(self):
        self.refresh(FakeSite())
        path = self.dir / "champion-build-feed.json"
        doc = json.loads(path.read_text(encoding="utf-8"))
        core = next(iter(doc["champions"].values()))["builds"]["families"][0]["cores"][0]
        core["winRate"], core["routes"][0]["later"][0]["item"] = 140.0, ""
        path.write_text(json.dumps(doc), encoding="utf-8")
        errors = lane.validate_stats_feeds.validate(self.dir).errors
        self.assertTrue(any("core: rate 140.0" in e for e in errors), errors)
        self.assertTrue(any("later: items" in e for e in errors), errors)

    def test_item_fits_reach_the_feed_and_the_validator_checks_them(self):
        self.refresh(FakeSite())
        path = self.dir / "champion-build-feed.json"
        doc = json.loads(path.read_text(encoding="utf-8"))
        fits = next(iter(doc["champions"].values()))["builds"]["itemFits"]
        rows = next(iter(fits.values()))
        self.assertEqual(sorted(rows[0]), ["games", "item", "lift", "share", "winRate"])
        self.assertEqual(lane.validate_stats_feeds.validate(self.dir).errors, [])
        rows[0]["lift"] = 781.0
        path.write_text(json.dumps(doc), encoding="utf-8")
        errors = lane.validate_stats_feeds.validate(self.dir).errors
        self.assertTrue(any("lift 781.0" in e for e in errors), errors)

    def test_unchanged_release_reads_only_the_page(self):
        self.refresh(FakeSite())
        site = FakeSite()
        summary = self.refresh(site)
        self.assertTrue(summary["unchanged"])
        self.assertEqual(site.requests, ["https://aramkit.com/en-US"])

    def test_blocked_mid_sync_promotes_nothing(self):
        before = {p: p.read_bytes() for p in self.dir.iterdir() if p.is_file()}
        site = FakeSite()
        site.status[site.detail_url(ROSTER[30]["id"])] = 403
        with self.assertRaises(lane.RefreshFailed) as ctx:
            self.refresh(site)
        self.assertEqual(ctx.exception.stage, "fetch")
        self.assertEqual({p: p.read_bytes() for p in self.dir.iterdir() if p.is_file()}, before)
        # stopped at the refusal: no further champion files were read
        self.assertEqual(site.requests[-1], site.detail_url(ROSTER[30]["id"]))

    def test_a_new_release_during_the_sync_promotes_nothing(self):
        site = FakeSite()
        real_open = site.open

        def open_and_publish(request, timeout=None):
            if request.full_url == site.detail_url(ROSTER[-1]["id"]):
                site.files["https://aramkit.com/en-US"] = page(NEW_PATH, NEWER_PATH)
            return real_open(request, timeout)

        site.open = open_and_publish
        with self.assertRaises(lane.RefreshFailed) as ctx:
            self.refresh(site)
        self.assertIn("ReleaseMismatch", str(ctx.exception))

    def test_lane_is_off_unless_switched_on(self):
        self.assertFalse(fetch_aramkit_stats.lane_enabled())
        self.assertTrue(fetch_aramkit_stats.lane_enabled(True))


class ItemSections(unittest.TestCase):
    CATALOG = {"1": {"name": "Long Sword", "boots": False}, "2": {"name": "Ionian Boots of Lucidity", "boots": True}}

    def test_an_unknown_item_leaves_its_rows_out_and_is_reported(self):
        route = {"order": ["1", "9"], "games": 50, "winRate": 50.0, "starters": [{"items": ["1"], "games": 40, "winRate": 55.0}]}
        builds = {"families": [{"cores": [{"routes": [route]}]}],
                  "items": [{"item": "2", "games": 30, "winRate": 60.0}, {"item": "0", "games": 9, "winRate": 1.0}]}
        unknown: set[str] = set()
        out = item_sections(builds, 200, self.CATALOG, unknown)
        self.assertEqual(unknown, {"9"})
        self.assertNotIn("core", out)
        self.assertEqual(out["starting"], [{"items": [{"sourceSlug": "long_sword", "name": "Long Sword"}],
                                            "pickRate": 20.0, "winRate": 55.0, "games": 40}])
        self.assertEqual([r["items"][0]["sourceSlug"] for r in out["boots"]], ["ionian_boots_of_lucidity"])

    def test_no_champion_games_means_no_sections(self):
        self.assertEqual(item_sections({"families": []}, None, self.CATALOG, set()), {})


if __name__ == "__main__":
    unittest.main()
