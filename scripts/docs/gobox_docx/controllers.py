"""Reads the ASP.NET Core controllers: route, authorization attributes and XML summary
of every action, so the API specification can state who may call each endpoint."""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from functools import lru_cache

from . import sources as src

CONTROLLERS = src.BACKEND / "SelfStorageSystem" / "Controllers"
HTTP_RE = re.compile(r'\[Http(Get|Post|Put|Delete|Patch)(?:\(\s*(?:"([^"]*)")?[^)]*\))?\]')
SIG_RE = re.compile(r"^    public\s+(?:async\s+)?[\w<>\[\],.? ]+?\s+(\w+)\s*\(", re.M)
CONST_RE = re.compile(r'\bconst\s+string\s+(\w+)\s*=\s*"([^"]*)"\s*;')


@dataclass
class AuthAttr:
    kind: str  # "authorize" | "anonymous"
    roles: list[str] = field(default_factory=list)
    policy: str = ""
    raw: str = ""
    level: str = "class"  # class | method


@dataclass
class Action:
    controller: str
    file: str
    line: int
    name: str
    method: str
    route: str
    attrs: list[AuthAttr]
    summary: str


@lru_cache(maxsize=1)
def _constants() -> dict[str, str]:
    """const string NAME = "value" from the Domain constants (class-qualified and bare names)."""
    out: dict[str, str] = {}
    for p in sorted((src.BACKEND / "SelfStorageSystem.Domain").rglob("*.cs")):
        text = src.read(p)
        for cm in re.finditer(r"(?:static\s+)?class\s+(\w+)\s*\{(.*?)\n\}", text, re.S):
            for m in CONST_RE.finditer(cm.group(2)):
                out[f"{cm.group(1)}.{m.group(1)}"] = m.group(2)
    return out


def _resolve(expr: str) -> str:
    """A C# string expression made of literals, constants and +."""
    consts = _constants()
    parts = []
    for tok in re.split(r"\s*\+\s*", expr.strip()):
        if tok.startswith('"'):
            parts.append(tok.strip('"'))
        else:
            if tok not in consts:
                raise KeyError(f"unresolved constant {tok!r}")
            parts.append(consts[tok])
    return "".join(parts)


def _auth_attrs(header: str, level: str) -> list[AuthAttr]:
    out = []
    for m in re.finditer(r"\[(Authorize|AllowAnonymous)(?:\(([^\]]*)\))?\]", header):
        if m.group(1) == "AllowAnonymous":
            out.append(AuthAttr("anonymous", raw=m.group(0), level=level))
            continue
        args = (m.group(2) or "").strip()
        roles, policy = [], ""
        rm = re.search(r"Roles\s*=\s*(.+?)(?:,\s*\w+\s*=|$)", args)
        if rm:
            roles = [r.strip() for r in _resolve(rm.group(1)).split(",") if r.strip()]
        pm = re.search(r"Policy\s*=\s*(.+?)(?:,\s*\w+\s*=|$)", args)
        if pm:
            policy = _resolve(pm.group(1))
        out.append(AuthAttr("authorize", roles, policy, m.group(0), level))
    return out


def _summary(header: str) -> str:
    m = re.search(r"<summary>(.*?)</summary>", header, re.S)
    if not m:
        return ""
    body = re.sub(r"^\s*///", "", m.group(1), flags=re.M)
    return re.sub(r"\s+", " ", body).strip()


def _param_end(text: str, i: int) -> int:
    """index after the ")" that closes the "(" at text[i]."""
    depth = 0
    for j in range(i, len(text)):
        if text[j] == "(":
            depth += 1
        elif text[j] == ")":
            depth -= 1
            if depth == 0:
                return j + 1
    return len(text)


def normalize_route(route: str) -> str:
    """Route template -> OpenAPI path: constraints and optional marks removed, leading slash."""
    r = re.sub(r"\{(\*?\w+)(?::[^}]*)?\??\}", r"{\1}", route).replace("{*", "{")
    return "/" + r.strip("/")


@lru_cache(maxsize=1)
def actions() -> list[Action]:
    out: list[Action] = []
    for p in sorted(CONTROLLERS.glob("*Controller.cs")):
        text = src.read(p)
        cm = re.search(r"^public\s+(?:sealed\s+)?class\s+(\w+)\s*(?:\([^)]*\))?\s*:\s*ControllerBase", text, re.M)
        if not cm:
            continue
        class_header = text[:cm.start()]
        # attributes directly above the class
        class_header = class_header[class_header.rfind("\nnamespace"):] if "\nnamespace" in class_header else class_header
        rm = re.search(r"\[Route\(([^)]*)\)\]", class_header)
        prefix = _resolve(rm.group(1)) if rm else ""
        class_attrs = _auth_attrs(class_header, "class")
        body_start = cm.end()
        prev_end = text.index("{", body_start) + 1
        for sm in SIG_RE.finditer(text, body_start):
            header = text[prev_end:sm.start()]
            # the end of this member: next line that is exactly 4 spaces + "}" (or ";" for expression bodies)
            close = _param_end(text, sm.end() - 1)
            if re.compile(r"\s*=>").match(text, close):
                end_m = re.compile(r";[ \t]*$", re.M).search(text, close)
            else:
                end_m = re.compile(r"^    \}\s*$", re.M).search(text, close)
            prev_end = end_m.end() if end_m else len(text)
            for hm in HTTP_RE.finditer(header):
                tmpl = hm.group(2) or ""
                if tmpl.startswith("~/") or tmpl.startswith("/"):
                    route = tmpl.lstrip("~/")
                else:
                    route = "/".join(x for x in (prefix, tmpl) if x)
                out.append(Action(
                    controller=cm.group(1), file=src.rel(p),
                    line=text.count("\n", 0, sm.start()) + 1,
                    name=sm.group(1), method=hm.group(1).lower(), route=normalize_route(route),
                    attrs=class_attrs + _auth_attrs(header, "method"), summary=_summary(header)))
    # minimal API endpoints mapped in Program.cs (inside the Development-only block)
    prog = src.BACKEND / "SelfStorageSystem" / "Program.cs"
    ptext = src.read(prog)
    for m in re.finditer(r'app\.Map(Get|Post)\("([^"]+)"', ptext):
        out.append(Action("Program.cs (minimal API)", src.rel(prog), ptext.count("\n", 0, m.start()) + 1,
                          "MapGet", m.group(1).lower(), normalize_route(m.group(2)), [], ""))
    return out


def index() -> dict[tuple[str, str], Action]:
    return {(a.method, a.route): a for a in actions()}


# ---------------------------------------------------------------------------
# The five roles: (display name, enum name = UserRoleCode.ToString(), DB code = roles.code).
# JwtTokenService.cs:42-52 puts both the enum name (from EnumDbMapper.TryParseRoleCode) and
# the raw role value in the token; the raw value is roles.code from the database
# (AuthService.ExtractRawRoles, AuthService.cs:863-871; BuildAuthResponseAsync, :779-782).
ROLES = (
    ("Customer", "Customer", "storage_customer"),
    ("Staff", "Staff", "facility_staff"),
    ("Manager", "Manager", "facility_manager"),
    ("Business Operations Manager", "BusinessOperationsManager", "business_operations_manager"),
    ("Admin", "Admin", "system_administrator"),
)


def roles_matching(literal: str) -> list[str]:
    """Roles whose issued claim values contain ``literal`` (ordinal, case-sensitive)."""
    return [name for name, enum, code in ROLES if literal in (enum, code)]


@dataclass
class Authorization:
    label: str            # Anonymous | Authenticated | Roles | Policy | Unknown
    roles: list[str]      # effective role display names
    text: str             # line 1: one-line text for tables
    lines: list[str]      # the extra lines of the Authorization cell
    resolved: bool = True
    literal_roles: list[str] = field(default_factory=list)  # old result: intersection of the strings
    never_matched: list[str] = field(default_factory=list)
    incode: str = ""      # curated in-code check, "" if none

    @property
    def detail(self) -> str:
        return " ".join(self.lines)


def resolve_authorization(a: Action | None) -> Authorization:
    """Effective requirement of an action. A user passes an [Authorize(Roles=...)] attribute when one
    of their claim values equals one of the listed strings (ordinal); every [Authorize] attribute
    (class and method) must pass, so the effective role sets of the attributes are intersected.
    An [AllowAnonymous] anywhere skips authorization."""
    from . import authnotes
    if a is None:
        return Authorization("Unknown", [], "Unknown (no controller action found)", [], False)
    note = authnotes.by_route().get((a.method, a.route))
    incode = f"In-code check: {note.text} ({note.cite})" if note else ""
    extra = [incode] if incode else []

    def done(label, roles, text, lines, resolved=True, literal=None, never=None):
        return Authorization(label, roles, text, lines + extra, resolved, literal or [], never or [], incode)

    if any(x.kind == "anonymous" for x in a.attrs):
        where = next(x.level for x in a.attrs if x.kind == "anonymous")
        return done("Anonymous", [], "Anonymous", [f"[AllowAnonymous] on the {where}."])
    auth = [x for x in a.attrs if x.kind == "authorize"]
    if not auth:
        return done("Anonymous", [], "Anonymous (no [Authorize] attribute)",
                    ["No [Authorize] or [AllowAnonymous] attribute on the class or method."])
    pol = [x.policy for x in auth if x.policy]
    if pol:
        return done("Policy", [], "Policy: " + ", ".join(pol), [], False)
    with_roles = [x for x in auth if x.roles]
    if not with_roles:
        return done("Authenticated", [], "Authenticated (any role)", [])
    # old behaviour (string intersection), kept only to report differences
    strs = [x.roles for x in with_roles]
    literal = list(dict.fromkeys(r for r in strs[0] if all(r in s for s in strs[1:])))
    sets = [{r for lit in x.roles for r in roles_matching(lit)} for x in with_roles]
    eff = set.intersection(*sets)
    names = [n for n, _, _ in ROLES if n in eff]
    levels = len(with_roles) > 1
    claim = "Claim values in [Authorize]: " + "; ".join(
        (f"{x.level}: " if levels else "") + ", ".join(x.roles) for x in with_roles)
    never = list(dict.fromkeys(l for x in with_roles for l in x.roles if not roles_matching(l)))
    lines = [claim]
    if never:
        lines.append("Never matched by issued tokens: " + ", ".join(never))
    if not names:
        return done("Roles", [], "No role satisfies all [Authorize] attributes", lines, False, literal, never)
    return done("Roles", names, "Roles: " + ", ".join(names), lines, True, literal, never)
