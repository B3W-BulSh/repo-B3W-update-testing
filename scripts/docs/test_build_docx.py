"""Tests for the .docx generator.

Run from the repo root:  python -m unittest scripts/docs/test_build_docx.py
"""
from __future__ import annotations

import re
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import docx  # noqa: E402
from docx.oxml.ns import qn  # noqa: E402
from lxml import etree  # noqa: E402

from gobox_docx import markdown as md  # noqa: E402
from gobox_docx import sources as src  # noqa: E402
from gobox_docx import srs  # noqa: E402

EMOJI_RANGES = ((0x1F000, 0x1FAFF), (0x2300, 0x23FF), (0x25A0, 0x25FF), (0x2600, 0x27BF),
                (0x2B00, 0x2BFF), (0xFE00, 0xFE0F), (0x200D, 0x200D), (0x20E3, 0x20E3))
W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"

FA25_PREFIX = [
    (1, "I. Overview"), (2, "1. Introduction"), (2, "2. Business Main Flows"),
    (2, "3. Business Rules"), (2, "4. Use Cases"), (2, "5. System Functions"),
    (1, "II. System High Level Design"), (2, "1. Conceptual Entity Relationship Diagram"),
    (2, "2. Logical Entity Relationship Diagram"), (2, "3. Database Design"),
    (1, "III. Functional Requirements"),
]


class SrsDocxTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        base = Path(cls.tmp.name)
        cls.a = base / "a" / srs.FILE_NAME
        cls.b = base / "b" / srs.FILE_NAME
        cls.gaps = srs.build(cls.a)
        srs.build(cls.b)
        cls.doc = docx.Document(str(cls.a))
        with zipfile.ZipFile(cls.a) as z:
            cls.parts = {n: z.read(n) for n in z.namelist()}
        cls.body = etree.fromstring(cls.parts["word/document.xml"])

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    # (1) FA25 order
    def test_heading_order_matches_fa25(self):
        heads = [(int(p.style.name[-1]), p.text) for p in self.doc.paragraphs
                 if p.style.name in ("Heading 1", "Heading 2")]
        self.assertEqual(heads[:len(FA25_PREFIX)], FA25_PREFIX)
        h1 = [t for lvl, t in heads if lvl == 1]
        self.assertEqual(h1, ["I. Overview", "II. System High Level Design",
                              "III. Functional Requirements", "IV. Appendices"])

    def test_part_i_subsections(self):
        h4 = [p.text for p in self.doc.paragraphs if p.style.name == "Heading 4"]
        for expected in ("1.1. High-Level Product Overview", "1.2. Operating Environment",
                         "1.3. User Classes & Characteristics",
                         "1.4. Assumptions, Dependencies & Constraints",
                         "1.5. Definitions and Abbreviations", "1.6. System Context Diagram",
                         "4.1. Use Case Diagram", "4.2. Descriptions", "5.1. Screen Flow",
                         "5.2. Screen Details", "5.3. User Authorization", "5.4. Non-Screen Functions"):
            self.assertIn(expected, h4)
        self.assertTrue(any(t.startswith("2.1. Main-flow 01: ") for t in h4))
        self.assertTrue(any(t.startswith("3.1. State model: ") for t in h4))

    # (2) cover
    def test_cover(self):
        def find(text):
            for p in self.doc.paragraphs[:40]:
                if p.text == text:
                    return p
            self.fail(f"cover paragraph not found: {text!r}")
        for text, size, color, font, bold in (
                ("GoBox Self-Storage System", 28, "C00000", "Arial", True),
                ("Software Requirement Specification", 22, "C00000", "Arial", True),
                ("– Ho Chi Minh City, Fall 2026 –", 14, None, "Times New Roman", None)):
            p = find(text)
            self.assertEqual(p.alignment, 1, text)
            r = p.runs[0]
            self.assertEqual(r.font.size.pt, size)
            self.assertEqual(r.font.name, font)
            self.assertEqual(r.bold, bold)
            self.assertEqual(str(r.font.color.rgb) if color else None, color)
        # logo is the first paragraph with a picture
        self.assertIn(b"<pic:pic", self.parts["word/document.xml"])
        self.assertEqual(self.doc.sections[0].page_width.twips, 11906)
        self.assertEqual(self.doc.sections[0].top_margin.twips, 1132)

    def test_front_matter_tables(self):
        self.assertEqual([c.text for c in self.doc.tables[0].rows[0].cells],
                         ["Name", "Date", "Reason For Changes", "Version"])
        self.assertEqual([c.text for c in self.doc.tables[1].rows[0].cells], ["Role", "GitHub account"])
        team = {r.cells[0].text: r.cells[1].text for r in self.doc.tables[1].rows[1:]}
        self.assertEqual(team, {"Backend 1": "DungShunNguyen", "Backend 2": "HTnguyen91",
                                "Frontend 1": "zaris0406", "Frontend 2": "ngochan0120",
                                "Tester": "ThachTheStone"})
        self.assertEqual(len(self.doc.tables[0].rows) - 1, len(src.srs_revisions()))

    def test_toc_footer_and_settings(self):
        xml = self.parts["word/document.xml"].decode("utf-8")
        self.assertIn('TOC \\o "1-4" \\h \\z \\u', xml)
        self.assertIn("Table of Contents", xml)
        settings = self.parts["word/settings.xml"].decode("utf-8")
        self.assertIn('<w:updateFields w:val="true"/>', settings)
        footers = [v.decode("utf-8") for k, v in self.parts.items() if k.startswith("word/footer")]
        self.assertTrue(any(" PAGE " in f and " | Page" in f and 'w:jc w:val="right"' in f for f in footers))

    def test_heading_styles(self):
        want = {"Heading 1": (16, "C00000", 14, 6), "Heading 2": (13, "000000", 10, 4),
                "Heading 3": (12, "1F4D78", 8, 3), "Heading 4": (11, "000000", 6, 2)}
        for name, (size, color, before, after) in want.items():
            st = self.doc.styles[name]
            self.assertEqual(st.font.size.pt, size)
            self.assertEqual(str(st.font.color.rgb), color)
            self.assertTrue(st.font.bold)
            self.assertEqual(st.font.name, "Arial")
            self.assertEqual(st.paragraph_format.space_before.pt, before)
            self.assertEqual(st.paragraph_format.space_after.pt, after)
            self.assertTrue(st.paragraph_format.keep_with_next)
        normal = self.doc.styles["Normal"]
        self.assertEqual(normal.font.name, "Times New Roman")
        self.assertEqual(normal.font.size.pt, 11)
        self.assertEqual(normal.paragraph_format.line_spacing, 1.15)

    # (3) no emoji
    def test_no_emoji_or_status_symbols(self):
        texts = [self.parts[n].decode("utf-8") for n in self.parts if n.endswith(".xml")]
        for text in texts:
            for ch in text:
                cp = ord(ch)
                self.assertFalse(any(lo <= cp <= hi for lo, hi in EMOJI_RANGES),
                                 f"pictograph U+{cp:04X} in document")
                self.assertNotIn(ch, "✅◐○")
        full = "".join(self.body.itertext())
        for tag in ("[Exists]", "[Partial]", "[Proposed]"):
            self.assertIn(tag, full)

    # (4) tables
    def test_every_table_has_header_and_cantsplit_rows(self):
        tables = self.body.findall(f".//{W}tbl")
        self.assertGreater(len(tables), 40)
        for t in tables:
            rows = t.findall(f"{W}tr")
            self.assertIsNotNone(rows[0].find(f"{W}trPr/{W}tblHeader"))
            for r in rows:
                self.assertIsNotNone(r.find(f"{W}trPr/{W}cantSplit"))
            borders = t.find(f"{W}tblPr/{W}tblBorders")
            self.assertIsNotNone(borders)

    def test_table_borders_and_shading(self):
        t = self.doc.tables[0]._tbl
        b = t.find(f"{W}tblPr/{W}tblBorders")
        self.assertEqual(b.find(f"{W}top").get(qn("w:sz")), "12")
        self.assertEqual(b.find(f"{W}insideH").get(qn("w:sz")), "6")
        shd = t.find(f".//{W}tr/{W}tc/{W}tcPr/{W}shd")
        self.assertEqual(shd.get(qn("w:fill")), "FFE8E1")
        br = next(tb for tb in self.doc.tables if tb.rows[0].cells[0].text == "Business Rule ID")
        self.assertEqual(br._tbl.find(f".//{W}shd").get(qn("w:fill")), "E7E6E6")
        self.assertEqual([c.text for c in br.rows[0].cells], ["Business Rule ID", "Business Rule Describe"])

    def test_figure_placeholders(self):
        caps = [p.text for p in self.doc.paragraphs if re.match(r"^Figure \d+\. ", p.text)]
        nums = [int(re.match(r"^Figure (\d+)\.", c).group(1)) for c in caps]
        self.assertEqual(nums, list(range(1, len(nums) + 1)))
        self.assertGreaterEqual(len(nums), 15)
        self.assertNotIn("flowchart", "".join(self.body.itertext()))  # no mermaid source
        self.assertNotIn("stateDiagram", "".join(self.body.itertext()))

    # (5) determinism
    def test_build_is_deterministic(self):
        self.assertEqual(self.a.read_bytes(), self.b.read_bytes())
        with zipfile.ZipFile(self.a) as z:
            self.assertEqual({i.date_time for i in z.infolist()}, {(1980, 1, 1, 0, 0, 0)})
            self.assertEqual(z.namelist()[0], "[Content_Types].xml")
        cp = self.doc.core_properties
        self.assertEqual(cp.author, "GoBox team")
        self.assertEqual(cp.created.strftime("%Y-%m-%d"), "2026-12-18")
        self.assertEqual(cp.modified, cp.created)

    # (6) nothing dropped
    def test_every_srs_id_is_present(self):
        text = " ".join(self.body.itertext())
        ids = src.srs_ids()
        self.assertGreater(len(ids), 150)
        missing = [i for i in ids if i not in text]
        self.assertEqual(missing, [])
        # the same check straight from the markdown tables
        raw = src.read(src.SRS_MD)
        for m in re.finditer(r"^\|\s*((?:FR|NFR|BR|UC)-[A-Z0-9-]+)\s*\|", raw, re.M):
            self.assertIn(m.group(1), text)

    def test_every_route_and_table_is_listed(self):
        text = " ".join(self.body.itertext())
        for r in src.parse_routes():
            self.assertIn(r["path"], text)
        for _, table in src.sql_objects()["tables"]:
            self.assertIn(f"core.{table}", text)

    def test_gaps_are_the_scenarios_of_flows_4_to_7(self):
        self.assertEqual(len(self.gaps), 8)
        self.assertTrue(all("Not covered in the current SRS; see docs/SRS.md" in
                            " ".join(self.body.itertext()) for _ in self.gaps))


class MarkdownReaderTests(unittest.TestCase):
    def test_table_with_br_and_inline_code(self):
        doc = md.parse("| ID | Text | Code |\n|---|:-:|--:|\n"
                       "| A-1 | one<br>two `x | y` | **bold** and *it* |\n"
                       "| A-2 | [link](#a) [ext](https://e.com) | `code` |\n")
        self.assertEqual(doc.warnings, [])
        t = doc.blocks[0]
        self.assertIsInstance(t, md.Table)
        self.assertEqual(t.header, ["ID", "Text", "Code"])
        self.assertEqual(t.aligns, ["left", "center", "right"])
        self.assertEqual(len(t.rows), 2)
        runs = md.parse_inline(t.rows[0][1])
        self.assertEqual([(r.text, r.br, r.code) for r in runs],
                         [("one", False, False), ("", True, False), ("two ", False, False),
                          ("x | y", False, True)])
        r2 = md.parse_inline(t.rows[0][2])
        self.assertTrue(r2[0].bold and r2[0].text == "bold")
        self.assertTrue(r2[-1].italic and r2[-1].text == "it")
        self.assertEqual(md.plain_text(t.rows[1][1]), "link ext")

    def test_blocks_and_sections(self):
        text = ("# T\n\n## 1. Intro\npara line one\nline two\n\n- a\n- b\n  - c\n\n"
                "1. one\n2. two\n\n```mermaid\nx --> y\n```\n\n> quote\n\n### 1.1 Sub\ntext\n\n## 2. Next\n")
        doc = md.parse(text)
        kinds = [type(b).__name__ for b in doc.blocks]
        self.assertEqual(kinds, ["Heading", "Heading", "Paragraph", "ListBlock", "ListBlock",
                                 "Code", "Quote", "Heading", "Paragraph", "Heading"])
        self.assertEqual(doc.blocks[2].text, "para line one\nline two")
        self.assertEqual(doc.blocks[3].items[1].children[0].text, "c")
        self.assertTrue(doc.blocks[4].ordered)
        self.assertEqual(md.section(text, "1")[-1].text, "text")
        self.assertEqual([type(b).__name__ for b in md.section(text, "1.1")], ["Paragraph"])
        self.assertEqual(md.section(text, "Intro")[0].text, "para line one\nline two")

    def test_symbols(self):
        self.assertEqual(md.clean_symbols("✅ ok ◐ mid ○ no \U0001f7e1 ❌ ✔"),
                         "[Exists] ok [Partial] mid [Proposed] no [Partial] [Missing] Yes")
        self.assertEqual(md.clean_symbols("a\U0001f680b⭐c✨"), "abc")
        self.assertEqual(md.clean_symbols("✅ **Exists:** x"), "**Exists:** x")
        self.assertEqual(md.clean_symbols("a → b ≥ c × d"), "a → b ≥ c × d")

    def test_srs_parses_without_warnings(self):
        self.assertEqual(md.parse(src.read(src.SRS_MD)).warnings, [])
        # the other sources are only parsed (ROLES_AND_PERMISSIONS.md uses a GitHub alert)
        for path in (src.DB_SCHEMA_MD, src.ROLES_MD):
            self.assertTrue(md.parse(src.read(path)).blocks)


if __name__ == "__main__":
    unittest.main()
