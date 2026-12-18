"""Helpers shared by the data-model and API specification builders."""
from __future__ import annotations

import re

from . import sources as src
from .style import TEXT_W, DocBuilder

PROJECT = "GoBox Self-Storage System"
PLACE_LINE = "– Ho Chi Minh City, Fall 2026 –"
TEAM = (
    ("Backend 1", "DungShunNguyen"),
    ("Backend 2", "HTnguyen91"),
    ("Frontend 1", "zaris0406"),
    ("Frontend 2", "ngochan0120"),
    ("Tester", "ThachTheStone"),
)
DASH = "—"


def esc(text) -> str:
    """Escape text so the inline-markdown parser shows it literally."""
    return re.sub(r"([\\`*\[\]<>])", r"\\\1", str(text))


def code(text) -> str:
    """Inline code span (the parser has no escape inside code spans)."""
    text = str(text).replace("`", "'").replace("\n", " ")
    return f"`{text}`" if text else DASH


def front_matter(b: DocBuilder, doc_title: str, reason: str, *, subject: str):
    """Cover, Record of Changes, Project Team and the TOC anchor, as in the SRS."""
    b.set_properties(f"{PROJECT} - {doc_title}", src.srs_date(), subject=subject)
    b.cover(src.LOGO, PROJECT, doc_title, PLACE_LINE)
    b.front_heading("Record of Changes")
    b.table(["Name", "Date", "Reason For Changes", "Version"],
            [["GoBox team", src.srs_info()["Date"], reason, "1.0"]],
            widths=[1250, 1150, 5700, 950])
    b.front_heading("Project Team")
    b.table(["Role", "GitHub account"], [[r, code(a)] for r, a in TEAM], widths=[3000, 6050])
    b.toc_anchor()
    b.footer_page_number()


def cite(b: DocBuilder, *sources: str):
    """Italic one-line source citation under a section."""
    b.note("Source: " + "; ".join(esc(s) for s in sources) + ".")


def kv_table(b: DocBuilder, rows, *, widths=(1900, TEXT_W - 1900), small=True):
    """Two-column key/value table without a header shading row (first row is the key)."""
    return b.table(["Item", "Value"], rows, widths=list(widths), small=small)
