"""Parser for the CREATE TABLE / CREATE INDEX / trigger statements of the clean-install
SQL script (database/GoBox_SQLServer_CleanInstall.sql).

It understands the subset of T-SQL the script uses: column definitions with inline
IDENTITY / NULL / DEFAULT / PRIMARY KEY / UNIQUE / REFERENCES / CHECK / CONSTRAINT,
computed columns (``AS (...) PERSISTED``), table-level PRIMARY KEY / UNIQUE / CHECK /
FOREIGN KEY, and ``--`` comments.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

from . import sources as src


@dataclass
class Fk:
    cols: list[str]
    ref_schema: str
    ref_table: str
    ref_cols: list[str]
    on_delete: str = ""
    name: str = ""


@dataclass
class Column:
    name: str
    type: str = ""
    nullable: bool | None = None  # None = not stated
    identity: str = ""
    default: str = ""
    computed: str = ""
    checks: list[str] = field(default_factory=list)
    pk: bool = False
    unique: bool = False
    fk: Fk | None = None
    comment: str = ""


@dataclass
class Constraint:
    kind: str  # PRIMARY KEY | UNIQUE | CHECK | FOREIGN KEY
    cols: list[str]
    expr: str = ""
    name: str = ""
    fk: Fk | None = None


@dataclass
class Index:
    name: str
    unique: bool
    schema: str
    table: str
    cols: str
    where: str = ""
    include: str = ""


@dataclass
class Table:
    schema: str
    name: str
    columns: list[Column] = field(default_factory=list)
    constraints: list[Constraint] = field(default_factory=list)
    indexes: list[Index] = field(default_factory=list)
    triggers: list[str] = field(default_factory=list)

    @property
    def full(self) -> str:
        return f"{self.schema}.{self.name}"

    def column(self, name: str) -> Column:
        return next(c for c in self.columns if c.name == name)

    def pk_cols(self) -> list[str]:
        for c in self.constraints:
            if c.kind == "PRIMARY KEY":
                return c.cols
        return [c.name for c in self.columns if c.pk]


# ---------------------------------------------------------------------------
def _blank_block_comments(sql: str) -> str:
    return re.sub(r"/\*.*?\*/", lambda m: re.sub(r"[^\n]", " ", m.group(0)), sql, flags=re.S)


def _scan_body(text: str, start: int):
    """``text[start]`` is "(". Return (end_index_after_paren, items) where items is a list of
    (item_text, [comments])."""
    assert text[start] == "("
    depth, i, n = 0, start, len(text)
    items: list[list] = []
    cur: list[str] = []
    cur_comments: list[str] = []
    last_comma_line = -1
    line = text.count("\n", 0, start)

    def flush():
        items.append(["".join(cur).strip(), cur_comments[:]])
        cur.clear()
        cur_comments.clear()

    while i < n:
        ch = text[i]
        if ch == "\n":
            line += 1
        if ch == "'":
            j = i + 1
            while j < n:
                if text[j] == "'":
                    if j + 1 < n and text[j + 1] == "'":
                        j += 2
                        continue
                    break
                j += 1
            cur.append(text[i:j + 1])
            i = j + 1
            continue
        if text.startswith("--", i):
            j = text.find("\n", i)
            j = n if j < 0 else j
            comment = text[i + 2:j].strip()
            if not "".join(cur).strip() and line == last_comma_line and items:
                items[-1][1].append(comment)  # trailing comment after the comma
            else:
                cur_comments.append(comment)
            i = j
            continue
        if ch == "(":
            depth += 1
            if depth > 1:
                cur.append(ch)
        elif ch == ")":
            depth -= 1
            if depth == 0:
                flush()
                return i + 1, [(t, c) for t, c in items if t]
            cur.append(ch)
        elif ch == "," and depth == 1:
            flush()
            last_comma_line = line
        else:
            cur.append(ch)
        i += 1
    raise ValueError("unbalanced parentheses in CREATE TABLE")


def _balanced(s: str, i: int) -> int:
    """index after the parenthesis group that starts at s[i]."""
    assert s[i] == "("
    depth = 0
    j = i
    while j < len(s):
        if s[j] == "'":
            j = s.index("'", j + 1)
        elif s[j] == "(":
            depth += 1
        elif s[j] == ")":
            depth -= 1
            if depth == 0:
                return j + 1
        j += 1
    raise ValueError("unbalanced: " + s)


def _ident(s: str) -> str:
    return s.strip().strip("[]")


def _cols(s: str) -> list[str]:
    return [_ident(x.split()[0]) for x in s.split(",") if x.strip()]


_REF_RE = re.compile(r"REFERENCES\s+(?:\[?(\w+)\]?\.)?\[?(\w+)\]?\s*\(([^)]*)\)"
                     r"(?:\s+ON\s+DELETE\s+(CASCADE|NO\s+ACTION|SET\s+NULL))?", re.I)


def _fk_from(m, cols, name="") -> Fk:
    return Fk(cols, (m.group(1) or "core").lower(), m.group(2).lower(),
              [c.lower() for c in _cols(m.group(3))],
              re.sub(r"\s+", " ", (m.group(4) or "")).upper(), name)


def _parse_default(s: str, i: int) -> tuple[str, int]:
    while s[i] == " ":
        i += 1
    if s[i] == "(":
        j = _balanced(s, i)
        return s[i:j], j
    m = re.compile(r"N?'(?:[^']|'')*'").match(s, i)
    if m:
        return m.group(0), m.end()
    m = re.compile(r"[\w.\-]+").match(s, i)
    j = m.end()
    if j < len(s) and s[j] == "(":
        j = _balanced(s, j)
    return s[i:j], j


_TYPE_RE = re.compile(r"(\w+)(\s*\([^)]*\))?")


def _parse_column(text: str) -> Column:
    text = re.sub(r"\s+", " ", text)
    m = re.match(r"\[?(\w+)\]?\s+", text)
    col = Column(_ident(m.group(1)))
    rest = text[m.end():]
    if re.match(r"AS\s*\(", rest, re.I):
        j = _balanced(rest, rest.index("("))
        col.computed = "AS " + rest[rest.index("("):j]
        if re.match(r"\s*PERSISTED", rest[j:], re.I):
            col.computed += " PERSISTED"
        col.type = "computed"
        col.default = ""
        return col
    tm = _TYPE_RE.match(rest)
    col.type = re.sub(r"\s+", "", tm.group(0))
    s = rest[tm.end():]
    i, pending_name = 0, ""
    while i < len(s):
        if s[i] == " ":
            i += 1
            continue
        low = s[i:].lower()
        if low.startswith("identity"):
            j = _balanced(s, s.index("(", i))
            col.identity = "IDENTITY" + re.sub(r"\s+", "", s[s.index("(", i):j])
            i = j
        elif low.startswith("not null"):
            col.nullable, i = False, i + 8
        elif low.startswith("null"):
            col.nullable, i = True, i + 4
        elif low.startswith("default"):
            col.default, i = _parse_default(s, i + 7)
        elif low.startswith("constraint"):
            m2 = re.match(r"constraint\s+\[?(\w+)\]?", s[i:], re.I)
            pending_name = m2.group(1)
            i += m2.end()
        elif low.startswith("primary key"):
            col.pk, i = True, i + 11
        elif low.startswith("unique"):
            col.unique, i = True, i + 6
        elif low.startswith("references"):
            m2 = _REF_RE.match(s, i)
            col.fk = _fk_from(m2, [col.name], pending_name)
            i = m2.end()
        elif low.startswith("check"):
            j = _balanced(s, s.index("(", i))
            col.checks.append(re.sub(r"\s+", " ", s[s.index("(", i) + 1:j - 1]).strip())
            i = j
        elif low.startswith("collate"):
            m2 = re.match(r"collate\s+\w+", s[i:], re.I)
            i += m2.end()
        else:
            raise ValueError(f"cannot parse column definition: {text!r} at {s[i:]!r}")
    return col


def _parse_constraint(text: str) -> Constraint:
    text = re.sub(r"\s+", " ", text)
    name = ""
    m = re.match(r"CONSTRAINT\s+\[?(\w+)\]?\s+", text, re.I)
    if m:
        name, text = m.group(1), text[m.end():]
    up = text.upper()
    if up.startswith("PRIMARY KEY") or up.startswith("UNIQUE"):
        kind = "PRIMARY KEY" if up.startswith("PRIMARY") else "UNIQUE"
        i = text.index("(")
        return Constraint(kind, _cols(text[i + 1:_balanced(text, i) - 1]), name=name)
    if up.startswith("CHECK"):
        i = text.index("(")
        return Constraint("CHECK", [], text[i + 1:_balanced(text, i) - 1].strip(), name)
    if up.startswith("FOREIGN KEY"):
        i = text.index("(")
        j = _balanced(text, i)
        cols = _cols(text[i + 1:j - 1])
        m2 = _REF_RE.search(text, j)
        return Constraint("FOREIGN KEY", cols, name=name, fk=_fk_from(m2, cols, name))
    raise ValueError(f"cannot parse table constraint: {text!r}")


_CREATE_RE = re.compile(r"CREATE\s+TABLE\s+\[?(\w+)\]?\.\[?(\w+)\]?\s*\(", re.I)
_INDEX_RE = re.compile(r"CREATE\s+(UNIQUE\s+)?(?:NONCLUSTERED\s+)?INDEX\s+\[?(\w+)\]?\s+ON\s+"
                       r"\[?(\w+)\]?\.\[?(\w+)\]?\s*\(([^)]*)\)\s*"
                       r"(?:INCLUDE\s*\(([^)]*)\)\s*)?(?:WHERE\s+([^;]*?))?;", re.I | re.S)
_TRIGGER_RE = re.compile(r"CREATE\s+(?:OR\s+ALTER\s+)?TRIGGER\s+\[?(\w+)\]?\.\[?(\w+)\]?\s+ON\s+"
                         r"\[?(\w+)\]?\.\[?(\w+)\]?", re.I)


def _code_only(sql: str, m_start: int) -> bool:
    """True if the match is not inside a ``--`` line comment."""
    ls = sql.rfind("\n", 0, m_start) + 1
    return "--" not in sql[ls:m_start]


def parse_tables(sql: str | None = None) -> list[Table]:
    """Every table of the script, in script order, with its indexes and triggers."""
    sql = _blank_block_comments(sql if sql is not None else src.read(src.CLEAN_SQL))
    tables: dict[tuple[str, str], Table] = {}
    for m in _CREATE_RE.finditer(sql):
        if not _code_only(sql, m.start()):
            continue
        schema, name = m.group(1).lower(), m.group(2).lower()
        end, items = _scan_body(sql, m.end() - 1)
        t = Table(schema, name)
        for text, comments in items:
            head = re.sub(r"\s+", " ", text).upper()
            if re.match(r"(CONSTRAINT\s+\S+\s+)?(PRIMARY KEY|UNIQUE|CHECK|FOREIGN KEY)\b\s*(\(|$)", head):
                t.constraints.append(_parse_constraint(text))
            else:
                c = _parse_column(text)
                c.comment = " ".join(x for x in comments if x)
                t.columns.append(c)
        tables[(schema, name)] = t
    for m in _INDEX_RE.finditer(sql):
        if not _code_only(sql, m.start()):
            continue
        key = (m.group(3).lower(), m.group(4).lower())
        if key in tables:
            tables[key].indexes.append(Index(
                m.group(2), bool(m.group(1)), key[0], key[1],
                re.sub(r"\s+", " ", m.group(5)).strip(),
                re.sub(r"\s+", " ", m.group(7) or "").strip(),
                re.sub(r"\s+", " ", m.group(6) or "").strip()))
    for m in _TRIGGER_RE.finditer(sql):
        if not _code_only(sql, m.start()):
            continue
        key = (m.group(3).lower(), m.group(4).lower())
        if key in tables and m.group(2) not in tables[key].triggers:
            tables[key].triggers.append(m.group(2))
    return list(tables.values())
