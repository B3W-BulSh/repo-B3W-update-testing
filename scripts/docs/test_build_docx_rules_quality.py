"""Tests for the Business Rules (01), Nonfunctional Requirements (04) and
Architecture and Deployment (05) documents.

Run from the repo root:
    python -m unittest scripts/docs/test_build_docx_rules_quality.py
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
from lxml import etree  # noqa: E402

from gobox_docx import architecture, business_rules, nfr  # noqa: E402
from gobox_docx import markdown as md  # noqa: E402
from gobox_docx import sources as src  # noqa: E402

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
EMOJI_RANGES = ((0x1F000, 0x1FAFF), (0x2300, 0x23FF), (0x25A0, 0x25FF), (0x2600, 0x27BF),
                (0x2B00, 0x2BFF), (0xFE00, 0xFE0F), (0x200D, 0x200D), (0x20E3, 0x20E3))

BR_H2 = ["1. Master Business Rules Matrix",
         "2. Traceability: Business Rules to Requirements and Use Cases",
         "3. Business Error and Exception Matrix",
         "4. Cross-Role Feature Entitlement Matrix",
         "Appendix A. Configurable Parameters",
         "Appendix B. State Transitions",
         "Appendix C. Open Questions"]
NFR_H1 = ["1. Introduction",
          "2. Nonfunctional Requirements Overview and Prioritization",
          "3. Design and Implementation Constraints",
          "4. External Interface Requirements",
          "5. Quality Attributes Specification",
          "6. Verification of Nonfunctional Requirements",
          "Appendix A. Open Issues"]
ARCH_H2 = ["1. System Context", "2. Components", "3. Key Data Flows",
           "4. Deployment and Environments", "5. Security Architecture"]

MODULES = {"br": business_rules, "nfr": nfr, "arch": architecture}


class Built:
    """One document built twice (determinism) and opened."""

    def __init__(self, module, base: Path):
        self.module = module
        self.a = base / "a" / module.FILE_NAME
        self.b = base / "b" / module.FILE_NAME
        self.gaps = module.build(self.a)
        module.build(self.b)
        self.doc = docx.Document(str(self.a))
        with zipfile.ZipFile(self.a) as z:
            self.parts = {n: z.read(n) for n in z.namelist()}
        self.body = etree.fromstring(self.parts["word/document.xml"])
        self.text = " ".join(self.body.itertext())

    def headings(self, level: int) -> list[str]:
        return [p.text for p in self.doc.paragraphs if p.style.name == f"Heading {level}"]

    def table_by_header(self, first: str, second: str | None = None):
        for t in self.doc.tables:
            hdr = [c.text for c in t.rows[0].cells]
            if hdr[0] == first and (second is None or hdr[1] == second):
                return t
        raise AssertionError(f"table not found: {first}")


class RulesQualityTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        base = Path(cls.tmp.name)
        cls.docs = {k: Built(m, base) for k, m in MODULES.items()}

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    # (1) structure
    def test_br_headings(self):
        d = self.docs["br"]
        self.assertEqual(d.headings(1), ["Business Rules Specification"])
        self.assertEqual(d.headings(2), BR_H2)
        h3 = d.headings(3)
        self.assertEqual([h for h in h3 if h.startswith("A.")],
                         ["A.1. Policy types and allowed values", "A.2. Rules marked \"policy\"",
                          "A.3. Planned rule changes (BR-01 to BR-07)"])
        self.assertEqual([h[:4] for h in h3 if h.startswith("B.")], ["B.1.", "B.2.", "B.3.", "B.4."])

    def test_nfr_headings(self):
        d = self.docs["nfr"]
        self.assertEqual(d.headings(1), NFR_H1)
        h2 = d.headings(2)
        for want in ("1.1. Purpose", "1.2. Document Conventions", "1.3. Project Scope and System Overview",
                     "1.4. References", "3.1. Design and Implementation Constraints", "3.4. Deployment",
                     "4.1. User Interfaces", "4.2. Software Interfaces", "4.3. Communication Interfaces",
                     "6.1. Continuous Integration", "6.2. Checks Before a Push"):
            self.assertIn(want, h2)
        # one subsection per SRS 9.x, in order
        titles = [srs_title for srs_title in (s["title"] for s in nfr.quality_sections())]
        self.assertEqual([h for h in h2 if re.match(r"^5\.\d+\.", h)],
                         [f"5.{i}. {t}" for i, t in enumerate(titles, start=1)])
        self.assertEqual(len(titles), 9)

    def test_arch_headings(self):
        d = self.docs["arch"]
        self.assertEqual(d.headings(1), ["Architecture and Deployment"])
        self.assertEqual(d.headings(2), ARCH_H2)
        h3 = d.headings(3)
        for want in ("2.1. Backend Layering", "2.2. Middleware Pipeline (in Program.cs order)",
                     "2.3. Frontend Structure and Conventions", "2.4. Developer Tooling",
                     "4.1. Environments", "4.2. Local Ports", "4.3. Database Setup and Sync"):
            self.assertIn(want, h3)

    def test_cover_and_front_matter(self):
        for key, d in self.docs.items():
            texts = [p.text for p in d.doc.paragraphs[:40]]
            self.assertIn("GoBox Self-Storage System", texts)
            self.assertIn(d.module.DOC_TITLE, texts)
            self.assertIn("– Ho Chi Minh City, Fall 2026 –", texts)
            self.assertEqual([c.text for c in d.doc.tables[0].rows[0].cells],
                             ["Name", "Date", "Reason For Changes", "Version"])
            team = {r.cells[0].text: r.cells[1].text for r in d.doc.tables[1].rows[1:]}
            self.assertEqual(team["Tester"], "ThachTheStone")
            self.assertIn('TOC \\o "1-4" \\h \\z \\u', d.parts["word/document.xml"].decode("utf-8"), key)

    # (2) no emoji
    def test_no_emoji_or_status_symbols(self):
        for key, d in self.docs.items():
            for name, data in d.parts.items():
                if not name.endswith(".xml"):
                    continue
                for ch in data.decode("utf-8"):
                    cp = ord(ch)
                    self.assertFalse(any(lo <= cp <= hi for lo, hi in EMOJI_RANGES),
                                     f"{key}: pictograph U+{cp:04X} in {name}")
                    self.assertNotIn(ch, "✅◐○")

    # (3) tables
    def test_tables_have_header_and_cantsplit(self):
        for key, d in self.docs.items():
            tables = d.body.findall(f".//{W}tbl")
            self.assertGreater(len(tables), 8, key)
            for t in tables:
                rows = t.findall(f"{W}tr")
                self.assertIsNotNone(rows[0].find(f"{W}trPr/{W}tblHeader"), key)
                for r in rows:
                    self.assertIsNotNone(r.find(f"{W}trPr/{W}cantSplit"), key)
                self.assertIsNotNone(t.find(f"{W}tblPr/{W}tblBorders"), key)

    def test_master_rules_table_shading(self):
        t = self.docs["br"].table_by_header("ID", "Rule")
        fills = {s.get("{%s}fill" % W[1:-1]) for s in t._tbl.iter(f"{W}shd")}
        self.assertEqual(fills, {"E7E6E6"})
        other = self.docs["br"].table_by_header("Business rule")
        self.assertEqual({s.get("{%s}fill" % W[1:-1]) for s in other._tbl.iter(f"{W}shd")}, {"FFE8E1"})

    # (4) determinism
    def test_builds_are_deterministic(self):
        for key, d in self.docs.items():
            self.assertEqual(d.a.read_bytes(), d.b.read_bytes(), key)
            with zipfile.ZipFile(d.a) as z:
                self.assertEqual({i.date_time for i in z.infolist()}, {(1980, 1, 1, 0, 0, 0)})
            self.assertEqual(d.doc.core_properties.created.strftime("%Y-%m-%d"), "2026-12-18")

    # (5) completeness against the sources
    def test_every_br_id_of_srs_section_5_is_in_01(self):
        ids = [md.plain_text(r[0]) for r in business_rules.rules_table().rows]
        self.assertGreaterEqual(len(ids), 30)
        raw = [m.group(1) for m in re.finditer(r"^\|\s*(BR-[A-Z]+-\d+)\s*\|", src.read(src.SRS_MD), re.M)]
        self.assertEqual(sorted(ids), sorted(raw))
        text = self.docs["br"].text
        for i in ids:
            self.assertIn(i, text)
        trace = self.docs["br"].table_by_header("Business rule")
        self.assertEqual([r.cells[0].text for r in trace.rows[1:]], ids)

    def test_every_nfr_id_in_srs_is_in_04(self):
        raw = set(re.findall(r"^\|\s*(NFR-\d+)\s*\|", src.read(src.SRS_MD), re.M))
        self.assertEqual(len(raw), 29)
        text = self.docs["nfr"].text
        for i in sorted(raw):
            self.assertIn(i, text)
        sections = {i for sec in nfr.quality_sections() for i in (md.plain_text(r[0]) for r in sec["table"].rows)}
        self.assertEqual(sections, raw)

    def test_nfr_overview_counts(self):
        t = self.docs["nfr"].table_by_header("Quality attribute (SRS section)")
        body = t.rows[1:-1]
        self.assertEqual(len(body), 9)
        for r in body:
            cells = [c.text for c in r.cells]
            self.assertEqual(int(cells[2]), len(cells[1].split(", ")))
            self.assertEqual(sum(int(x) for x in cells[3:]), int(cells[2]))
        total = [c.text for c in t.rows[-1].cells]
        self.assertEqual(total[0], "Total")
        self.assertEqual(int(total[2]), 29)
        self.assertEqual(sum(int(x) for x in total[3:]), 29)

    def test_policy_limit_fragments_come_from_fr_4_06(self):
        fr406 = md.plain_text(business_rules.raw_srs_cell("FR-4-06", 1))
        for frag in business_rules.POLICY_LIMITS.values():
            self.assertIn(frag, fr406)
        t = self.docs["br"].table_by_header("Policy type")
        self.assertEqual([r.cells[0].text for r in t.rows[1:]],
                         ["rental_terms", "deposit", "cancellation", "renewal", "overdue", "insurance", "move_out"])

    def test_roadmap_translations_cover_the_source(self):
        ids = [r["id"] for r in business_rules.roadmap()]
        self.assertEqual(ids, [f"BR-0{i}" for i in range(1, 8)])
        self.assertEqual(set(business_rules.ROADMAP_EN), set(ids))
        for r in business_rules.roadmap():
            self.assertIn(r["difficulty"], business_rules.DIFFICULTY_EN)
            self.assertTrue(r["accept"])

    def test_state_transitions_match_mermaid(self):
        arrows = 0
        for blk in src.srs_section("6"):
            if isinstance(blk, md.Code):
                arrows += len(re.findall(r"-->", blk.text))
        d = self.docs["br"]
        total = 0
        for t in d.doc.tables:
            if [c.text for c in t.rows[0].cells] == ["From", "To", "Trigger"]:
                total += len(t.rows) - 1
        self.assertEqual(total, arrows)

    def test_open_questions_split_with_nfr(self):
        n_items = len(next(x for x in src.srs_section("12") if isinstance(x, md.ListBlock)).items)
        t = self.docs["br"].table_by_header("#", "Open issue")
        self.assertEqual(len(t.rows) - 1, n_items - 1)
        self.assertNotIn(str(nfr.NFR_OPEN_ISSUE), [r.cells[0].text for r in t.rows[1:]])
        t4 = self.docs["nfr"].table_by_header("#", "Open issue")
        self.assertEqual([r.cells[0].text for r in t4.rows[1:]], [str(nfr.NFR_OPEN_ISSUE)])

    # (6) architecture diagrams
    def test_every_mermaid_sequence_diagram_is_a_subsection(self):
        raw = src.read(architecture.ARCH_MD).split("\n")
        titles, last = [], None
        for i, line in enumerate(raw):
            if line.startswith("### "):
                last = line[4:].strip()
            if line.startswith("```mermaid") and i + 1 < len(raw) and raw[i + 1].strip() == "sequenceDiagram":
                titles.append(re.sub(r"\s*\(Local \(dev\)\)\s*$", "", last))
        self.assertEqual(len(titles), 6)
        d = self.docs["arch"]
        flows = [h for h in d.headings(3) if re.match(r"^3\.\d+\. ", h)]
        self.assertEqual(flows, [f"3.{k}. {architecture.TITLES_EN[t]}" for k, t in enumerate(titles, start=1)])
        self.assertEqual(set(architecture.TITLES_EN), set(titles))
        self.assertEqual(set(architecture.DESC_EN), set(titles))
        self.assertNotIn("sequenceDiagram", d.text)
        self.assertNotIn("->>", d.text)
        self.assertNotIn("participant", d.text)

    def test_every_sequence_step_is_a_numbered_line(self):
        d = self.docs["arch"]
        raw_steps = [s for s in re.findall(r"^\s*\w+\s*-{1,2}>>\s*\w+\s*:", src.read(architecture.ARCH_MD), re.M)]
        lines = [p.text for p in d.doc.paragraphs if " → " in p.text and ": " in p.text
                 and p.style.name == "GB List"]
        self.assertEqual(len(lines), len(raw_steps))
        self.assertEqual(sum(len(x["steps"]) for x in architecture.sequence_diagrams()), len(raw_steps))
        # no Vietnamese is left in the step lines or the translated used dictionaries
        for ln in lines:
            self.assertFalse(re.search(r"[Ạ-ỹ]", ln.replace("Đã ghi nhận thanh toán", "")), ln)
        self.assertIn("Web app (5 roles) → Web API: Send email and password (POST /api/v1/auth/login)", lines)
        # entities of the mermaid source are decoded
        self.assertTrue(any("DH<id>" in ln for ln in lines))
        self.assertTrue(any("(#131)" in ln for ln in lines))
        self.assertTrue(any("150%" in ln for ln in lines))
        self.assertFalse(any("#60;" in ln or "#35;" in ln or "#37;" in ln for ln in lines))

    def test_architecture_figures_and_gaps(self):
        d = self.docs["arch"]
        caps = [p.text for p in d.doc.paragraphs if re.match(r"^Figure \d+\. ", p.text)]
        nums = [int(re.match(r"^Figure (\d+)\.", c).group(1)) for c in caps]
        self.assertEqual(nums, list(range(1, len(nums) + 1)))
        self.assertEqual(len(nums), 2 + len(architecture.sequence_diagrams()))
        self.assertEqual(len(d.gaps), 1)
        self.assertIn("Not covered in the current documentation; see docs/README.md", d.text)

    def test_architecture_facts_match_the_code(self):
        d = self.docs["arch"]
        sol = src.read(src.BACKEND / "SelfStorageSystem.sln")
        names = re.findall(r'Project\("[^"]+"\) = "([^"]+)"', sol)
        t = d.table_by_header("Project", "Target framework")
        self.assertEqual([r.cells[0].text for r in t.rows[1:]], names)
        self.assertTrue(all(r.cells[1].text == "net8.0" for r in t.rows[1:]))
        # pipeline: every app.Use*/Map* of Program.cs between Build() and the seed branch is listed once
        program = src.read(architecture.PROGRAM_CS)
        body = program.split("var app = builder.Build();", 1)[1].split("if (seedRequested)", 1)[0]
        calls = re.findall(r"^\s*app\.((?:Use|Map)\w+)", body, re.M)
        listed = re.findall(r"app\.((?:Use|Map)\w+)", " ".join(
            p.text for p in d.doc.paragraphs if p.style.name == "GB List" and "Program.cs:" in p.text))
        self.assertEqual(listed, calls)
        self.assertIn("51283", d.text)
        self.assertIn("5173", d.text)
        for hs in src.hosted_services():
            self.assertIn(hs["name"], d.text)
        for hook in src.webhook_endpoints():
            self.assertIn(hook["route"], d.text)
        self.assertIn(src.signalr_hubs()[0]["route"], d.text)

    def test_deployment_statement_is_explicit(self):
        d = self.docs["arch"]
        self.assertIn("There is no cloud deployment.", d.text)
        n = self.docs["nfr"]
        self.assertIn("Deployment: local SQL Server only; no cloud deployment (team decision 18/12/2026).", n.text)

    def test_status_provenance_line_follows_the_srs(self):
        text = src.read(src.SRS_MD)
        m = re.search(r"checked on `dev` \(`([0-9a-f]+)`,\s*(\d\d/\d\d/\d{4})\)", text)
        self.assertIsNotNone(m)
        want = (f"Statuses are copied from docs/SRS.md section 9, which records them as checked on dev "
                f"{m.group(1)} ({m.group(2)}). This document does not re-verify them.")
        from gobox_docx import statusnote
        self.assertEqual(statusnote.status_note_text(), want)
        d = self.docs["nfr"]
        # one line under the overview table, nine quality attribute tables and the status table
        self.assertEqual(d.text.count(want), 1 + len(nfr.quality_sections()) + 1)
        self.assertNotIn("206fe44, 14/12/2026, as written", d.text)

    # (7) error matrix
    def test_error_matrix_has_one_row_per_static_definition(self):
        count = 0
        for p in sorted(business_rules.ERRORS_DIR.glob("*.cs")):
            text = src.read(p)
            for m in re.finditer(r"public\s+static\s+(?:readonly\s+)?Error\s+(\w+)\s*(?:\([^)]*\))?\s*(?:=>|=)"
                                 r"(?!\s*\w+\s*;)", text):
                count += 1
        self.assertEqual(count, len(business_rules.error_definitions()))
        t = self.docs["br"].table_by_header("HTTP status", "Error code")
        header = [c.text for c in t.rows[0].cells]
        self.assertEqual(header[2].split(" ")[0], "Cause")
        self.assertEqual(len(t.rows) - 1, count)
        codes = [r.cells[1].text for r in t.rows[1:]]
        for d in business_rules.error_definitions():
            self.assertIn(d["code"], codes)

    def test_unreferenced_code_returned_inline_is_noted(self):
        uses = business_rules.inline_code_uses("Auth.UserTokenInvalid")
        self.assertIn("DevPaymentsController.cs", " ".join(uses))
        self.assertIn("AuthErrors.UserTokenInvalid", business_rules.unreferenced_errors())
        self.assertEqual(business_rules.inline_code_uses("Operations.RatePeriodOverlaps"), [])

    def test_unreferenced_errors_are_marked_and_summarised(self):
        # independent count: <Class>.<Member> in backend/**/*.cs outside Errors folders and test projects
        files = [p for p in sorted(src.BACKEND.rglob("*.cs"))
                 if not {"Errors", "SelfStorageSystem.Tests", "obj", "bin"} & set(p.parts)]
        blob = "\n".join(src.read(p) for p in files)
        unref, total = set(), 0
        for p in sorted(business_rules.ERRORS_DIR.glob("*.cs")):
            text = src.read(p)
            alias_of: dict[str, list[str]] = {}
            names = []
            for m in re.finditer(r"public\s+static\s+(?:readonly\s+)?Error\s+(\w+)\s*(?:\([^)]*\))?\s*(?:=>|=)\s*"
                                 r"((\w+)\s*;)?", text):
                if m.group(3):
                    alias_of.setdefault(m.group(3), []).append(m.group(1))
                else:
                    names.append(m.group(1))
            for name in names:
                total += 1
                idents = [name] + alias_of.get(name, [])
                if not any(re.search(rf"\b{p.stem}\.{i}\b", blob) for i in idents):
                    unref.add(f"{p.stem}.{name}")
        self.assertEqual(unref, set(business_rules.unreferenced_errors()))
        for want in ("OperationsErrors.RatePeriodOverlaps", "OperationsErrors.FeePeriodOverlaps",
                     "OperationsErrors.PromotionCodeAlreadyExists", "OperationsErrors.FacilityCodeAlreadyExists"):
            self.assertIn(want, unref)
        for used in ("OperationsErrors.RateOverlap", "OperationsErrors.FeeOverlap",
                     "OperationsErrors.DuplicatePromotionCode", "OperationsErrors.DuplicateFacilityCode"):
            self.assertNotIn(used, unref)
        d = self.docs["br"]
        t = d.table_by_header("HTTP status", "Error code")
        marked = [r for r in t.rows[1:] if "Defined; no reference in backend code" in r.cells[2].text]
        self.assertEqual(len(marked), len(unref))
        self.assertEqual({r.cells[2].text.split(",")[0] for r in marked}, unref)
        self.assertIn(f"{total} definitions, {len(unref)} not referenced:", d.text)
        for u in unref:
            self.assertIn(u, d.text)

    def test_error_status_comes_from_the_middleware(self):
        mapping, forced, _ = business_rules.status_mapping()
        self.assertEqual(mapping, {"Unauthorized": 401, "Forbidden": 403, "NotFound": 404, "Validation": 422,
                                   "Conflict": 409, "TooManyRequests": 429, "Failure": 500})
        self.assertEqual(forced, {"Reservation.NoPublishedRate"})
        t = self.docs["br"].table_by_header("HTTP status", "Error code")
        by_code = {r.cells[1].text: r.cells[0].text for r in t.rows[1:]}
        self.assertEqual(by_code["Reservation.NoPublishedRate"], "404")
        self.assertEqual(by_code["Auth.OtpCooldown"], "429")
        self.assertEqual(by_code["Auth.AccountLocked"], "403")
        self.assertEqual(by_code["Staff.FacilityMismatch"], "422")
        self.assertEqual(by_code["Staff.UnitNotAvailable"], "409")

    def test_vietnamese_messages_are_translated_and_kept(self):
        defs = business_rules.error_definitions()
        viet = [d for d in defs if business_rules.is_vietnamese(d["message"])]
        self.assertGreater(len(viet), 40)
        self.assertTrue(set(business_rules.VI_EN) <= {d["message"] for d in defs},
                        "VI_EN holds a message that no longer exists in the code")
        t = self.docs["br"].table_by_header("HTTP status", "Error code")
        cells = {r.cells[1].text: r.cells[3].text for r in t.rows[1:]}
        for d in viet:
            cell = cells[d["code"]]
            self.assertIn("(original: " + d["message"] + ")", cell)
            self.assertFalse(business_rules.is_vietnamese(cell.split("(original:")[0]), d["code"])
        # English messages are shown unchanged
        self.assertEqual(cells["Auth.InvalidCredentials"], "Incorrect email or password.")

    def test_aliases_are_not_separate_rows(self):
        defs = {(d["group"], d["name"]): d for d in business_rules.error_definitions()}
        self.assertEqual(defs[("StaffErrors", "StaffNotAssignedToFacility")]["aliases"],
                         ["StaffErrors.NotAssignedToFacility"])
        self.assertEqual(defs[("AuthErrors", "OtpInvalid")]["aliases"], ["AuthErrors.OtpInvalidOrExpired"])
        self.assertNotIn(("StaffErrors", "NotAssignedToFacility"), defs)

    # (8) helpers
    def test_expand_br_ids(self):
        f = business_rules.expand_br_ids
        self.assertEqual(f("BR-FIN-01/04/05"), ["BR-FIN-01", "BR-FIN-04", "BR-FIN-05"])
        self.assertEqual(f("BR-REN-02–04"), ["BR-REN-02", "BR-REN-03", "BR-REN-04"])
        self.assertEqual(f("BR-INS-01 to BR-INS-06"), [f"BR-INS-0{i}" for i in range(1, 7)])
        self.assertEqual(f("BR-INS-01/02."), ["BR-INS-01", "BR-INS-02"])
        self.assertEqual(f("see BR-ACC and BR-TRF"), [])
        self.assertEqual(f("(BR-RSV-05)"), ["BR-RSV-05"])

    def test_traceability_not_referenced_rows(self):
        tr = business_rules.traceability()
        t = self.docs["br"].table_by_header("Business rule")
        for r in t.rows[1:]:
            cells = [c.text for c in r.cells]
            refs = tr[cells[0]]
            if any(refs.values()):
                self.assertNotEqual(cells[1], "Not referenced", cells[0])
                for fr in refs["FR"]:
                    self.assertIn(fr, cells[1])
            else:
                self.assertEqual(cells[1], "Not referenced", cells[0])
        self.assertIn("FR-1-07", tr["BR-RSV-01"]["FR"])

    # (9) registration in build_docx.py
    def test_documents_registered_in_build_script_in_number_order(self):
        text = (HERE / "build_docx.py").read_text(encoding="utf-8")
        block = text.split("DOCUMENTS = {", 1)[1].split("}", 1)[0]
        keys = re.findall(r'^\s*"(\w+)":', block, re.M)
        for k in ("br", "nfr", "arch"):
            self.assertIn(k, keys)
        self.assertEqual([k for k in keys if k in ("br", "nfr", "arch")], ["br", "nfr", "arch"])
        for k, m in MODULES.items():
            self.assertIn(f'"{k}": ({m.__name__.split(".")[-1]}.FILE_NAME', block)
        self.assertEqual(business_rules.FILE_NAME, "01. Business Rules.docx")
        self.assertEqual(nfr.FILE_NAME, "04. Nonfunctional Requirements Specification.docx")
        self.assertEqual(architecture.FILE_NAME, "05. Architecture and Deployment.docx")

    def test_source_citations_under_tables(self):
        for key, d in self.docs.items():
            cites = [p.text for p in d.doc.paragraphs if p.text.startswith("Source: ")]
            self.assertGreater(len(cites), 8, key)
            italic = [p for p in d.doc.paragraphs if p.text.startswith("Source: ")]
            self.assertTrue(all(p.runs and p.runs[0].italic for p in italic), key)


if __name__ == "__main__":
    unittest.main()
