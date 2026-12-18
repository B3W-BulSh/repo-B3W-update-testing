"""Builder of "07. API Specification.docx".

Inputs: the committed OpenAPI YAML (deliverable 08), the controllers (authorization,
summaries) and docs/API_CONTRACT.md (conventions). The backend is not called.
"""
from __future__ import annotations

import re
from collections import Counter, OrderedDict
from pathlib import Path

from docx.oxml.ns import qn

from . import controllers as ctl
from . import openapi as oa
from . import sources as src
from . import summaries_en
from .specutil import DASH, PROJECT, cite, code, esc, front_matter
from .style import SHADE_TABLE, TEXT_W, DocBuilder

FILE_NAME = "07. API Specification.docx"
DOC_TITLE = "API Specification"
CONTRACT_REF = "docs/API_CONTRACT.md"
YAML_REF = "docs/deliverables/08. OpenAPI Specification.yaml"

# Operations of these tags exist only in the Development environment
# (DevPaymentsController answers 404 elsewhere; Program.cs maps "/" inside IsDevelopment()).
DEV_TAGS = ("DevPayments", "SelfStorageSystem")
KV_WIDTHS = [1500, 3100, 1500, 2950]


# ---------------------------------------------------------------------------
class Op:
    """One OpenAPI operation with everything the document needs."""

    def __init__(self, path, method, op, tag, fn_id, action):
        self.path, self.method, self.op, self.tag = path, method, op, tag
        self.fn_id, self.action = fn_id, action
        self.auth = ctl.resolve_authorization(action)
        self.dev = tag in DEV_TAGS

    @property
    def summary(self) -> str:
        s = (self.op.get("summary") or self.op.get("description") or "").strip()
        if s:
            return s
        return summaries_en.english(self.action.summary) if self.action else ""


def catalogue_auth(o: "Op") -> str:
    """Authorization text of the catalogue tables (first line, plus a marker for in-code checks)."""
    return esc(o.auth.text) + ("<br>+ in-code check" if o.auth.incode else "")


def tag_code(tag: str) -> str:
    """FN-<TAG> part: upper-cased tag without separators; digits are kept (RentalsV1 ->
    RENTALSV1) so that the IDs of different tags cannot clash."""
    return re.sub(r"[^A-Za-z0-9]", "", tag).upper()


def collect(doc: dict | None = None) -> list[Op]:
    """All operations in document order, with deterministic Function IDs."""
    doc = doc or oa.load_committed()
    idx = ctl.index()
    counters: Counter = Counter()
    out = []
    for path, method, op in oa.operations(doc):
        tag = (op.get("tags") or ["Untagged"])[0]
        counters[tag] += 1
        fn = f"FN-{tag_code(tag)}-{counters[tag]:02d}"
        out.append(Op(path, method, op, tag, fn, idx.get((method, path))))
    return out


# ---------------------------------------------------------------------------
# schema rendering
# ---------------------------------------------------------------------------
def ref_name(ref: str) -> str:
    return ref.rsplit("/", 1)[-1]


def type_text(schema: dict) -> str:
    """Compact type of a schema: ``string (date)``, ``array of X``, ``X`` for a reference."""
    if not schema:
        return "any"
    if "$ref" in schema:
        return ref_name(schema["$ref"])
    t = schema.get("type")
    if t == "array":
        return "array of " + type_text(schema.get("items", {}))
    if t == "object" and "additionalProperties" in schema and schema["additionalProperties"] not in (False, {}):
        return "map of " + type_text(schema["additionalProperties"])
    if t is None:
        return "any"
    f = schema.get("format")
    return f"{t} ({f})" if f else t


def constraints(schema: dict) -> str:
    out = []
    for key, label in (("minLength", "minLength"), ("maxLength", "maxLength"), ("minimum", "minimum"),
                       ("maximum", "maximum"), ("minItems", "minItems"), ("maxItems", "maxItems")):
        if key in schema:
            out.append(f"{label} {schema[key]}")
    if "pattern" in schema:
        out.append(f"pattern {schema['pattern']}")
    if "enum" in schema:
        out.append("enum " + ", ".join(str(x) for x in schema["enum"]))
    if schema.get("nullable"):
        out.append("nullable")
    if schema.get("readOnly"):
        out.append("readOnly")
    if schema.get("writeOnly"):
        out.append("writeOnly")
    return "; ".join(out)


def resolve(schemas: dict, schema: dict) -> dict:
    return schemas.get(ref_name(schema["$ref"]), {}) if "$ref" in schema else schema


def field_rows(schemas: dict, schema: dict) -> list[list[str]]:
    """[field, type, required, constraints] rows of an object schema (one level)."""
    s = resolve(schemas, schema)
    req = set(s.get("required", []))
    rows = []
    for name, p in (s.get("properties") or {}).items():
        c = constraints(p)
        rows.append([code(name), code(type_text(p)), "yes" if name in req else "no",
                     esc(c) if c else DASH])
    return rows


def param_line(p: dict) -> str:
    sch = p.get("schema", {})
    c = constraints(sch)
    return (f"{code(p['name'])} ({p['in']}, {esc(type_text(sch))}, "
            f"{'required' if p.get('required') else 'optional'}" + (f"; {esc(c)}" if c else "") + ")")


def response_lines(schemas: dict, responses: dict) -> list[str]:
    lines = []
    for status, r in responses.items():
        desc = r.get("description", "")
        content = r.get("content") or {}
        sch = None
        for ct in ("application/json", "text/json", "text/plain"):
            if ct in content:
                sch = content[ct].get("schema")
                break
        if sch is None and content:
            sch = next(iter(content.values())).get("schema")
        line = f"{status} {esc(desc)}"
        if sch:
            line += f" → {code(type_text(sch))}"
            s = resolve(schemas, sch)
            data = (s.get("properties") or {}).get("data")
            if data and "$ref" in sch and ("$ref" in data or data.get("type")):
                line += f" (data: {code(type_text(data))})"
        else:
            line += " (no body)"
        lines.append(line)
    return lines


# ---------------------------------------------------------------------------
# tables
# ---------------------------------------------------------------------------
def kv_function_table(b: DocBuilder, op: Op, schemas: dict) -> None:
    """The 4-column function table (merged value cells on the wide rows)."""
    title = f"{op.fn_id} {op.action.name if op.action else op.method.upper()}"
    controller = op.action.controller if op.action else DASH
    cite_line = f"{op.action.file}:{op.action.line}" if op.action else DASH
    desc = op.summary
    params = op.op.get("parameters") or []
    rb = op.op.get("requestBody")
    if rb:
        content = rb.get("content", {})
        first = next(iter(content.values()), {}).get("schema", {})
        body = f"{', '.join(esc(c) for c in content)}<br>{code(type_text(first))}" + \
            (" (required)" if rb.get("required") else "")
    else:
        body = DASH
    auth = "<br>".join(esc(x) for x in [op.auth.text] + op.auth.lines)
    rows = [
        ("Function ID & Name:", esc(title), None, None),
        ("Method & Route:", code(f"{op.method.upper()} {op.path}"), "Module / Controller:",
         f"{esc(controller)}<br>{code(cite_line)}"),
        ("Authorization:", auth, None, None),
        ("Description:", esc(desc) if desc else DASH, None, None),
        ("Parameters:", "<br>".join(param_line(p) for p in params) if params else DASH, None, None),
        ("Request body:", body, None, None),
        ("Responses:", "<br>".join(response_lines(schemas, op.op["responses"])), None, None),
    ]
    t = b._make_table(len(rows), 4, KV_WIDTHS)
    for ri, (k1, v1, k2, v2) in enumerate(rows):
        row = t.rows[ri]
        if k2 is None:
            merged = row.cells[1].merge(row.cells[3])
            b._cell(row.cells[0], k1, "GB Table Text Small", bold=True, shade=SHADE_TABLE)
            b._cell(merged, v1, "GB Table Text Small")
        else:
            b._cell(row.cells[0], k1, "GB Table Text Small", bold=True, shade=SHADE_TABLE)
            b._cell(row.cells[1], v1, "GB Table Text Small")
            b._cell(row.cells[2], k2, "GB Table Text Small", bold=True, shade=SHADE_TABLE)
            b._cell(row.cells[3], v2, "GB Table Text Small")
    # no header row: only cantSplit
    b._row_props(t, header_rows=1)
    b.spacer()


def render_operation(b: DocBuilder, op: Op, schemas: dict, level: int = 3) -> None:
    b.heading(level, f"{op.fn_id} {op.method.upper()} {op.path}")
    kv_function_table(b, op, schemas)
    rb = op.op.get("requestBody")
    if rb:
        content = rb.get("content", {})
        sch = next(iter(content.values()), {}).get("schema", {})
        rows = field_rows(schemas, sch)
        if rows:
            b.label(f"Request fields: {type_text(sch)}")
            b.table(["Field", "Type", "Required", "Constraints"], rows,
                    widths=[2300, 2600, 900, 3250], small=True)


# ---------------------------------------------------------------------------
def build(out_path: Path) -> list[tuple[str, str]]:
    doc = oa.load_committed()
    schemas = doc["components"]["schemas"]
    ops = collect(doc)
    main = [o for o in ops if not o.dev]
    dev = [o for o in ops if o.dev]
    tags = sorted({o.tag for o in main}, key=str.lower)
    by_tag = OrderedDict((t, [o for o in main if o.tag == t]) for t in tags)

    b = DocBuilder()
    front_matter(b, DOC_TITLE,
                 f"Generated from {YAML_REF}, the controllers and {CONTRACT_REF}.",
                 subject="API specification (FPT University SWP391 FA25)")

    # ------------------------------------------------------------ 1. conventions
    b.heading(1, "1. Conventions")
    _conventions(b, doc, ops, main, dev, by_tag)

    # --------------------------------------------------------- 2. catalogue
    b.heading(1, "2. Endpoint Catalogue")
    b.paragraph(f"{len(main)} operations in {len(tags)} tags (one tag per controller). "
                f"Function ID = FN-<TAG>-<NN>, NN in path order within the tag as in the OpenAPI document. "
                f"Development-only endpoints are listed in Appendix A.")
    for i, t in enumerate(tags, 1):
        b.heading(2, f"2.{i}. {t}")
        rows = [[code(o.fn_id), o.method.upper(), code(o.path), catalogue_auth(o),
                 esc(o.summary) if o.summary else DASH] for o in by_tag[t]]
        b.table(["Function ID", "Method", "Route", "Authorization", "Summary"], rows,
                widths=[1300, 700, 2700, 1850, 2500], small=True)
    cite(b, YAML_REF + " (operations)", "backend/SelfStorageSystem/Controllers (authorization, summaries)")

    # ----------------------------------------------------------- 3. specs
    b.heading(1, "3. Endpoint Specifications")
    for i, t in enumerate(tags, 1):
        b.heading(2, f"3.{i}. {t}")
        for o in by_tag[t]:
            render_operation(b, o, schemas)
        if by_tag[t][0].action:
            cite(b, YAML_REF + " (parameters, bodies, responses)",
                 f"{by_tag[t][0].action.file} (authorization, summaries)")

    # ----------------------------------------------------------- appendix
    b.heading(1, "Appendix A. Development-only endpoints")
    b.paragraph("These operations exist only when the backend runs in the Development environment. "
                "They are not part of the product API and are excluded from sections 2 and 3.")
    rows = [[code(o.fn_id), o.method.upper(), code(o.path), catalogue_auth(o),
             esc(o.summary) if o.summary else DASH] for o in dev]
    b.table(["Function ID", "Method", "Route", "Authorization", "Summary"], rows,
            widths=[1500, 700, 2900, 1650, 2300], small=True)
    cite(b, "backend/SelfStorageSystem/Controllers/DevPaymentsController.cs:15-18 "
            "(\"Disabled automatically in non-Development environments (returns 404)\")",
         "backend/SelfStorageSystem/Program.cs:323-331 (the root redirect is mapped inside IsDevelopment())")

    # 303 operation headings at level 3 would make a ~10-page TOC; list tags only.
    b.finish_toc("1-2")
    b.save(out_path)
    return b.gaps


# ---------------------------------------------------------------------------
def _conventions(b: DocBuilder, doc, ops, main, dev, by_tag) -> None:
    schemas = doc["components"]["schemas"]
    info = doc["info"]
    # 1.1 base URL & versioning
    b.heading(2, "1.1. Base URL and Versioning")
    v1 = sum(1 for o in main if o.path.startswith("/api/v1/"))
    legacy = sum(1 for o in main if o.path.startswith("/api/") and not o.path.startswith("/api/v1/"))
    other = [o.path for o in main if not o.path.startswith("/api/")]
    b.paragraph(f"API title: {esc(info['title'])}; API version: {code(info['version'])} "
                f"(OpenAPI {code(doc['openapi'])}). The API contract states: API version `v1` (base route `/api/v1`).")
    b.bullet_list([
        f"{v1} operations are under {code('/api/v1/...')}.",
        f"{legacy} operations are under {code('/api/...')} without a version segment "
        f"(for example {code('/api/admin/...')}, {code('/api/manager/...')}, {code('/api/staff/...')}, "
        f"{code('/api/customer/...')}).",
        (f"{len(other)} operation(s) outside {code('/api')}: " + ", ".join(code(p) for p in other) + ".") if other
        else "All operations are under /api.",
        "In the Development environment the backend listens on " + code("http://localhost:51283")
        + " (launch profile http).",
    ])
    cite(b, YAML_REF + " (info, paths)", CONTRACT_REF + " (header)",
         "backend/SelfStorageSystem/Properties/launchSettings.json")

    # 1.2 authentication
    b.heading(2, "1.2. Authentication and Authorization")
    sec = doc["components"]["securitySchemes"]["Bearer"]
    b.paragraph(f"Security scheme {code('Bearer')}: type {code(sec['type'])}, scheme {code(sec['scheme'])}, "
                f"bearer format {code(sec['bearerFormat'])}. OpenAPI description: \"{esc(sec['description'])}\". "
                f"The document applies it globally ({code('security: Bearer')}). "
                f"The token is sent as {code('Authorization: Bearer <accessToken>')}.")
    b.bullet_list([
        "The JWT carries the claims NameIdentifier, Email, Name, sub and jti, and one role claim for the "
        "canonical role name (for example Customer) and one for the database role code "
        "(for example storage_customer). Default access-token lifetime: 60 minutes "
        "(AuthConstants.DefaultAccessTokenMinutes).",
        "A token is rejected (401) when the user account is not active (JwtBearerEvents.OnTokenValidated).",
        "SignalR hubs under /hubs also accept the token in the query string parameter access_token.",
        "Roles (API contract): Customer (storage_customer), Staff (facility_staff), Manager (facility_manager, "
        "global authority) and Admin (system_administrator).",
        "Manager has full operating rights on every facility (not limited by staff_facility_assignments). "
        "Staff works at the assigned facility (EnsureStrictFacilityAccessAsync).",
    ])
    cnt = Counter(o.auth.label for o in main)
    b.paragraph("How the Authorization column is resolved:")
    b.bullet_list([
        "Token claims: for each role code of the user, JwtTokenService.GenerateToken adds one role claim with "
        "the canonical enum name (UserRoleCode.ToString() via EnumDbMapper.TryParseRoleCode) and one with the "
        "raw role value (JwtTokenService.cs:42-52; EnumDbMapper.cs:751-781; enum UserRoleCode in "
        "CoreStatusEnums.cs:90-97). The raw value is roles.code from the database "
        "(AuthService.ExtractRawRoles, AuthService.cs:863-871, passed to GenerateToken at AuthService.cs:782; "
        "storage_customer when the user has no role).",
        "A role satisfies an [Authorize(Roles = ...)] string when the string equals, ordinal and case-sensitive, "
        "its enum name or its database code. The five roles are: Customer (Customer, storage_customer), Staff "
        "(Staff, facility_staff), Manager (Manager, facility_manager), Business Operations Manager "
        "(BusinessOperationsManager, business_operations_manager) and Admin (Admin, system_administrator).",
        "Line 1 of the cell lists the effective roles. Line 2 lists the claim values written in the attribute. "
        "Strings that no issued token can carry (for example lowercase manager or admin) are listed as "
        "\"Never matched by issued tokens\".",
        "ASP.NET Core requires every [Authorize] attribute to pass, so when a class and a method both carry "
        "roles, the effective role sets (not the strings) are intersected. A user holding several roles can "
        "also pass through different roles; the table lists the roles that pass on their own.",
        "\"In-code check\" lines describe authorization done inside the method (for anonymous or role-less "
        "actions, plus the coverage endpoint); each cites file and line range.",
    ])
    b.paragraph("Authorization values used in sections 2 and 3:")
    b.bullet_list([
        f"{code('Anonymous')} ({cnt['Anonymous']}): {code('[AllowAnonymous]')} on the method, or no "
        f"{code('[Authorize]')} attribute on the controller or method.",
        f"{code('Authenticated (any role)')} ({cnt['Authenticated']}): {code('[Authorize]')} without roles.",
        f"{code('Roles: ...')} ({cnt['Roles']}): {code('[Authorize(Roles = ...)]')} resolved as described above.",
    ])
    cite(b, "backend/SelfStorageSystem.Infrastructure/Services/JwtTokenService.cs:28-52",
         "backend/SelfStorageSystem/Program.cs:202-290", CONTRACT_REF + " section 1",
         "backend/SelfStorageSystem.Domain/Constants/RoleConstants.cs, ManagerConstants.cs",
         "backend/SelfStorageSystem.Domain/Enums/EnumDbMapper.cs:751-781")

    # 1.3 envelope and errors
    b.heading(2, "1.3. Response Envelope and Error Format")
    b.paragraph("Responses use the standard envelope ApiResponse<T>. Errors use the same envelope with "
                "success = false and an errorCode.")
    b.table(["Field", "Type", "Description"], [
        [code("success"), "boolean", "true for a success response, false for an error."],
        [code("message"), "string", "Human-readable message."],
        [code("data"), "T", "The payload; null on errors."],
        [code("errorCode"), "string", "Error code on failure, for example Auth.Unauthorized; null on success."],
        [code("errors"), "object", "Validation errors as Record<string, string[]> (field -> messages); null otherwise."],
        [code("traceId"), "string", "Trace identifier of the request (set on errors)."],
    ], widths=[1500, 1300, 6250], small=True)
    b.bullet_list([
        "Validation errors (FluentValidation) return 422 Unprocessable Entity with "
        "errors: Record<string, string[]>.",
        "Typed domain errors are mapped by AppExceptionMiddleware: Unauthorized -> 401, Forbidden -> 403, "
        "NotFound -> 404, Validation -> 422, Conflict -> 409, TooManyRequests -> 429, other types -> 500. "
        "The error code Reservation.NoPublishedRate is mapped to 404.",
        "Authentication failures return 401 with errorCode Auth.Unauthorized; authorization failures return "
        "403 with errorCode Auth.Forbidden; unhandled exceptions return 500 with errorCode System.InternalError.",
    ])
    cite(b, "backend/SelfStorageSystem.Contracts/Common/ApiResponse.cs", CONTRACT_REF + " section 1.1",
         "backend/SelfStorageSystem/Middlewares/AppExceptionMiddleware.cs:26-52",
         "backend/SelfStorageSystem/Program.cs:268-290,297-315")

    # 1.4 pagination
    b.heading(2, "1.4. Pagination")
    pr = schemas.get("AdminUserSummaryDtoPagedResult", {})
    names = ", ".join(code(n) for n in (pr.get("properties") or {}))
    paged = sum(1 for o in main if any(p["name"].lower() == "pagenumber" for p in (o.op.get("parameters") or [])))
    b.paragraph(f"Lists use the PagedResult<T> shape inside {code('data')}: {names}. "
                f"{paged} operations take the query parameters {code('PageNumber')} and {code('PageSize')}.")
    cite(b, "backend/SelfStorageSystem.Contracts/Common/PagedResult.cs", YAML_REF + " (schema AdminUserSummaryDtoPagedResult)")

    # 1.5 status codes
    b.heading(2, "1.5. HTTP Status Codes")
    codes: dict[str, Counter] = {}
    for o in main:
        for st, r in o.op["responses"].items():
            codes.setdefault(st, Counter())[r.get("description", "")] += 1
    rows = [[st, esc(c.most_common(1)[0][0]), str(sum(c.values()))]
            for st, c in sorted(codes.items())]
    b.paragraph("Status codes declared by the operations of sections 2 and 3:")
    b.table(["Status", "Description (OpenAPI)", "Operations"], rows, widths=[1200, 5650, 2200], small=True)
    cite(b, YAML_REF + " (responses)")

    # 1.6 function ids
    b.heading(2, "1.6. Function IDs")
    b.paragraph(f"Each operation has a Function ID {code('FN-<TAG>-<NN>')}. TAG is the upper-cased OpenAPI tag "
                f"(the controller name without the suffix Controller) with separators removed, and NN is the position "
                f"of the operation inside its tag in the order of the OpenAPI document. "
                f"The document has {len(main)} product operations in {len(by_tag)} tags "
                f"and {len(dev)} development-only operations; the OpenAPI document defines {len(schemas)} schemas.")
