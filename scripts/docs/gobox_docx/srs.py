"""Builder of "10. SRS - GoBox Self Storage.docx" in the FPT University SWP391
FA25 SRS template layout. Every sentence comes from a repo source file."""
from __future__ import annotations

import re
from pathlib import Path

from . import markdown as md
from . import sources as src
from .style import SHADE_RULES, TEXT_W, DocBuilder

FILE_NAME = "10. SRS - GoBox Self Storage.docx"
PROJECT = "GoBox Self-Storage System"
DOC_TITLE = "Software Requirement Specification"
PLACE_LINE = "– Ho Chi Minh City, Fall 2026 –"

TEAM = (
    ("Backend 1", "DungShunNguyen"),
    ("Backend 2", "HTnguyen91"),
    ("Frontend 1", "zaris0406"),
    ("Frontend 2", "ngochan0120"),
    ("Tester", "ThachTheStone"),
)

SRS_REF = "docs/SRS.md"

# Hosted services -> SRS items they implement (named in the SRS text itself:
# FR-1-11 "hold expires", FR-6-* "lifecycle job", NFR-06 lists all three jobs).
HOSTED_REFS = {
    "ReservationHoldExpiryWorker": ["FR-1-11", "NFR-06"],
    "StorageLifecycleBackgroundService": ["FR-6-01", "FR-6-05", "FR-6-06", "FR-6-07", "NFR-06"],
    "TransferExpiryWorker": ["BR-TRF-04", "NFR-06"],
}
WEBHOOK_REFS = ["FR-1-10", "BR-FIN-05", "NFR-18"]
HUB_REFS = ["FR-C-05"]

# SRS section 7 remarks about tables that exist in SQL but not in the requirements.
SRS_TABLE_NOTES = {
    "authorized_access_members": "SRS section 7: left over from the removed unit-sharing feature; not used by any requirement.",
    "staff_shifts": "SRS section 7: exists in the code but is not used by the requirements (FR-5-16).",
    "shift_assignments": "SRS section 7: exists in the code but is not used by the requirements (FR-5-16).",
}
SRS_TABLE_GROUPS = {"staff_shifts": "Staff", "shift_assignments": "Staff"}


# ---------------------------------------------------------------------------
def _split(blocks, level):
    """(preamble, [(heading, blocks)]) split on headings of ``level``."""
    pre, parts, cur = [], [], None
    for b in blocks:
        if isinstance(b, md.Heading) and b.level == level:
            cur = (b, [])
            parts.append(cur)
        elif cur is None:
            pre.append(b)
        else:
            cur[1].append(b)
    return pre, parts


def _strip_num(text: str) -> str:
    return re.sub(r"^\d+(?:\.\d+)*\.?\s+", "", text.strip())


def _flows():
    """Sections 4.0-4.8: [{n, num, title, flow_no, priority, blocks}]."""
    out = []
    for b in src.srs().blocks:
        if isinstance(b, md.Heading) and b.level == 3:
            m = re.match(r"^4\.(\d+)\s+(?:Flow (\d+)\s+—\s+)?(.*?)(?:\s+\((Must have|Nice to have)\))?$",
                         b.text.strip())
            if m:
                out.append({"n": int(m.group(1)), "num": f"4.{m.group(1)}",
                            "flow_no": int(m.group(2)) if m.group(2) else None,
                            "title": m.group(3).strip(), "priority": m.group(4),
                            "heading": b.text.strip(),
                            "blocks": md.section(src.srs().blocks, f"4.{m.group(1)}")})
    return out


_META = ("**Goal:**", "**Actor:**", "**Actors:**", "**Preconditions:**")


def _split_flow(blocks):
    """Separate the scenario parts that belong to the business main flows."""
    r = {"meta": [], "scenario": None, "alts": None, "post": [], "used": set()}
    i = 0
    while i < len(blocks):
        b = blocks[i]
        if isinstance(b, md.Paragraph):
            first = b.text.split("\n")[0]
            if first.startswith(_META):
                r["meta"].extend(b.text.split("\n"))
                r["used"].add(i)
            elif first.startswith("**Main scenario"):
                r["used"].add(i)
                if i + 1 < len(blocks) and isinstance(blocks[i + 1], md.ListBlock):
                    r["scenario"] = (md.plain_text(first), blocks[i + 1])
                    r["used"].add(i + 1)
            elif first.startswith("**Alternatives"):
                r["used"].add(i)
                if i + 1 < len(blocks) and isinstance(blocks[i + 1], md.ListBlock):
                    r["alts"] = (md.plain_text(first), blocks[i + 1])
                    r["used"].add(i + 1)
            elif first.startswith("**Postcondition"):
                r["post"].append(b.text)
                r["used"].add(i)
        i += 1
    return r


def _label_split(text: str):
    """"**Label.** rest" -> (label, rest) or None."""
    m = re.match(r"^\*\*(.+?)\*\*\s*(.*)$", text.replace("\n", " "), re.S)
    return (m.group(1), m.group(2)) if m else None


def _mermaid_transitions(code: str):
    rows = []
    for line in code.split("\n"):
        m = re.match(r"^\s*(\[\*\]|\w+)\s*-->\s*(\[\*\]|\w+)\s*(?::\s*(.*))?$", line)
        if m:
            a, b, t = m.groups()
            fmt = lambda s: "(start)" if s == "[*]" else f"`{s}`"
            rows.append([fmt(a), fmt(b), (t or "").strip()])
    return rows


# ---------------------------------------------------------------------------
def build(out_path: Path) -> list[tuple[str, str]]:
    """Build the SRS and return the list of FA25 slots that had no source."""
    b = DocBuilder()
    info = src.srs_info()
    when = src.srs_date()
    b.set_properties(f"{PROJECT} - {DOC_TITLE}", when, subject="SWP391 SRS (FPT University, FA25 template)")
    ids = src.srs_ids()
    flows = _flows()
    flow_names = {f["flow_no"]: f for f in flows if f["flow_no"]}

    # ------------------------------------------------------------ front matter
    b.cover(src.LOGO, PROJECT, DOC_TITLE, PLACE_LINE)
    b.front_heading("Record of Changes")
    rows = [["GoBox team", r[1], r[2], r[0]] for r in src.srs_revisions()]
    b.table(["Name", "Date", "Reason For Changes", "Version"], rows,
            widths=[1250, 1150, 5700, 950])
    b.front_heading("Project Team")
    b.table(["Role", "GitHub account"], [[r, f"`{a}`"] for r, a in TEAM], widths=[3000, 6050])
    b.front_heading("Document Information")
    b.table(["Item", "Value"], [[k, v] for k, v in info.items()], widths=[2600, 6450])
    b.toc_anchor()
    b.footer_page_number()

    # ------------------------------------------------------------------- I
    b.heading(1, "I. Overview")
    b.heading(2, "1. Introduction")
    b.heading(4, "1.1. High-Level Product Overview")
    b.label("Purpose")
    b.blocks(src.srs_section("1.1"))
    b.label("Scope")
    b.blocks(src.srs_section("1.2"))
    b.label("Product perspective")
    b.blocks(src.srs_section("2.1"))
    b.paragraph("The parts are shown in the system context diagram in section 1.6.")
    b.heading(4, "1.2. Operating Environment")
    b.blocks(src.srs_section("2.3"))
    b.heading(4, "1.3. User Classes & Characteristics")
    b.blocks(src.srs_section("2.2"), table_opts=lambda t: {"widths": [1800, 1800, 3450, 2000]})
    b.heading(4, "1.4. Assumptions, Dependencies & Constraints")
    b.label("Design and implementation constraints")
    b.blocks(src.srs_section("2.4"))
    b.label("Assumptions and dependencies")
    b.blocks(src.srs_section("2.5"))
    b.heading(4, "1.5. Definitions and Abbreviations")
    b.blocks(src.srs_section("1.3"), table_opts=lambda t: {"widths": [2200, 6850]})
    b.label("References")
    b.blocks(src.srs_section("1.4"))
    b.label("Priority levels")
    b.blocks(src.srs_section("1.5"))
    b.heading(4, "1.6. System Context Diagram")
    b.figure("System context diagram", f"{SRS_REF} section 2.1")

    # business main flows
    b.heading(2, "2. Business Main Flows")
    for f in flows:
        if f["flow_no"] is None:
            continue
        n = f["flow_no"]
        sp = _split_flow(f["blocks"])
        b.heading(4, f"2.{n}. Main-flow 0{n}: {f['title']}")
        if f["priority"]:
            b.paragraph(f"**Priority:** {f['priority']}")
        for line in sp["meta"]:
            b.paragraph(line)
        b.figure(f"Swimlane diagram, main-flow 0{n}: {f['title']}", f"{SRS_REF} section {f['num']}")
        if sp["scenario"]:
            b.label(sp["scenario"][0])
            b.list_block(sp["scenario"][1])
        else:
            b.label("Main scenario")
            b.not_covered(f"Main scenario, main-flow 0{n} ({f['title']})", f"{SRS_REF} section {f['num']}")
        if sp["alts"]:
            b.label(sp["alts"][0])
            b.list_block(sp["alts"][1])
        else:
            b.label("Alternatives / exceptions")
            b.not_covered(f"Alternatives / exceptions, main-flow 0{n} ({f['title']})",
                          f"{SRS_REF} section {f['num']}")
        for t in sp["post"]:
            b.paragraph(t)

    # business rules
    b.heading(2, "3. Business Rules")
    s5 = src.srs_section("5")
    for blk in s5:
        if isinstance(blk, md.Table) and blk.header[:2] == ["ID", "Rule"]:
            rows = []
            for r in blk.rows:
                text = r[1]
                if md.plain_text(r[2]) not in ("", "—"):
                    text += f"<br>Default value: {r[2]}"
                text += f"<br>Type: {r[3]}"
                rows.append([r[0], text])
            b.table(["Business Rule ID", "Business Rule Describe"], rows,
                    widths=[1500, 7550], shade=SHADE_RULES)
        elif isinstance(blk, md.Heading):
            b.label(blk.text)
        else:
            b.blocks([blk], table_opts=lambda t: {"widths": [3100, 2900, 3050]} if len(t.header) == 3 else None)
    _, states = _split(src.srs_section("6"), 3)
    for k, (h, blks) in enumerate(states, start=1):
        name = _strip_num(h.text)
        num = md.heading_number(h.text)
        b.heading(4, f"3.{k}. State model: {name}")
        b.figure(f"State diagram: {name}", f"{SRS_REF} section {num}")
        code = next((x for x in blks if isinstance(x, md.Code)), None)
        if code:
            trans = _mermaid_transitions(code.text)
            if trans:
                b.label("Transitions")
                b.table(["From", "To", "Trigger"], trans, widths=[2400, 2400, 4250])
        for x in blks:
            if isinstance(x, md.Heading):
                b.label(x.text)
            elif isinstance(x, md.Table) and x.header[0].startswith("Status"):
                b.table(x.header, x.rows, widths=[1700, 1700, 4000, 1650])
            else:
                b.blocks([x])
    # section 6 intro paragraphs before 6.1 (none today) are rendered if present
    pre6, _ = _split(src.srs_section("6"), 3)
    if pre6:
        b.blocks(pre6)

    # use cases
    b.heading(2, "4. Use Cases")
    b.heading(4, "4.1. Use Case Diagram")
    b.figure("Use case diagram", f"{SRS_REF} section 3.1")
    b.heading(4, "4.2. Descriptions")
    uc = next(x for x in src.srs_section("3.2") if isinstance(x, md.Table))
    rows = []
    for r in uc.rows:
        nums = re.findall(r"\d+", md.plain_text(r[3]))
        feat = ("<br>".join(f"Flow {n}: {flow_names[int(n)]['title']}" for n in nums)
                if nums else "Common functions / System administration")
        rows.append([r[0], feat, r[1], f"Primary actor: {md.plain_text(r[2])}. Priority: {md.plain_text(r[4])}."])
    b.table(["ID", "Feature", "Use Case", "Use Case Description"], rows, widths=[900, 2300, 3250, 2600])

    # system functions
    b.heading(2, "5. System Functions")
    b.heading(4, "5.1. Screen Flow")
    b.figure("Screen flow", src.rel(src.APP_ROUTES))
    b.heading(4, "5.2. Screen Details")
    rows = []
    for k, r in enumerate(src.parse_routes(), start=1):
        if r["kind"] == "alias":
            desc = f"Alias of `{r['target']}`"
        elif r["kind"] == "redirect":
            desc = f"Redirect to `{r['target']}`"
        else:
            desc = f"Component `{r['component']}`" + (f" ({', '.join(r['props'])})" if r["props"] else "")
        rows.append([str(k), src.route_area(r["path"]), f"`{r['path']}`", desc])
    b.table(["#", "Feature", "Screen", "Description"], rows, widths=[600, 1900, 3350, 3200])
    b.heading(4, "5.3. User Authorization")
    s10 = src.srs_section("10")
    b.blocks([x for x in s10 if isinstance(x, md.Paragraph)])
    for x in s10:
        if isinstance(x, md.Table):
            first = 3650
            rest = (TEXT_W - first) // 5
            w = [first] + [rest] * 5
            w[0] += TEXT_W - sum(w)
            b.table(x.header, x.rows, widths=w, small=True, aligns=x.aligns)
    b.paragraph(f"Role definitions and capabilities: see {src.rel(src.ROLES_MD)}.")
    b.heading(4, "5.4. Non-Screen Functions")
    rows, k = [], 0

    def refs_text(refs):
        out = []
        for ref in refs:
            assert ref in ids, f"{ref} not found in SRS tables"
            out.append(f"{ref}: {src.first_sentence(ids[ref])}")
        return "<br>".join(out)

    for hs in src.hosted_services():
        k += 1
        refs = HOSTED_REFS.get(hs["name"])
        if refs:
            desc = refs_text(refs)
            if hs["summary"]:
                desc += f"<br>Code summary: {hs['summary']}"
        else:
            desc = hs["summary"] or f"Background job; see {hs['file']}"
        rows.append([str(k), "Background jobs", f"`{hs['name']}` ({hs['kind']})", desc])
    for w in src.webhook_endpoints():
        k += 1
        rows.append([str(k), "Payment webhook", f"`{w['method']} {w['route']}` ({w['controller']})",
                     refs_text(WEBHOOK_REFS)])
    for h in src.signalr_hubs():
        k += 1
        rows.append([str(k), "Real-time notifications", f"`{h['route']}` ({h['name']}, SignalR)",
                     refs_text(HUB_REFS)])
    b.table(["#", "Feature", "System Function", "Description"], rows, widths=[600, 1700, 3000, 3750])

    # ------------------------------------------------------------------ II
    sql_rel = src.rel(src.CLEAN_SQL)
    b.heading(1, "II. System High Level Design")
    b.heading(2, "1. Conceptual Entity Relationship Diagram")
    b.figure("Conceptual entity relationship diagram", sql_rel)
    b.heading(2, "2. Logical Entity Relationship Diagram")
    b.figure("Logical entity relationship diagram", sql_rel)
    b.heading(2, "3. Database Design")
    objs = src.sql_objects()
    b.heading(3, "a. Database Schema")
    b.figure("Database schema", sql_rel)
    b.paragraph(f"The clean-install script `{sql_rel}` creates the following SQL schemas.")
    rows = [[f"`{s}`", str(sum(1 for t in objs["tables"] if t[0] == s))] for s in objs["schemas"]]
    rows.append(["**Total**", f"**{len(objs['tables'])}**"])
    b.table(["SQL schema", "Tables"], rows, widths=[4500, 4550])
    b.heading(3, "b. Table Descriptions")
    dbs = src.db_schema_sections()
    rows = []
    for k, (schema, table) in enumerate(objs["tables"], start=1):
        parts = []
        grp = SRS_TABLE_GROUPS.get(table) or src.table_entity_group(table)
        if grp:
            parts.append(f'Entity group "{grp}" (SRS section 7).')
        if table in SRS_TABLE_NOTES:
            parts.append(SRS_TABLE_NOTES[table])
        if table in dbs:
            parts.append(f"Specified in {src.rel(src.DB_SCHEMA_MD)} section {dbs[table]}.")
        else:
            parts.append(f"See {sql_rel}.")
        rows.append([str(k), f"`{schema}.{table}`", " ".join(parts)])
    b.table(["No", "Table", "Description"], rows, widths=[600, 3000, 5450])
    b.heading(3, "c. Data Requirements")
    b.blocks(src.srs_section("7"), table_opts=lambda t: {"widths": [2300, 6750]})

    # ----------------------------------------------------------------- III
    b.heading(1, "III. Functional Requirements")
    for idx, f in enumerate(flows, start=1):
        sp = _split_flow(f["blocks"])
        rest = [x for i, x in enumerate(f["blocks"]) if i not in sp["used"]]
        b.heading(2, f"{idx}. {_strip_num(f['heading'])}")
        for blk in rest:
            if isinstance(blk, md.Heading):
                b.heading(3, blk.text)
            elif isinstance(blk, md.Paragraph) and blk.text.startswith("**"):
                ls = _label_split(blk.text)
                if ls:
                    b.heading(3, ls[0].rstrip(".:"))
                    if ls[1]:
                        b.paragraph(ls[1])
                else:
                    b.blocks([blk])
            elif isinstance(blk, md.Table):
                h = blk.header
                if h[:2] == ["ID", "Requirement"]:
                    w = [1050, 7999 + 1] if len(h) == 2 else [1000, 5250, 2800]
                    b.table(h, blk.rows, widths=w)
                else:
                    b.table(h, blk.rows)
            else:
                b.blocks([blk])

    # ------------------------------------------------------------------ IV
    b.heading(1, "IV. Appendices")
    b.heading(2, "A. External Interface Requirements")
    pre, parts = _split(src.srs_section("8"), 3)
    b.blocks(pre)
    for h, blks in parts:
        b.heading(3, h.text)
        b.blocks(blks, table_opts=lambda t: {"widths": [1700, 3000, 4350]})
    b.heading(2, "B. Non-functional Requirements")
    pre, parts = _split(src.srs_section("9"), 3)
    b.blocks(pre)
    for h, blks in parts:
        b.heading(3, h.text)
        b.blocks(blks, table_opts=lambda t: {"widths": [850, 4400, 3800]})
    b.heading(2, "C. Traceability and Implementation Status")
    b.blocks(src.srs_section("11"), table_opts=lambda t: {"widths": [1300, 1700, 1000, 5050]})
    b.heading(2, "D. Open Issues")
    b.blocks(src.srs_section("12"))

    b.finish_toc()
    b.save(out_path)
    return b.gaps
