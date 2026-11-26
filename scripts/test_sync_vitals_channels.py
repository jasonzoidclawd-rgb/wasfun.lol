#!/usr/bin/env python3
"""The channel collector for /admin/vitals: parsers fed with the shapes the platforms
returned on 2026-11-26 (Discord invite API, YouTube channel page and RSS feed, the project
lead's #471 comments), and the keep-the-last-reading rule when a source fails."""

import json
import os
import unittest

from sync_vitals_channels import (
    OWNER, add_history, collect, parse_android_runs, parse_channel_page, parse_discord, parse_feed,
    parse_lead_comments, parse_youtube_statistics, readers_for, SOURCES,
)

FEED = """<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/">
 <title>jason wang</title>
 <entry>
  <id>yt:video:abcdefghijk</id>
  <yt:videoId>abcdefghijk</yt:videoId>
  <title>Tahm Kench takes Tank Engine: 37 kills &amp; bigger than a turret #Shorts</title>
  <published>2026-11-26T01:20:22+00:00</published>
  <media:group>
   <media:community>
    <media:starRating count="2" average="5.00" min="1" max="5"/>
    <media:statistics views="196"/>
   </media:community>
  </media:group>
 </entry>
</feed>"""

LEAD_BODY = ("<!-- wasfun-lead-report run=20261125T2320 -->\n**Project lead run 20261125T2320**\n\nreport\n\n"
             "<sub>model opus · auth api · num_turns 20 · duration_min 5 · exit 0 · cost estimate $1.52 (API) · "
             "reply here to instruct the next run</sub>\n")


class Parsers(unittest.TestCase):
    def test_discord_invite_counts(self):
        reading = parse_discord(json.dumps({"guild": {"name": "WASFUN.LOL"}, "approximate_member_count": 1,
                                            "approximate_presence_count": 0, "expires_at": None}))
        self.assertEqual(reading, {"guild": "WASFUN.LOL", "members": 1, "online": 0, "expires_at": None})

    def test_discord_without_counts_is_an_error_not_zero(self):
        with self.assertRaises(ValueError):
            parse_discord(json.dumps({"guild": {"name": "WASFUN.LOL"}}))

    def test_channel_page_id_and_video_count(self):
        html = ('..."externalId":"UCUMkwpcoHtBD2qvFR-IbKhw"..."metadataParts":[{"text":{"content":"@wasfunlol",'
                '"styleRuns":[]}}]..."metadataParts":[{"text":{"content":"1 video","styleRuns":[]}}]')
        self.assertEqual(parse_channel_page(html), {"channel_id": "UCUMkwpcoHtBD2qvFR-IbKhw", "videos": 1})
        self.assertIsNone(parse_channel_page('"externalId":"UCUMkwpcoHtBD2qvFR-IbKhw"')["videos"])
        with self.assertRaises(ValueError):
            parse_channel_page("<html>consent wall</html>")

    def test_feed_entries(self):
        self.assertEqual(parse_feed(FEED), [{
            "id": "abcdefghijk", "title": "Tahm Kench takes Tank Engine: 37 kills & bigger than a turret #Shorts",
            "published": "2026-11-26T01:20:22+00:00", "views": 196, "likes": 2}])

    def test_feed_entry_without_statistics_has_no_number(self):
        entry = parse_feed("<entry><yt:videoId>x</yt:videoId><title>t</title></entry>")[0]
        self.assertIsNone(entry["views"])
        self.assertIsNone(entry["likes"])

    def test_data_api_hidden_subscribers_are_a_gap(self):
        stats = parse_youtube_statistics(json.dumps({"items": [{"statistics": {
            "viewCount": "201", "subscriberCount": "0", "hiddenSubscriberCount": True, "videoCount": "1"}}]}))
        self.assertEqual(stats, {"subscribers": None, "subscribers_hidden": True, "channel_views": 201, "videos": 1})

    def test_lead_runs_only_from_owner_comments_with_the_marker(self):
        comments = [
            {"body": LEAD_BODY, "user": {"login": OWNER}, "created_at": "2026-11-25T23:25:16Z", "html_url": "u1"},
            {"body": LEAD_BODY.replace("2320", "2330"), "user": {"login": "someone"}, "created_at": "x"},
            {"body": "please run again", "user": {"login": OWNER}},
            {"body": "<!-- wasfun-lead-report run=20261125T2310 -->\n(the run wrote no report)\n<sub>model opus · auth api · "
                     "num_turns 1 · duration_min 0 · exit 1 · cost estimate $0.00 (API) · reply</sub>",
             "user": {"login": OWNER}, "created_at": "2026-11-25T23:10:34Z", "html_url": "u0"},
        ]
        runs = parse_lead_comments(comments)
        self.assertEqual([r["run"] for r in runs], ["20261125T2310", "20261125T2320"])
        self.assertEqual(runs[1], {"run": "20261125T2320", "at": "2026-11-25T23:25:16Z", "url": "u1", "cost_usd": 1.52,
                                   "billed": True, "auth": "api", "exit": 0, "turns": 20, "minutes": 5, "reported": True})
        self.assertEqual((runs[0]["exit"], runs[0]["reported"]), (1, False))

    def test_lead_run_without_cost_has_none(self):
        body = "<!-- wasfun-lead-report run=20261126T0100 -->\n<sub>model opus · auth subscription · exit 0</sub>"
        run = parse_lead_comments([{"body": body, "user": {"login": OWNER}}])[0]
        self.assertIsNone(run["cost_usd"])
        self.assertFalse(run["billed"])

    def test_android_latest_run(self):
        self.assertIsNone(parse_android_runs({"workflow_runs": []}))
        run = parse_android_runs({"workflow_runs": [{"status": "completed", "conclusion": "success", "updated_at": "t",
                                                     "head_sha": "bbcf021aaaaaaaaaa", "html_url": "u", "event": "push"}]})
        self.assertEqual(run, {"status": "completed", "conclusion": "success", "at": "t", "sha": "bbcf021aaaaa",
                               "url": "u", "event": "push"})


class Collect(unittest.TestCase):
    def test_failed_source_keeps_its_previous_reading_and_records_the_error(self):
        previous = {"sources": {"discord": {"at": "2026-11-25T16:07:00Z", "members": 1, "online": 0}}, "history": []}

        def broken():
            raise OSError("timed out")

        out = collect(previous, {"discord": broken, "lead": lambda: {"issue": 471, "runs": []}}, "2026-11-26T04:07:00Z")
        self.assertEqual(out["sources"]["discord"]["at"], "2026-11-25T16:07:00Z")
        self.assertEqual(out["errors"]["discord"], {"at": "2026-11-26T04:07:00Z", "error": "OSError: timed out"})
        self.assertEqual(out["sources"]["lead"]["at"], "2026-11-26T04:07:00Z")
        self.assertEqual(out["history"], [], "a stale reading never becomes a new history point")

    def test_api_key_never_lands_in_an_error(self):
        os.environ["YOUTUBE_API_KEY"] = "AIzaTESTKEY"
        try:
            def leaky():
                raise ValueError("bad url ...&key=AIzaTESTKEY")
            out = collect({}, {"youtube-zh": leaky}, "2026-11-26T04:07:00Z")
        finally:
            del os.environ["YOUTUBE_API_KEY"]
        self.assertNotIn("AIzaTESTKEY", json.dumps(out))

    def test_history_one_point_per_day(self):
        out = collect({}, {"discord": lambda: {"members": 1, "online": 0},
                           "youtube-zh": lambda: {"entries": [{"views": 196}, {"views": None}]}}, "2026-11-26T04:07:00Z")
        self.assertEqual(out["history"], [{"day": "2026-11-26", "discord_members": 1, "youtube_feed_views": {"youtube-zh": 196}}])
        later = add_history(out["history"], "2026-11-26", {"discord_members": 3})
        self.assertEqual(later, [{"day": "2026-11-26", "discord_members": 3}])

    def test_readers_cover_every_live_channel_that_can_be_read(self):
        channels = json.loads(SOURCES.read_text(encoding="utf-8"))["channels"]
        self.assertEqual(sorted(readers_for(channels)), ["android", "discord", "lead", "youtube-en", "youtube-zh"])


if __name__ == "__main__":
    unittest.main()
