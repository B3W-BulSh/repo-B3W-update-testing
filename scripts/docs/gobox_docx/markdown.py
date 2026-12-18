"""Minimal markdown reader for the GoBox documentation set.

It understands only what docs/SRS.md, docs/DB_SCHEMA.md and
docs/ROLES_AND_PERMISSIONS.md use: ATX headings, paragraphs, bullet and
numbered lists (one nesting level), pipe tables, fenced code blocks,
blockquotes and the inline forms **bold**, *italic*, `code`, links and <br>.
Anything else is kept as plain text and reported in ``Document.warnings``.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

# --------------------------------------------------------------------------
# Symbols: status marks are mapped to words, every other pictograph is removed
# --------------------------------------------------------------------------
SYMBOL_WORDS = {
    "✅": "[Exists]",    # white heavy check mark
    "◐": "[Partial]",   # circle with left half black
    "○": "[Proposed]",  # white circle
    "\U0001f7e1": "[Partial]",  # yellow circle
    "❌": "[Missing]",   # cross mark
    "✔": "Yes",         # heavy check mark (permission matrix)
}

# Ranges treated as emoji / pictographs. Shared with the tests.
EMOJI_RANGES = (
    (0x1F000, 0x1FAFF),  # pictographs, emoticons, symbols, transport, flags
    (0x2300, 0x23FF),    # misc technical (watch, hourglass, ...)
    (0x25A0, 0x25FF),    # geometric shapes
    (0x2600, 0x27BF),    # misc symbols and dingbats
    (0x2B00, 0x2BFF),    # misc symbols and arrows (stars, squares)
    (0xFE00, 0xFE0F),    # variation selectors
    (0x200D, 0x200D),    # zero width joiner
    (0x20E3, 0x20E3),    # combining enclosing keycap
)
_FORBIDDEN_RANGES = EMOJI_RANGES
_ALWAYS_FORBIDDEN = "✅◐○"


def is_pictograph(ch: str) -> bool:
    cp = ord(ch)
    return any(lo <= cp <= hi for lo, hi in _FORBIDDEN_RANGES)


def clean_symbols(text: str) -> str:
    """Map status symbols to words and strip any other emoji or pictograph."""
    for sym, word in SYMBOL_WORDS.items():
        text = text.replace(sym, word)
    # "[Exists] **Exists:**" -> "**Exists:**" (the legend repeats the word)
    text = re.sub(r"\[(Exists|Partial|Proposed)\]\s*(\*\*)\1", r"\2\1", text)
    text = "".join(ch for ch in text if not is_pictograph(ch))
    return text


# --------------------------------------------------------------------------
# Block model
# --------------------------------------------------------------------------
@dataclass
class Heading:
    level: int
    text: str


@dataclass
class Paragraph:
    text: str  # raw inline markdown; source line breaks kept as "\n"


@dataclass
class ListItem:
    text: str
    children: list["ListItem"] = field(default_factory=list)


@dataclass
class ListBlock:
    ordered: bool
    items: list[ListItem]


@dataclass
class Table:
    header: list[str]
    aligns: list[str]  # "left" | "center" | "right"
    rows: list[list[str]]


@dataclass
class Code:
    lang: str
    text: str


@dataclass
class Quote:
    text: str


@dataclass
class Document:
    blocks: list
    warnings: list[str] = field(default_factory=list)


# --------------------------------------------------------------------------
# Inline
# --------------------------------------------------------------------------
@dataclass
class Run:
    text: str = ""
    bold: bool = False
    italic: bool = False
    code: bool = False
    br: bool = False


_BR_RE = re.compile(r"<br\s*/?>", re.I)


def parse_inline(text: str, warnings: list[str] | None = None,
                 _bold: bool = False, _italic: bool = False) -> list[Run]:
    """Parse inline markdown into runs. Source newlines become spaces."""
    text = clean_symbols(text).replace("\n", " ")
    runs: list[Run] = []
    buf: list[str] = []

    def flush():
        if buf:
            runs.append(Run("".join(buf), _bold, _italic))
            buf.clear()

    i, n = 0, len(text)
    while i < n:
        ch = text[i]
        m = _BR_RE.match(text, i)
        if m:
            flush()
            runs.append(Run(br=True))
            i = m.end()
            continue
        if ch == "\\" and i + 1 < n and text[i + 1] in "\\`*_{}[]()#+-.!|<>":
            buf.append(text[i + 1])
            i += 2
            continue
        if ch == "`":
            j = text.find("`", i + 1)
            if j > i:
                flush()
                runs.append(Run(text[i + 1:j], _bold, _italic, code=True))
                i = j + 1
                continue
        if ch == "[":
            m = re.compile(r"\[([^\]]*)\]\(([^)]*)\)").match(text, i)
            if m:
                flush()
                runs.extend(parse_inline(m.group(1), warnings, _bold, _italic))
                i = m.end()
                continue
        if text.startswith("**", i):
            j = text.find("**", i + 2)
            if j > i + 1:
                flush()
                runs.extend(parse_inline(text[i + 2:j], warnings, True, _italic))
                i = j + 2
                continue
        if ch == "*":
            j = i + 1
            while j < n and not (text[j] == "*" and text[j - 1] != "\\"):
                j += 1
            if j < n and j > i + 1 and text[i + 1] != " ":
                flush()
                runs.extend(parse_inline(text[i + 1:j], warnings, _bold, True))
                i = j + 1
                continue
        if ch == "<" and re.match(r"</?[A-Za-z][^>]*>", text[i:]):
            m = re.match(r"</?[A-Za-z][^>]*>", text[i:])
            if warnings is not None:
                warnings.append(f"unsupported inline HTML kept as text: {m.group(0)}")
        buf.append(ch)
        i += 1
    flush()
    # merge adjacent runs with the same formatting
    merged: list[Run] = []
    for r in runs:
        p = merged[-1] if merged else None
        if (p and not r.br and not p.br and not r.code and not p.code
                and (p.bold, p.italic) == (r.bold, r.italic)):
            p.text += r.text
        else:
            merged.append(r)
    return merged


def plain_text(text: str) -> str:
    """Inline markdown flattened to plain text (line breaks become spaces)."""
    return "".join(" " if r.br else r.text for r in parse_inline(text)).strip()


# --------------------------------------------------------------------------
# Blocks
# --------------------------------------------------------------------------
_HEADING_RE = re.compile(r"^(#{1,6})\s+(.*?)\s*#*\s*$")
_LIST_RE = re.compile(r"^(\s*)([-*+]|\d+[.)])\s+(.*)$")
_FENCE_RE = re.compile(r"^\s*(```|~~~)\s*([\w-]*)\s*$")
_SEP_CELL_RE = re.compile(r"^\s*:?-{1,}:?\s*$")


def split_row(line: str) -> list[str]:
    """Split a pipe-table row on unescaped pipes outside code spans."""
    line = line.strip()
    if line.startswith("|"):
        line = line[1:]
    if line.endswith("|") and not line.endswith("\\|"):
        line = line[:-1]
    cells, buf, in_code, i = [], [], False, 0
    while i < len(line):
        ch = line[i]
        if ch == "\\" and i + 1 < len(line) and line[i + 1] == "|":
            buf.append("|")
            i += 2
            continue
        if ch == "`":
            in_code = not in_code
        if ch == "|" and not in_code:
            cells.append("".join(buf).strip())
            buf = []
        else:
            buf.append(ch)
        i += 1
    cells.append("".join(buf).strip())
    return cells


def _is_sep_row(line: str) -> bool:
    if "|" not in line:
        return False
    cells = split_row(line)
    return bool(cells) and all(_SEP_CELL_RE.match(c) for c in cells)


def _align(cell: str) -> str:
    c = cell.strip()
    if c.startswith(":") and c.endswith(":"):
        return "center"
    if c.endswith(":"):
        return "right"
    return "left"


def _starts_block(line: str, nxt: str | None) -> bool:
    s = line.strip()
    if not s:
        return True
    if _HEADING_RE.match(s) or _FENCE_RE.match(line) or s.startswith(">"):
        return True
    if re.match(r"^(-{3,}|\*{3,}|_{3,})$", s):
        return True
    if _LIST_RE.match(line):
        return True
    if s.startswith("|") and nxt is not None and _is_sep_row(nxt):
        return True
    return False


def parse(md: str) -> Document:
    lines = md.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    doc = Document(blocks=[])
    blocks, warns = doc.blocks, doc.warnings
    i, n = 0, len(lines)
    while i < n:
        line = lines[i]
        s = line.strip()
        nxt = lines[i + 1] if i + 1 < n else None
        if not s:
            i += 1
            continue
        m = _FENCE_RE.match(line)
        if m:
            fence, lang = m.group(1), m.group(2)
            i += 1
            body = []
            while i < n and not lines[i].strip().startswith(fence):
                body.append(lines[i])
                i += 1
            i += 1
            blocks.append(Code(lang, "\n".join(body)))
            continue
        m = _HEADING_RE.match(s)
        if m:
            blocks.append(Heading(len(m.group(1)), m.group(2)))
            i += 1
            continue
        if re.match(r"^(-{3,}|\*{3,}|_{3,})$", s):
            i += 1
            continue
        if s.startswith("|") and nxt is not None and _is_sep_row(nxt):
            header = split_row(line)
            aligns = [_align(c) for c in split_row(nxt)]
            i += 2
            rows = []
            while i < n and lines[i].strip().startswith("|"):
                row = split_row(lines[i])
                if len(row) != len(header):
                    warns.append(f"table row has {len(row)} cells, header has {len(header)}: {row[0][:40]!r}")
                    row = (row + [""] * len(header))[:len(header)]
                rows.append(row)
                i += 1
            blocks.append(Table(header, aligns, rows))
            continue
        if s.startswith(">"):
            buf = []
            while i < n and lines[i].strip().startswith(">"):
                buf.append(lines[i].strip()[1:].strip())
                i += 1
            text = " ".join(b for b in buf if b)
            if text.startswith("[!"):
                warns.append(f"GitHub alert marker kept as text: {text[:30]!r}")
            blocks.append(Quote(text))
            continue
        m = _LIST_RE.match(line)
        if m:
            blocks.append(_parse_list(lines, i, warns))
            i = _list_end(lines, i)
            continue
        buf = [s]
        i += 1
        while i < n and not _starts_block(lines[i], lines[i + 1] if i + 1 < n else None):
            buf.append(lines[i].strip())
            i += 1
        blocks.append(Paragraph("\n".join(buf)))
    return doc


def _list_end(lines: list[str], i: int) -> int:
    n = len(lines)
    first = _LIST_RE.match(lines[i])
    base = len(first.group(1).replace("\t", "    "))
    ordered = first.group(2)[0].isdigit()

    def same_list(ln: str) -> bool:
        m = _LIST_RE.match(ln)
        if not m:
            return False
        indent = len(m.group(1).replace("\t", "    "))
        return indent > base or m.group(2)[0].isdigit() == ordered

    j = i
    while j < n:
        ln = lines[j]
        if not ln.strip():
            # a blank line continues the list only if the next line is an item of it
            k = j + 1
            while k < n and not lines[k].strip():
                k += 1
            if k < n and same_list(lines[k]):
                j = k
                continue
            break
        if _LIST_RE.match(ln):
            if not same_list(ln):
                break
            j += 1
            continue
        if ln.startswith((" ", "\t")):
            j += 1
            continue
        break
    return j


def _parse_list(lines: list[str], start: int, warns: list[str]) -> ListBlock:
    end = _list_end(lines, start)
    first = _LIST_RE.match(lines[start])
    ordered = first.group(2)[0].isdigit()
    items: list[ListItem] = []
    base = len(first.group(1).replace("\t", "    "))
    for ln in lines[start:end]:
        if not ln.strip():
            continue
        m = _LIST_RE.match(ln)
        if m:
            indent = len(m.group(1).replace("\t", "    "))
            item = ListItem(m.group(3).strip())
            if indent > base and items:
                if items[-1].children and indent > base + 4:
                    warns.append(f"list deeper than two levels flattened: {item.text[:40]!r}")
                items[-1].children.append(item)
            else:
                items.append(item)
        elif items:  # continuation line
            target = items[-1].children[-1] if items[-1].children else items[-1]
            target.text += " " + ln.strip()
    return ListBlock(ordered, items)


# --------------------------------------------------------------------------
# Sections
# --------------------------------------------------------------------------
_NUM_RE = re.compile(r"^(\d+(?:\.\d+)*)\.?(?:\s|$)")
_NUM_QUERY_RE = re.compile(r"^\d+(?:\.\d+)*\.?$")


def heading_number(text: str) -> str | None:
    m = _NUM_RE.match(text.strip())
    return m.group(1) if m else None


def find_heading(blocks: list, key: str) -> int:
    """Index of the heading matching ``key`` (a number like "4.1" or text)."""
    key = key.strip()
    is_num = bool(_NUM_QUERY_RE.match(key))
    qnum = key.rstrip(".")
    for idx, b in enumerate(blocks):
        if not isinstance(b, Heading):
            continue
        if is_num:
            if heading_number(b.text) == qnum:
                return idx
        else:
            t = b.text.strip().lower()
            if key.lower() in (t, _NUM_RE.sub("", t).strip()):
                return idx
    if not is_num:
        for idx, b in enumerate(blocks):
            if isinstance(b, Heading) and _NUM_RE.sub("", b.text.strip().lower()).strip().startswith(key.lower()):
                return idx
    raise KeyError(f"heading not found: {key!r}")


def section(md_or_blocks, key: str) -> list:
    """Blocks under a heading (heading excluded) up to the next heading of the
    same or a higher level."""
    blocks = parse(md_or_blocks).blocks if isinstance(md_or_blocks, str) else md_or_blocks
    idx = find_heading(blocks, key)
    level = blocks[idx].level
    out = []
    for b in blocks[idx + 1:]:
        if isinstance(b, Heading) and b.level <= level:
            break
        out.append(b)
    return out


def heading_block(md_or_blocks, key: str) -> Heading:
    blocks = parse(md_or_blocks).blocks if isinstance(md_or_blocks, str) else md_or_blocks
    return blocks[find_heading(blocks, key)]
