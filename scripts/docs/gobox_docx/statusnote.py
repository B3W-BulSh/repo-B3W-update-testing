"""Provenance line for requirement statuses copied from docs/SRS.md section 9.

The SRS records when its statuses were checked ("checked on `dev` (`206fe44`, 14/12/2026)").
The commit and the date are read from the SRS text at build time, so the line follows
the SRS when it is updated."""
from __future__ import annotations

import re
from functools import lru_cache

from . import sources as src

_RE = re.compile(r"status checked on `dev` \(`([0-9a-f]{7,40})`,\s*(\d{2}/\d{2}/\d{4})\)")


@lru_cache(maxsize=None)
def srs_status_check() -> tuple[str, str]:
    """(commit, date) of the status check recorded in SRS section 9."""
    m = _RE.search(src.read(src.SRS_MD))
    if not m:
        raise ValueError("docs/SRS.md no longer says 'status checked on `dev` (`<commit>`, <date>)'")
    return m.group(1), m.group(2)


def status_note_text() -> str:
    commit, date = srs_status_check()
    return (f"Statuses are copied from docs/SRS.md section 9, which records them as checked on dev "
            f"{commit} ({date}). This document does not re-verify them.")


def status_note(b) -> None:
    b.note(status_note_text())
