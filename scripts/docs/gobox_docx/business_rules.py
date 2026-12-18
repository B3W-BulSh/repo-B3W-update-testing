"""Builder of "01. Business Rules.docx".

Structure follows the reference "01. Business Rules" of the FA25 document set:
master rules matrix, traceability, error matrix, role entitlement matrix and
appendices. Every statement comes from a repo source; Vietnamese source text is
translated faithfully (see ``VI_EN`` and ``ROADMAP_EN``).
"""
from __future__ import annotations

import re
from functools import lru_cache
from pathlib import Path

from . import markdown as md
from . import sources as src
from . import srs as srs_doc
from .specutil import cite, code, esc, front_matter
from .style import SHADE_RULES, TEXT_W, DocBuilder

FILE_NAME = "01. Business Rules.docx"
DOC_TITLE = "Business Rules Specification"

ERRORS_DIR = src.BACKEND / "SelfStorageSystem.Domain" / "Errors"
MIDDLEWARE_CS = src.BACKEND / "SelfStorageSystem" / "Middlewares" / "AppExceptionMiddleware.cs"
ROADMAP_MD = src.DOCS / "BUSINESS_RULES_ROADMAP.md"

SRS = "docs/SRS.md"

# ---------------------------------------------------------------------------
# Business rules in the SRS
# ---------------------------------------------------------------------------
_BR_RE = re.compile(r"BR-([A-Z]+)-(\d+)((?:/\d+)*)(?:[–-](\d+)|\s+to\s+BR-\1-(\d+))?")


def expand_br_ids(text: str) -> list[str]:
    """Every BR-XXX-NN the text cites. "BR-FIN-01/04/05", "BR-REN-02–04" and
    "BR-INS-01 to BR-INS-06" are expanded to the individual IDs."""
    out: list[str] = []
    for m in _BR_RE.finditer(text):
        prefix, first, slashes, dash_end, to_end = m.groups()
        width = len(first)
        nums = [int(first)] + [int(x) for x in slashes.split("/") if x]
        end = dash_end or to_end
        if end:
            nums = list(range(int(first), int(end) + 1))
        for n in nums:
            out.append(f"BR-{prefix}-{n:0{width}d}")
    return list(dict.fromkeys(out))


@lru_cache(maxsize=None)
def rules_table() -> md.Table:
    for blk in src.srs_section("5"):
        if isinstance(blk, md.Table) and blk.header[:2] == ["ID", "Rule"]:
            return blk
    raise ValueError("business rules table not found in SRS section 5")


def raw_srs_cell(row_id: str, col: int) -> str:
    """Raw markdown of one cell of the SRS table row whose first cell is ``row_id``."""
    for b in src.srs().blocks:
        if isinstance(b, md.Table):
            for row in b.rows:
                if md.plain_text(row[0]) == row_id:
                    return row[col]
    raise KeyError(row_id)


def rule_ids() -> list[str]:
    return [md.plain_text(r[0]) for r in rules_table().rows]


def _row_text(row) -> str:
    return " ".join(row)


def traceability() -> dict[str, dict[str, list[str]]]:
    """BR-ID -> {"FR": [...], "NFR": [...], "UC": [...], "BR": [...]} from the SRS tables."""
    out = {rid: {"FR": [], "NFR": [], "UC": [], "BR": []} for rid in rule_ids()}
    for b in src.srs().blocks:
        if not isinstance(b, md.Table):
            continue
        for row in b.rows:
            key = md.plain_text(row[0])
            m = re.match(r"^(FR|NFR|UC|BR)-", key)
            if not m:
                continue
            kind = m.group(1)
            for rid in expand_br_ids(_row_text(row)):
                if rid in out and key != rid and key not in out[rid][kind]:
                    out[rid][kind].append(key)
    return out


# ---------------------------------------------------------------------------
# Error definitions in the backend
# ---------------------------------------------------------------------------
_STR = r'\$?"(?:[^"\\]|\\.)*"'
_DEF_RE = re.compile(r"public\s+static\s+(?:readonly\s+)?Error\s+(\w+)\s*(\([^)]*\))?\s*(?:=>|=)\s*", re.S)
_CTOR_RE = re.compile(
    rf"(?:Error\.(\w+)\(\s*({_STR})\s*,\s*({_STR})\s*\)"
    rf"|Error\.(\w+)\(\s*(\w+)\.Code\s*,\s*({_STR})\s*\)"
    rf"|new\(\s*({_STR})\s*,\s*({_STR})\s*,\s*ErrorType\.(\w+)\s*\))", re.S)


def _unquote(lit: str) -> str:
    lit = lit[1:] if lit.startswith("$") else lit
    return re.sub(r"\\(.)", r"\1", lit[1:-1])


@lru_cache(maxsize=None)
def error_definitions() -> list[dict]:
    """Every ``public static [readonly] Error X`` of the static *Errors classes
    (backend/SelfStorageSystem.Domain/Errors). Aliases of another error object are
    folded into ``aliases`` of that error and are not counted as definitions."""
    defs: list[dict] = []
    aliases: list[tuple[str, str, str]] = []
    for p in sorted(ERRORS_DIR.glob("*.cs")):
        text = src.read(p)
        group = p.stem
        for m in _DEF_RE.finditer(text):
            name, params = m.group(1), (m.group(2) or "").strip("()")
            rest = text[m.end():]
            line = text[:m.start()].count("\n") + 1
            alias = re.match(r"(\w+)\s*;", rest)
            if alias:
                aliases.append((group, name, alias.group(1)))
                continue
            c = _CTOR_RE.match(rest)
            if not c:
                raise ValueError(f"unrecognised error definition {group}.{name} at {p.name}:{line}")
            g = c.groups()
            if g[0]:
                etype, ecode, msg = g[0], _unquote(g[1]), _unquote(g[2])
            elif g[3]:
                ref = next((d for d in defs if d["group"] == group and d["name"] == g[4]), None)
                if ref is None:
                    raise ValueError(f"{group}.{name} reuses the code of unknown error {g[4]}")
                etype, ecode, msg = g[3], ref["code"], _unquote(g[5])
            else:
                etype, ecode, msg = g[8], _unquote(g[6]), _unquote(g[7])
            defs.append({"group": group, "name": name, "params": params, "type": etype,
                         "code": ecode, "message": msg, "file": src.rel(p), "line": line,
                         "aliases": []})
    for group, name, target in aliases:
        d = next(x for x in defs if x["group"] == group and x["name"] == target)
        d["aliases"].append(f"{group}.{name}")
    return defs


@lru_cache(maxsize=None)
def status_mapping() -> tuple[dict[str, int], set[str], dict[str, int]]:
    """(ErrorType -> HTTP status, error codes forced to 404, ErrorType -> line) read from
    AppExceptionMiddleware.cs; ``Failure`` falls to the default branch (500)."""
    text = src.read(MIDDLEWARE_CS)
    mapping, lines = {}, {}
    for m in re.finditer(r"ErrorType\.(\w+)\s*=>\s*StatusCodes\.Status(\d+)\w+", text):
        mapping[m.group(1)] = int(m.group(2))
        lines[m.group(1)] = text[:m.start()].count("\n") + 1
    default = re.search(r"_\s*=>\s*StatusCodes\.Status(\d+)\w+", text)
    mapping["Failure"] = int(default.group(1))
    lines["Failure"] = text[:default.start()].count("\n") + 1
    forced = re.search(r"NotFoundErrorCodes\s*=\s*new\([^)]*\)\s*\{(.*?)\}", text, re.S)
    codes = set(re.findall(r'"([^"]+)"', forced.group(1))) if forced else set()
    return mapping, codes, lines


def http_status(d: dict) -> int:
    mapping, forced, _ = status_mapping()
    return 404 if d["code"] in forced else mapping[d["type"]]


_VI_RE = re.compile(r"[À-ɏḀ-ỿ]")


def is_vietnamese(text: str) -> bool:
    return bool(_VI_RE.search(text))


# Vietnamese error messages (Domain/Errors/*.cs) -> English, translated faithfully.
VI_EN = {
    "Số CCCD này đã được đăng ký cho một tài khoản khác.":
        "This identity card (CCCD) number is already registered to another account.",
    "Số CCCD đã được khóa cố định sau khi đăng ký và không thể chỉnh sửa.":
        "The CCCD number is locked permanently after registration and cannot be edited.",
    "Bạn đã sử dụng hết tối đa 2 lần chỉnh sửa Họ tên / Số điện thoại trong tháng này.":
        "You have used up the maximum of 2 edits of full name / phone number this month.",
    "Mật khẩu hiện tại không chính xác.": "The current password is incorrect.",
    "Mật khẩu mới phải có ít nhất 6 ký tự.": "The new password must have at least 6 characters.",
    "Mật khẩu xác nhận không khớp với mật khẩu mới.":
        "The confirmation password does not match the new password.",
    "Mật khẩu mới không được trùng với mật khẩu hiện tại.":
        "The new password must not be the same as the current password.",
    "Họ tên và Số CCCD của nhân sự do Admin/HR quản lý và không thể tự chỉnh sửa.":
        "The full name and CCCD number of staff are managed by Admin/HR and cannot be edited by the user.",
    "Nhập mã giao dịch ngân hàng thực tế (tối đa 100 ký tự).":
        "Enter the actual bank transaction code (at most 100 characters).",
    "Chứng từ phải được tải lên máy chủ thành công.":
        "The proof document must be uploaded to the server successfully.",
    "Thông tin chứng từ vượt giới hạn lưu trữ. Rút gọn ghi chú hoặc đường dẫn chứng từ.":
        "The proof information exceeds the storage limit. Shorten the note or the proof path.",
    "Trạng thái đơn đặt kho không hợp lệ.": "The reservation status is invalid.",
    "Ngày bắt đầu lọc phải trước hoặc bằng ngày kết thúc lọc.":
        "The filter start date must be before or equal to the filter end date.",
    "Hợp đồng không tồn tại, không thuộc cơ sở này hoặc không khớp với khách hàng đã chọn.":
        "The agreement does not exist, does not belong to this facility, or does not match the selected customer.",
    "Ô kho không tồn tại hoặc không thuộc cơ sở này.":
        "The storage unit does not exist or does not belong to this facility.",
    "Khoản hoàn cọc này đã được xử lý hoàn tất trước đó.":
        "This deposit refund has already been fully processed.",
    "Khách hàng chưa cung cấp thông tin tài khoản ngân hàng để chuyển khoản.":
        "The customer has not provided bank account information for the transfer.",
    "Số tiền hoàn không được vượt quá số tiền thanh toán gốc.":
        "The refund amount must not exceed the original payment amount.",
    "Số tiền hoàn cọc phải lớn hơn 0.": "The deposit refund amount must be greater than 0.",
    "Nhân viên hiện không hoạt động tại cơ sở này. Vui lòng chọn nhân viên khác.":
        "The staff member is not currently active at this facility. Please choose another staff member.",
    "Quản lý cơ sở không thể quản lý tài khoản Quản lý khác hoặc tự hạ quyền bản thân. Vui lòng cập nhật thông tin tại trang Hồ sơ cá nhân.":
        "A Facility Manager cannot manage another Manager's account or lower their own role. Please update the information on the Personal Profile page.",
    "Giá mới phải bắt đầu từ hôm nay trở đi và không đặt ngày kết thúc; nó áp dụng tới khi có giá khác thay thế.":
        "The new rate must start from today onward and must not have an end date; it applies until another rate replaces it.",
    "Khung giá mới phải có giá tối thiểu <= giá tối đa, không âm, và ngày bắt đầu từ hôm nay trở đi.":
        "A new price range must have minimum price <= maximum price, not be negative, and start from today onward.",
    "Ngày đóng khung giá phải từ hôm nay trở đi, sau ngày bắt đầu và trước ngày kết thúc hiện tại.":
        "The closing date of a price range must be today or later, after the start date and before the current end date.",
    "Đã có giá cơ sở bắt đầu trong khoảng sẽ bị đóng của khung giá này. Hãy đổi hoặc gỡ các giá đó trước.":
        "A facility rate already starts within the period that would be closed for this price range. Change or remove those rates first.",
    "Loại chính sách này chưa được áp dụng vào nghiệp vụ nên chưa thể tạo hoặc kích hoạt phiên bản mới.":
        "This policy type is not yet applied to the business logic, so a new version cannot be created or activated yet.",
    "Phiên bản chính sách có hiệu lực tới khi có phiên bản mới thay thế; không đặt ngày kết thúc.":
        "A policy version is effective until a new version replaces it; do not set an end date.",
    "Phiên bản này đã hết hiệu lực. Hãy tạo phiên bản mới từ nội dung của nó.":
        "This version has expired. Create a new version from its content.",
    "Tên phiên bản này đã có cho loại chính sách này. Hãy đặt tên khác.":
        "This version name already exists for this policy type. Choose another name.",
    "Một phiên bản bắt đầu cùng ngày hoặc sau đó đã được gắn vào hợp đồng nên không thể thay thế. Hãy chọn ngày hiệu lực muộn hơn.":
        "A version that starts on the same day or later is already attached to an agreement, so it cannot be replaced. Choose a later effective date.",
    "Mã PIN mở khóa không chính xác. Vui lòng kiểm tra lại.":
        "The unlock PIN is incorrect. Please check again.",
    "Hợp đồng đã đạt giới hạn tối đa 2 lần chuyển kho.":
        "The agreement has reached the maximum limit of 2 unit transfers.",
    "Không còn ô kho trống cho loại kho đã chọn tại cơ sở này.":
        "No free storage unit is left for the selected unit type at this facility.",
    "Chỉ có thể hủy yêu cầu chuyển kho khi đang chờ thanh toán.":
        "A transfer request can be cancelled only while it is waiting for payment.",
    "Chỉ có thể hủy yêu cầu gia hạn khi đang chờ thanh toán.":
        "A renewal request can be cancelled only while it is waiting for payment.",
    "Không thể hủy hóa đơn đã thanh toán.": "A paid invoice cannot be cancelled.",
    "Không thể tự ý hủy hóa đơn phạt hoặc chi phí hư hại. Vui lòng liên hệ Quản lý cơ sở.":
        "A penalty invoice or damage cost cannot be cancelled on your own. Please contact the Facility Manager.",
    "Đã qua ngày nhận kho nên không huỷ được trên ứng dụng. Vui lòng liên hệ cơ sở.":
        "The date to receive the unit has passed, so the reservation cannot be cancelled in the application. Please contact the facility.",
    "Nhân viên không có quyền truy cập dữ liệu tại cơ sở này.":
        "The staff member has no permission to access data at this facility.",
    "Đơn nhận kho này chưa được Quản lý cơ sở giao cho bạn.":
        "This check-in order has not been assigned to you by the Facility Manager.",
    "Yêu cầu trả kho này chưa được Quản lý cơ sở giao cho bạn.":
        "This move-out request has not been assigned to you by the Facility Manager.",
    "Số CCCD nhân viên nhập không trùng khớp với số CCCD đã đăng ký của khách hàng.":
        "The CCCD number entered by the staff member does not match the CCCD number registered by the customer.",
    "Khoản hoàn cọc này đã chuyển sang luồng chuyển khoản ngân hàng do Facility Manager phụ trách. Nhân viên không thể chi tiền mặt tại quầy.":
        "This deposit refund has moved to the bank transfer flow handled by the Facility Manager. Staff cannot pay out cash at the counter.",
    "Khoản hoàn cọc này đã được hoàn tất trước đó.": "This deposit refund has already been completed.",
    "Khoản hoàn cọc này chưa được Quản lý cơ sở phê duyệt hoặc đã bị từ chối.":
        "This deposit refund has not been approved by the Facility Manager, or it was rejected.",
    "Phương thức hoàn tiền của khoản hoàn này không hợp lệ để chi tiền mặt tại quầy.":
        "The refund method of this refund is not valid for a cash payout at the counter.",
    "Mã tham chiếu biên nhận chi tiền mặt là bắt buộc và tối đa 100 ký tự.":
        "The cash payout receipt reference is required and has at most 100 characters.",
    "Mã tham chiếu biên nhận chi tiền mặt tối đa 100 ký tự.":
        "The cash payout receipt reference has at most 100 characters.",
    "Đường dẫn ảnh minh chứng phải là URL http/https hợp lệ.":
        "The proof image path must be a valid http/https URL.",
}


def english_message(msg: str) -> str:
    if not is_vietnamese(msg):
        return msg
    if msg not in VI_EN:
        raise KeyError(f"Vietnamese error message without translation in VI_EN: {msg!r}")
    return VI_EN[msg]


def user_message_cell(d: dict) -> str:
    msg = d["message"]
    if is_vietnamese(msg):
        return f"{esc(english_message(msg))} (original: {esc(msg)})"
    return esc(msg)


@lru_cache(maxsize=None)
def error_reference_counts() -> dict[str, int]:
    """``Class.Member`` -> number of references in backend/**/*.cs, excluding every
    ``Errors`` folder and the test projects. A reference to an alias counts for its target."""
    files = [p for p in src._non_test_cs() if "Errors" not in p.parts]
    texts = [src.read(p) for p in files]
    counts: dict[str, int] = {}
    for d in error_definitions():
        n = 0
        for ident in [f"{d['group']}.{d['name']}"] + d["aliases"]:
            pat = re.compile(r"\b" + re.escape(ident) + r"\b")
            n += sum(len(pat.findall(t)) for t in texts)
        counts[f"{d['group']}.{d['name']}"] = n
    return counts


def inline_code_uses(error_code: str) -> list[str]:
    """``File.cs:line`` for each line outside the ``Errors`` folders and the test projects
    that writes the error code as a string literal (an inline ``ApiResponse.Fail(..., "<code>")``)."""
    needle = f'"{error_code}"'
    hits = []
    for p in sorted(src._non_test_cs()):
        if "Errors" in p.parts:
            continue
        for i, line in enumerate(src.read(p).split("\n"), start=1):
            if needle in line:
                hits.append(f"{p.name}:{i}")
    return hits


def unreferenced_errors() -> list[str]:
    counts = error_reference_counts()
    return sorted(k for k, v in counts.items() if v == 0)


def count_inline_error_constructions() -> int:
    """Error.<Type>(...) calls outside the static *Errors classes (services, helpers)."""
    n = 0
    for p in src._non_test_cs():
        if p.parent == ERRORS_DIR:
            continue
        n += len(re.findall(r"\bError\.(?:Failure|Validation|NotFound|Conflict|Unauthorized|Forbidden|TooManyRequests)\(",
                            src.read(p)))
    return n


def find_line(path: Path, pattern: str) -> int:
    for i, line in enumerate(src.read(path).split("\n"), start=1):
        if re.search(pattern, line):
            return i
    raise ValueError(f"{pattern!r} not found in {path}")


# ---------------------------------------------------------------------------
# Appendix A sources
# ---------------------------------------------------------------------------
# FR-4-06 gives the allowed values of the applied policy types. Each fragment below is
# a substring of that sentence (checked by the tests).
POLICY_LIMITS = {
    "deposit": "1–3 whole months (#151)",
    "renewal": "renewal invoice lead time 1–14 days before the end date, renewal length 1–12 months, minimum ≤ maximum (#153)",
    "cancellation": "full refund from 1–60 days' notice, partial refund from 1 day up to the full-refund notice, partial refund 0–100 % (#152, BR-RSV-05)",
    "overdue": "grace 0–90 days, days to default 1–365, grace ≤ days to default",
}

# docs/BUSINESS_RULES_ROADMAP.md (Vietnamese), BR-01 to BR-07: title, difficulty and the
# acceptance criterion ("Nghiệm thu") translated faithfully.
ROADMAP_EN = {
    "BR-01": ("Unit transfer policy (chính sách đổi kho)",
              "A limit of 3 allows the 3rd transfer and rejects the 4th; API and FE show the same limit; a customer cannot edit the policy."),
    "BR-02": ("Hourly entry/exit statistics (thống kê ra/vào theo giờ)",
              "Chart totals match the log; failures and successes are distinguished; day boundaries and empty data are checked."),
    "BR-03": ("Shift change request (xin đổi ca)",
              "A repeated approval does not change the schedule again; a rejection keeps the schedule; no staffing gap is created outside the agreed rules."),
    "BR-04": ("Confirmation of goods in/out (xác nhận nhập/xuất hàng)",
              "A rejection does not change the confirmed stock; an outbound request does not exceed the stock; a repeated confirmation does not add or subtract twice."),
    "BR-05": ("Appointments with staff (lịch hẹn có staff)",
              "No slot can be booked without staff and no on-duty person is lost silently; the fix must not only add a condition that blocks off-shift staff and then leave the customer stuck."),
    "BR-06": ("Compensation for damaged goods (đền bù hàng hỏng)",
              "No payout without approval, no duplicate payout, and no editing back of settled evidence or values that loses the history."),
    "BR-07": ("Unit transfer that follows the handover (chuyển kho đúng bàn giao)",
              "A transfer on a future date keeps the old unit that still holds goods; cancellation, expiry, late or repeated webhooks and concurrent actions do not cause duplicate allocation or money."),
}
DIFFICULTY_EN = {"dễ": "easy", "dễ–vừa": "easy to medium", "vừa": "medium", "vừa–khó": "medium to hard",
                 "khó": "hard", "khó nhất": "hardest"}


@lru_cache(maxsize=None)
def roadmap() -> list[dict]:
    """BR-01..BR-07 sections of BUSINESS_RULES_ROADMAP.md: id, source title, difficulty, acceptance."""
    out = []
    cur = None
    for line in src.read(ROADMAP_MD).split("\n"):
        h = re.match(r"^##\s+\d+\.\s+(BR-\d+)\s+—\s+(.*?)\s+\(([^)]+)\)\s*$", line)
        if h:
            cur = {"id": h.group(1), "title": h.group(2), "difficulty": h.group(3), "accept": ""}
            out.append(cur)
            continue
        if line.startswith("## "):
            cur = None
        if cur and "Nghiệm thu:" in line:
            cur["accept"] = line.split("Nghiệm thu:", 1)[1].strip()
    return out


# ---------------------------------------------------------------------------
def build(out_path: Path) -> list[tuple[str, str]]:
    b = DocBuilder()
    front_matter(b, DOC_TITLE,
                 f"First version, generated from {SRS} (version {src.srs_info()['Document version']}), "
                 "the backend error definitions and docs/BUSINESS_RULES_ROADMAP.md.",
                 subject="SWP391 Business Rules (FPT University, FA25 template layout)")

    b.heading(1, DOC_TITLE)

    # ------------------------------------------------------------------ 1
    b.heading(2, "1. Master Business Rules Matrix")
    s5 = src.srs_section("5")
    for blk in s5:
        if isinstance(blk, md.Paragraph):
            b.blocks([blk])
            break
    rt = rules_table()
    b.table(list(rt.header), rt.rows, widths=[1250, 4350, 2000, 1450], shade=SHADE_RULES, small=True)
    cite(b, f"{SRS} section 5 (rules table)")
    for k, blk in enumerate(s5):
        if isinstance(blk, md.Heading):
            b.heading(3, blk.text)
            for rest in s5[k + 1:]:
                if isinstance(rest, md.Table):
                    b.table(list(rest.header), rest.rows, widths=[3100, 2900, 3050], aligns=rest.aligns, small=True)
                else:
                    b.blocks([rest])
            break
    cite(b, f"{SRS} section 5 (GoBox booking demo profile)")

    # ------------------------------------------------------------------ 2
    b.heading(2, "2. Traceability: Business Rules to Requirements and Use Cases")
    b.paragraph("Each row lists the requirement (FR), non-functional requirement (NFR), use case (UC) and "
                "other business-rule rows of the SRS tables whose text cites the rule. A reference written as "
                "`BR-FIN-01/04/05`, `BR-REN-02–04` or `BR-INS-01 to BR-INS-06` counts for every rule in it.")
    tr = traceability()
    rows = []
    for rid in rule_ids():
        t = tr[rid]
        fmt = lambda ids: ", ".join(code(i) for i in ids) if ids else "—"
        cells = [fmt(t["FR"]), fmt(t["NFR"]), fmt(t["UC"]), fmt(t["BR"])]
        if not any(t.values()):
            cells[0] = "Not referenced"
        rows.append([code(rid)] + cells)
    b.table(["Business rule", "Functional requirements", "NFR", "Use cases", "Other rules"], rows,
            widths=[1200, 3600, 1000, 1000, 2250], small=True)
    cite(b, f"{SRS} sections 3.2, 4, 5 and 9 (table rows)")

    # ------------------------------------------------------------------ 3
    b.heading(2, "3. Business Error and Exception Matrix")
    mapping, forced, lines = status_mapping()
    mw = src.rel(MIDDLEWARE_CS)
    b.paragraph("A business error is an `Error` (code, description, type) thrown as an `AppException`. "
                f"`AppExceptionMiddleware` maps its type to an HTTP status and returns the description as the "
                "response message with the error code.")
    b.table(["Error type", "HTTP status", "Source"],
            [[code(t), str(s), code(f"AppExceptionMiddleware.cs:{lines[t]}")]
             for t, s in sorted(mapping.items(), key=lambda kv: kv[1])],
            widths=[3000, 2000, 4050], small=True)
    cite(b, f"{mw} (ErrorType Failure is the default branch)")
    if forced:
        b.paragraph("Codes forced to 404 whatever their type: " + ", ".join(code(c) for c in sorted(forced))
                    + f" ({mw}, `NotFoundErrorCodes`).")
    defs = error_definitions()
    refs = error_reference_counts()
    rows = []
    for d in sorted(defs, key=lambda x: (http_status(x), x["code"], x["group"], x["name"])):
        cause = f"{code(d['group'] + '.' + d['name'])}, type {d['type']}"
        if d["params"]:
            cause += f"<br>Parameters: {code(d['params'])}"
        if d["aliases"]:
            cause += "<br>Also exposed as " + ", ".join(code(a) for a in d["aliases"])
        if refs[f"{d['group']}.{d['name']}"] == 0:
            cause += "<br>Defined; no reference in backend code"
            inline = inline_code_uses(d["code"])
            if inline:
                cause += "<br>The same code is returned inline at " + ", ".join(code(h) for h in inline)
        rows.append([str(http_status(d)), code(d["code"]), cause, user_message_cell(d),
                     code(f"{Path(d['file']).name}:{d['line']}")])
    b.table(["HTTP status", "Error code", "Cause (error definition)", "User message", "Source"], rows,
            widths=[800, 2000, 2250, 3050, 950], small=True)
    cite(b, "backend/SelfStorageSystem.Domain/Errors/*.cs (every static Error definition)")
    unref = unreferenced_errors()
    b.paragraph(f"{len(defs)} definitions, {len(unref)} not referenced: "
                + (", ".join(code(u) for u in unref) if unref else "none")
                + ". References are counted as `<Class>.<Member>` in backend/**/*.cs, excluding the `Errors` "
                "folders and the test projects; a reference to an alias counts for its target.")
    b.paragraph("The code holds one text per error (`Error.Description`). The API returns it as the response "
                "message, so it is both the description of the cause and the user message. Messages written in "
                "Vietnamese in the code are translated here; the original text is kept in parentheses. "
                "Placeholders such as `{min}` are filled in at run time.")
    dup = {}
    for d in defs:
        dup.setdefault(d["code"], []).append(f"{d['group']}.{d['name']}")
    dups = {c: n for c, n in dup.items() if len(n) > 1}
    if dups:
        b.paragraph("Error codes shared by more than one definition: "
                    + "; ".join(f"{code(c)} ({', '.join(n)})" for c, n in sorted(dups.items())) + ".")
    b.paragraph(f"Not listed above: {count_inline_error_constructions()} `Error.<Type>(...)` constructions made inline "
                "in services and helpers outside the static `*Errors` classes, and the responses produced "
                "directly by the host:")
    prog = src.BACKEND / "SelfStorageSystem" / "Program.cs"
    web = src.BACKEND / "SelfStorageSystem" / "Controllers" / "WebhooksV1Controller.cs"
    hosts = []
    for path, ecode, status, label in (
            (prog, "System.InternalError", "500", "Unhandled exception"),
            (prog, "Validation.Failed", "422", "Model validation failed"),
            (prog, "Auth.Unauthorized", "401", "Missing or invalid token"),
            (prog, "Auth.Forbidden", "403", "Authenticated but not allowed"),
            (web, "Payment.WebhookNotConfigured", "503", "SePay webhook key not configured on the server"),
            (web, "Payment.InvalidWebhookApiKey", "401", "SePay webhook key missing or wrong")):
        hosts.append([status, code(ecode), label,
                      code(f"{path.name}:{find_line(path, re.escape(chr(34) + ecode + chr(34)))}")])
    b.table(["HTTP status", "Error code", "Situation", "Source"], hosts, widths=[1000, 3000, 3600, 1450], small=True)
    cite(b, "backend/SelfStorageSystem/Program.cs; backend/SelfStorageSystem/Controllers/WebhooksV1Controller.cs")

    # ------------------------------------------------------------------ 4
    b.heading(2, "4. Cross-Role Feature Entitlement Matrix")
    s10 = src.srs_section("10")
    b.blocks([x for x in s10 if isinstance(x, md.Paragraph)])
    for x in s10:
        if isinstance(x, md.Table):
            first = 3650
            rest = (TEXT_W - first) // 5
            w = [first] + [rest] * 5
            w[0] += TEXT_W - sum(w)
            b.table(x.header, x.rows, widths=w, small=True, aligns=x.aligns)
    cite(b, f"{SRS} section 10; role definitions in docs/ROLES_AND_PERMISSIONS.md")

    # ------------------------------------------------------------ Appendix A
    b.heading(2, "Appendix A. Configurable Parameters")
    b.paragraph("The SRS names two kinds of configurable values: policy types published as versions by the "
                "Business Operations Manager (FR-4-05), and the rules of section 5 marked \"policy\".")
    b.heading(3, "A.1. Policy types and allowed values")
    fr405 = raw_srs_cell("FR-4-05", 1)
    types = re.search(r"Policy types: (.*?)\. A version", fr405, re.S).group(1)
    status_of = {}
    for part in re.findall(r"`(\w+)`(?:\s*\(([^)]*)\))?", types):
        status_of[part[0]] = f"{part[1].split(',')[0]} ({part[1].split(',', 1)[1].strip()})" if "," in part[1] else (part[1] or "applied")
    rows = [[code(t), s, esc(POLICY_LIMITS.get(t, "FR-4-06 gives no limits for this type"))] for t, s in status_of.items()]
    b.table(["Policy type", "Status (FR-4-05)", "Allowed values checked on save (FR-4-06)"], rows,
            widths=[1800, 2400, 4850], small=True)
    cite(b, f"{SRS} FR-4-05 and FR-4-06 (section 4.4.2)")
    b.heading(3, "A.2. Rules marked \"policy\"")
    rows = []
    for r in rules_table().rows:
        if md.plain_text(r[3]) == "policy":
            rows.append([r[0], esc(src.first_sentence(md.plain_text(r[1]), 160)), r[2]])
    b.table(["ID", "Rule (first sentence)", "Default value"], rows, widths=[1250, 4800, 3000], small=True)
    cite(b, f"{SRS} section 5 (\"Rules marked policy must be editable by the Business Operations Manager (FR-4-05)\")")
    b.heading(3, "A.3. Planned rule changes (BR-01 to BR-07)")
    b.paragraph("These IDs belong to docs/BUSINESS_RULES_ROADMAP.md and are not the `BR-XXX-NN` rules of the SRS. "
                "The status of each item follows the GitHub Issue labelled `business-rule`, not the check boxes "
                "of the roadmap file. Translated from Vietnamese.")
    rows = []
    for r in roadmap():
        title, accept = ROADMAP_EN[r["id"]]
        rows.append([code(r["id"]), esc(title), DIFFICULTY_EN[r["difficulty"]], esc(accept)])
    b.table(["ID", "Title", "Difficulty", "Acceptance criterion"], rows, widths=[900, 2400, 1250, 4500], small=True)
    cite(b, "docs/BUSINESS_RULES_ROADMAP.md sections 1 to 7")

    # ------------------------------------------------------------ Appendix B
    b.heading(2, "Appendix B. State Transitions")
    _, states = srs_doc._split(src.srs_section("6"), 3)
    for k, (h, blks) in enumerate(states, start=1):
        name = srs_doc._strip_num(h.text)
        b.heading(3, f"B.{k}. {name}")
        codeblk = next((x for x in blks if isinstance(x, md.Code)), None)
        if codeblk:
            rows = srs_doc._mermaid_transitions(codeblk.text)
            if rows:
                b.table(["From", "To", "Trigger"], rows, widths=[2400, 2400, 4250], small=True)
        for x in blks:
            if isinstance(x, md.Heading):
                b.label(x.text)
            elif isinstance(x, md.Table) and x.header[0].startswith("Status"):
                b.table(x.header, x.rows, widths=[1700, 1700, 4000, 1650], small=True)
            elif not isinstance(x, md.Code):
                b.blocks([x])
        cite(b, f"{SRS} section {md.heading_number(h.text)}")

    # ------------------------------------------------------------ Appendix C
    b.heading(2, "Appendix C. Open Questions")
    items = next(x for x in src.srs_section("12") if isinstance(x, md.ListBlock)).items
    rows = [[str(i), it.text] for i, it in enumerate(items, start=1) if i != NFR_OPEN_ISSUE]
    b.table(["#", "Open issue"], rows, widths=[600, 8450], small=True)
    cite(b, f"{SRS} section 12 (item {NFR_OPEN_ISSUE}, on NFR targets, is in the Nonfunctional Requirements document)")

    b.finish_toc()
    b.save(out_path)
    return b.gaps


# SRS section 12 item about NFR targets (kept out of the rules appendix).
NFR_OPEN_ISSUE = 9
