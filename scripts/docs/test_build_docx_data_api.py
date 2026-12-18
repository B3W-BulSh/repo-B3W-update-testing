"""Tests for the data-model (06), API (07) and OpenAPI (08) deliverables.

Run from the repo root:
    python -m unittest scripts/docs/test_build_docx.py scripts/docs/test_build_docx_data_api.py
"""
from __future__ import annotations

import json
import os
import re
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import docx  # noqa: E402
import yaml  # noqa: E402
from docx.oxml.ns import qn  # noqa: E402
from lxml import etree  # noqa: E402

import export_openapi  # noqa: E402
from gobox_docx import api_spec, authnotes, controllers, data_model, openapi  # noqa: E402
from gobox_docx import sources as src  # noqa: E402
from gobox_docx import sqlschema, summaries_en  # noqa: E402

EMOJI_RANGES = ((0x1F000, 0x1FAFF), (0x2300, 0x23FF), (0x25A0, 0x25FF), (0x2600, 0x27BF),
                (0x2B00, 0x2BFF), (0xFE00, 0xFE0F), (0x200D, 0x200D), (0x20E3, 0x20E3))
W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
AUTH_PREFIXES = ("Anonymous", "Authenticated", "Roles: ")


def _paragraph_texts(path: Path, style_prefix: str) -> list[str]:
    d = docx.Document(str(path))
    return [p.text for p in d.paragraphs if p.style.name.startswith(style_prefix)]


def _body(path: Path):
    d = docx.Document(str(path))
    return d, d.element.body


def _no_emoji(testcase, path: Path):
    import zipfile
    with zipfile.ZipFile(path) as z:
        for name in z.namelist():
            if name.endswith(".xml"):
                for ch in z.read(name).decode("utf-8"):
                    cp = ord(ch)
                    testcase.assertFalse(any(lo <= cp <= hi for lo, hi in EMOJI_RANGES),
                                         f"pictograph U+{cp:04X} in {name}")


def _tables_ok(testcase, body):
    tables = body.findall(f".//{W}tbl")
    testcase.assertGreater(len(tables), 20)
    for t in tables:
        rows = t.findall(f"{W}tr")
        testcase.assertIsNotNone(rows[0].find(f"{W}trPr/{W}tblHeader"))
        for r in rows:
            testcase.assertIsNotNone(r.find(f"{W}trPr/{W}cantSplit"))


class DataApiBase(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        base = Path(cls.tmp.name)
        cls.ldm = [base / "a" / data_model.FILE_NAME, base / "b" / data_model.FILE_NAME]
        cls.api = [base / "a" / api_spec.FILE_NAME, base / "b" / api_spec.FILE_NAME]
        for p in cls.ldm:
            data_model.build(p)
        for p in cls.api:
            api_spec.build(p)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()


# ---------------------------------------------------------------------------
class LogicalDataModelTests(DataApiBase):
    def test_every_create_table_is_a_section_and_every_column_is_listed(self):
        sql = src.read(src.CLEAN_SQL)
        # independent of the parser: CREATE TABLE statements and column lines of their bodies
        names = [f"{m.group(1).lower()}.{m.group(2).lower()}" for m in
                 re.finditer(r"^\s*CREATE TABLE \[?(\w+)\]?\.\[?(\w+)\]?\s*\(", sql, re.M | re.I)]
        self.assertEqual(len(names), 61)
        d, body = _body(self.ldm[0])
        heads = [p.text for p in d.paragraphs if p.style.name == "Heading 2"]
        sections = {h.split(". ", 1)[1]: i for i, h in enumerate(heads) if re.match(r"2\.\d+\. ", h)}
        for n in names:
            self.assertIn(n, sections, f"no section for {n}")
        self.assertEqual(len(set(names)), len(names))
        # attribute tables, in document order, follow the table order of the script
        attr_tables = [t for t in d.tables if [c.text for c in t.rows[0].cells][:2] == ["Attribute Name", "Data Type"]]
        self.assertEqual(len(attr_tables), len(names))
        col_re = re.compile(r"^\s+\[?(\w+)\]?\s+(?:bigint|smallint|tinyint|int|bit|date|datetimeoffset|datetime2|"
                            r"nvarchar|varchar|char|numeric|decimal|binary|varbinary|uniqueidentifier|time|float)\b"
                            r"|^\s+\[?(\w+)\]?\s+AS\s*\(", re.I)
        starts = [m for m in re.finditer(r"^\s*CREATE TABLE \[?\w+\]?\.\[?\w+\]?\s*\(", sql, re.M | re.I)]
        total = 0
        for i, (name, t) in enumerate(zip(names, attr_tables)):
            end = starts[i + 1].start() if i + 1 < len(starts) else len(sql)
            body_sql = sql[starts[i].end():end]
            # stop at the closing of this table (first line that is ");" at its indentation)
            body_sql = re.split(r"^\s*\);", body_sql, maxsplit=1, flags=re.M)[0]
            cols = [(m.group(1) or m.group(2)).lower() for m in
                    (col_re.match(line) for line in body_sql.split("\n")) if m]
            listed = [r.cells[0].text.lower() for r in t.rows[1:]]
            self.assertTrue(cols, f"no columns found for {name}")
            for c in cols:
                self.assertIn(c, listed, f"column {name}.{c} missing")
            total += len(listed)
        self.assertEqual(total, sum(len(t.columns) for t in sqlschema.parse_tables()))
        self.assertEqual(total, 641)

    def test_attribute_header_and_catalogue(self):
        d, _ = _body(self.ldm[0])
        t = next(t for t in d.tables if t.rows[0].cells[0].text == "Attribute Name")
        self.assertEqual([c.text for c in t.rows[0].cells],
                         ["Attribute Name", "Data Type", "Keys", "Nullability", "Default / Check",
                          "Business Description"])
        cat = next(t for t in d.tables if [c.text for c in t.rows[0].cells] == ["No", "Group", "Entities"])
        listed = " ".join(r.cells[2].text for r in cat.rows[1:])
        for table in sqlschema.parse_tables():
            self.assertIn(table.name, listed)

    def test_keys_and_translations(self):
        tables = {t.name: t for t in sqlschema.parse_tables()}
        ur = tables["user_roles"]
        self.assertEqual(ur.pk_cols(), ["user_id", "role_id"])
        self.assertEqual(ur.column("user_id").fk.ref_table, "users")
        d, _ = _body(self.ldm[0])
        text = "\n".join(c.text for t in d.tables for r in t.rows for c in r.cells)
        self.assertIn("May be < 0 when damage or overdue costs exceed the deposit.", text)
        self.assertNotRegex(text, r"[ạảãàáâấầẩẫậắằẳẵặẹẻẽèéêếềểễệỉịọỏõòóôốồổỗộơớờởỡợụủũùúưứừửữựỳỵỷỹđ]")

    def test_figures_and_headings(self):
        d, _ = _body(self.ldm[0])
        h1 = [p.text for p in d.paragraphs if p.style.name == "Heading 1"]
        self.assertEqual(h1, ["System Information", "1. Entity Catalogue", "2. Entity Specifications",
                              "3. Entity Relationship Diagrams"])
        text = " ".join(p.text for p in d.paragraphs) + " ".join(
            c.text for t in d.tables for r in t.rows for c in r.cells)
        self.assertIn("Conceptual entity relationship diagram", text)
        self.assertIn("Logical entity relationship diagram", text)

    def test_quality(self):
        _no_emoji(self, self.ldm[0])
        _, body = _body(self.ldm[0])
        _tables_ok(self, body)
        self.assertEqual(self.ldm[0].read_bytes(), self.ldm[1].read_bytes())

    def test_sql_parser_cases(self):
        sql = """
        CREATE TABLE [core].t (
            a bigint IDENTITY(1,1) PRIMARY KEY, -- first
            b nvarchar(10) NOT NULL DEFAULT N'x,y' CHECK (b IN ('x', 'y')),
            c AS (CONVERT(numeric(10, 2), a * 2)) PERSISTED,
            d bigint NULL REFERENCES [core].u(id) ON DELETE CASCADE,
            CONSTRAINT uq_t UNIQUE (a, b),
            FOREIGN KEY (d, a) REFERENCES [core].u(id, a2)
        );
        CREATE UNIQUE INDEX ix ON [core].t (b) WHERE b IS NOT NULL;
        """
        (t,) = sqlschema.parse_tables(sql)
        self.assertEqual([c.name for c in t.columns], ["a", "b", "c", "d"])
        self.assertEqual(t.column("a").comment, "first")
        self.assertEqual(t.column("b").default, "N'x,y'")
        self.assertEqual(t.column("c").computed, "AS (CONVERT(numeric(10, 2), a * 2)) PERSISTED")
        self.assertEqual(t.column("d").fk.on_delete, "CASCADE")
        self.assertEqual([k.kind for k in t.constraints], ["UNIQUE", "FOREIGN KEY"])
        self.assertEqual(t.indexes[0].where, "b IS NOT NULL")


# ---------------------------------------------------------------------------
class OpenApiTests(unittest.TestCase):
    def test_committed_yaml_is_stable_and_complete(self):
        text = openapi.YAML_PATH.read_text(encoding="utf-8")
        doc = yaml.load(text, Loader=yaml.CSafeLoader)
        self.assertEqual(doc["openapi"], "3.0.1")
        self.assertIn(openapi.GENERATED_FROM, doc["info"])
        self.assertEqual(openapi.dump_yaml(doc), text)  # dump(load(x)) == x
        self.assertEqual(sum(1 for _ in openapi.operations(doc)), 305)

    def test_round_trip_equals_source_json(self):
        sample = {
            "openapi": "3.0.1",
            "info": {"title": "T", "version": "v1", "description": "Tiếng Việt: ô kho"},
            "paths": {"/a/{id}": {"get": {"tags": ["X"], "responses": {"200": {"description": "OK"},
                                                                          "404": {"description": "no"}}}}},
            "components": {"schemas": {"S": {"type": "object", "properties": {
                "n": {"type": "string", "pattern": "^\\d{6}$", "nullable": True},
                "yes": {"type": "string", "enum": ["true", "1.0", "null", "~"]}}}}},
            "security": [{"Bearer": []}],
        }
        text = openapi.convert(sample, "abc123")
        back = yaml.load(text, Loader=yaml.CSafeLoader)
        self.assertEqual(openapi.strip_generated(back), sample)
        self.assertEqual(text, openapi.convert(sample, "abc123"))
        self.assertEqual(list(back["paths"]["/a/{id}"]["get"]["responses"]), ["200", "404"])

    def test_committed_yaml_matches_source_json_when_available(self):
        path = os.environ.get("GOBOX_OPENAPI_JSON")
        if not path or not Path(path).exists():
            self.skipTest("set GOBOX_OPENAPI_JSON to the exported swagger.json to compare")
        source = json.loads(Path(path).read_text(encoding="utf-8"))
        doc = yaml.load(openapi.YAML_PATH.read_text(encoding="utf-8"), Loader=yaml.CSafeLoader)
        self.assertEqual(openapi.strip_generated(doc), source)

    def test_export_refuses_other_hosts(self):
        for url in ("http://example.com/swagger/v1/swagger.json", "https://localhost.evil.com/x",
                    "http://127.0.0.1@evil.com/x", "file:///etc/passwd", "ftp://localhost/x"):
            with self.assertRaises(export_openapi.UrlRefused, msg=url):
                export_openapi.check_url(url)
        for url in ("http://localhost:51283/swagger/v1/swagger.json", "http://127.0.0.1:5000/x"):
            export_openapi.check_url(url)
        self.assertEqual(export_openapi.main(["--url", "http://example.com/swagger/v1/swagger.json"]), 2)

    def test_export_from_file_writes_deterministic_output(self):
        with tempfile.TemporaryDirectory() as tmp:
            src_json = Path(tmp) / "s.json"
            src_json.write_text(json.dumps({"openapi": "3.0.1", "info": {"title": "T", "version": "v1"},
                                            "paths": {}, "components": {"schemas": {}}}), encoding="utf-8")
            outs = []
            for n in ("a.yaml", "b.yaml"):
                self.assertEqual(export_openapi.main(["--from-file", str(src_json), "--out", str(Path(tmp) / n)]), 0)
                outs.append((Path(tmp) / n).read_bytes())
            self.assertEqual(outs[0], outs[1])


# ---------------------------------------------------------------------------
class ApiSpecTests(DataApiBase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.ops = api_spec.collect()
        cls.main = [o for o in cls.ops if not o.dev]

    def test_every_non_dev_operation_appears_exactly_once(self):
        d, _ = _body(self.api[0])
        heads = [p.text for p in d.paragraphs if p.style.name == "Heading 3"]
        expected = [f"{o.fn_id} {o.method.upper()} {o.path}" for o in self.main]
        self.assertEqual(sorted(heads), sorted(expected))
        self.assertEqual(len(set(heads)), len(heads))
        ids = [o.fn_id for o in self.ops]
        self.assertEqual(len(set(ids)), len(ids))
        self.assertTrue(all(re.fullmatch(r"FN-[A-Z0-9]+-\d{2,}", i) for i in ids))
        self.assertEqual(len(self.ops), 305)
        # catalogue rows
        rows = [r for t in d.tables if [c.text for c in t.rows[0].cells][:2] == ["Function ID", "Method"]
                for r in t.rows[1:]]
        cat_ids = [r.cells[0].text for r in rows]
        self.assertEqual(len(cat_ids), len(self.main) + len([o for o in self.ops if o.dev]))
        for o in self.main:
            self.assertEqual(cat_ids.count(o.fn_id), 1)

    def test_dev_operations_only_in_appendix(self):
        d, _ = _body(self.api[0])
        heads = [p.text for p in d.paragraphs if p.style.name == "Heading 3"]
        dev = [o for o in self.ops if o.dev]
        self.assertEqual({o.tag for o in dev}, {"DevPayments", "SelfStorageSystem"})
        for o in dev:
            self.assertFalse(any(h.startswith(o.fn_id) for h in heads))
        h1 = [p.text for p in d.paragraphs if p.style.name == "Heading 1"]
        self.assertEqual(h1[-1], "Appendix A. Development-only endpoints")

    def test_authorization_is_resolved_for_every_operation(self):
        for o in self.ops:
            self.assertIsNotNone(o.action, f"no controller action for {o.method} {o.path}")
            self.assertTrue(o.auth.text.startswith(AUTH_PREFIXES), (o.path, o.auth.text))
            self.assertTrue(o.auth.resolved, (o.path, o.auth.text))
        d, _ = _body(self.api[0])
        auth_cells = [r.cells[1].text for t in d.tables for r in t.rows if r.cells[0].text == "Authorization:"]
        self.assertEqual(len(auth_cells), len(self.main))
        for text in auth_cells:
            self.assertTrue(text.startswith(AUTH_PREFIXES), text)

    def test_authorization_cases(self):
        by = {(o.method, o.path): o for o in self.ops}
        self.assertEqual(by[("post", "/api/v1/auth/login")].auth.label, "Anonymous")
        self.assertEqual(by[("get", "/api/v1/auth/me")].auth.text, "Authenticated (any role)")
        self.assertEqual(by[("get", "/api/admin/users")].auth.roles, ["Admin"])  # class AND method
        self.assertEqual(by[("post", "/api/customer/payments/sepay-webhook")].auth.label, "Anonymous")
        self.assertEqual(by[("get", "/api/v1/facilities")].auth.label, "Anonymous")
        mo = [o for o in self.ops if o.auth.never_matched == ["manager"]]  # ManagerConstants.ManagerOrOperations
        self.assertTrue(mo)
        self.assertTrue(all(o.auth.roles and set(o.auth.roles) <= {"Manager", "Business Operations Manager"} for o in mo))
        self.assertTrue(any(o.auth.roles == ["Manager", "Business Operations Manager"] for o in mo))
        self.assertEqual(controllers.roles_matching("Manager"), ["Manager"])
        self.assertEqual(controllers.roles_matching("manager"), [])
        self.assertEqual(controllers.roles_matching("admin"), [])
        self.assertEqual(controllers.roles_matching("system_administrator"), ["Admin"])
        self.assertTrue(all(o.auth.roles for o in self.ops if o.auth.label == "Roles"))

    def test_in_code_notes_match_the_source(self):
        self.assertEqual(authnotes.check_anchors(), [])
        by = {(o.method, o.path): o for o in self.ops}
        for n in authnotes.NOTES:
            self.assertIn((n.method, n.route), by, f"note for unknown operation {n.method} {n.route}")
            self.assertTrue(by[(n.method, n.route)].auth.incode.startswith("In-code check: "))
        d, _ = _body(self.api[0])
        cells = [r.cells[1].text for t in d.tables for r in t.rows if r.cells[0].text == "Authorization:"]
        self.assertEqual(sum("In-code check:" in c for c in cells), len([n for n in authnotes.NOTES
                         if not by[(n.method, n.route)].dev]))
        text = "\n".join(c.text for t in d.tables for r in t.rows for c in r.cells)
        self.assertNotRegex(text, r"[0-9a-f]{32,}")  # no key or secret value

    def test_controller_summaries_are_translated(self):
        for a in controllers.actions():
            text = summaries_en.english(a.summary)
            self.assertFalse(re.search(r"[ạảãàáâấầẩẫậắằẳẵặẹẻẽèéêếềểễệỉịọỏõòóôốồổỗộơớờởỡợụủũùúưứừửữựỳỵỷỹđ]", text))
        used = {a.summary for a in controllers.actions()}
        self.assertEqual([k for k in summaries_en.EN if k not in used], [])

    def test_request_fields_and_params(self):
        d, _ = _body(self.api[0])
        t = next(t for t in d.tables if [c.text for c in t.rows[0].cells] == ["Field", "Type", "Required", "Constraints"])
        self.assertEqual(len(t.rows[0].cells), 4)
        text = "\n".join(c.text for tb in d.tables for r in tb.rows for c in r.cells)
        self.assertIn("minLength 6", text)
        self.assertIn("pattern ^\\d{6}$", text)

    def test_quality(self):
        _no_emoji(self, self.api[0])
        _, body = _body(self.api[0])
        _tables_ok(self, body)
        self.assertEqual(self.api[0].read_bytes(), self.api[1].read_bytes())

    def test_toc_lists_tags_not_operations(self):
        import zipfile
        with zipfile.ZipFile(self.api[0]) as z:
            xml = z.read("word/document.xml").decode("utf-8")
        self.assertIn('TOC \\o "1-2" \\h \\z \\u', xml)

    def test_function_id_rule(self):
        self.assertEqual(api_spec.tag_code("RentalsV1"), "RENTALSV1")
        self.assertEqual(api_spec.tag_code("Customer-Rentals"), "CUSTOMERRENTALS")


if __name__ == "__main__":
    unittest.main()
