"""Builder of "05. Architecture and Deployment.docx".

Structure follows the reference "05" of the FA25 document set: system context,
components, key data flows, deployment and environments, security. Sources are the
repo files named in each citation. docs/architecture/interactive/architecture.md is
written in Vietnamese; its text is translated faithfully (dictionaries below, each
keyed by the source text so that a change in the source fails the build instead of
leaving a stale translation).
"""
from __future__ import annotations

import json
import re
import xml.etree.ElementTree as ET
from functools import lru_cache
from pathlib import Path

from . import markdown as md
from . import sources as src
from .specutil import cite, code, esc, front_matter
from .style import DocBuilder

FILE_NAME = "05. Architecture and Deployment.docx"
DOC_TITLE = "Architecture and Deployment"

ARCH_MD = src.DOCS / "architecture" / "interactive" / "architecture.md"
ARCH_HTML = src.DOCS / "architecture" / "interactive" / "architecture.html"
SRS = "docs/SRS.md"
PROGRAM_CS = src.BACKEND / "SelfStorageSystem" / "Program.cs"
LAUNCH = src.BACKEND / "SelfStorageSystem" / "Properties" / "launchSettings.json"
VITE_CONFIG = src.ROOT / "frontend" / "vite.config.js"
PACKAGE_JSON = src.ROOT / "frontend" / "package.json"
PORTALS_MD = src.ROOT / "frontend" / "PORTALS.md"
SYNC_PS1 = src.ROOT / "scripts" / "sync-team-db.ps1"
QA_PR_PS1 = src.ROOT / "scripts" / "qa" / "qa-pr.ps1"
DI_CS = src.BACKEND / "SelfStorageSystem.Infrastructure" / "Extensions" / "DependencyInjection.cs"
EMAIL_CS = src.BACKEND / "SelfStorageSystem.Infrastructure" / "Services" / "EmailService.cs"
SECURITY_MW = src.BACKEND / "SelfStorageSystem" / "Middlewares" / "SecurityHeadersMiddleware.cs"
WEBHOOK_CS = src.BACKEND / "SelfStorageSystem" / "Controllers" / "WebhooksV1Controller.cs"
ROLES_CS = src.BACKEND / "SelfStorageSystem.Domain" / "Constants" / "RoleConstants.cs"
CORS_CS = src.BACKEND / "SelfStorageSystem" / "Services" / "CorsOriginPolicy.cs"
HEALTH_CS = src.BACKEND / "SelfStorageSystem" / "Services" / "DatabaseHealthCheck.cs"
API_CLIENT = src.ROOT / "frontend" / "src" / "api" / "apiClient.js"
APP_CONFIG = src.ROOT / "frontend" / "src" / "config" / "appConfig.js"


def find_line(path: Path, pattern: str) -> int:
    for i, line in enumerate(src.read(path).split("\n"), start=1):
        if re.search(pattern, line):
            return i
    raise ValueError(f"{pattern!r} not found in {src.rel(path)}")


def ref(path: Path, pattern: str) -> str:
    """Citation "file.ext:line" of the first line matching ``pattern``."""
    return code(f"{path.name}:{find_line(path, pattern)}")


def no_source(b: DocBuilder, slot: str, see: str):
    b.gaps.append((slot, see))
    b.note(f"Not covered in the current documentation; see {see}")


def decode_entities(s: str) -> str:
    """Mermaid "#60;" style entity codes."""
    return re.sub(r"#(\d+);", lambda m: chr(int(m.group(1))), s)


# ---------------------------------------------------------------------------
# SRS 2.1 flowchart
# ---------------------------------------------------------------------------
_NODE = r"(\w+)(?:\[\((.*?)\)\]|\[(.*?)\])?"
_EDGE_RE = re.compile(rf"^\s*{_NODE}\s*(<?-->)(?:\|(.*?)\|)?\s*{_NODE}\s*$")


def _label(text: str) -> str:
    parts = [p.strip() for p in re.split(r"<br\s*/?>", text)]
    return parts[0] + (f" ({' '.join(parts[1:])})" if len(parts) > 1 else "")


@lru_cache(maxsize=None)
def srs_flowchart() -> dict:
    """Nodes and edges of the mermaid flowchart in SRS section 2.1."""
    blk = next(x for x in src.srs_section("2.1") if isinstance(x, md.Code))
    nodes: dict[str, dict] = {}
    edges = []
    for line in blk.text.split("\n"):
        m = _EDGE_RE.match(line)
        if not m:
            continue
        a, a1, a2, arrow, lab, c, c1, c2 = m.groups()
        for key, l1, l2 in ((a, a1, a2), (c, c1, c2)):
            text = l1 or l2
            if text:
                nodes[key] = {"label": _label(text)}
            else:
                nodes.setdefault(key, {"label": key})
        edges.append({"from": a, "to": c, "label": lab or "", "both": arrow == "<-->"})
    return {"nodes": nodes, "edges": edges}


# ---------------------------------------------------------------------------
# architecture.md
# ---------------------------------------------------------------------------
TITLES_EN = {
    "Đăng nhập (POST /api/v1/auth/login)": "Login (POST /api/v1/auth/login)",
    "Đăng ký + OTP email (POST /api/v1/auth/register)": "Registration with email OTP (POST /api/v1/auth/register)",
    "Đăng nhập Google (POST /api/v1/auth/google-login)": "Google login (POST /api/v1/auth/google-login)",
    "Đặt kho, Voucher & VietQR (Flow 1)": "Reservation, voucher and VietQR (Flow 1)",
    "Bàn giao, Trả kho & Hoàn tiền (Flow 2–3)": "Handover, move-out and refund (Flows 2–3)",
    "Tác vụ nền (3 HostedService)": "Background jobs (3 HostedService)",
}
DESC_EN = {
    "Đăng nhập (POST /api/v1/auth/login)":
        "The 5 roles (Customer, Staff, FM, BOM, Admin) share the JWT mechanism; every request checks the account "
        "status again, so a locked account is refused even when its old JWT has not expired (FR-8-06, "
        "`Program.cs` `OnTokenValidated`).",
    "Đăng ký + OTP email (POST /api/v1/auth/register)":
        "The OTP is sent through MailKit SMTP; there is an anti-spam mechanism when the resend button is pressed.",
    "Đăng nhập Google (POST /api/v1/auth/google-login)":
        "Works only on origins declared in the Google Cloud Console.",
    "Đặt kho, Voucher & VietQR (Flow 1)":
        "Includes choosing the expected arrival time saved in core.appointments (#199/#203), the voucher wallet "
        "(#144), the default deposit set by the BOM (#158), and the demo real bank transfer of 5,000 VND "
        "through the SePay webhook and SignalR.",
    "Bàn giao, Trả kho & Hoàn tiền (Flow 2–3)":
        "Includes the new Manager portal (#208), the new Staff portal (#200), the check-in appointment (#203), "
        "the handover that issues the PIN, the move-out inspection and approval of the cash payout "
        "(#177/#183), PIN revocation (#131) and the unit transfer (#216/#218).",
    "Tác vụ nền (3 HostedService)":
        "They run in the same process as the Web API; there is no distributed lock yet, so only 1 backend "
        "instance must run.",
}
PARTICIPANTS_EN = {
    "Web app (5 vai trò)": "Web app (5 roles)",
    "SePay + Ngân hàng": "SePay + bank",
    "Tác vụ nền": "Background jobs",
}
STEPS_EN = {
    "Gửi email và mật khẩu": "Send email and password",
    "Kiểm tra user, BCrypt và ghi LoginHistory": "Check the user, verify BCrypt and write LoginHistory",
    "Trả về hồ sơ, vai trò và cơ sở": "Return profile, roles and facilities",
    "Cấp JWT và điều hướng portal": "Issue a JWT and route to the portal",
    "Gửi form đăng ký tài khoản Customer": "Send the Customer account registration form",
    "Lưu tài khoản chờ kích hoạt và mã OTP": "Save the account pending activation and the OTP code",
    "Gửi email chứa mã OTP qua MailKit": "Send an email with the OTP code through MailKit",
    "Khách nhập mã OTP để xác thực": "The customer enters the OTP code to verify",
    "Kích hoạt tài khoản và trả JWT": "Activate the account and return a JWT",
    "Mở Google Sign-In từ trình duyệt": "Open Google Sign-In from the browser",
    "Google trả ID token cho trình duyệt": "Google returns an ID token to the browser",
    "Gửi ID token về Web API": "Send the ID token to the Web API",
    "Xác thực chữ ký ID token": "Verify the signature of the ID token",
    "Tìm hoặc tạo mới Customer theo email": "Find or create the Customer by email",
    "Trả JWT của GoBox": "Return the GoBox JWT",
    "Xin báo giá, chọn giờ đến và tạo đơn giữ chỗ 15 phút":
        "Ask for a quote, choose the arrival time and create a 15-minute hold reservation",
    "Khóa ô kho, lưu lịch hẹn check-in và hóa đơn open":
        "Lock the storage unit, save the check-in appointment and an open invoice",
    "Trả thông tin hóa đơn và link ảnh VietQR": "Return the invoice information and the VietQR image link",
    "Khách quét QR và chuyển khoản ngân hàng": "The customer scans the QR and makes a bank transfer",
    "SePay gọi webhook báo giao dịch thành công": "SePay calls the webhook to report a successful transaction",
    "Đối chiếu DH<id>, xác nhận lịch hẹn & kích hoạt hợp đồng":
        "Match DH<id>, confirm the appointment and activate the agreement",
    "Phát sự kiện PaymentSucceeded qua SignalR": "Publish the PaymentSucceeded event through SignalR",
    "Trang QR tự chuyển sang Đã ghi nhận thanh toán":
        "The QR page switches by itself to \"Đã ghi nhận thanh toán\" (payment recorded)",
    "FM gán Staff phụ trách đơn đã xác nhận": "The FM assigns the Staff in charge of the confirmed reservation",
    "Đẩy thông báo giao việc check-in tới Staff": "Push the check-in task notification to the Staff",
    "Cổng Staff nhận đơn kèm giờ đến dự kiến":
        "The Staff portal receives the reservation with the expected arrival time",
    "Staff quét QR, kiểm CCCD và hoàn tất bàn giao nhận kho":
        "Staff scans the QR, checks the CCCD and completes the check-in handover",
    "Kích hoạt hợp đồng, hoàn tất lịch hẹn & cấp PIN 6 số":
        "Activate the agreement, complete the appointment and issue a 6-digit PIN",
    "Hủy đơn / Trả kho → FM duyệt hoàn cọc & Staff chi tiền mặt":
        "Cancel the reservation / move out; the FM approves the deposit refund and Staff pays out cash",
    "Thu hồi PIN (#131), hủy lịch hẹn (#203) & phạt vượt cọc (#164)":
        "Revoke the PIN (#131), cancel the appointment (#203) and apply the penalty beyond the deposit (#164)",
    "Chu kỳ quét nền theo cấu hình": "Background scan cycle set by configuration",
    "Hết hạn giữ chỗ 15 phút, lịch hẹn & chuyển ô": "Expire 15-minute holds, appointments and unit transfers",
    "Vòng đời hợp đồng: nhắc T-7, quá hạn & phạt 150%":
        "Agreement lifecycle: T-7 reminder, overdue and 150% penalty",
}
TECH_EN = {"app ngân hàng (assumed)": "bank app (assumed)"}
ASSUMPTION_SRC = "Giả định"
ASSUMPTION_EN = ("Assumption: step 4 of the `book_pay` flow (web → sepay, marked `assumed`) is done by the customer, "
                 "who scans the QR and makes the real bank transfer in the bank app (5,000 VND demo); no code in "
                 "the repository automates the bank step.")
COMPONENT_NAME_EN = {
    "Web app (5 vai trò)": "Web app (5 roles)",
    "Tác vụ nền": "Background jobs",
    "SePay + Ngân hàng": "SePay + bank",
}
COMPONENT_TECH_EN = {
    "`/hubs/notifications`, cùng tiến trình API": "`/hubs/notifications`, same process as the API",
    "Google Sign-In, kiểm tra ID token": "Google Sign-In, ID token check",
    "MailKit, gửi OTP và thông báo (chặn placeholder `#190`)":
        "MailKit, sends OTP and notifications (placeholder values are blocked, #190)",
}
COMPONENT_LOCAL_EN = {"SQL Server (24 ô chuẩn, 35 trigger)": "SQL Server (24 standard units, 35 triggers)"}
# component (source name) -> key of the SRS 2.1 flowchart node; the hub is not a node of the flowchart
COMPONENT_NODE = {"Web app (5 vai trò)": "FE", "Web API": "API", "Tác vụ nền": "BG", "Database": "DB",
                  "Google Identity": "GG", "SMTP mail": "MAIL", "SePay + Ngân hàng": "PAY"}
COMPONENT_RESP = {
    "Web app (5 vai trò)": "Public pages and the five role portals: Customer, Staff, Facility Manager, Business "
                           "Operations Manager, Admin (SRS 8.1)",
    "Web API": "REST/JSON over HTTPS with a JWT bearer token (SRS 8.3); hosts the SignalR hub and the background jobs",
    "SignalR hub": "Real-time notifications (FR-C-05, SRS 8.3)",
    "Tác vụ nền": "Hold expiry, agreement lifecycle (renewal, overdue, late fee, suspension) and transfer expiry (NFR-06)",
    "Database": "Stores the system data; the schema is created by the SQL scripts of `database/` (SRS 2.4)",
    "Google Identity": "Sign-in with Google (SRS 8.2)",
    "SMTP mail": "OTP and notification emails (SRS 8.2)",
    "SePay + Ngân hàng": "Confirms incoming bank transfers; VietQR payment images (SRS 8.2)",
}
# Scripts without a descriptive comment: purpose taken from database/README.md (translated).
TOOL_DESC_EN = {
    "scripts/setup-local.ps1": "Creates the database and the local configuration if missing "
                               "(options -InitializeDatabase and -UpdateLegacyConnection; database/README.md)",
}
ENV_EN = ("Runs locally only: SQL Server, `localhost`, branch `dev`. From 18/12/2026 the team does not deploy; "
          "the Render, Vercel and Supabase plan was stopped.")


def _isviet(s: str) -> bool:
    return bool(re.search(r"[À-ɏḀ-ỿ]", s))


@lru_cache(maxsize=None)
def arch_blocks() -> list:
    return md.parse(src.read(ARCH_MD)).blocks


def _need(d: dict, key: str, what: str) -> str:
    if key not in d:
        raise KeyError(f"{what} without translation: {key!r}")
    return d[key]


@lru_cache(maxsize=None)
def sequence_diagrams() -> list[dict]:
    """Every ``sequenceDiagram`` of architecture.md with the heading and the paragraph above it."""
    out = []
    heading, para = None, None
    for blk in arch_blocks():
        if isinstance(blk, md.Heading) and blk.level == 3:
            heading, para = blk.text, None
        elif isinstance(blk, md.Paragraph) and heading and para is None:
            para = blk.text
        elif isinstance(blk, md.Code) and blk.lang == "mermaid" and blk.text.lstrip().startswith("sequenceDiagram"):
            title = re.sub(r"\s*\(Local \(dev\)\)\s*$", "", heading)
            parts, steps = {}, []
            for line in blk.text.split("\n"):
                pm = re.match(r"^\s*participant\s+(\w+)\s+as\s+(.*?)\s*$", line)
                if pm:
                    parts[pm.group(1)] = pm.group(2)
                    continue
                sm = re.match(r"^\s*(\w+)\s*(-->>|->>)\s*(\w+)\s*:\s*(.*?)\s*$", line)
                if sm:
                    text = decode_entities(sm.group(4))
                    left, _, tech = text.partition(" — ")
                    steps.append({"from": sm.group(1), "to": sm.group(3), "dashed": sm.group(2) == "-->>",
                                  "text": left.strip(), "tech": tech.strip()})
            out.append({"title_src": title, "desc_src": para or "", "participants": parts, "steps": steps})
    return out


def step_lines(d: dict) -> list[str]:
    """English "Actor → Target: message (technical)" lines of one diagram."""
    lines = []
    for s in d["steps"]:
        who = lambda k: _need(PARTICIPANTS_EN, d["participants"][k], "participant") \
            if _isviet(d["participants"][k]) else d["participants"][k]
        text = _need(STEPS_EN, s["text"], "step") if _isviet(s["text"]) else s["text"]
        tech = s["tech"]
        if tech and _isviet(tech):
            tech = _need(TECH_EN, tech, "technical text")
        line = f"{esc(who(s['from']))} → {esc(who(s['to']))}: {esc(text)}"
        if tech:
            line += f" ({code(tech)})"
        lines.append(line)
    return lines


@lru_cache(maxsize=None)
def arch_components() -> list[dict]:
    """Rows of the architecture.md "Thành phần" table."""
    t = next(x for x in md.section(arch_blocks(), "Thành phần") if isinstance(x, md.Table))
    return [{"name": md.plain_text(r[0]), "tech": r[1], "local": r[2]} for r in t.rows]


# ---------------------------------------------------------------------------
# Backend facts
# ---------------------------------------------------------------------------
@lru_cache(maxsize=None)
def backend_projects() -> list[dict]:
    out = []
    for line in src.read(src.BACKEND / "SelfStorageSystem.sln").split("\n"):
        m = re.match(r'Project\("[^"]+"\)\s*=\s*"([^"]+)",\s*"([^"]+)"', line)
        if not m:
            continue
        proj = src.BACKEND / m.group(2).replace("\\", "/")
        root = ET.fromstring(src.read(proj))
        tf = (root.findtext(".//TargetFramework") or "").strip()
        refs = [Path(r.get("Include").replace("\\", "/")).stem for r in root.iter("ProjectReference")]
        pk = [(p.get("Include"), p.get("Version")) for p in root.iter("PackageReference")]
        folders = sorted(d.name for d in proj.parent.iterdir()
                         if d.is_dir() and d.name not in ("bin", "obj", "Properties"))
        out.append({"name": m.group(1), "sdk": root.get("Sdk"), "tf": tf, "refs": refs, "packages": pk,
                    "folders": folders, "path": src.rel(proj)})
    return out


PIPELINE_EN = {
    "UseExceptionHandler": "Global exception handler. Returns HTTP 500 with code `System.InternalError` and a "
                           "generic message, and logs the exception, so that no stack trace or internal error "
                           "is leaked.",
    "UseMiddleware<AppExceptionMiddleware>": "Maps typed domain errors (`IHasAppError`) to structured JSON with the "
                                             "right HTTP status (see the error matrix of 01. Business Rules).",
    "UseMiddleware<SecurityHeadersMiddleware>": "Defensive security response headers (section 5).",
    "UseSwagger": "Serves the Swagger JSON.",
    "UseSwaggerUI": "Swagger UI on `/swagger/v1/swagger.json`.",
    "MapGet": "Redirects `/` to `/swagger`.",
    "UseCors": "CORS policy `CorsSettings.PolicyName`; the allowed origins come from `CorsOriginPolicy` (section 5).",
    "UseAuthentication": "JWT bearer authentication (section 5).",
    "UseAuthorization": "Authorization of `[Authorize]` attributes (roles, section 5).",
    "MapControllers": "Attribute-routed API controllers.",
    "MapHealthChecks": "Health endpoint, anonymous; the single check `database` uses `Database.CanConnectAsync` "
                       "(`DatabaseHealthCheck`).",
    "MapHub": "SignalR notification hub.",
}


@lru_cache(maxsize=None)
def pipeline() -> list[dict]:
    """``app.Use*`` / ``app.Map*`` statements of Program.cs between Build() and the seed branch."""
    lines = src.read(PROGRAM_CS).split("\n")
    start = next(i for i, l in enumerate(lines) if l.startswith("var app = builder.Build()"))
    end = next(i for i, l in enumerate(lines) if l.startswith("if (seedRequested)"))
    out = []
    for i in range(start + 1, end):
        m = re.match(r"^(\s*)app\.(Use\w+|Map\w+)(<[\w.]+>)?\((.*)", lines[i])
        if not m:
            continue
        name = m.group(2) + (m.group(3) or "")
        key = name if name.startswith("UseMiddleware") else m.group(2)
        arg = re.search(r'"([^"]+)"', m.group(4))
        out.append({"line": i + 1, "indent": len(m.group(1)), "call": f"app.{name}(",
                    "key": key, "name": name, "arg": arg.group(1) if arg else ""})
    return out


def pipeline_text(p: dict) -> str:
    text = _need(PIPELINE_EN, p["key"], "middleware call")
    if p["key"] in ("MapGet", "MapHealthChecks", "MapHub") and p["arg"]:
        text += f" Route: `{p['arg']}`."
    return text


def pkg_version(project: str, package: str) -> str:
    p = next(x for x in backend_projects() if x["name"] == project)
    return dict(p["packages"])[package]


def csproj_table_rows() -> list[list[str]]:
    rows = []
    for p in backend_projects():
        pk = "<br>".join(f"{esc(n)} {esc(v)}" for n, v in p["packages"]) or "—"
        rows.append([code(p["name"]), p["tf"], ", ".join(code(r) for r in p["refs"]) or "—",
                     ", ".join(code(f) for f in p["folders"]) or "—", pk])
    return rows


# ---------------------------------------------------------------------------
# Frontend facts
# ---------------------------------------------------------------------------
@lru_cache(maxsize=None)
def package_json() -> dict:
    return json.loads(src.read(PACKAGE_JSON))


def fe_version(name: str) -> str:
    pj = package_json()
    return (pj["dependencies"].get(name) or pj["devDependencies"].get(name) or "").lstrip("^")


def fe_src_dirs() -> list[tuple[str, int]]:
    root = src.ROOT / "frontend" / "src"
    return [(d.name, sum(1 for f in d.rglob("*") if f.is_file())) for d in sorted(root.iterdir()) if d.is_dir()]


def vite_env_names() -> list[str]:
    names = set()
    for p in (src.ROOT / "frontend" / "src").rglob("*"):
        if p.suffix in (".js", ".jsx", ".ts", ".tsx"):
            names.update(re.findall(r"import\.meta\.env\.(VITE_[A-Z_]*[A-Z])\b", src.read(p)))
    names.update(re.findall(r"env\.(VITE_[A-Z_]*[A-Z])\b", src.read(VITE_CONFIG)))
    return sorted(names)


def first_doc_line(path: Path) -> str:
    text = src.read(path)
    m = re.search(r"\.SYNOPSIS\s*\n\s*(.+)", text)
    if m:
        return m.group(1).strip()
    for line in text.split("\n"):
        if line.startswith("#") and not line.startswith("#!"):
            return line.lstrip("# ").strip()
    return ""


def sync_script_order() -> list[str]:
    text = src.read(SYNC_PS1)
    block = re.search(r"@\((.*?)\)\s*\|\s*ForEach-Object\s*\{\s*Invoke-SqlScript", text, re.S).group(1)
    return re.findall(r"'([^']+\.sql)'", block)


def ps1_param_default(path: Path, name: str) -> str:
    m = re.search(rf"\[int\]\${name}\s*=\s*(\d+)", src.read(path))
    return m.group(1)


def settings_sections() -> list[str]:
    return re.findall(r"services\.Configure<\w+>\(configuration\.GetSection\((\w+)\.SectionName\)\)",
                      src.read(DI_CS))


def settings_section_names() -> list[str]:
    names = []
    for cls in settings_sections():
        for p in src.BACKEND.rglob(f"{cls}.cs"):
            m = re.search(r'SectionName\s*=\s*"([^"]+)"', src.read(p))
            if m:
                names.append(m.group(1))
                break
    return names


def security_headers() -> tuple[list[str], list[str]]:
    """(headers added to every response, headers added only on the auth paths)."""
    text = src.read(SECURITY_MW)
    head, _, tail = text.partition("if (context.Request.Path")
    find = lambda t: list(dict.fromkeys(re.findall(r'Headers\.Append\("([^"]+)"', t)))
    return find(head), find(tail)


def role_constants() -> list[tuple[str, str]]:
    """The base role names (const string X = "role";) of RoleConstants, without aliases."""
    seen, out = set(), []
    for name, val in re.findall(r'public const string (\w+) = "([a-z_]+)";', src.read(ROLES_CS)):
        if val not in seen:
            seen.add(val)
            out.append((name, val))
    return out


# ---------------------------------------------------------------------------
def build(out_path: Path) -> list[tuple[str, str]]:
    b = DocBuilder()
    front_matter(b, DOC_TITLE,
                 f"First version, generated from docs/architecture/interactive/architecture.md, {SRS} "
                 f"(version {src.srs_info()['Document version']}), the backend and frontend project files and "
                 "the scripts of the repository.",
                 subject="SWP391 Architecture and Deployment (FPT University, FA25 template layout)")
    b.heading(1, DOC_TITLE)

    # ------------------------------------------------------------------ 1
    b.heading(2, "1. System Context")
    fc = srs_flowchart()
    b.paragraph("The system has three parts: " + ", ".join(
        esc(fc["nodes"][k]["label"]) for k in ("FE", "API", "DB")) + ". Users reach it through a browser.")
    cite(b, f"{SRS} section 2.1")
    b.figure("System context diagram", f"{SRS} section 2.1; {src.rel(ARCH_HTML)}")
    b.label("External systems and channels used by the code")
    sw = srs_8_2()
    hooks = {w["route"]: w for w in src.webhook_endpoints()}
    hub = src.signalr_hubs()[0]
    hook_refs = []
    for w in src.webhook_endpoints():
        cs = src.ROOT / w["file"]
        hook_refs.append(f"`{w['method']} {w['route']}` ({ref(cs, re.escape('Http' + w['method'].capitalize()) + r'.*' + re.escape(w['route'].rsplit('/', 1)[-1]))})")
    infra = "SelfStorageSystem.Infrastructure"
    rows = [
        ["SePay", sw["SePay"][0], sw["SePay"][1],
         "Webhook endpoints in the code: " + "; ".join(hook_refs) + f". The v1 API key check is "
         f"{ref(WEBHOOK_CS, 'IsValidSePayKey')}"],
        ["VietQR", sw["VietQR"][0], sw["VietQR"][1],
         "`VietQrUrlBuilder.Build` (`VietQrUrlBuilder.cs`) builds the image URL from bank code, account, "
         "amount and content; it returns an empty string when the account is not configured"],
        ["Google Identity", sw["Google Identity"][0], sw["Google Identity"][1],
         f"`GoogleAuthService` (`GoogleAuthService.cs`); Google.Apis.Auth {pkg_version(infra, 'Google.Apis.Auth')}"],
        ["SMTP server", sw["SMTP server"][0], sw["SMTP server"][1],
         f"`EmailService` ({ref(EMAIL_CS, 'class EmailService')}), MailKit {pkg_version(infra, 'MailKit')}. "
         "Optional: without SMTP credentials `SendOtpEmailAsync` logs the OTP and returns in Development and "
         f"throws otherwise ({ref(EMAIL_CS, 'DEV OTP')}); `SendEmailAsync` logs and skips ({ref(EMAIL_CS, 'DEV EMAIL')})"],
        ["SignalR (WebSocket)", "Real-time notifications to the browser (SRS 8.3)",
         "SignalR hub in the API process",
         f"`MapHub<NotificationHub>(\"{hub['route']}\")` ({ref(PROGRAM_CS, 'MapHub')}); client package "
         f"@microsoft/signalr {fe_version('@microsoft/signalr')} (frontend/package.json)"],
    ]
    b.table(["System", "Purpose", "Interface", "Where in the code"], rows,
            widths=[1250, 2100, 1900, 3800], small=True)
    cite(b, f"{SRS} sections 8.2 and 8.3; the code files named in the last column")

    # ------------------------------------------------------------------ 2
    b.heading(2, "2. Components")
    edges = fc["edges"]

    def talks(key):
        links: dict[str, list[str]] = {}
        for e in edges:
            if key in (e["from"], e["to"]):
                other = e["to"] if e["from"] == key else e["from"]
                links.setdefault(other, [])
                if e["label"]:
                    links[other].append(e["label"])
        return "; ".join(fc["nodes"][o]["label"] + (f" ({', '.join(labs)})" if labs else "")
                         for o, labs in links.items())

    rows = []
    for c in arch_components():
        name = c["name"]
        tech = c["tech"]
        if _isviet(tech):
            tech = _need(COMPONENT_TECH_EN, tech, "component technology")
        if name == "Database":
            tech += "; " + _need(COMPONENT_LOCAL_EN, c["local"], "component local text")
        key = COMPONENT_NODE.get(name if not name.startswith("Web API") else "Web API")
        if name == "SignalR hub":
            comm = "Web app and Web API (edge labelled SignalR in the SRS 2.1 diagram)"
        else:
            comm = talks(key)
        rname = COMPONENT_NAME_EN.get(name, name)
        resp = _need(COMPONENT_RESP, "Web API" if name.startswith("Web API") else name, "component responsibility")
        rows.append([esc(rname), tech, resp, esc(comm) or "—"])
    b.table(["Component", "Technology", "Responsibility", "Communicates with"], rows,
            widths=[1400, 2300, 3000, 2350], small=True)
    cite(b, "docs/architecture/interactive/architecture.md table \"Thành phần\" (translated); "
            f"{SRS} sections 2.1, 8.1 to 8.3, NFR-06")
    b.figure("Component diagram", src.rel(ARCH_HTML))

    # 2.1
    b.heading(3, "2.1. Backend Layering")
    b.paragraph("Backend: ASP.NET Core 8 Web API, Clean Architecture (Domain / Application / Contracts / "
                "Infrastructure / API), EF Core 8 (SRS 2.4). The solution `backend/SelfStorageSystem.sln` holds "
                f"{len(backend_projects())} projects:")
    b.table(["Project", "Target framework", "References", "Top-level folders", "Packages"],
            csproj_table_rows(), widths=[1600, 800, 1700, 2000, 2950], small=True)
    cite(b, "backend/SelfStorageSystem.sln and the .csproj file of each project")
    b.paragraph("Project references point inward: the API host references Application, Contracts and "
                "Infrastructure; Infrastructure references Application, Contracts and Domain; Application "
                "references Domain and Contracts; Contracts references Domain; Domain references nothing. "
                "Tests reference all four non-domain projects. "
                "The API host reads configuration from `appsettings.json` (git-ignored, copied from the committed "
                "example in CI) and environment variables.")
    cite(b, ".csproj ProjectReference items; backend/SelfStorageSystem/Program.cs; .github/workflows/backend-ci.yml")

    # 2.2
    b.heading(3, "2.2. Middleware Pipeline (in Program.cs order)")
    items = []
    for p in pipeline():
        tag = " (Development only)" if p["indent"] else ""
        items.append(md.ListItem(f"{code(p['call'].split('(')[0] + '(...)')} ({code('Program.cs:' + str(p['line']))})"
                                 f"{esc(tag)}: {pipeline_text(p)}"))
    b.numbered_list(items)
    cite(b, "backend/SelfStorageSystem/Program.cs after `builder.Build()`")
    b.label("Registered before the pipeline")
    b.bullet_list([
        f"MVC filters `FluentValidationFilter` and `TraceIdResultFilter` ({code('Program.cs:' + str(find_line(PROGRAM_CS, 'AddControllers')))}); "
        f"an invalid model returns HTTP 422 with code `Validation.Failed` "
        f"({code('Program.cs:' + str(find_line(PROGRAM_CS, 'Validation.Failed')))}).",
        f"Health check `database` ({code('Program.cs:' + str(find_line(PROGRAM_CS, 'AddHealthChecks')))}), SignalR, "
        f"Swagger with a Bearer security definition, CORS policy, JWT authentication and authorization.",
        f"A background-service exception does not stop the host (`BackgroundServiceExceptionBehavior.Ignore`, "
        f"{code('Program.cs:' + str(find_line(PROGRAM_CS, 'BackgroundServiceExceptionBehavior')))}).",
        f"The Kestrel `Server` header is off ({code('Program.cs:' + str(find_line(PROGRAM_CS, 'AddServerHeader')))}).",
        "Hosted services registered in `DependencyInjection.cs`: "
        + ", ".join(code(h["name"]) for h in src.hosted_services()) + ".",
    ])
    cite(b, "backend/SelfStorageSystem/Program.cs; backend/SelfStorageSystem.Infrastructure/Extensions/DependencyInjection.cs")

    # 2.3
    b.heading(3, "2.3. Frontend Structure and Conventions")
    pj = package_json()
    b.table(["Item", "Value"], [
        ["Framework", f"React {fe_version('react')}, react-router-dom {fe_version('react-router-dom')}"],
        ["Build tool", f"Vite {fe_version('vite')} with @vitejs/plugin-react {fe_version('@vitejs/plugin-react')}"],
        ["Styling", f"Tailwind CSS {fe_version('tailwindcss')} (@tailwindcss/vite)"],
        ["HTTP and realtime", f"axios {fe_version('axios')}; @microsoft/signalr {fe_version('@microsoft/signalr')}"],
        ["Other libraries", ", ".join(f"{n} {fe_version(n)}" for n in ("three", "qrcode", "motion", "lucide-react",
                                                                     "@ark-ui/react", "react-day-picker"))],
        ["Lint", f"oxlint {fe_version('oxlint')} (`npm run lint`)"],
        ["Unit tests", f"`{pj['scripts']['test']}` (Node test runner)"],
        ["End-to-end tests", f"Playwright {fe_version('@playwright/test')} (`npm run test:e2e`, `npm run test:api`)"],
        ["Node.js", "22.12+ (frontend/README.md)"],
    ], widths=[2000, 7050], small=True)
    cite(b, "frontend/package.json; frontend/README.md")
    b.label("Folders of frontend/src (number of files)")
    b.table(["Folder", "Files"], [[code(n), str(c)] for n, c in fe_src_dirs()], widths=[4500, 4550], small=True)
    cite(b, "frontend/src (counted when this document is built)")
    b.label("Conventions found in the code")
    b.bullet_list([
        f"API base URL: `/api` in development, proxied by Vite to the origin of `VITE_API_URL` "
        f"(default `http://localhost:51283/api`); outside development `VITE_API_URL` or that default "
        f"({ref(APP_CONFIG, 'baseUrl')}, {ref(VITE_CONFIG, 'proxy')}).",
        f"One axios instance: JSON content type, `withCredentials: true`, timeout from `VITE_API_TIMEOUT_MS` "
        f"(default 30000 ms) ({ref(API_CLIENT, 'axios.create')}).",
        f"The request interceptor adds `Authorization: Bearer <token>` from `sessionStorage`, then `localStorage` "
        f"({ref(API_CLIENT, 'interceptors.request')}); the response interceptor returns `response.data` "
        f"({ref(API_CLIENT, 'interceptors.response')}).",
        "Only public values go into `VITE_*` variables, because they are sent to the browser "
        "(frontend/README.md). Variables read by the code: " + ", ".join(code(n) for n in vite_env_names()) + ".",
        "Every package that the running app imports is listed in `optimizeDeps.include` of `vite.config.js`; "
        "a new package or subpath must be added there, otherwise Vite may bundle two copies of React in one "
        f"session (#260, {ref(VITE_CONFIG, 'optimizeDeps')}).",
        "Role-specific layouts `AdminLayouts`, `StaffLayouts`, `CustomerLayouts` in `src/layouts`; routes in "
        "`src/routes/AppRoutes.jsx`; shared state in `src/context` (for example `AuthContext`, "
        "`LanguageContext`, `SignalRContext`); business logic with unit tests in `src/domain/usecases`.",
    ])
    cite(b, "the files named in each bullet; frontend/README.md")
    b.label("Public site and application hosts")
    pblocks = md.parse(src.read(PORTALS_MD)).blocks
    b.blocks(pblocks[1:4])
    cite(b, "frontend/PORTALS.md (first three paragraphs after the title; the file also describes production "
            "hosting, but no deployment exists, see section 4)")

    # 2.4
    b.heading(3, "2.4. Developer Tooling")
    scripts = pj["scripts"]
    rows = [
        ["Build and test the backend", "`dotnet build backend/SelfStorageSystem.sln`; `dotnet test "
         "backend/SelfStorageSystem.sln --filter \"Category!=Quarantine&Category!=LiveSql\"`",
         "AGENTS.md section 3; CI"],
        ["Run the backend from the frontend folder", f"`npm run backend` (`{scripts['backend']}`)",
         "frontend/package.json; frontend/scripts/start-backend.mjs"],
        ["Run, build, lint, test the frontend", "`npm run dev`, `npm run build`, `npm run lint`, `npm test`",
         "frontend/package.json"],
        ["End-to-end tests", "`npm run test:e2e`, `npm run test:e2e:ui`, `npm run test:api` (Playwright)",
         "frontend/package.json"],
    ]
    for name, path in (("scripts/setup-local.ps1", src.ROOT / "scripts" / "setup-local.ps1"),
                       ("scripts/sync-team-db.ps1", SYNC_PS1),
                       ("scripts/reset-team-demo.ps1", src.ROOT / "scripts" / "reset-team-demo.ps1"),
                       ("scripts/test-core-demo.ps1", src.ROOT / "scripts" / "test-core-demo.ps1"),
                       ("scripts/qa/qa-pr.ps1", QA_PR_PS1),
                       ("scripts/qa/qa-cleanup.ps1", src.ROOT / "scripts" / "qa" / "qa-cleanup.ps1")):
        desc = first_doc_line(path) or TOOL_DESC_EN[name]
        rows.append([desc, f"`{name}`", name])
    rows.append(["Generate the .docx deliverables from the Markdown and code sources",
                 "`python scripts/docs/build_docx.py` (`--check` verifies that docs/deliverables is up to date)",
                 "scripts/docs/build_docx.py"])
    rows.append(["Continuous integration", "GitHub Actions: backend-ci.yml, frontend-ci.yml, branch-policy.yml",
                 ".github/workflows"])
    b.table(["Purpose", "Tool or command", "Source"], [[esc(r[0]), r[1], esc(r[2])] for r in rows],
            widths=[3300, 3750, 2000], small=True)
    cite(b, "the scripts named in the last column (purpose lines are the first comment or .SYNOPSIS line of each script)")

    # ------------------------------------------------------------------ 3
    b.heading(2, "3. Key Data Flows")
    b.paragraph("Each flow below is a sequence diagram of docs/architecture/interactive/architecture.md, shown as a "
                "numbered list of steps \"Actor → Target: message (technical detail)\". Text written in Vietnamese in "
                "the source is translated.")
    for k, d in enumerate(sequence_diagrams(), start=1):
        title = _need(TITLES_EN, d["title_src"], "diagram title")
        b.heading(3, f"3.{k}. {title}")
        b.paragraph(esc(_need(DESC_EN, d["title_src"], "diagram description")))
        b.figure(f"Sequence diagram: {title}", src.rel(ARCH_MD))
        b.numbered_list([md.ListItem(x) for x in step_lines(d)])
        if any(s["dashed"] for s in d["steps"]):
            b.paragraph(ASSUMPTION_EN)
        cite(b, f"docs/architecture/interactive/architecture.md, diagram \"{d['title_src']}\" (translated)")

    # ------------------------------------------------------------------ 4
    b.heading(2, "4. Deployment and Environments")
    b.heading(3, "4.1. Environments")
    b.paragraph(ENV_EN)
    cite(b, "docs/architecture/interactive/architecture.md section \"Môi trường chạy\" (translated); "
            "docs/README.md (row of docs/DEPLOY_PLAN.md)")
    b.paragraph("There is no cloud deployment. The product runs on the team's local machines with a local SQL "
                "Server. `backend/Dockerfile` (its comment names Render) and `frontend/vercel.json` exist in the "
                "repository; the team decision of 18/12/2026 says no deployment is made.")
    no_source(b, "Staging and production environments, hosting, backup and operations", "docs/README.md")
    b.heading(3, "4.2. Local Ports")
    launch = json.loads(src.read(LAUNCH))["profiles"]
    vite_port = re.search(r"port:\s*(\d+)", src.read(VITE_CONFIG)).group(1)
    b.table(["Service", "Address or port", "Source"], [
        ["Backend API, profile `http`", launch["http"]["applicationUrl"], "launchSettings.json"],
        ["Backend API, profile `https`", launch["https"]["applicationUrl"], "launchSettings.json"],
        ["Backend API, `npm run backend`", "http://localhost:51283", "frontend/scripts/start-backend.mjs"],
        ["Vite dev server", f"{vite_port} (`strictPort: true`: Vite stops if the port is taken)", "frontend/vite.config.js"],
        ["Vite dev server, public site and app host example", "`npm run dev -- --port 5175`; "
         "http://localhost:5175/home and http://app.localhost:5175/login", "frontend/PORTALS.md"],
        ["QA script, isolated backend", ps1_param_default(QA_PR_PS1, "BackendPort"), "scripts/qa/qa-pr.ps1"],
        ["QA script, isolated Vite", ps1_param_default(QA_PR_PS1, "VitePort"), "scripts/qa/qa-pr.ps1"],
    ], widths=[3200, 3850, 2000], small=True)
    cite(b, "the files named in the last column. architecture.md lists the web app on port 5174, but vite.config.js "
            "sets 5173")
    b.paragraph("Swagger is available only in the Development environment (`app.UseSwagger()` inside "
                f"`if (app.Environment.IsDevelopment())`, {ref(PROGRAM_CS, 'UseSwagger')}); the launch profiles set "
                "`ASPNETCORE_ENVIRONMENT=Development`.")
    b.heading(3, "4.3. Database Setup and Sync")
    b.paragraph("The database is a local SQL Server database named `GoBox` (default), reached with Windows "
                "Authentication through `sqlcmd` (database/README.md; `scripts/sync-team-db.ps1` parameters "
                "`-SqlServer` default `localhost`, `-DatabaseName` default `GoBox`).")
    b.table(["Situation", "Command", "Source"], [
        ["New machine", "`scripts/setup-local.ps1 -InitializeDatabase`: creates the database and the local "
         "configuration if missing", "database/README.md"],
        ["New database from scratch", "`scripts/sync-team-db.ps1 -Fresh`: refuses if the database already "
         "exists; runs the clean-install script first", "scripts/sync-team-db.ps1"],
        ["Existing GoBox database", "`scripts/sync-team-db.ps1 -Backup`: COPY_ONLY backup, then the structure "
         "and demo data scripts in a fixed order; refuses legacy or extra inventory", "scripts/sync-team-db.ps1"],
        ["Operational sample data", "`-SeedOperationalFlows` added to `sync-team-db.ps1` runs "
         "`Local_Operational_Flows_Seed.sql`", "scripts/sync-team-db.ps1; database/README.md"],
        ["Stale or legacy demo database", "`scripts/reset-team-demo.ps1 -ConfirmReset <GoBox or "
         "SelfStoragePRN222>`: replaces the whole local database after a verified backup", "database/README.md"],
    ], widths=[2100, 5000, 1950], small=True)
    cite(b, "database/README.md (translated from Vietnamese); scripts/sync-team-db.ps1; scripts/setup-local.ps1")
    b.label("Scripts run by sync-team-db.ps1 after the database exists, in order")
    b.numbered_list([md.ListItem(code(s)) for s in sync_script_order()])
    cite(b, "scripts/sync-team-db.ps1")
    b.paragraph("`sync-team-db.ps1` is for local and demo use only: it inserts synthetic test accounts, demo prices "
                "and demo vouchers, and must never run against staging or production (script header).")
    b.heading(3, "4.4. Test and QA Databases")
    b.table(["Database name pattern", "Created by", "Note"], [
        [code("GoBox_Test_<guid>"), "`scripts/test-core-demo.ps1` (and LiveSql tests)",
         "Deleted when the test ends; LiveSql tests also drop databases with this prefix after 30 minutes "
         "(qa-pr.ps1 header)"],
        [code("GoBox_QA_<32 hex>"), "`scripts/qa/qa-pr.ps1`", "Temporary database of one QA run; removed by the "
         "script or by `qa-cleanup.ps1`"],
        [code("GoBoxStage_<guid>, GoBoxPrevious_<guid>"), "`scripts/reset-team-demo.ps1`",
         "Intermediate databases of the reset procedure"],
    ], widths=[2800, 2800, 3450], small=True)
    cite(b, "scripts/test-core-demo.ps1; scripts/qa/qa-pr.ps1; scripts/reset-team-demo.ps1; database/README.md")
    b.heading(3, "4.5. Configuration")
    b.paragraph("The backend binds these configuration sections in `AddInfrastructureServices`: "
                + ", ".join(code(n) for n in settings_section_names())
                + f" ({ref(DI_CS, 'JwtSettings')}), the connection string `ConnectionStrings:DefaultConnection` and "
                "the PIN protection key (`PIN_PROTECTION_KEY` or `SecuritySettings:PinProtectionKey`). "
                "`appsettings.json` is not committed; the committed example is `appsettings.example.json`.")
    cite(b, "backend/SelfStorageSystem.Infrastructure/Extensions/DependencyInjection.cs; .github/workflows/backend-ci.yml")

    # ------------------------------------------------------------------ 5
    b.heading(2, "5. Security Architecture")
    roles = ", ".join(f"{code(v)}" for _, v in role_constants())
    cors_pat = ref(CORS_CS, "class CorsOriginPolicy")
    rows = [
        ["Authentication", "JWT bearer is the default authenticate and challenge scheme "
         f"({ref(PROGRAM_CS, 'DefaultAuthenticateScheme')}). Token validation: signing key, lifetime, zero clock "
         f"skew, issuer and audience when configured ({ref(PROGRAM_CS, 'ValidateIssuerSigningKey')}). The server "
         f"refuses to start with a secret shorter than 32 characters ({ref(PROGRAM_CS, 'Secret.Length')})."],
        ["Account status", "After the token is validated, `OnTokenValidated` loads the user status and fails "
         f"the request unless the status is active ({ref(PROGRAM_CS, 'OnTokenValidated')})."],
        ["SignalR token", "For paths under `/hubs` the token may come from the `access_token` query string "
         f"({ref(PROGRAM_CS, 'access_token')}); the host logger filter keeps request URLs with that token out of "
         f"Information logs ({ref(PROGRAM_CS, 'Hosting.Diagnostics')}, #259)."],
        ["Authentication errors", "Challenge returns 401 with code `Auth.Unauthorized`; forbidden returns 403 "
         f"with code `Auth.Forbidden` ({ref(PROGRAM_CS, 'OnChallenge')})."],
        ["Roles", f"Role names in `RoleConstants`: {roles}. Controllers use `[Authorize(Roles = ...)]` with these "
         "constants and with `ManagerConstants` role lists; `AddAuthorization()` registers no named policy "
         f"({ref(PROGRAM_CS, 'AddAuthorization')})."],
        ["Password storage", "BCrypt (package BCrypt.Net-Next "
         f"{pkg_version('SelfStorageSystem.Infrastructure', 'BCrypt.Net-Next')} in Infrastructure)."],
        ["PIN storage", "Keypad PINs in `AccessCredential.DisplayHint` are encrypted with AES-256 "
         "(`PinProtectionHelper`, summary comment of the class)."],
        ["Security headers", "`SecurityHeadersMiddleware` appends " + ", ".join(code(h) for h in security_headers()[0])
         + " to every response; on `/api/auth` and `/api/v1/auth` it also appends "
         + ", ".join(code(h) for h in security_headers()[1]) + " (no-store); it removes `Server` and `X-Powered-By` "
         f"({ref(SECURITY_MW, 'class SecurityHeadersMiddleware')}). Kestrel `AddServerHeader = false`."],
        ["CORS", f"`CorsOriginPolicy` ({cors_pat}) allows the origins of `CorsSettings:AllowedOrigins` and "
         "`AllowedOriginPatterns`; `localhost` and `127.0.0.1` only in Development; outside Development the "
         f"constructor throws when no origin is configured. The policy allows any header and method, with credentials "
         f"({ref(PROGRAM_CS, 'AllowCredentials')})."],
        ["Webhook", "The SePay webhook is anonymous at the route but needs the configured API key (`X-Api-Key` or "
         "`Authorization`), compared with `CryptographicOperations.FixedTimeEquals`; HTTP 503 "
         "`Payment.WebhookNotConfigured` when no key is configured, 401 `Payment.InvalidWebhookApiKey` when wrong "
         f"({ref(WEBHOOK_CS, 'FixedTimeEquals')})."],
        ["Rate limiting", "`RateLimitingSettings` is bound to configuration "
         f"({ref(DI_CS, 'RateLimitingSettings')}); the backend has no `AddRateLimiter` or `UseRateLimiter` call. "
         "OTP request limits are configured in `OtpSettings`."],
        ["HTTPS", "The backend has no `UseHttpsRedirection` or `UseHsts` call and sets "
         f"`RequireHttpsMetadata = false` ({ref(PROGRAM_CS, 'RequireHttpsMetadata')}); the launch profile `https` "
         "serves https://localhost:51282 in addition to http://localhost:51283."],
        ["Error responses", "`AppExceptionMiddleware` and the exception handler return the JSON envelope without "
         "stack traces; unhandled exceptions return a generic message with `System.InternalError`."],
        ["Frontend session", "The access token is read from `sessionStorage`, then `localStorage` "
         f"({ref(API_CLIENT, 'sessionStorage')}). frontend/PORTALS.md: sessions remain in storage on the app "
         "origin; tokens are not copied between domains or put in URLs."],
    ]
    b.table(["Topic", "Fact from the code"], [[r[0], r[1]] for r in rows], widths=[1700, 7350], small=True)
    cite(b, "backend/SelfStorageSystem/Program.cs; Middlewares/SecurityHeadersMiddleware.cs; Services/CorsOriginPolicy.cs; "
            "Controllers/WebhooksV1Controller.cs; Domain/Constants/RoleConstants.cs; frontend/src/api/apiClient.js; "
            "frontend/PORTALS.md. Requirement statuses: docs/SRS.md section 9.1")

    b.finish_toc()
    b.save(out_path)
    return b.gaps


@lru_cache(maxsize=None)
def srs_8_2() -> dict[str, tuple[str, str]]:
    """SRS 8.2 table: system -> (purpose, interface), raw markdown cells."""
    t = next(x for x in src.srs_section("8.2") if isinstance(x, md.Table))
    return {md.plain_text(r[0]): (r[1], r[2]) for r in t.rows}
