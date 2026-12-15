#!/usr/bin/env python3
"""Check statistical claims and the initial HTML of public directories."""

import json
import tempfile
import unittest
from pathlib import Path

from lint_rendered_html import lint, visible_text


def run(html: str) -> list[str]:
    with tempfile.TemporaryDirectory() as tmp:
        Path(tmp, "page.html").write_text(html, encoding="utf-8")
        return [name for _, name, _ in lint(Path(tmp))]


class RenderedLintTests(unittest.TestCase):
    def test_public_directories_need_a_heading_and_link_in_main_before_javascript(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            lang = root / "ko"
            lang.mkdir()
            shell = '<main><template><h1>pending</h1></template></main><div hidden id="S:0"><h1>증강</h1></div>'
            for name in ("augments", "items", "tier-list", "patch-notes", "champions", "overlay"):
                (lang / f"{name}.html").write_text(shell, encoding="utf-8")
            (lang / "account.html").write_text(shell, encoding="utf-8")
            (lang / "champions").mkdir()
            (lang / "champions" / "items.html").write_text(shell, encoding="utf-8")
            self.assertEqual(len(lint(root)), 6)
            page = lang / "augments.html"
            for heading in ("<h1>  </h1>", "<div hidden><h1>증강</h1></div>", "<h1 hidden>증강</h1>"):
                page.write_text(f'<main>{heading}<a href="/ko/items">아이템</a></main>', encoding="utf-8")
                self.assertEqual(len(lint(root)), 6)
            for link in ('', '<a>test</a>', '<a href="">test</a>', '<a href="#top">up</a>',
                         '<div hidden><a href="/ko/items">아이템</a></div>'):
                page.write_text(f'<main><h1>증강</h1>{link}</main><footer><a href="/">home</a></footer>', encoding="utf-8")
                self.assertEqual(len(lint(root)), 6)
            page.write_text('<main><h1><span>증강</span></h1><a href="/ko/items">아이템</a></main>', encoding="utf-8")
            self.assertEqual(len(lint(root)), 5)

    def test_each_rule(self):
        self.assertEqual(run("<p>win 56.98%</p>"), ["two-decimal percentage"])
        self.assertEqual(run("<p>lift +1.3 pp</p>"), ["decimal lift"])
        self.assertEqual(run("<p>based on 12,000 games</p>"), ["count of games"])
        self.assertEqual(run("<p>±0.4</p>"), ["plus-minus"])
        self.assertEqual(run("<p>95% confidence</p>"), ["confidence"])
        self.assertEqual(run("<p>a significant lead</p>"), ["significant"])
        self.assertEqual(run("<p>信頼度が高い</p>"), ["confidence"])

    def test_allowed_forms(self):
        self.assertEqual(run("<p>win 57.0% · pick 12.4% · lift +3</p>"), [])

    def test_download_promo_after_patch_label_never_reads_as_a_game_count(self):
        # On an augment with no stats the patch label can sit directly before the download link.
        for path in (Path(__file__).resolve().parents[1] / "messages").glob("*.json"):
            with self.subTest(locale=path.stem):
                promo = json.loads(path.read_text(encoding="utf-8"))["overlay"]["promo"]
                self.assertEqual(run(f"<span>26.24</span><a>{promo}</a>"), [])
        self.assertEqual(run("<p>1,234게임</p>"), ["count of games"])

    def test_quoted_game_text_scripts_and_styles_are_skipped(self):
        html = '<div data-game-text><p>deals 85.25% AP, a significant amount</p><br><b>x</b></div><p>ok</p><script>9.99%</script>'
        self.assertEqual(visible_text(html).strip(), "ok")
        self.assertEqual(run(html), [])

    def test_provider_counts_sections_allow_only_game_counts(self):
        html = (
            '<section data-provider-counts><p>Akali 5.1k games · over 512,175 games</p>'
            "<p>win 56.98%</p></section><p>based on 300 games</p>"
        )
        self.assertEqual(sorted(run(html)), ["count of games", "two-decimal percentage"])
        self.assertIn("5.1k games", visible_text(html))


if __name__ == "__main__":
    unittest.main()


class RawSlotTests(unittest.TestCase):
    """A raw game-text marker is a problem wherever a reader or crawler gets it."""

    def test_a_value_slot_in_game_text_is_caught(self):
        self.assertEqual(run("<div data-game-text><p>增加@ADAmp*100@%物攻。</p></div>"), ["raw game-text slot"])
        self.assertEqual(run("<p>Gain @Haste@ Ability Haste.</p>"), ["raw game-text slot"])

    def test_keyword_and_icon_slots_are_caught(self):
        self.assertEqual(run("<p>{{ Item_Keyword_OnHit }} damage</p>"), ["raw game-text slot"])
        self.assertEqual(run("<p>%i:scaleAD% Attack Damage</p>"), ["raw game-text slot"])

    def test_meta_descriptions_and_tooltips_are_read(self):
        self.assertEqual(run('<meta name="description" content="Gain @ADAmp*100@% AD">'), ["raw game-text slot"])
        self.assertEqual(run('<span title="@Cooldown@ seconds">x</span>'), ["raw game-text slot"])

    def test_data_payloads_and_ordinary_text_are_not(self):
        self.assertEqual(run('<script>{"d":"@ADAmp*100@"}</script><p>mail a@b.c, 15% AD, @handle</p>'), [])
        self.assertEqual(run('<a href="/x@y@z" class="@[300px]:w-full">ok</a>'), [])
