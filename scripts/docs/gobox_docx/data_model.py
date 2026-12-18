"""Builder of "06. Logical Data Model Specification.docx".

Every table and column comes from the clean-install SQL script. Descriptions come
from docs/DB_SCHEMA.md (translated from Vietnamese) and docs/SRS.md section 7.
Where no source text exists the cell shows "—".
"""
from __future__ import annotations

import re
from pathlib import Path

from . import sources as src
from . import sqlschema as sq
from .specutil import DASH, PROJECT, cite, code, esc, front_matter
from .style import TEXT_W, DocBuilder

FILE_NAME = "06. Logical Data Model Specification.docx"
DOC_TITLE = "Logical Data Model Specification"
DB_REF = "docs/DB_SCHEMA.md"
SRS_REF = "docs/SRS.md"
UNLISTED = "Not listed in SRS section 7"

# SRS section 7 remarks and extra groups (same facts as srs.py).
SRS_TABLE_NOTES = {
    "authorized_access_members": "SRS section 7: left over from the removed unit-sharing feature; not used by any requirement.",
    "staff_shifts": "SRS section 7: exists in the code but is not used by the requirements (FR-5-16).",
    "shift_assignments": "SRS section 7: exists in the code but is not used by the requirements (FR-5-16).",
}
SRS_TABLE_GROUPS = {"staff_shifts": "Staff", "shift_assignments": "Staff"}

# ---------------------------------------------------------------------------
# docs/DB_SCHEMA.md notes, translated from Vietnamese.
# Each entry: (Vietnamese snippet that must still be present in DB_SCHEMA.md, English text).
# ---------------------------------------------------------------------------
COLUMN_NOTES = {
    ("customer_profiles", "identity_number"): (
        "Bắt buộc NOT NULL ở tầng API khi Customer đăng ký; khóa không cho Customer tự sửa",
        "Required (NOT NULL) at the API layer when a Customer registers; the Customer cannot edit it."),
    ("customer_profiles", "profile_edit_month"): (
        "Định dạng 'YYYY-MM' (VD: '2026-11')",
        "Format 'YYYY-MM' (for example '2026-11')."),
    ("rental_agreements", "deposit_balance"): (
        "Cho phép < 0 khi chi phí hư hại/quá hạn vượt quá tiền cọc!",
        "May be < 0 when damage or overdue costs exceed the deposit."),
    ("rental_agreements", "negative_debt_notified_at"): (
        "Mốc gửi email/thông báo nhắc nợ cọc âm (< 0) gần nhất",
        "Time of the latest e-mail/notification reminding of a negative (< 0) deposit debt."),
    ("rental_agreements", "overdue_bank_reminder_sent_at"): (
        "Mốc gửi email nhắc nhập STK hoàn cọc sau 10 ngày quá hạn",
        "Time of the e-mail reminding the customer to enter the deposit-refund bank account after 10 days overdue."),
    ("move_out_requests", "net_refund_amount"): (
        "Có thể < 0 nếu tiền phạt/hư hại vượt quá tiền cọc",
        "May be < 0 when penalties or damage exceed the deposit."),
    ("access_credentials", "secret_digest"): (
        "BCrypt hash của mã PIN 6 số (dùng để verify khi mở kho)",
        "BCrypt hash of the 6-digit PIN (used to verify when the unit is opened)."),
    ("access_credentials", "display_hint"): (
        "AES-GCM encrypted PIN qua `PinProtectionHelper.Encrypt(pin)`",
        "AES-GCM encrypted PIN via PinProtectionHelper.Encrypt(pin); decrypted to return keypadPin to the contract owner on the AccessControl page after check-in is Active."),
    ("reservations", "hold_until"): (
        "`hold_until`: `created_at + 15 minutes`",
        "created_at + 15 minutes."),
}
TABLE_NOTES = {
    "roles": (
        "Giữ chuẩn 4 Roles",
        "Official roles (4): Customer (storage_customer), Staff (facility_staff), Manager (facility_manager), Admin (system_administrator)."),
    "customer_profiles": (
        "giới hạn sửa `FullName`/`PhoneNumber` tối đa **2 lần/tháng**",
        "The Profile page locks the identity number and limits edits of FullName/PhoneNumber to at most 2 times per month (YYYY-MM)."),
    "reservations": (
        "Snapshot giá:",
        "Price snapshot: monthly_rate_snapshot, deposit_snapshot, booking_fee_snapshot, discount_snapshot, quoted_total."),
    "unit_allocations": (
        "Index chống trùng lịch:",
        "Index against overlapping schedules: unit_allocations_availability_idx (storage_unit_id, status, allocation_start_date, allocation_end_date) WHERE status = 'active'."),
    "identity_verifications": (
        "Lưu bằng chứng xác thực kép tại quầy ở Flow 2:",
        "Stores the dual-verification evidence at the counter in Flow 2: reservation_id, verified_by (Staff), verification_method = 'government_id', document_fingerprint (the ID number checked against customer_profiles.identity_number), result = 'verified', verified_at."),
    "authorized_access_members": (
        "Lưu danh sách người được Customer ủy quyền ra/vào kho",
        "Stores the list of people the Customer authorises to enter the unit (agreement_id, full_name, identity_fingerprint (ID number/phone), relationship_to_customer, valid_from, valid_to, status 'active' | 'revoked')."),
    "unit_transfer_requests": (
        "Hạ hạng chuyển thẳng `status = 'completed'`",
        "Unit upgrade and downgrade are automatic and need no Manager approval: a downgrade moves straight to status = 'completed'; an upgrade creates an Invoice and moves to status = 'completed' in the SePay webhook."),
    "move_out_requests": (
        "khách nhập **Thông tin tài khoản ngân hàng** trên Web",
        "For an early move-out (Flow 3) or after 10 days overdue (Flow 6) the customer enters the bank account information on the web; at move-out acceptance the damage fee is deducted from the deposit."),
}


def _check_notes_still_in_source() -> None:
    text = src.read(src.DB_SCHEMA_MD)
    for snippet, _ in list(COLUMN_NOTES.values()) + list(TABLE_NOTES.values()):
        if snippet not in text:
            raise ValueError(f"translated note no longer matches {DB_REF}: {snippet!r}")


# ---------------------------------------------------------------------------
def _group_of(table: str) -> str:
    return SRS_TABLE_GROUPS.get(table) or src.table_entity_group(table) or UNLISTED


def _srs_groups_in_order() -> list[str]:
    from . import markdown as md
    out: list[str] = []
    for blk in src.srs_section("7"):
        if isinstance(blk, md.Table) and blk.header[:2] == ["Group", "Entities"]:
            out = [md.plain_text(r[0]) for r in blk.rows]
    return out


def _type_text(c: sq.Column) -> str:
    if c.computed:
        m = re.search(r"CONVERT\(\s*([\w]+\s*\([^)]*\))", c.computed, re.I)
        return re.sub(r"\s+", "", m.group(1)) if m else DASH
    return c.type


def _incoming(tables, target: sq.Table):
    out = []
    for t in tables:
        fks = [(c.fk, [c.name]) for c in t.columns if c.fk] + \
              [(k.fk, k.cols) for k in t.constraints if k.kind == "FOREIGN KEY"]
        for fk, cols in fks:
            if (fk.ref_schema, fk.ref_table) == (target.schema, target.name):
                out.append((t, cols, fk))
    return out


def _outgoing(t: sq.Table):
    out = [(c.fk, [c.name]) for c in t.columns if c.fk]
    out += [(k.fk, k.cols) for k in t.constraints if k.kind == "FOREIGN KEY"]
    return out


def _fk_target(fk: sq.Fk) -> str:
    return f"{fk.ref_schema}.{fk.ref_table}({', '.join(fk.ref_cols)})"


def _keys(t: sq.Table, c: sq.Column) -> str:
    keys = []
    pks = t.pk_cols()
    if c.name in pks:
        keys.append("PK" if len(pks) == 1 else "PK (composite)")
    for fk, cols in _outgoing(t):
        if c.name in cols:
            keys.append(f"FK → {fk.ref_schema}.{fk.ref_table}({fk.ref_cols[cols.index(c.name)]})")
    if c.unique:
        keys.append("UQ")
    for k in t.constraints:
        if k.kind == "UNIQUE" and c.name in k.cols:
            keys.append("UQ" if len(k.cols) == 1 else f"UQ ({', '.join(k.cols)})")
    return "<br>".join(code(k) if k.startswith("FK") else esc(k) for k in keys) or DASH


def _null(t: sq.Table, c: sq.Column) -> str:
    if c.computed:
        return "Computed"
    if c.pk or c.name in t.pk_cols():
        return "NOT NULL"
    return "NOT NULL" if c.nullable is False else "NULL"


def _default_check(c: sq.Column) -> str:
    parts = []
    if c.computed:
        parts.append(code(c.computed))
    if c.identity:
        parts.append(code(c.identity))
    if c.default:
        parts.append(code(f"DEFAULT {c.default}"))
    for ck in c.checks:
        parts.append(code(f"CHECK ({ck})"))
    return "<br>".join(parts) or DASH


def _description(t: sq.Table, c: sq.Column) -> str:
    parts = []
    note = COLUMN_NOTES.get((t.name, c.name))
    if note:
        parts.append(esc(note[1]))
    if c.comment:
        parts.append(esc(c.comment))
    return "<br>".join(parts) or DASH


def _table_description(t: sq.Table, section: str | None) -> tuple[str, list[str]]:
    """(text, sources) of the description paragraph."""
    sents, srcs = [], []
    if t.name in TABLE_NOTES:
        sents.append(TABLE_NOTES[t.name][1])
        srcs.append(f"{DB_REF}" + (f" section {section}" if section else ""))
    grp = _group_of(t.name)
    if grp != UNLISTED:
        sents.append(f"SRS section 7 group: {grp}.")
        srcs.append(f"{SRS_REF} section 7")
    if t.name in SRS_TABLE_NOTES:
        sents.append(SRS_TABLE_NOTES[t.name])
        if f"{SRS_REF} section 7" not in srcs:
            srcs.append(f"{SRS_REF} section 7")
    return (" ".join(sents) if sents else DASH), srcs


def _constraint_text(k: sq.Constraint) -> str:
    name = f"`{k.name}`: " if k.name else ""
    if k.kind == "CHECK":
        return f"{name}CHECK {code('(' + re.sub(chr(32) + '+', ' ', k.expr) + ')')}"
    if k.kind == "FOREIGN KEY":
        return f"{name}FOREIGN KEY ({', '.join(k.cols)}) → {code(_fk_target(k.fk))}" + \
            (f" ON DELETE {k.fk.on_delete}" if k.fk.on_delete else "")
    return f"{name}{k.kind} {code('(' + ', '.join(k.cols) + ')')}"


def _index_text(ix: sq.Index) -> str:
    s = f"{code(ix.name)}: {'UNIQUE ' if ix.unique else ''}({esc(ix.cols)})"
    if ix.include:
        s += f" INCLUDE ({esc(ix.include)})"
    if ix.where:
        s += f" WHERE {code(ix.where)}"
    return s


# ---------------------------------------------------------------------------
def build(out_path: Path) -> list[tuple[str, str]]:
    _check_notes_still_in_source()
    tables = sq.parse_tables()
    objs = src.sql_objects()
    sections = src.db_schema_sections()
    sql_rel = src.rel(src.CLEAN_SQL)
    n_cols = sum(len(t.columns) for t in tables)

    b = DocBuilder()
    front_matter(b, DOC_TITLE,
                 f"Generated from {sql_rel}, {DB_REF} and {SRS_REF} section 7.",
                 subject="Logical data model (FPT University SWP391 FA25)")

    # ------------------------------------------------------------------ info
    b.heading(1, "System Information")
    rows = [
        ["System name", PROJECT],
        ["DBMS", "SQL Server (the script header: SQL Server 2019+)"],
        ["Database", "`GoBox`"],
        ["SQL schemas", ", ".join(code(s) for s in objs["schemas"])
         + f" ({', '.join(f'{s}: {sum(1 for t in tables if t.schema == s)} tables' for s in objs['schemas'])})"],
        ["Tables", str(len(tables))],
        ["Columns", str(n_cols)],
        ["Indexes", str(sum(len(t.indexes) for t in tables))],
        ["Triggers", str(sum(len(t.triggers) for t in tables))],
        ["Source script", code(sql_rel)],
    ]
    b.table(["Item", "Value"], rows, widths=[2300, TEXT_W - 2300], small=True)
    cite(b, sql_rel)

    # ------------------------------------------------------------- catalogue
    b.heading(1, "1. Entity Catalogue")
    by_group: dict[str, list[sq.Table]] = {}
    for t in tables:
        by_group.setdefault(_group_of(t.name), []).append(t)
    order = [g for g in _srs_groups_in_order() if g in by_group]
    order += [g for g in by_group if g not in order]
    rows = []
    for i, g in enumerate(order, 1):
        ts = by_group[g]
        rows.append([str(i), f"{esc(g)} ({len(ts)})", ", ".join(code(t.name) for t in ts)])
    b.table(["No", "Group", "Entities"], rows, widths=[600, 2300, TEXT_W - 2900], small=True)
    cite(b, sql_rel + " (tables)", f"{SRS_REF} section 7 (groups)")

    # --------------------------------------------------------- entity specs
    b.heading(1, "2. Entity Specifications")
    b.paragraph(f"The data dictionary below covers all {len(tables)} tables of the {code('core')} schema "
                f"with {n_cols} columns, as created by {code(sql_rel)}.")
    for n, t in enumerate(tables, 1):
        b.heading(2, f"2.{n}. {t.full}")
        desc, dsrc = _table_description(t, sections.get(t.name))
        b.paragraph(f"**Description:** {esc(desc)}")
        rows = []
        for c in t.columns:
            rows.append([code(c.name), code(_type_text(c)), _keys(t, c), _null(t, c),
                         _default_check(c), _description(t, c)])
        b.table(["Attribute Name", "Data Type", "Keys", "Nullability", "Default / Check",
                 "Business Description"], rows,
                widths=[1500, 1150, 1500, 900, 2350, 1650], small=True)
        # relationships
        b.label("Relationships")
        rel_items = []
        for fk, cols in _outgoing(t):
            rel_items.append(f"{code(', '.join(cols))} → {code(_fk_target(fk))}"
                             + (f" (ON DELETE {fk.on_delete})" if fk.on_delete else ""))
        inc = _incoming(tables, t)
        for ot, cols, fk in inc:
            rel_items.append(f"Referenced by {code(ot.full + '.' + ', '.join(cols))}")
        if rel_items:
            b.bullet_list(rel_items)
        else:
            b.paragraph(DASH)
        # table constraints
        tcs = [k for k in t.constraints if k.kind != "FOREIGN KEY"]
        if tcs:
            b.label("Table constraints")
            b.bullet_list([_constraint_text(k) for k in tcs])
        b.label("Indexes")
        if t.indexes:
            b.bullet_list([_index_text(ix) for ix in t.indexes])
        else:
            b.paragraph(DASH)
        if t.triggers:
            b.label("Triggers")
            b.bullet_list([code(x) for x in t.triggers])
        srcs = [f"{sql_rel} (columns, constraints, indexes)"] + dsrc
        cite(b, *srcs)

    # ------------------------------------------------------------------ ERD
    b.heading(1, "3. Entity Relationship Diagrams")
    b.heading(2, "3.1. Conceptual Entity Relationship Diagram")
    b.figure("Conceptual entity relationship diagram", sql_rel)
    b.heading(2, "3.2. Logical Entity Relationship Diagram")
    b.figure("Logical entity relationship diagram", sql_rel)

    b.finish_toc()
    b.save(out_path)
    return b.gaps
