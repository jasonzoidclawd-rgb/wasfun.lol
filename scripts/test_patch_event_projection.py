#!/usr/bin/env python3
"""Presentation projections consume CDragon events, never prose structure."""

from __future__ import annotations

import json
import unittest

from generate_pool_rules import (
    comparison_crosses_cycle_boundary,
    comparison_crosses_patch_boundary,
    comparison_is_patch_adjacent,
    comparison_is_within_one_client_patch,
)
from mayhem_item_shop import mayhem_item_shop
from patch_event_projection import (
    _dated_events,
    _metric_is_publishable,
    build_patch_notes_projection,
    build_preview_projection,
    catalog_names,
    patch_boundary_lanes,
    whole_patch_diff_available,
    with_catalog_slugs,
)


ADJACENT = {
    "base_branch": "latest",
    "base_version": "16.12.7900000+branch.releases-16-12.content.release",
    "target_branch": "latest",
    "target_version": "16.13.7915903+branch.releases-16-13.content.release",
}
# The first run after the 2026-07/09 outage: five patches in one diff.
CROSS_GAP = {
    "base_branch": "latest",
    "base_version": "16.13.7915903+branch.releases-16-13.content.release",
    "target_branch": "latest",
    "target_version": "16.18.8159717+branch.releases-16-18.content.release",
}
# The real 26.18 boundary: the patch before it, compared against it.
BOUNDARY_18 = {
    "base_branch": "latest",
    "base_version": "16.17.8100000+branch.releases-16-17.content.release",
    "target_branch": "latest",
    "target_version": "16.18.8159717+branch.releases-16-18.content.release",
}
# A routine refresh WITHIN 26.18. Proves a hotfix; proves nothing about the
# transition into the patch.
SAME_PATCH_18 = {
    "base_branch": "latest",
    "base_version": "16.18.8159717+branch.releases-16-18.content.release",
    "target_branch": "latest",
    "target_version": "16.18.8201044+branch.releases-16-18.content.release",
}
STRUCTURAL_LANES = ("augment", "champion", "item")


def comparisons(
    comparison: dict,
    cycle: str = "26.13",
    lanes: tuple[str, ...] = STRUCTURAL_LANES,
) -> list[dict]:
    """Archive comparison records, one per structural lane."""
    return [
        {"entity_type": lane, "source_patch_label": cycle, **comparison}
        for lane in lanes
    ]


def event(**overrides: object) -> dict:
    base = {
        "entity_type": "champion",
        "canonical_id": "63",
        "slug": "brand",
        "names": {"en": "Brand", "zh-TW": "布蘭德"},
        "branch": "latest",
        "lane": "live",
        "change_kind": "numeric",
        "fields_changed": ["abilities.Q.cooldown"],
        "before": {"abilities.Q.cooldown": [8, 7, 6]},
        "after": {"abilities.Q.cooldown": [7, 6, 5]},
        "detected_at": "2026-07-11T01:00:00Z",
        "source_patch_label": "26.13",
        "landed": False,
        "is_hotfix": True,
        "comparison": ADJACENT,
    }
    base.update(overrides)
    return base


class PatchEventProjectionTests(unittest.TestCase):
    def test_live_projection_uses_snapshot_events_and_metadata_only(self):
        patch_events = {
            "current_open_cycle": "26.13",
            "observed_at": "2026-07-11T01:00:00Z",
            "comparisons": comparisons(ADJACENT, "26.13"),
            "events": [event()],
        }
        metadata = {
            "patches": [
                {
                    "version": "26.13",
                    "articleTitle": "Patch 26.13 Notes",
                    "publishedAt": "2026-06-25T12:00:00Z",
                    "sourceUrl": "https://riot.example/26-13",
                    "authors": ["Riot Fixture"],
                    "intro": "Metadata only.",
                },
                {
                    "version": "26.12",
                    "articleTitle": "Patch 26.12 Notes",
                    "publishedAt": "2026-06-11T12:00:00Z",
                    "sourceUrl": "https://riot.example/26-12",
                    "authors": [],
                    "intro": "",
                },
            ],
        }

        projection = build_patch_notes_projection(
            patch_events,
            metadata,
            known={"champion": {"brand"}, "item": set(), "augment": set()},
        )
        current, historical = projection["patches"]

        self.assertEqual(projection["source"], "CommunityDragon snapshot diffs")
        self.assertEqual(current["version"], "26.13")
        self.assertEqual(current["sections"][0]["id"], "champions")
        change = current["sections"][0]["changes"][0]
        self.assertEqual(change["kind"], "changed")
        self.assertEqual(change["targets"][0]["href"], "/champions/brand")
        self.assertEqual(change["text"]["en"], "abilities.Q.cooldown: [8, 7, 6] → [7, 6, 5]")
        self.assertEqual(historical["version"], "26.12")
        self.assertEqual(historical["sections"], [])
        self.assertNotIn("comparison", json.dumps(projection))

    def test_an_augment_row_links_by_the_catalog_slug_for_its_id(self):
        # 26.24: the snapshot slugs Titan's Resolve from its id (im-the-juggernaut); the catalog page is titans-resolve.
        titans = event(entity_type="augment", canonical_id="ARAM_ImTheJuggernaut", slug="im-the-juggernaut",
                       names={"en": "Titan's Resolve"}, fields_changed=["values.Stacks_Max"],
                       before={"values.Stacks_Max": 7}, after={"values.Stacks_Max": 8})
        patch_events = {"current_open_cycle": "26.13", "comparisons": comparisons(ADJACENT, "26.13"), "events": [titans]}
        projection = build_patch_notes_projection(
            with_catalog_slugs(patch_events, {"ARAM_ImTheJuggernaut": "titans-resolve"}),
            {"patches": [{"version": "26.13"}]},
            known={"champion": set(), "item": set(), "augment": {"titans-resolve"}},
        )
        target = projection["patches"][0]["sections"][0]["changes"][0]["targets"][0]
        self.assertEqual((target["slug"], target["known"], target.get("href")),
                         ("titans-resolve", True, "/augments/titans-resolve"))

    def test_the_return_of_a_live_augment_after_a_file_gap_is_not_an_addition(self):
        common = {"entity_type": "augment", "canonical_id": "Ability_SelfAOE_DoubleCast", "slug": "echo-cast",
                  "names": {"en": "Echo Cast"}, "fields_changed": [], "before": {}, "after": {}}
        patch_events = {"current_open_cycle": "26.13", "comparisons": comparisons(ADJACENT, "26.13"),
                        "events": [event(**common, change_kind="removed"), event(**common, change_kind="added")]}
        metadata = {"patches": [{"version": "26.13"}]}
        live = build_patch_notes_projection(patch_events, metadata, live_augments={"echo-cast"})
        self.assertEqual(live["patches"][0]["sections"], [])
        # Not listed as live: both rows stay, as before.
        gone = build_patch_notes_projection(patch_events, metadata)
        self.assertEqual(sorted(c["kind"] for c in gone["patches"][0]["sections"][0]["changes"]), ["added", "removed"])

    def test_projection_keeps_only_current_open_live_cycle(self):
        projection = build_patch_notes_projection(
            {
                "current_open_cycle": "26.13",
                "observed_at": "2026-07-11T01:00:00Z",
                "comparisons": comparisons(ADJACENT, "26.13"),
                "events": [event(source_patch_label="26.12"), event(source_patch_label="26.13")],
            },
            {"patches": []},
        )

        self.assertEqual(len(projection["patches"]), 1)
        self.assertEqual(len(projection["patches"][0]["sections"][0]["changes"]), 1)

    def test_projection_sanitizes_cdragon_markup_from_change_text(self):
        projection = build_patch_notes_projection(
            {
                "current_open_cycle": "26.13",
                "comparisons": comparisons(ADJACENT, "26.13"),
                "events": [event(
                    fields_changed=["description"],
                    before={"description": "<mainText>Old @Value@</mainText>"},
                    after={"description": "<mainText>New<br>%i:cooldown%</mainText>"},
                )],
            },
            {"patches": []},
        )

        change = projection["patches"][0]["sections"][0]["changes"][0]
        self.assertEqual(change["text"]["en"], "description: Old → New")

    def test_live_projection_marks_a_source_reconciled_preview_as_landed(self):
        live = event()
        projection = build_patch_notes_projection(
            {
                "current_open_cycle": "26.13",
                "comparisons": comparisons(ADJACENT, "26.13"),
                "events": [live],
            },
            {"patches": []},
            pbe_archive={
                "events": [
                    {
                        **event(branch="pbe", lane="preview"),
                        "lifecycle": "landed",
                        "landed": True,
                    },
                ],
            },
        )

        change = projection["patches"][0]["sections"][0]["changes"][0]
        self.assertTrue(change["landedFromPbe"])

    def test_cross_gap_event_is_not_dated_to_the_current_patch_by_its_label(self):
        """A 16.13 -> 16.18 diff carries label 26.18 but proves no 26.18 change.

        Regression: all 275 events of the first post-outage comparison were
        projected as "Patch 26.18" changes, dating five patches of accumulated
        change to one. The lifecycle path already refused to date them.
        """
        patch_events = {
            "current_open_cycle": "26.18",
            "observed_at": "2026-09-10T18:21:25Z",
            "status": "fresh",
            "events": [
                event(slug="brand", source_patch_label="26.18", comparison=CROSS_GAP),
                event(slug="garen", canonical_id="86", source_patch_label="26.18",
                      comparison=CROSS_GAP, change_kind="added"),
                event(slug="teemo", canonical_id="17", source_patch_label="26.18",
                      comparison=None),
            ],
        }
        metadata = {"patches": [{
            "version": "26.18",
            "articleTitle": "Patch 26.18 Notes",
            "publishedAt": "2026-09-09T18:00:00Z",
            "sourceUrl": "https://riot.example/26-18",
            "authors": [],
            "intro": "",
        }]}

        projection = build_patch_notes_projection(patch_events, metadata)
        current = projection["patches"][0]

        self.assertEqual(current["version"], "26.18")
        self.assertEqual(current["sections"], [])
        # Withholding the date must not become a claim that nothing changed:
        # nothing was measured for 26.18, so no count is published at all.
        self.assertEqual(current["structuredDiff"], "unavailable")
        self.assertNotIn("summary", current)
        # Status, freshness and the Riot source link are untouched.
        self.assertEqual(projection["status"], "fresh")
        self.assertEqual(projection["scraped_at"], "2026-09-10T18:21:25Z")
        self.assertEqual(projection["sourceUrl"], "https://riot.example/26-18")
        self.assertEqual(current["sourceUrl"], "https://riot.example/26-18")
        self.assertEqual(current["title"], "Patch 26.18 Notes")

    def test_adjacent_event_in_the_same_run_is_still_dated(self):
        projection = build_patch_notes_projection(
            {
                "current_open_cycle": "26.18",
                "comparisons": comparisons(BOUNDARY_18, "26.18"),
                "events": [
                    event(slug="brand", source_patch_label="26.18", comparison=BOUNDARY_18),
                    event(slug="garen", source_patch_label="26.18", comparison=CROSS_GAP),
                ],
            },
            {"patches": []},
        )
        changes = projection["patches"][0]["sections"][0]["changes"]
        self.assertEqual([c["targets"][0]["slug"] for c in changes], ["brand"])
        self.assertEqual(projection["patches"][0]["structuredDiff"], "available")
        self.assertEqual(projection["patches"][0]["summary"]["totalChanges"], 1)

    def test_a_comparison_recorded_for_another_cycle_proves_nothing_here(self):
        projection = build_patch_notes_projection(
            {
                "current_open_cycle": "26.18",
                "comparisons": comparisons(ADJACENT, "26.13"),
                "events": [],
            },
            {"patches": []},
        )

        self.assertEqual(projection["patches"][0]["structuredDiff"], "unavailable")

    def test_prose_only_history_entries_publish_no_summary(self):
        projection = build_patch_notes_projection(
            {"current_open_cycle": "26.18", "events": []},
            {"patches": [
                {"version": "26.18", "articleTitle": "Patch 26.18 Notes"},
                {"version": "26.17", "articleTitle": "Patch 26.17 Notes"},
                {"version": "26.16", "articleTitle": "Patch 26.16 Notes"},
            ]},
        )

        for patch in projection["patches"][1:]:
            self.assertEqual(patch["structuredDiff"], "unavailable", patch["version"])
            self.assertNotIn("summary", patch)

    def test_preview_projection_is_bounded_and_only_links_live_canonical_entities(self):
        archive = {
            "status": "fresh",
            "source_patch_label": "pbe-cycle-16.14",
            "observed_at": "2026-07-11T01:00:00Z",
            "events": [
                event(branch="pbe", lane="preview", source_patch_label="pbe-cycle-16.14"),
                event(slug="new-champion", canonical_id="999", branch="pbe", lane="preview", source_patch_label="pbe-cycle-16.14"),
                event(slug="old-cycle", source_patch_label="pbe-cycle-16.13"),
                event(slug="landed", source_patch_label="pbe-cycle-16.14", lifecycle="landed", landed=True),
            ],
        }
        known = {
            "champion": {"brand"},
            "augment": set(),
            "item": set(),
        }

        projection = build_preview_projection(archive, known)

        self.assertEqual([row["slug"] for row in projection["events"]], ["brand", "new-champion"])
        self.assertEqual(projection["events"][0]["href"], "/champions/brand")
        self.assertNotIn("href", projection["events"][1])
        self.assertNotIn("lifecycle", json.dumps(projection))
        self.assertNotIn("comparison", json.dumps(projection))



class WholePatchBoundaryCoverageTests(unittest.TestCase):
    """A patch is "measured" only if its own boundary was observed everywhere.

    Two different questions are asked of a comparison, and collapsing them is
    the defect these probes exist to keep out:

      event-level dating (`comparison_is_patch_adjacent`)
          "May this individual observation be attributed to the patch?"
          A same-patch refresh qualifies: a hotfix inside 26.18 IS a 26.18
          change, and it stays dateable and representable in the archive.

      patch-level coverage (`whole_patch_diff_available`)
          "Was the transition INTO this patch observed, across every
          structural lane?" A same-patch refresh NEVER qualifies, because it
          only sees what moved after the patch already landed.

    Reading the first as the second is what would let a routine
    16.18.a -> 16.18.b refresh convert the historical 16.13 -> 16.18 gap into
    a published "verified: 0 changes in 26.18".
    """

    def project(self, patch_events: dict) -> dict:
        return build_patch_notes_projection(
            {"current_open_cycle": "26.18", "observed_at": "2026-09-17T23:58:16Z",
             "status": "fresh", **patch_events},
            {"patches": [{"version": "26.18", "articleTitle": "Patch 26.18 Notes"}]},
        )["patches"][0]

    def assertUnavailable(self, card: dict, why: str) -> None:
        self.assertEqual(card["structuredDiff"], "unavailable", why)
        self.assertNotIn("summary", card, why)
        self.assertEqual(card["sections"], [], why)

    # ── Probe 1 ──────────────────────────────────────────────────────────────
    def test_historical_gap_then_same_patch_refresh_stays_unavailable(self):
        """THE BLOCKER. 16.13 -> 16.18, later 16.18.a -> 16.18.b.

        The refresh is adjacent and its events are dateable, but it observed
        only the inside of 26.18. The five patches of accumulated change hidden
        by the gap are still unaccounted for, so the patch stays unknown.
        """
        card = self.project({
            "comparisons": [
                *comparisons(CROSS_GAP, "26.18"),
                *comparisons(SAME_PATCH_18, "26.18"),
            ],
            "events": [
                event(slug="brand", source_patch_label="26.18", comparison=CROSS_GAP),
                event(slug="garen", canonical_id="86", source_patch_label="26.18",
                      comparison=SAME_PATCH_18, is_hotfix=True),
            ],
        })

        self.assertUnavailable(card, "a same-patch refresh cannot close a patch gap")

    def test_same_patch_refresh_alone_never_establishes_coverage(self):
        card = self.project({
            "comparisons": comparisons(SAME_PATCH_18, "26.18"),
            "events": [],
        })

        self.assertUnavailable(card, "an in-patch refresh proves no boundary")

    # ── Probe 2 ──────────────────────────────────────────────────────────────
    def test_complete_real_boundary_is_available(self):
        card = self.project({
            "comparisons": comparisons(BOUNDARY_18, "26.18"),
            "events": [event(slug="brand", source_patch_label="26.18",
                             comparison=BOUNDARY_18)],
        })

        self.assertEqual(card["structuredDiff"], "available")
        self.assertEqual(card["summary"]["totalChanges"], 1)

    # ── Probe 3 ──────────────────────────────────────────────────────────────
    def test_partial_boundary_is_unavailable(self):
        for missing in STRUCTURAL_LANES:
            present = tuple(lane for lane in STRUCTURAL_LANES if lane != missing)
            card = self.project({
                "comparisons": comparisons(BOUNDARY_18, "26.18", present),
                "events": [],
            })

            self.assertUnavailable(card, f"missing the {missing} lane")

    def test_a_single_lane_never_establishes_coverage(self):
        for lane in STRUCTURAL_LANES:
            card = self.project({
                "comparisons": comparisons(BOUNDARY_18, "26.18", (lane,)),
                "events": [],
            })

            self.assertUnavailable(card, f"{lane} alone")

    # ── Probe 4 ──────────────────────────────────────────────────────────────
    def test_cross_gap_on_every_lane_is_still_unavailable(self):
        card = self.project({
            "comparisons": comparisons(CROSS_GAP, "26.18"),
            "events": [],
        })

        self.assertUnavailable(card, "three gapped lanes are still a gap")

    # ── Probe 5 ──────────────────────────────────────────────────────────────
    def test_complete_boundary_then_same_patch_refresh_stays_available(self):
        """Coverage is monotonic: a later refresh must not REVOKE it either."""
        card = self.project({
            "comparisons": [
                *comparisons(BOUNDARY_18, "26.18"),
                *comparisons(SAME_PATCH_18, "26.18"),
            ],
            "events": [
                event(slug="brand", source_patch_label="26.18", comparison=BOUNDARY_18),
                event(slug="garen", canonical_id="86", source_patch_label="26.18",
                      comparison=SAME_PATCH_18, is_hotfix=True),
            ],
        })

        self.assertEqual(card["structuredDiff"], "available")
        # The in-patch hotfix is a real 26.18 change and is counted alongside
        # the boundary change: event-level dating is untouched.
        self.assertEqual(card["summary"]["totalChanges"], 2)

    # ── Probe 6 ──────────────────────────────────────────────────────────────
    def test_complete_boundary_with_zero_events_is_a_verified_zero(self):
        card = self.project({
            "comparisons": comparisons(BOUNDARY_18, "26.18"),
            "events": [],
        })

        self.assertEqual(card["structuredDiff"], "available")
        self.assertEqual(card["summary"]["totalChanges"], 0)
        self.assertEqual(card["sections"], [])

    # ── Probe 7 ──────────────────────────────────────────────────────────────
    def test_no_valid_boundary_with_zero_events_is_unknown(self):
        self.assertUnavailable(self.project({"events": []}), "no evidence at all")
        self.assertUnavailable(
            self.project({"comparisons": [], "events": []}), "an empty record",
        )

    # ── Probe 8 ──────────────────────────────────────────────────────────────
    def test_same_patch_hotfix_stays_dateable_while_the_patch_stays_unknown(self):
        """The two questions, asked of the same event, give different answers."""
        hotfix = event(slug="brand", source_patch_label="26.18",
                       comparison=SAME_PATCH_18, is_hotfix=True)

        # Event level: this observation belongs to 26.18 and may be dated.
        self.assertTrue(comparison_is_patch_adjacent(hotfix["comparison"]))
        # Patch level: it says nothing about the transition into 26.18.
        self.assertFalse(comparison_crosses_patch_boundary(hotfix["comparison"]))

        patch_events = {
            "current_open_cycle": "26.18",
            "comparisons": comparisons(SAME_PATCH_18, "26.18"),
            "events": [hotfix],
        }
        # The event is still attributable to 26.18 by the unchanged rule...
        self.assertEqual(
            [e["slug"] for e in _dated_events(patch_events, "26.18", set())], ["brand"],
        )
        # ...and the archive still holds it, unmodified, for any surface that
        # wants "observations made" rather than "what this patch changed".
        self.assertEqual(patch_events["events"], [hotfix])
        # ...but the whole patch remains unknown, so the card counts nothing.
        self.assertEqual(patch_boundary_lanes(patch_events, "26.18"), set())
        self.assertUnavailable(self.project(patch_events), "hotfix is not coverage")

    # ── Predicate-level proofs ───────────────────────────────────────────────
    def test_boundary_crossing_is_strictly_narrower_than_adjacency(self):
        pairs = [ADJACENT, CROSS_GAP, BOUNDARY_18, SAME_PATCH_18, None, {}, "nonsense"]
        for comparison in pairs:
            if comparison_crosses_patch_boundary(comparison):
                self.assertTrue(
                    comparison_is_patch_adjacent(comparison),
                    f"boundary admitted a pair adjacency rejects: {comparison}",
                )

    def test_boundary_crossing_rejects_every_same_patch_pair(self):
        for build in ("8159717", "8201044", "9999999"):
            same = {**SAME_PATCH_18,
                    "target_version": f"16.18.{build}+branch.releases-16-18.content.release"}
            self.assertTrue(comparison_is_patch_adjacent(same), build)
            self.assertFalse(comparison_crosses_patch_boundary(same), build)

    # ── Label/version agreement (TASK 3 matrix A-I) ──────────────────────────
    def test_cycle_boundary_matrix(self):
        """A comparison must cross the boundary into the patch it CLAIMS.

        The label and the versions come from different feeds — the label from
        Riot's patch-notes metadata, the versions from the CDragon lineage — so
        they can disagree. A valid 16.16 -> 16.17 boundary stamped "26.18" is
        real evidence about 26.17 and none at all about 26.18.
        """
        def pair(base: str, target: str) -> dict:
            return {
                "base_branch": "latest",
                "base_version": f"{base}.8000000+branch.releases.content.release",
                "target_branch": "latest",
                "target_version": f"{target}.8100000+branch.releases.content.release",
            }

        cases = [
            # (id, cycle, comparison, qualifies)
            ("A  real boundary into the claimed patch", "26.18", pair("16.17", "16.18"), True),
            ("B  same-patch refresh", "26.18", pair("16.18", "16.18"), False),
            ("C  cross-gap", "26.18", pair("16.13", "16.18"), False),
            ("D  adjacent boundary, WRONG target patch", "26.18", pair("16.16", "16.17"), False),
            ("E  that same diff, for its own patch", "26.17", pair("16.16", "16.17"), True),
            ("F  cycle missing", None, pair("16.17", "16.18"), False),
            ("F  cycle empty", "", pair("16.17", "16.18"), False),
            ("F  cycle unparseable", "unknown", pair("16.17", "16.18"), False),
            ("F  cycle is a PBE tag", "pbe-cycle-16.18.1", pair("16.17", "16.18"), False),
            ("G  target version malformed", "26.18", pair("16.17", "not-a-version"), False),
            ("G  base version malformed", "26.18", pair("nope", "16.18"), False),
            ("G  comparison is not a dict", "26.18", "16.17 -> 16.18", False),
            ("G  comparison missing", "26.18", None, False),
            # Backwards pairs are rejected by adjacency itself, so they never
            # reach the label check — a lane cannot regress into coverage.
            ("   backwards comparison", "26.17", pair("16.18", "16.17"), False),
            ("   backwards across a gap", "26.13", pair("16.18", "16.13"), False),
            ("   season rollover keeps working", "27.0", pair("16.24", "17.0"), True),
            ("   rollover claimed for the wrong patch", "27.1", pair("16.24", "17.0"), False),
        ]
        for label, cycle, comparison, expected in cases:
            self.assertEqual(
                comparison_crosses_cycle_boundary(comparison, cycle), expected, label,
            )

    def test_the_label_fallback_path_still_qualifies(self):
        """`_latest_patch_label` falls back to the source version.

        When Riot's patch-metadata.json is missing, the pipeline labels the
        lane with the CDragon source version itself rather than a game patch
        ("16.18.8159717+..." instead of "26.18"). The label then trivially
        agrees with the versions, and coverage must still be provable — the
        cycle check must not assume a game-patch-shaped label.
        """
        cycle = "16.18.8159717+branch.releases-16-18.content.release"
        patch_events = {
            "current_open_cycle": cycle,
            "comparisons": comparisons(BOUNDARY_18, cycle),
            "events": [],
        }

        self.assertEqual(
            patch_boundary_lanes(patch_events, cycle), {"augment", "champion", "item"},
        )
        self.assertTrue(whole_patch_diff_available(patch_events, cycle))

    def test_an_adjacent_boundary_for_the_wrong_patch_adds_no_lane(self):
        """TASK 3 probe D, at the lane level rather than the predicate level."""
        wrong_target = {
            "base_branch": "latest",
            "base_version": "16.16.8050000+branch.releases-16-16.content.release",
            "target_branch": "latest",
            "target_version": "16.17.8100000+branch.releases-16-17.content.release",
        }
        # Stamped 26.18 across ALL THREE lanes — the strongest malformed case.
        patch_events = {
            "current_open_cycle": "26.18",
            "comparisons": comparisons(wrong_target, "26.18"),
            "events": [event(slug="brand", source_patch_label="26.18",
                             comparison=wrong_target)],
        }

        self.assertEqual(patch_boundary_lanes(patch_events, "26.18"), set())
        self.assertFalse(whole_patch_diff_available(patch_events, "26.18"))
        self.assertUnavailable(
            self.project(patch_events), "a boundary into 26.17 is not 26.18 coverage",
        )

    def test_one_mislabelled_lane_disqualifies_the_whole_patch(self):
        """TASK 3 probe I: two honest lanes plus one contradictory one."""
        wrong_target = {
            "base_branch": "latest",
            "base_version": "16.16.8050000+branch.releases-16-16.content.release",
            "target_branch": "latest",
            "target_version": "16.17.8100000+branch.releases-16-17.content.release",
        }
        patch_events = {
            "current_open_cycle": "26.18",
            "comparisons": [
                *comparisons(BOUNDARY_18, "26.18", ("champion", "augment")),
                {"entity_type": "item", "source_patch_label": "26.18", **wrong_target},
            ],
            "events": [],
        }

        self.assertEqual(
            patch_boundary_lanes(patch_events, "26.18"), {"champion", "augment"},
        )
        self.assertUnavailable(self.project(patch_events), "the item lane is unproven")

    def test_a_malformed_record_cannot_widen_real_coverage(self):
        """Garbage alongside good evidence must neither help nor corrupt it."""
        good = comparisons(BOUNDARY_18, "26.18")
        junk = [
            None,
            "not a record",
            {"entity_type": "item", "source_patch_label": "26.18"},
            {"entity_type": "item", "source_patch_label": "26.18",
             "base_version": None, "target_version": None},
        ]

        only_junk = {"current_open_cycle": "26.18", "comparisons": junk, "events": []}
        self.assertEqual(patch_boundary_lanes(only_junk, "26.18"), set())
        self.assertUnavailable(self.project(only_junk), "junk is not evidence")

        mixed = {"current_open_cycle": "26.18", "comparisons": [*good, *junk], "events": []}
        self.assertEqual(
            patch_boundary_lanes(mixed, "26.18"), {"augment", "champion", "item"},
        )
        self.assertEqual(self.project(mixed)["structuredDiff"], "available")

    def test_boundary_crossing_accepts_only_the_immediately_previous_patch(self):
        def pair(base: str, target: str) -> dict:
            return {"base_version": f"{base}.1+x", "target_version": f"{target}.2+x"}

        self.assertTrue(comparison_crosses_patch_boundary(pair("16.17", "16.18")))
        self.assertFalse(comparison_crosses_patch_boundary(pair("16.16", "16.18")))
        self.assertFalse(comparison_crosses_patch_boundary(pair("16.18", "16.18")))
        # A backwards pair is not a boundary crossing either.
        self.assertFalse(comparison_crosses_patch_boundary(pair("16.18", "16.17")))


class HistoricalPatchEvidenceTests(unittest.TestCase):
    """History is judged on evidence, not on position in the list.

    A patch does not become unmeasured by scrolling off the top: the archive
    keeps every comparison and event under its own patch label, so the same
    boundary rule applies to a historical card as to the current one.
    """

    BOUNDARY_17 = {
        "base_branch": "latest",
        "base_version": "16.16.8050000+branch.releases-16-16.content.release",
        "target_branch": "latest",
        "target_version": "16.17.8100000+branch.releases-16-17.content.release",
    }

    def project(self, patch_events: dict, versions: tuple[str, ...]) -> dict:
        projection = build_patch_notes_projection(
            {"observed_at": "2026-09-17T23:58:16Z", "status": "fresh", **patch_events},
            {"patches": [
                {"version": version, "articleTitle": f"Patch {version} Notes"}
                for version in versions
            ]},
        )
        return {card["version"]: card for card in projection["patches"]}

    def test_prose_only_history_stays_unavailable(self):
        cards = self.project(
            {"current_open_cycle": "26.18",
             "comparisons": comparisons(BOUNDARY_18, "26.18"),
             "events": []},
            ("26.18", "26.17", "26.16"),
        )

        self.assertEqual(cards["26.18"]["structuredDiff"], "available")
        for version in ("26.17", "26.16"):
            self.assertEqual(cards[version]["structuredDiff"], "unavailable", version)
            self.assertNotIn("summary", cards[version])
            self.assertEqual(cards[version]["sections"], [])

    def test_history_with_complete_archived_boundary_stays_measured(self):
        cards = self.project(
            {
                "current_open_cycle": "26.18",
                "comparisons": [
                    *comparisons(BOUNDARY_18, "26.18"),
                    *comparisons(self.BOUNDARY_17, "26.17"),
                ],
                "events": [
                    event(slug="brand", source_patch_label="26.18", comparison=BOUNDARY_18),
                    event(slug="garen", canonical_id="86", source_patch_label="26.17",
                          comparison=self.BOUNDARY_17),
                    event(slug="teemo", canonical_id="17", source_patch_label="26.17",
                          comparison=self.BOUNDARY_17, change_kind="added"),
                ],
            },
            ("26.18", "26.17"),
        )

        self.assertEqual(cards["26.17"]["structuredDiff"], "available")
        # Reconstructed ONLY from events dated to 26.17 — 26.18's change is not
        # borrowed, and 26.17's are not lent forward.
        self.assertEqual(cards["26.17"]["summary"]["totalChanges"], 2)
        self.assertEqual(cards["26.18"]["summary"]["totalChanges"], 1)
        slugs = [
            change["targets"][0]["slug"]
            for section in cards["26.17"]["sections"]
            for change in section["changes"]
        ]
        self.assertEqual(sorted(slugs), ["garen", "teemo"])

    def test_history_with_gapped_evidence_stays_unavailable(self):
        cards = self.project(
            {
                "current_open_cycle": "26.18",
                "comparisons": [
                    *comparisons(BOUNDARY_18, "26.18"),
                    *comparisons(CROSS_GAP, "26.17"),
                ],
                "events": [event(slug="brand", source_patch_label="26.17",
                                 comparison=CROSS_GAP)],
            },
            ("26.18", "26.17"),
        )

        self.assertEqual(cards["26.17"]["structuredDiff"], "unavailable")
        self.assertNotIn("summary", cards["26.17"])

    def test_history_with_partial_lane_evidence_stays_unavailable(self):
        cards = self.project(
            {
                "current_open_cycle": "26.18",
                "comparisons": [
                    *comparisons(BOUNDARY_18, "26.18"),
                    *comparisons(self.BOUNDARY_17, "26.17", ("champion", "augment")),
                ],
                "events": [],
            },
            ("26.18", "26.17"),
        )

        self.assertEqual(cards["26.17"]["structuredDiff"], "unavailable")

    def test_a_measured_patch_stays_measured_across_rollover(self):
        """The same archive, before and after 26.19 opens."""
        archive = {
            "comparisons": comparisons(BOUNDARY_18, "26.18"),
            "events": [
                event(slug="brand", source_patch_label="26.18", comparison=BOUNDARY_18),
                event(slug="garen", canonical_id="86", source_patch_label="26.18",
                      comparison=BOUNDARY_18, change_kind="added"),
            ],
        }

        before = self.project(
            {"current_open_cycle": "26.18", **archive}, ("26.18",),
        )["26.18"]

        # 26.19 opens. Nothing about 26.18's evidence changed; a 26.19 refresh
        # is appended and 26.18 becomes a history card.
        rolled = {
            "comparisons": [
                *archive["comparisons"],
                *comparisons(SAME_PATCH_18, "26.19"),
            ],
            "events": archive["events"],
        }
        after = self.project(
            {"current_open_cycle": "26.19", **rolled}, ("26.19", "26.18"),
        )

        self.assertEqual(before["structuredDiff"], "available")
        self.assertEqual(after["26.18"]["structuredDiff"], "available")
        self.assertEqual(
            after["26.18"]["summary"], before["summary"],
            "a measured patch must keep its verified count after rollover",
        )
        self.assertEqual(after["26.18"]["sections"], before["sections"])
        # ...and the newly-open patch, which only has an in-patch refresh,
        # is correctly unknown rather than a verified zero.
        self.assertEqual(after["26.19"]["structuredDiff"], "unavailable")
        self.assertNotIn("summary", after["26.19"])


class TruthfulRowsTests(unittest.TestCase):
    """The published list drops rows that would print a false number or a test item.

    The archive keeps every event; only the public projection is filtered, and the
    summary counts exactly the rows that survive.
    """

    def project(self, events: list[dict], known: dict | None = None, item_shop=None) -> dict:
        projection = build_patch_notes_projection(
            {
                "current_open_cycle": "26.13",
                "observed_at": "2026-07-11T01:00:00Z",
                "comparisons": comparisons(ADJACENT, "26.13"),
                "events": events,
            },
            {"patches": [{"version": "26.13", "articleTitle": "Patch 26.13 Notes"}]},
            known=known,
            item_shop=item_shop,
        )
        return projection["patches"][0]

    def rows(self, card: dict) -> list[dict]:
        return [change for section in card["sections"] for change in section["changes"]]

    def test_a_metric_that_reads_zero_after_a_real_value_is_dropped(self):
        varus = event(
            canonical_id="110",
            slug="varus",
            names={"en": "Varus"},
            fields_changed=[
                "abilities.Q.coefficients.coefficient1",
                "abilities.Q.effect_amounts.Effect1Amount",
            ],
            before={
                "abilities.Q.coefficients.coefficient1": 1.0,
                "abilities.Q.effect_amounts.Effect1Amount": [10, 46, 82],
            },
            after={
                "abilities.Q.coefficients.coefficient1": 0.0,
                "abilities.Q.effect_amounts.Effect1Amount": [0.0, 0.0, 0.0],
            },
        )

        card = self.project([varus])

        self.assertEqual(self.rows(card), [])
        self.assertEqual(card["summary"]["totalChanges"], 0)

    def test_a_row_keeps_its_readable_metrics_and_loses_only_the_unreadable_ones(self):
        sion = event(
            canonical_id="14",
            slug="sion",
            names={"en": "Sion"},
            fields_changed=["abilities.R.coefficients.coefficient1", "abilities.R.cooldown"],
            before={"abilities.R.coefficients.coefficient1": 0.4, "abilities.R.cooldown": [120, 100, 80]},
            after={"abilities.R.coefficients.coefficient1": 0.0, "abilities.R.cooldown": [110, 90, 70]},
        )

        (row,) = self.rows(self.project([sion]))

        self.assertEqual([metric["label"] for metric in row["metrics"]], ["abilities.R.cooldown"])
        self.assertEqual(row["labels"], ["abilities.R.cooldown"])
        self.assertEqual(row["text"]["en"], "abilities.R.cooldown: [120, 100, 80] → [110, 90, 70]")

    def test_a_real_zero_outside_the_ability_data_is_kept(self):
        # A cost going to 0 is a change; only CDragon's ability coefficients vanish.
        potion = event(
            entity_type="item",
            canonical_id="2003",
            slug="health-potion",
            names={"en": "Health Potion"},
            change_kind="numeric",
            fields_changed=["cost"],
            before={"cost": 50},
            after={"cost": 0},
        )

        (row,) = self.rows(self.project([potion]))

        self.assertEqual(row["text"]["en"], "cost: 50 → 0")

    def test_identical_text_after_tokens_are_stripped_is_not_a_change(self):
        dawncore = event(
            entity_type="item",
            canonical_id="226621",
            slug="dawncore",
            names={"en": "Dawncore"},
            change_kind="text",
            fields_changed=["description"],
            before={"description": "<b>45</b> Ability Power @Old@ First Light Gain 3 Base Mana Regen."},
            after={"description": "<b>45</b> Ability Power @New@ First Light Gain 3 Base Mana Regen."},
        )

        self.assertEqual(self.rows(self.project([dawncore])), [])

    def test_an_infinite_duration_sentinel_is_not_a_number(self):
        yuumi = event(
            slug="yuumi",
            canonical_id="350",
            names={"en": "Yuumi"},
            fields_changed=["abilities.E.range"],
            before={"abilities.E.range": 25000},
            after={"abilities.E.range": 500},
        )
        bastion = event(
            entity_type="item",
            canonical_id="2520",
            slug="bastionbreaker",
            names={"en": "Bastionbreaker"},
            fields_changed=["effects.duration"],
            before={"effects.duration": 90},
            after={"effects.duration": 25000},
        )

        self.assertEqual(self.rows(self.project([yuumi, bastion])), [])

    def test_a_large_cost_is_not_a_sentinel(self):
        item = event(
            entity_type="item",
            canonical_id="3089",
            slug="rabadons-deathcap",
            names={"en": "Rabadon's Deathcap"},
            fields_changed=["cost"],
            before={"cost": 3600},
            after={"cost": 12000},
        )

        self.assertEqual(len(self.rows(self.project([item]))), 1)

    def test_other_mode_item_copies_and_test_items_are_not_patch_rows(self):
        def item(item_id: str, slug: str, kind: str = "numeric") -> dict:
            return event(
                entity_type="item",
                canonical_id=item_id,
                slug=slug,
                names={"en": slug.title()},
                change_kind=kind,
                fields_changed=[] if kind == "removed" else ["cost"],
                before={} if kind == "added" else {"cost": 100},
                after={} if kind == "removed" else {"cost": 150},
            )

        events = [
            item("3008", "gluttonous-greaves"),       # base item (Mayhem uses it)
            item("223008", "gluttonous-greaves-aram"),  # ARAM variant
            item("550001", "healthbar-splash-blue", "removed"),  # test item
            item("447100", "mirage-blade"),            # Arena
            item("773005", "atmas-impaler"),           # another mode's copy
        ]

        card = self.project(events)

        self.assertEqual(
            sorted(row["targets"][0]["slug"] for row in self.rows(card)),
            ["gluttonous-greaves", "gluttonous-greaves-aram"],
        )
        self.assertEqual(card["summary"]["totalChanges"], 2)

    def test_a_removed_augment_stays_even_when_the_site_no_longer_lists_it(self):
        gone = event(
            entity_type="augment",
            canonical_id="PoroCharge_Active",
            slug="poro-charge_-active",
            names={"en": "Poro Stampede"},
            change_kind="removed",
            fields_changed=[],
            before={"name": "Poro Stampede", "rarity": "prismatic"},
            after={},
        )

        (row,) = self.rows(self.project([gone]))

        self.assertEqual(row["kind"], "removed")
        self.assertFalse(row["targets"][0]["known"])

    def test_summary_counts_only_the_rows_that_survive(self):
        survivors = event(
            canonical_id="14",
            slug="sion",
            names={"en": "Sion"},
            fields_changed=["abilities.R.cooldown"],
            before={"abilities.R.cooldown": [120, 100, 80]},
            after={"abilities.R.cooldown": [110, 90, 70]},
        )
        unreadable = event(
            canonical_id="110",
            slug="varus",
            names={"en": "Varus"},
            fields_changed=["abilities.Q.coefficients.coefficient1"],
            before={"abilities.Q.coefficients.coefficient1": 1.0},
            after={"abilities.Q.coefficients.coefficient1": 0.0},
        )

        card = self.project([survivors, unreadable])

        self.assertEqual(len(self.rows(card)), 1)
        self.assertEqual(card["summary"]["totalChanges"], 1)
        self.assertEqual(card["summary"]["byEntityType"], {"champion": 1})
        self.assertEqual(card["summary"]["byKind"], {"changed": 1})

    def test_the_mayhem_shop_row_is_shown_and_other_modes_copies_are_counted(self):
        # 26.24: Iceborn Gauntlet 6662 (50 Armor) and its Arena copy 226662 (45 Armor)
        # both changed; the card printed the copy's 45 Armor.
        def item(item_id: str, name: str, text: str) -> dict:
            return event(
                entity_type="item",
                canonical_id=item_id,
                slug=name.lower().replace(" ", "-"),
                names={"en": name},
                change_kind="text",
                fields_changed=["description"],
                before={"description": "Old"},
                after={"description": text},
            )

        shop = mayhem_item_shop({
            "mayhemExclusive": [],
            "items": [
                {"id": 6662, "name": "Iceborn Gauntlet", "cost": 2900},
                {"id": 226662, "name": "Iceborn Gauntlet", "cost": 2900},
                {"id": 1204, "name": "Jungle Quest", "cost": 0, "categories": ["Jungle"]},
            ],
        })
        card = self.project(
            [
                item("6662", "Iceborn Gauntlet", "50 Armor"),
                item("226662", "Iceborn Gauntlet", "45 Armor"),
                item("1204", "Jungle Quest", "Quest"),
            ],
            item_shop=shop,
        )

        (row,) = self.rows(card)
        self.assertEqual(row["text"]["en"], "description: Old → 50 Armor")
        self.assertEqual(card["summary"]["totalChanges"], 1)
        self.assertEqual(card["otherModeItems"], 2)

    def test_without_a_catalog_no_item_row_is_dropped(self):
        def dawncore(item_id: str) -> dict:
            return event(
                entity_type="item", canonical_id=item_id, slug="dawncore", names={"en": "Dawncore"},
                change_kind="text", fields_changed=["description"],
                before={"description": "Old"}, after={"description": "New " + item_id},
            )

        card = self.project([dawncore("6621"), dawncore("226621")])

        self.assertEqual(len(self.rows(card)), 2)
        self.assertNotIn("otherModeItems", card)

    def test_a_base_item_with_no_aram_variant_is_kept(self):
        base = event(
            entity_type="item",
            canonical_id="3168",
            slug="immortal-path",
            names={"en": "Immortal Path"},
            fields_changed=["cost"],
            before={"cost": 2500},
            after={"cost": 2600},
        )

        self.assertEqual(len(self.rows(self.project([base]))), 1)

    def test_a_patch_day_change_is_not_a_hotfix_whatever_the_stored_flag_says(self):
        # Archived 26.21 events read is_hotfix True because the 16.20 snapshot had
        # already been relabelled; the comparison says 16.20 -> 16.21.
        patch_day = event(is_hotfix=True, comparison=BOUNDARY_18, source_patch_label="26.18")
        hotfix = event(
            canonical_id="64",
            slug="lee-sin",
            names={"en": "Lee Sin"},
            is_hotfix=False,
            comparison=SAME_PATCH_18,
            source_patch_label="26.18",
        )
        card = build_patch_notes_projection(
            {
                "current_open_cycle": "26.18",
                "observed_at": "2026-07-11T01:00:00Z",
                "comparisons": comparisons(BOUNDARY_18, "26.18"),
                "events": [patch_day, hotfix],
            },
            {"patches": [{"version": "26.18", "articleTitle": "Patch 26.18 Notes"}]},
        )["patches"][0]

        flags = {
            change["targets"][0]["slug"]: change["isHotfix"]
            for section in card["sections"]
            for change in section["changes"]
        }
        self.assertEqual(flags, {"brand": False, "lee-sin": True})

    def test_client_patch_membership_needs_known_versions(self):
        self.assertIs(comparison_is_within_one_client_patch(SAME_PATCH_18), True)
        self.assertIs(comparison_is_within_one_client_patch(BOUNDARY_18), False)
        self.assertIsNone(comparison_is_within_one_client_patch({"base_version": "unknown"}))
        self.assertIsNone(comparison_is_within_one_client_patch(None))


class AugmentAlreadyLiveTests(unittest.TestCase):
    """An augment that is already live is never listed as new in a later patch.

    The fixtures are the real 26.22 case: CommunityDragon's live 26.21 files had no
    readable name for 26.21's 35 new augments (the catalog admits them from Riot's
    list), so the PBE diff listed all 35 as "added" beside the two that are new.
    """

    @staticmethod
    def added(canonical_id: str, slug: str, name: str, label: str, **overrides: object) -> dict:
        return event(
            entity_type="augment",
            canonical_id=canonical_id,
            slug=slug,
            names={"en": name},
            change_kind="added",
            fields_changed=[],
            before={},
            after={"name": name},
            source_patch_label=label,
            **overrides,
        )

    def test_the_pbe_preview_drops_an_addition_the_game_already_shipped(self):
        label = "pbe-cycle-16.22.8326211+branch.main.content.beta"
        archive = {
            "status": "fresh",
            "source_patch_label": label,
            "events": [
                self.added("BEES", "b-e-e-s", "BEES!!!", label, branch="pbe", lane="preview"),
                self.added("PoroCharge_Active", "poro-charge_-active", "Poro Stampede", label),
                self.added("RISE", "r-i-s-e", "RISE", label, branch="pbe", lane="preview"),
            ],
        }

        projection = build_preview_projection(
            archive, {"augment": {"bees"}}, shipped_augment_ids={"BEES", "PoroCharge_Active", "Sound_Barrier"},
        )

        self.assertEqual([row["canonical_id"] for row in projection["events"]], ["RISE"])

    def test_without_shipped_ids_the_preview_keeps_every_addition(self):
        label = "pbe-cycle-16.22"
        archive = {"source_patch_label": label, "events": [self.added("BEES", "b-e-e-s", "BEES!!!", label)]}

        self.assertEqual(len(build_preview_projection(archive, {})["events"]), 1)

    def test_the_live_patch_card_drops_an_augment_an_earlier_release_added(self):
        boundary_22 = {
            "base_branch": "latest",
            "base_version": "16.21.8298620+branch.releases-16-21.content.release",
            "target_branch": "latest",
            "target_version": "16.22.8400000+branch.releases-16-22.content.release",
        }
        projection = build_patch_notes_projection(
            {
                "current_open_cycle": "26.22",
                "observed_at": "2026-11-04T23:00:00Z",
                "comparisons": comparisons(boundary_22, "26.22"),
                "events": [
                    self.added("BEES", "b-e-e-s", "BEES!!!", "26.22", comparison=boundary_22),
                    self.added("RISE", "r-i-s-e", "RISE", "26.22", comparison=boundary_22),
                ],
            },
            {"patches": [{"version": "26.22", "articleTitle": "Patch 26.22 Notes"}]},
            augment_introductions={"BEES": "26.21", "RISE": "26.22"},
        )
        (card,) = projection["patches"]

        slugs = [change["targets"][0]["slug"] for section in card["sections"] for change in section["changes"]]
        self.assertEqual(slugs, ["r-i-s-e"])
        self.assertEqual(card["summary"]["byKind"], {"added": 1})

    def test_the_release_patch_itself_keeps_its_own_additions(self):
        projection = build_patch_notes_projection(
            {
                "current_open_cycle": "26.13",
                "observed_at": "2026-07-11T01:00:00Z",
                "comparisons": comparisons(ADJACENT, "26.13"),
                "events": [self.added("BEES", "bees", "BEES!!!", "26.13")],
            },
            {"patches": [{"version": "26.13", "articleTitle": "Patch 26.13 Notes"}]},
            augment_introductions={"BEES": "26.13"},
        )

        self.assertEqual(projection["patches"][0]["summary"]["byKind"], {"added": 1})


class RiotListedAugmentTests(unittest.TestCase):
    """The file rows never repeat or contradict the augment lists Riot's notes give.

    26.21: Riot lists 13 removed and 35 new; the files removed only High Roller
    and Poro Stampede, so the page said "2 removed" under "13 removed".
    """

    def project(self, events: list[dict], mode_notes: dict | None) -> dict:
        metadata = {"version": "26.13", "articleTitle": "Patch 26.13 Notes"}
        if mode_notes:
            metadata["modeNotes"] = mode_notes
        return build_patch_notes_projection(
            {
                "current_open_cycle": "26.13",
                "observed_at": "2026-07-11T01:00:00Z",
                "comparisons": comparisons(ADJACENT, "26.13"),
                "events": events,
            },
            {"patches": [metadata]},
        )["patches"][0]

    @staticmethod
    def augment(slug: str, name: str, kind: str) -> dict:
        return event(
            entity_type="augment",
            canonical_id=name,
            slug=slug,
            names={"en": name},
            change_kind=kind,
            fields_changed=[],
            before={"name": name} if kind == "removed" else {},
            after={"name": name} if kind == "added" else {},
        )

    def test_riots_listed_additions_and_removals_leave_the_file_rows(self):
        events = [
            self.augment("high-roller", "High Roller", "removed"),
            self.augment("upgrade_-stormsurge", "Upgrade Stormsurge", "added"),
            self.augment("mystery", "Mystery Augment", "removed"),
            event(),
        ]
        notes = {"mayhem": {
            "removedAugments": ["High Roller", "Poro Stampede"],
            "newAugments": [{"name": "Upgrade: Stormsurge", "rarity": "gold"}],
        }}

        card = self.project(events, notes)

        slugs = [c["targets"][0]["slug"] for section in card["sections"] for c in section["changes"]]
        self.assertEqual(sorted(slugs), ["brand", "mystery"])
        self.assertEqual(card["summary"]["byKind"].get("removed"), 1)

    def test_without_riots_list_every_file_row_stays(self):
        card = self.project([self.augment("high-roller", "High Roller", "removed")], None)

        self.assertEqual(card["summary"]["byKind"], {"removed": 1})


class ReadableTextRowsTests(unittest.TestCase):
    """A text row prints only what Riot's files say, never a placeholder's debris.

    The fixtures are the real 26.21 rows (Bastionbreaker, Hubris, Jeweled Gauntlet,
    Multishot) that the page printed wrongly.
    """

    def project(self, events: list[dict], live_augments: set[str] | None = None) -> dict:
        return build_patch_notes_projection(
            {
                "current_open_cycle": "26.13",
                "observed_at": "2026-07-11T01:00:00Z",
                "comparisons": comparisons(ADJACENT, "26.13"),
                "events": events,
            },
            {"patches": [{"version": "26.13", "articleTitle": "Patch 26.13 Notes"}]},
            live_augments=live_augments,
        )["patches"][0]

    def rows(self, card: dict) -> list[dict]:
        return [change for section in card["sections"] for change in section["changes"]]

    def item_text(self, slug: str, before: str, after: str, item_id: str = "226000") -> dict:
        return event(
            entity_type="item",
            canonical_id=item_id,
            slug=slug,
            names={"en": slug.title()},
            change_kind="text",
            fields_changed=["description"],
            before={"description": before},
            after={"description": after},
        )

    def test_a_forever_stored_as_a_huge_number_reads_as_infinity_in_text(self):
        bastion = self.item_text(
            "bastionbreaker",
            "<attention> 22</attention> Lethality<br>grants Sabotage for 90 seconds. Deals damage over 3 seconds.",
            "<attention> 18</attention> Lethality<br>grants Sabotage for 25000 seconds. Deals damage over 3 seconds.",
            item_id="2520",
        )

        (row,) = self.rows(self.project([bastion]))

        (metric,) = row["metrics"]
        self.assertEqual(metric["before"], "22 Lethality grants Sabotage for 90 seconds. Deals damage over 3 seconds.")
        self.assertEqual(metric["after"], "18 Lethality grants Sabotage for ∞ seconds. Deals damage over 3 seconds.")
        self.assertNotIn("25000", row["text"]["en"])

    def test_a_large_number_without_a_time_or_distance_unit_is_left_alone(self):
        item = self.item_text("rod", "Costs 3600 Gold.", "Costs 12000 Gold.", item_id="3089")

        (row,) = self.rows(self.project([item]))

        self.assertEqual(row["metrics"][0]["after"], "Costs 12000 Gold.")

    def test_a_percent_sign_after_a_value_slot_does_not_swallow_the_tooltip(self):
        gauntlet = event(
            entity_type="augment",
            canonical_id="JeweledGauntlet",
            slug="jeweled-gauntlet",
            names={"en": "Jeweled Gauntlet"},
            change_kind="text",
            fields_changed=["tooltip"],
            before={
                "tooltip": "Your Abilities can <crit>Critically Strike</crit> for @CritDamage*100@% total damage."
                "<br><br>Gain <crit>%i:scaleCrit% @CritGranted@ Crit Chance</crit>.<br><br>Bonus Damage: @f2@",
            },
            after={
                "tooltip": "Your Abilities can <crit>Critically Strike</crit> for @CritDamageTooltip@% increased damage."
                "<br><br>Gain <crit>%i:scaleCrit% @CritGranted@ Crit Chance</crit>.<br><br>Damage Dealt to Champions: @f2@",
            },
        )

        (row,) = self.rows(self.project([gauntlet]))

        (metric,) = row["metrics"]
        self.assertEqual(
            metric["before"],
            "Your Abilities can Critically Strike for total damage. Gain Crit Chance . Bonus Damage:",
        )
        self.assertEqual(
            metric["after"],
            "Your Abilities can Critically Strike for increased damage. Gain Crit Chance . Damage Dealt to Champions:",
        )

    def test_a_description_that_only_lost_its_numbers_is_not_a_change(self):
        # CDragon left a value slot blank: "gain 15 Attack Damage" became "gain  Attack Damage".
        hubris = self.item_text(
            "hubris",
            "gain <physicalDamage>15 Attack Damage</physicalDamage> for the round. "
            "<physicalDamage>Attack Damage is permanently increased by 2</physicalDamage> each time.",
            "gain <physicalDamage> Attack Damage</physicalDamage> for the round. "
            "<physicalDamage>Attack Damage is permanently increased by </physicalDamage> each time.",
        )

        card = self.project([hubris])

        self.assertEqual(self.rows(card), [])
        self.assertEqual(card["summary"]["totalChanges"], 0)

    def test_a_number_that_changed_beside_changed_words_is_still_a_change(self):
        item = self.item_text(
            "wording",
            "Deals 40 damage over 3 seconds.",
            "Deals 40 true damage.",
        )

        self.assertEqual(len(self.rows(self.project([item]))), 1)

    def test_a_removal_the_catalog_contradicts_is_not_published(self):
        def removed(slug: str, name: str) -> dict:
            return event(
                entity_type="augment",
                canonical_id=name,
                slug=slug,
                names={"en": name},
                change_kind="removed",
                fields_changed=[],
                before={"name": name},
                after={},
            )

        card = self.project(
            [removed("multishot", "Multishot"), removed("high-roller", "High Roller")],
            live_augments={"multishot"},
        )

        self.assertEqual([row["targets"][0]["slug"] for row in self.rows(card)], ["high-roller"])
        self.assertEqual(card["summary"]["byKind"], {"removed": 1})

    def test_an_older_patch_keeps_a_removal_the_augment_later_returned_from(self):
        removed = event(
            entity_type="augment",
            canonical_id="Multishot",
            slug="multishot",
            names={"en": "Multishot"},
            change_kind="removed",
            fields_changed=[],
            before={"name": "Multishot"},
            after={},
            source_patch_label="26.17",
            comparison=HistoricalPatchEvidenceTests.BOUNDARY_17,
        )
        projection = build_patch_notes_projection(
            {
                "observed_at": "2026-09-17T23:58:16Z",
                "status": "fresh",
                "current_open_cycle": "26.18",
                "comparisons": [
                    *comparisons(BOUNDARY_18, "26.18"),
                    *comparisons(HistoricalPatchEvidenceTests.BOUNDARY_17, "26.17"),
                ],
                "events": [removed],
            },
            {"patches": [
                {"version": "26.18", "articleTitle": "Patch 26.18 Notes"},
                {"version": "26.17", "articleTitle": "Patch 26.17 Notes"},
            ]},
            live_augments={"multishot"},
        )
        cards = {card["version"]: card for card in projection["patches"]}

        self.assertEqual(cards["26.17"]["summary"]["totalChanges"], 1)


class LocalizedRowsTests(unittest.TestCase):
    """A row reads in the reader's language when the files have it, in English when not.

    The fixtures are the real 26.21 rows that printed English on every language:
    Poro Stampede's name and Bastionbreaker's description.
    """

    def project(self, events: list[dict], **extra: object) -> list[dict]:
        card = build_patch_notes_projection(
            {
                "current_open_cycle": "26.13",
                "observed_at": "2026-07-11T01:00:00Z",
                "comparisons": comparisons(ADJACENT, "26.13"),
                "events": events,
            },
            {"patches": [{"version": "26.13", "articleTitle": "Patch 26.13 Notes"}]},
            **extra,
        )["patches"][0]
        return [change for section in card["sections"] for change in section["changes"]]

    def description_event(self, comparison: dict = ADJACENT) -> dict:
        return event(
            entity_type="item",
            canonical_id="2520",
            slug="bastionbreaker",
            names={"en": "Bastionbreaker"},
            change_kind="text",
            fields_changed=["description"],
            before={"description": "<attention> 22</attention> Lethality<br>Sabotage for 90 seconds."},
            after={"description": "<attention> 18</attention> Lethality<br>Sabotage for 25000 seconds."},
            comparison=comparison,
        )

    def locale_text(self, **pairs: dict) -> dict:
        return {
            "entries": [{
                "entity_type": "item",
                "canonical_id": "2520",
                "field": "description",
                "base_patch": "16.12",
                "target_patch": "16.13",
                "complete": True,
                "text": pairs,
            }],
        }

    def test_an_entity_the_event_names_in_english_only_takes_the_catalogs_names(self):
        removed = event(
            entity_type="augment",
            canonical_id="PoroCharge_Active",
            slug="poro-charge_-active",
            names={"en": "Poro Stampede"},
            change_kind="removed",
            fields_changed=[],
            before={"name": "Poro Stampede"},
            after={},
        )
        catalog = {"augment": catalog_names(
            [{"slug": "poro-stampede", "name": "Poro Stampede", "name_zh_TW": "普羅衝鋒", "name_de": "Poro-Stampede"}],
            "slug",
        )}

        (row,) = self.project([removed], catalog=catalog)

        self.assertEqual(row["subject"]["zh-tw"], "普羅衝鋒")
        self.assertEqual(row["subject"]["de-de"], "Poro-Stampede")
        self.assertEqual(row["targets"][0]["names"]["zh-tw"], "普羅衝鋒")
        # No Korean name in the catalog: the row falls back to English, as before.
        self.assertEqual(row["subject"]["ko-kr"], "Poro Stampede")

    def test_a_name_the_event_already_has_wins_over_the_catalog(self):
        brand = event(names={"en": "Brand", "zh-TW": "布蘭德"})
        catalog = {"champion": catalog_names([{"slug": "brand", "name": "Brand", "name_zh_TW": "別的名字"}], "slug")}

        (row,) = self.project([brand], catalog=catalog)

        self.assertEqual(row["subject"]["zh-tw"], "布蘭德")

    def test_an_augment_nothing_in_the_catalog_names_takes_the_names_read_from_the_game(self):
        added = event(
            entity_type="augment",
            canonical_id="RISE",
            slug="r-i-s-e",
            names={"en": "RISE"},
            change_kind="added",
            fields_changed=[],
            before={},
            after={"name": "RISE"},
        )
        catalog = {"augment": {"RISE": {"zh-tw": "崛起"}}}

        (row,) = self.project([added], catalog=catalog)

        self.assertEqual(row["subject"]["zh-tw"], "崛起")

    def test_the_preview_names_an_entity_in_the_languages_the_catalog_knows(self):
        archive = {
            "source_patch_label": "26.22",
            "events": [{
                "entity_type": "champion",
                "canonical_id": "800",
                "slug": "mel",
                "names": {"en": "Mel"},
                "source_patch_label": "26.22",
                "change_kind": "changed",
            }],
        }
        catalog = {"champion": catalog_names([{"slug": "mel", "name": "Mel", "name_zh_TW": "梅爾"}], "slug")}

        (preview,) = build_preview_projection(archive, {}, catalog)["events"]

        self.assertEqual(preview["names"], {"en": "Mel", "zh-TW": "梅爾"})

    def test_a_text_change_carries_each_languages_own_before_and_after(self):
        text = self.locale_text(**{
            "zh-tw": {
                "before": "<attention>22</attention>致命穿透<br>破壞持續90秒。",
                "after": "<attention>18</attention>致命穿透<br>破壞持續25000秒。",
            },
        })

        (row,) = self.project([self.description_event()], locale_text=text)

        (metric,) = row["metrics"]
        self.assertEqual(metric["after"], "18 Lethality Sabotage for ∞ seconds.")
        self.assertEqual(
            metric["byLocale"],
            {"zh-tw": {"before": "22 致命穿透 破壞持續90秒。", "after": "18 致命穿透 破壞持續∞秒。"}},
        )

    def test_a_language_whose_texts_read_the_same_is_left_out(self):
        text = self.locale_text(**{"ja-jp": {"before": "同じ <b>文</b>", "after": "同じ 文"}})

        (row,) = self.project([self.description_event()], locale_text=text)

        self.assertNotIn("byLocale", row["metrics"][0])

    def test_a_change_inside_one_patch_has_no_per_language_text(self):
        text = self.locale_text(**{"zh-tw": {"before": "舊", "after": "新"}})

        (row,) = self.project([self.description_event(SAME_PATCH_18)], locale_text=text)

        self.assertNotIn("byLocale", row["metrics"][0])

    def test_a_number_field_never_takes_text_from_the_file(self):
        cost = event(
            entity_type="item",
            canonical_id="2520",
            fields_changed=["cost"],
            before={"cost": 1000},
            after={"cost": 1100},
        )
        text = self.locale_text(**{"zh-tw": {"before": "舊", "after": "新"}})

        (row,) = self.project([cost], locale_text=text)

        self.assertNotIn("byLocale", row["metrics"][0])

    def test_an_unreadable_text_file_changes_nothing(self):
        for broken in (None, {}, {"entries": "no"}, {"entries": [None, {"text": 3}]}):
            with self.subTest(broken=broken):
                (row,) = self.project([self.description_event()], locale_text=broken)
                self.assertNotIn("byLocale", row["metrics"][0])


class PoolStateIsInternalTests(unittest.TestCase):
    def test_kiwi_pool_fields_never_reach_a_page(self):
        # the file's list and Enabled flag are not what a player is offered (26.22's nine)
        self.assertFalse(_metric_is_publishable("pool.listed", True, False))
        self.assertFalse(_metric_is_publishable("pool.enabled", False, True))
        self.assertTrue(_metric_is_publishable("values.MinRange", 500.0, 600.0))


if __name__ == "__main__":
    unittest.main()


class RiotNotesLabelTests(unittest.TestCase):
    """26.23: Group Hug's minimum range moved 500 → 600 in the game files and Riot's
    Mayhem section never names it; Fire Fox's damage formula moved under a bug fix
    about tooltips. The page says so beside the numbers, and only then."""

    def change(self, slug, kind="numeric", entity="augment", index=None):
        from patch_event_projection import _event_to_change
        event = {"entity_type": entity, "canonical_id": slug, "slug": slug, "names": {"en": slug},
                 "change_kind": kind, "source_patch_label": "26.23", "fields_changed": [], "before": {}, "after": {}}
        return _event_to_change(event, {"augment": set()}, riot_notes=index)

    def test_labels_follow_the_cross_check(self):
        index = {("26.23", "group-hug", "numeric"): "not-listed", ("26.23", "firefox", "numeric"): "bugfix"}
        self.assertEqual(self.change("group-hug", index=index)["riotNotes"], "not-listed")
        self.assertEqual(self.change("firefox", index=index)["riotNotes"], "bugfix")
        self.assertNotIn("riotNotes", self.change("salvation", index=index))
        self.assertNotIn("riotNotes", self.change("group-hug", kind="text", index=index))
        self.assertNotIn("riotNotes", self.change("group-hug", entity="item", index=index))
        self.assertNotIn("riotNotes", self.change("group-hug"))
