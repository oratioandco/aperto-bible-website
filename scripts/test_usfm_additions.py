#!/usr/bin/env python3
"""Tests for how usfm-to-website-json.py handles \\add (additions). Standard library only.

Run: python3 scripts/test_usfm_additions.py
"""
import importlib.util
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("conv", HERE / "usfm-to-website-json.py")
conv = importlib.util.module_from_spec(spec)
spec.loader.exec_module(conv)

OPEN = '<span class="amplification">'
ADDITION_ERROR = getattr(conv, "AdditionError", ValueError)


def convert(text):
    with tempfile.TemporaryDirectory() as d:
        c = conv.USFMToWebsiteConverter(Path(d), Path(d), book="luke")
        return c.convert_verse_text(text)[0]


class Additions(unittest.TestCase):
    def test_add_comma_without_space(self):
        out = convert(r"Drachmen hat\add, alles, was sie besitzt\add*, und sie")
        self.assertEqual(out, f"Drachmen hat{OPEN}, alles, was sie besitzt</span>, und sie")

    def test_add_comma_after_space(self):
        out = convert(r"Sünder galten\add , von der Gesellschaft ausgestoßen\add*, sie kamen")
        self.assertEqual(out, f"Sünder galten{OPEN}, von der Gesellschaft ausgestoßen</span>, sie kamen")

    def test_two_spaces_keep_words_apart(self):
        out = convert(r"He came to his senses.\add  What woke him was hunger.\add* 'My father")
        self.assertEqual(out, f"He came to his senses. {OPEN}What woke him was hunger.</span> 'My father")

    def test_single_space_is_only_the_delimiter(self):
        out = convert(r"Er sprach. \add Weiter kam er nicht.\add* Der Vater")
        self.assertEqual(out, f"Er sprach. {OPEN}Weiter kam er nicht.</span> Der Vater")

    def test_footnote_right_after_addition_keeps_the_space_after_it(self):
        out = convert(r"Er lief los\add, ein alter Mann,\add*\f + \fr 15,20 \fk KULTUR \fq Er lief los \ft Text.\f* fiel ihm um den Hals")
        self.assertEqual(out, f"Er lief los{OPEN}, ein alter Mann,</span> fiel ihm um den Hals")

    def test_footnote_before_addition(self):
        out = convert(r"Satz.\f + \fr 1,1 \fk TEXT \fq Satz \ft Text.\f* \add Noch ein Satz.\add* Weiter")
        self.assertEqual(out, f"Satz. {OPEN}Noch ein Satz.</span> Weiter")

    def test_addition_inside_poetry(self):
        out = convert("\\q1 Der Ewige ist mein Hirte, \\add König, der vorangeht\\add*\n\\q2 mir fehlt nichts.")
        self.assertIn(f'<span class="poetry-line-1">Der Ewige ist mein Hirte, {OPEN}König, der vorangeht</span></span>', out)
        self.assertIn('<span class="poetry-line-2">mir fehlt nichts.</span>', out)

    def test_every_addition_becomes_a_span(self):
        out = convert(r"a\add, b\add* c \add d\add* e\add  f\add*")
        self.assertEqual(out.count(OPEN), 3)
        self.assertNotIn("\\", out)

    def test_stray_closing_marker_fails(self):
        with self.assertRaises(ADDITION_ERROR):
            convert(r"Text ohne Anfang\add* weiter")

    def test_unclosed_addition_fails(self):
        with self.assertRaises(ADDITION_ERROR):
            convert(r"Text \add ohne Ende")

    def test_line_marker_inside_addition_fails(self):
        with self.assertRaises(ADDITION_ERROR):
            convert("a \\add eins\n\\q2 zwei\\add* b")

class SpacesAndMarkers(unittest.TestCase):
    def test_space_after_closing_name_marker_stays(self):
        self.assertEqual(convert(r"\nd Wiekuisty\nd* jest moim pasterzem"), "Wiekuisty jest moim pasterzem")

    def test_space_after_closing_name_marker_before_a_word_stays(self):
        self.assertEqual(convert(r"do domu \nd Wiekuistego\nd* i tam"), "do domu Wiekuistego i tam")

    def test_name_marker_next_to_punctuation(self):
        self.assertEqual(convert(r"Hirte \nd Ewige\nd*, der"), "Hirte Ewige, der")

    def test_add_after_comma_with_one_space_keeps_the_words_apart(self):
        out = convert(r"grzesznicy,\add ludzie\add*, z którymi")
        self.assertEqual(out, f"grzesznicy, {OPEN}ludzie</span>, z którymi")

    def test_add_after_comma_before_a_letter_in_the_middle(self):
        out = convert(r"najlepszą szatę,\add ojcowską\add* i ubierzcie")
        self.assertEqual(out, f"najlepszą szatę, {OPEN}ojcowską</span> i ubierzcie")

    def test_add_after_a_word_without_space_is_not_split(self):
        out = convert(r"Drachmen\add s\add* hat")
        self.assertEqual(out, f"Drachmen{OPEN}s</span> hat")

    def test_add_after_sentence_end(self):
        out = convert(r"Er kam.\add Dann ging er.\add* Weiter")
        self.assertEqual(out, f"Er kam. {OPEN}Dann ging er.</span> Weiter")


class NoteMarkup(unittest.TestCase):
    def note(self, ft):
        with tempfile.TemporaryDirectory() as d:
            c = conv.USFMToWebsiteConverter(Path(d), Path(d), book="luke")
            return c.parse_footnote(f"+ \\fr 1,1 \\fk TEXT \\fq Wort \\ft {ft}")["content"]

    def test_it_becomes_stars(self):
        self.assertEqual(self.note(r"Das Verb ist \it yarbîṣēnî\it*, eine Form."), "Das Verb ist *yarbîṣēnî*, eine Form.")

    def test_em_becomes_stars(self):
        self.assertEqual(self.note(r"Der Titel \em Fugitive\em* (1856)."), "Der Titel *Fugitive* (1856).")

    def test_nd_becomes_the_plain_name(self):
        self.assertEqual(self.note(r"Das Haus \nd PANU\nd* ist"), "Das Haus PANU ist")

    def test_markdown_stars_and_lone_star_stay(self):
        self.assertEqual(self.note("Hebrew *YHWH* and the form *abhar"), "Hebrew *YHWH* and the form *abhar")

    def test_html_is_not_touched_here(self):
        self.assertEqual(self.note(r"<b>x</b> \it y\it*"), "<b>x</b> *y*")


class Chapter(unittest.TestCase):
    USFM = "\\c 1\n\\s1 Titel\n\\p\n\\v 1 Eins\\add, zwei\\add*.\n\\v 2 Drei.\n"

    def run_chapter(self, usfm):
        with tempfile.TemporaryDirectory() as d:
            c = conv.USFMToWebsiteConverter(Path(d), Path(d), book="luke")
            return c.convert_usfm_to_website_json(usfm, 1, "de")

    def test_chapter_converts(self):
        out = self.run_chapter(self.USFM)
        self.assertEqual(out["sections"][0]["verses"][0]["text"].count(OPEN), 1)

    def test_addition_outside_any_verse_fails_with_chapter(self):
        with self.assertRaises(ADDITION_ERROR) as cm:
            self.run_chapter("\\c 1\n\\s1 Titel\n\\p \\add Vorspann\\add*\n" + self.USFM)
        self.assertIn("luke 1", str(cm.exception))

    def test_error_names_the_verse(self):
        with self.assertRaises(ADDITION_ERROR) as cm:
            self.run_chapter("\\c 1\n\\s1 Titel\n\\p\n\\v 1 Eins\\add* zwei\n")
        self.assertIn("verse 1", str(cm.exception))


if __name__ == "__main__":
    unittest.main()
