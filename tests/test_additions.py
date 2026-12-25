#!/usr/bin/env python3
"""Tests for \\add handling in scripts/usfm-to-website-json.py. Standard library only.

Run: python3 tests/test_additions.py
To try another converter (for example the old one): CONVERTER=path python3 tests/test_additions.py
"""
import importlib.util
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCRIPT = Path(os.environ.get("CONVERTER", ROOT / "scripts" / "usfm-to-website-json.py"))
spec = importlib.util.spec_from_file_location("conv", SCRIPT)
conv = importlib.util.module_from_spec(spec)
spec.loader.exec_module(conv)

C = conv.USFMToWebsiteConverter(Path("."), Path("."))
A = '<span class="amplification">'


def run(text):
    return C.convert_verse_text(text)[0]


class Additions(unittest.TestCase):
    def test_comma_directly_after_marker(self):
        # old converter: marker lost, text shown as Bible text
        self.assertEqual(run(r"hat\add, alles, was sie besitzt\add*, und"),
                         f"hat{A}, alles, was sie besitzt</span>, und")

    def test_space_then_comma(self):
        self.assertEqual(run(r"hat\add , alles\add*, und"), f"hat{A}, alles</span>, und")

    def test_two_spaces_keep_the_text_space(self):
        # old converter: "senses.What"
        self.assertEqual(run(r"senses.\add  What woke him.\add* Then"),
                         f"senses. {A}What woke him.</span> Then")

    def test_single_space_is_only_the_delimiter(self):
        self.assertEqual(run(r"A \add b\add* c"), f"A {A}b</span> c")

    def test_space_after_comma_when_source_forgot_it(self):
        self.assertEqual(run(r"grzesznicy,\add ludzie, z\add* którymi"),
                         f"grzesznicy, {A}ludzie, z</span> którymi")

    def test_addition_before_footnote_keeps_following_space(self):
        # old converter: "laufen,fiel"
        out = run(r"Er lief los\add, ein alter Mann, der läuft,\add*"
                  r"\f + \fr 15,20 \fk TEXT \fq x \ft Note\f* fiel ihm um den Hals")
        self.assertEqual(out, f"Er lief los{A}, ein alter Mann, der läuft,</span> fiel ihm um den Hals")

    def test_footnote_inside_addition(self):
        out = run(r"a \add b\f + \fr 1,1 \fk TEXT \fq x \ft N\f* c\add* d")
        self.assertEqual(out, f"a {A}b c</span> d")

    def test_addition_inside_poetry(self):
        out = run("\\q1 Der Ewige\\add, mein Hirte,\\add* ist\n\\q2 es \\add  gut\\add* so")
        self.assertEqual(out.count(A), 2)
        self.assertEqual(out.count("<span"), out.count("</span>"))
        text = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", out))
        self.assertIn("Ewige, mein Hirte, ist", text)
        self.assertIn("es gut so", text)

    def test_reading_text_unchanged(self):
        src = r"Der Ewige\add, mein Hirte,\add* ist \add gut\add* so"
        plain = re.sub(r"\s+", "", re.sub(r"<[^>]+>", "", run(src)))
        self.assertEqual(plain, "DerEwige,meinHirte,istgutso")

    def test_unplaceable_marker_fails(self):
        for bad in (r"a \add b without close", r"a b\add* stray close"):
            with self.assertRaises(conv.UnplacedAddition):
                run(bad)

    def _convert(self, src, outdir=None):
        d = tempfile.mkdtemp()
        ab = Path(d) / "AB-DE"
        ab.mkdir()
        (ab / "42LUK15_ab-de.usfm").write_text(src, encoding="utf-8")
        out = Path(outdir or d) / "out"
        r = subprocess.run([sys.executable, str(SCRIPT), "--book", "luke", "--chapter", "15",
                            "--language", "de", "--usfm-dir", d, "--output-dir", str(out)],
                           capture_output=True, text=True)
        return r, out

    def test_cli_fails_with_file_and_verse(self):
        r, out = self._convert("\\id LUK\n\\c 15\n\\s1 Titel\n\\p\n\\v 1 ok\n\\v 2 Er \\add nie zu\n")
        self.assertEqual(r.returncode, 3)
        self.assertIn("42LUK15_ab-de.usfm", r.stderr)
        self.assertIn("verse 2", r.stderr)
        self.assertFalse((out / "luke-15-de.json").exists())

    def test_every_add_becomes_a_span(self):
        src = ("\\id LUK\n\\c 15\n\\s1 Titel\n\\p\n\\v 1 a\\add, b,\\add* c\n"
               "\\v 2 d \\add  e\\add* f \\add g\\add*\n")
        r, out = self._convert(src)
        self.assertEqual(r.returncode, 0, r.stderr)
        data = json.loads((out / "luke-15-de.json").read_text(encoding="utf-8"))
        spans = sum(v["text"].count(A) for s in data["sections"] for v in s["verses"])
        self.assertEqual(spans, src.count("\\add*"))


if __name__ == "__main__":
    unittest.main()
