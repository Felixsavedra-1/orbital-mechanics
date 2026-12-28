import unittest
import xml.etree.ElementTree as ET

from generate_badges import FONT, build_badges, tests_badge


class TestSummaryParsing(unittest.TestCase):
    def test_all_passing(self):
        self.assertEqual(tests_badge("Ran 153 tests in 9.1s\n\nOK\n", True), ("153 passing", False))

    def test_skipped_are_not_counted_as_passing(self):
        self.assertEqual(tests_badge("Ran 10 tests in 1s\nOK (skipped=2)", True), ("8 passing", False))

    def test_failures_and_errors(self):
        log = "Ran 10 tests in 1s\nFAILED (failures=1, errors=2, skipped=1)"
        self.assertEqual(tests_badge(log, False), ("6/9", True))

    def test_unreadable_log(self):
        self.assertEqual(tests_badge("", False), ("unknown", True))


class TestBadges(unittest.TestCase):
    def build(self, result="success"):
        return build_badges(result, "Ran 3 tests in 1s\nOK", "3.12", "MIT")

    def test_valid_svg_with_accurate_titles(self):
        titles = {}
        for name, svg in self.build().items():
            root = ET.fromstring(svg)
            titles[name] = root[0].text
        self.assertEqual(titles, {"ci": "CI: passing", "tests": "TESTS: 3 passing",
                                  "python": "PYTHON: 3.12", "license": "LICENSE: MIT"})

    def test_failed_ci(self):
        self.assertIn("CI: failing", self.build("failure")["ci"])

    def test_output_is_repeatable(self):
        self.assertEqual(self.build(), self.build())

    def test_glyphs_are_rectangular(self):
        for char, glyph in FONT.items():
            rows = glyph.split()
            self.assertEqual(len(rows), 7, char)
            self.assertEqual(len({len(r) for r in rows}), 1, char)


if __name__ == "__main__":
    unittest.main()
