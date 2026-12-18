"""Repo paths and helpers that read the source files of the documents."""
from __future__ import annotations

import re
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path

from . import markdown as md

ROOT = Path(__file__).resolve().parents[3]
DOCS = ROOT / "docs"
DELIVERABLES = DOCS / "deliverables"
ASSETS = Path(__file__).resolve().parents[1] / "assets"
LOGO = ASSETS / "fpt-university-logo.png"

SRS_MD = DOCS / "SRS.md"
DB_SCHEMA_MD = DOCS / "DB_SCHEMA.md"
ROLES_MD = DOCS / "ROLES_AND_PERMISSIONS.md"
APP_ROUTES = ROOT / "frontend" / "src" / "routes" / "AppRoutes.jsx"
CLEAN_SQL = ROOT / "database" / "GoBox_SQLServer_CleanInstall.sql"
BACKEND = ROOT / "backend"


def rel(path: Path) -> str:
    """Repo-relative path with forward slashes, for citations in documents."""
    return path.resolve().relative_to(ROOT).as_posix()


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8").replace("\r\n", "\n")


@lru_cache(maxsize=None)
def load_md(path: Path) -> md.Document:
    return md.parse(read(path))


def srs() -> md.Document:
    return load_md(SRS_MD)


def srs_section(key: str) -> list:
    return md.section(srs().blocks, key)


def srs_heading(key: str) -> md.Heading:
    return md.heading_block(srs().blocks, key)


# --------------------------------------------------------------------------
# SRS facts
# --------------------------------------------------------------------------
def srs_info() -> dict[str, str]:
    """Rows of the document information table at the top of SRS.md."""
    for b in srs().blocks:
        if isinstance(b, md.Table) and b.header[:2] == ["Item", "Value"]:
            return {md.plain_text(r[0]): md.plain_text(r[1]) for r in b.rows}
    raise ValueError("document information table not found in SRS.md")


def srs_date() -> datetime:
    """The SRS "Date" field (dd/mm/yyyy) as an aware UTC datetime."""
    d = datetime.strptime(srs_info()["Date"], "%d/%m/%Y")
    return d.replace(tzinfo=timezone.utc)


def srs_revisions() -> list[list[str]]:
    for b in srs().blocks:
        if isinstance(b, md.Table) and b.header[:3] == ["Version", "Date", "Description"]:
            return b.rows
    raise ValueError("revision history table not found in SRS.md")


_ID_RE = re.compile(r"^(?:FR|NFR|BR|UC)-[A-Z0-9]+(?:-[A-Z0-9]+)*$")


def srs_ids() -> dict[str, str]:
    """Every FR-/NFR-/BR-/UC- ID that starts a table row of SRS.md -> plain text of
    the second cell (requirement / rule / use case text)."""
    out: dict[str, str] = {}
    for b in srs().blocks:
        if isinstance(b, md.Table):
            for row in b.rows:
                key = md.plain_text(row[0])
                if _ID_RE.match(key):
                    out[key] = md.plain_text(row[1])
    return out


def first_sentence(text: str, limit: int = 260) -> str:
    m = re.search(r"(?<=[a-z0-9)`])\.(?:\s|$)", text)
    s = text[: m.end()].strip() if m else text
    if len(s) > limit:
        s = s[: limit - 3].rstrip() + "..."
    return s


# --------------------------------------------------------------------------
# Frontend routes
# --------------------------------------------------------------------------
_LAYOUT_TAGS = {"AdminLayouts", "StaffLayouts", "CustomerLayouts", "RequireAuth"}
_ROUTE_RE = re.compile(r'<Route\s+path="([^"]+)"\s+element=\{(.+)\}\s*/>')


def parse_routes() -> list[dict]:
    """Every <Route path=... element=...> of AppRoutes.jsx, in file order."""
    routes = []
    for line in read(APP_ROUTES).split("\n"):
        m = _ROUTE_RE.search(line)
        if not m:
            continue
        path, expr = m.group(1), m.group(2)
        tags = re.findall(r"<([A-Z]\w*)", expr)
        kind, target, component, props = "component", "", "", []
        if "RouteAlias" in tags:
            kind, target = "alias", re.search(r'to="([^"]+)"', expr).group(1)
        elif "Navigate" in tags:
            kind, target = "redirect", re.search(r'to="([^"]+)"', expr).group(1)
        else:
            component = next((t for t in tags if t not in _LAYOUT_TAGS), tags[0] if tags else "?")
            tag = re.search(rf"<{component}\b([^>]*?)/?>", expr)
            # a conditional element (a ? <A/> : <B/>) has no single set of props
            attrs = tag.group(1) if tag and " ? " not in expr else ""
            for am in re.finditer(r'(\w+)(?:="([^"]*)")?', attrs):
                if am.group(1) == "key":
                    continue
                props.append(f"{am.group(1)}={am.group(2)}" if am.group(2) is not None else am.group(1))
        routes.append({"path": path, "kind": kind, "target": target,
                       "component": component, "props": props})
    return routes


def route_area(path: str) -> str:
    for prefix, area in (("/customer", "Customer"), ("/staff", "Staff"),
                         ("/manager", "Facility Manager"), ("/ops", "Business Operations"),
                         ("/admin/", "Admin"), ("/account", "Account (any signed-in user)")):
        if path.startswith(prefix):
            return area
    return "Public"


# --------------------------------------------------------------------------
# Database
# --------------------------------------------------------------------------
_TABLE_RE = re.compile(r"CREATE\s+TABLE\s+\[?(\w+)\]?\.\[?(\w+)\]?", re.I)
_VIEW_RE = re.compile(r"CREATE\s+(?:OR\s+ALTER\s+)?VIEW\s+\[?(\w+)\]?\.\[?(\w+)\]?", re.I)
_SCHEMA_RE = re.compile(r"CREATE\s+SCHEMA\s+\[?(\w+)\]?", re.I)


def sql_objects() -> dict:
    """Schemas, tables and views created by the clean-install script."""
    sql = read(CLEAN_SQL)
    schemas = list(dict.fromkeys(m.group(1).lower() for m in _SCHEMA_RE.finditer(sql)))
    tables = list(dict.fromkeys((m.group(1).lower(), m.group(2).lower()) for m in _TABLE_RE.finditer(sql)))
    views = list(dict.fromkeys((m.group(1).lower(), m.group(2).lower()) for m in _VIEW_RE.finditer(sql)))
    return {"schemas": schemas, "tables": tables, "views": views}


def _variants(name: str) -> set[str]:
    s = re.sub(r"[_\s]", "", name).lower()
    out = {s}
    if s.endswith("ies"):
        out.add(s[:-3] + "y")
    if s.endswith("es"):
        out.add(s[:-2])
    if s.endswith("s"):
        out.add(s[:-1])
    return out


def srs_entity_groups() -> dict[str, str]:
    """Normalised entity name -> group, from the SRS section 7 entity table."""
    out: dict[str, str] = {}
    for b in srs_section("7"):
        if isinstance(b, md.Table) and b.header[:2] == ["Group", "Entities"]:
            for group, ents in b.rows:
                for ent in re.split(r",\s*", md.plain_text(ents)):
                    ent = re.sub(r"\s*\(.*", "", ent).strip()
                    if re.match(r"^[A-Z][A-Za-z]+$", ent):
                        out[re.sub(r"[_\s]", "", ent).lower()] = md.plain_text(group)
    return out


def table_entity_group(table: str) -> str | None:
    groups = srs_entity_groups()
    for v in _variants(table):
        if v in groups:
            return groups[v]
    return None


def db_schema_sections() -> dict[str, str]:
    """table name -> DB_SCHEMA.md section number (e.g. "3.2") from the headings of
    section 3 that list `[core].[table]` names."""
    out: dict[str, str] = {}
    for b in load_md(DB_SCHEMA_MD).blocks:
        if isinstance(b, md.Heading) and b.level == 3:
            num = md.heading_number(b.text)
            if not num or not num.startswith("3."):
                continue
            for t in re.findall(r"\[core\]\.\[(\w+)\]", b.text):
                out.setdefault(t.lower(), num)
    return out


# --------------------------------------------------------------------------
# Backend: hosted services, webhooks, hubs
# --------------------------------------------------------------------------
def _non_test_cs() -> list[Path]:
    return [p for p in sorted(BACKEND.rglob("*.cs"))
            if "SelfStorageSystem.Tests" not in p.parts and "obj" not in p.parts and "bin" not in p.parts]


def _xml_summary(text: str, before_index: int) -> str:
    chunk = text[:before_index]
    m = None
    for m in re.finditer(r"/// <summary>(.*?)</summary>", chunk, re.S):
        pass
    if not m or chunk[m.end():].strip().count("\n") > 3:
        return ""
    body = re.sub(r"^\s*///", "", m.group(1), flags=re.M)
    return re.sub(r"\s+", " ", body).strip()


def hosted_services() -> list[dict]:
    out = []
    for p in _non_test_cs():
        text = read(p)
        for m in re.finditer(r"class\s+(\w+)[^{;]*?:\s*(?:[^{]*?\b)?(BackgroundService|IHostedService)\b", text):
            out.append({"name": m.group(1), "kind": m.group(2), "file": rel(p),
                        "summary": _xml_summary(text, m.start())})
    return out


def webhook_endpoints() -> list[dict]:
    out = []
    for p in _non_test_cs():
        if not p.name.endswith("Controller.cs"):
            continue
        text = read(p)
        cm = re.search(r'\[Route\("([^"]*)"\)\]\s*(?:public\s+)?(?:sealed\s+)?class', text)
        prefix = cm.group(1) if cm else ""
        for m in re.finditer(r'\[Http(Post|Put|Get)\("([^"]*)"\)\]', text):
            full = "/".join(x for x in (prefix, m.group(2)) if x)
            if "webhook" in full.lower():
                out.append({"method": m.group(1).upper(), "route": "/" + full.lstrip("/"),
                            "file": rel(p), "controller": p.stem})
    return out


def signalr_hubs() -> list[dict]:
    out = []
    for p in _non_test_cs():
        text = read(p)
        for m in re.finditer(r'MapHub<([\w.]+)>\("([^"]+)"\)', text):
            out.append({"name": m.group(1).split(".")[-1], "route": m.group(2), "file": rel(p)})
    return out
