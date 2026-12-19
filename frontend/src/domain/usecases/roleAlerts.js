import {
  ADMIN_ROLES,
  BUSINESS_OPERATIONS_ROLES,
  MANAGER_ROLES,
  STAFF_ROLES,
  hasAnyRole,
} from "../../constants/roles.js";

const GROUP_ORDER = Object.freeze({
  urgent: 0,
  approval: 1,
  notice: 2,
});

const RESOLVED_TICKET_STATUSES = new Set(["resolved", "closed", "completed", "cancelled"]);
const CHECKIN_DUE_STATUSES = new Set(["paid", "confirmed", "reserved"]);
const PENDING_INSPECTION_STATUSES = new Set(["pending_inspection", "pending", "scheduled", "in_progress"]);
const CLOSED_INSPECTION_STATUSES = new Set(["completed", "cancelled", "closed"]);
const LOCKED_CREDENTIAL_STATUSES = new Set(["suspended", "revoked", "locked"]);
const CLOSED_DELINQUENT_STATUSES = new Set(["resolved", "closed", "settled", "cancelled", "liquidated"]);
const CLOSED_CLAIM_STATUSES = new Set(["resolved", "closed", "rejected", "paid", "completed"]);
const CRITICAL_AUDIT_PATTERN = /(role|status|lock|disable|suspend|policy|facility|assign|waive|liquidat|delete|permission)/i;

const toList = (value) => (Array.isArray(value) ? value : Array.isArray(value?.items) ? value.items : []);
const norm = (value) => String(value ?? "").trim().toLowerCase();

function sortAlerts(alerts) {
  return [...alerts].sort((a, b) => (GROUP_ORDER[a.group] ?? 9) - (GROUP_ORDER[b.group] ?? 9));
}

export function getVietnamTodayIso(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const pick = (type) => parts.find((part) => part.type === type)?.value || "00";
  return `${pick("year")}-${pick("month")}-${pick("day")}`;
}

/**
 * Strictly isolate notification scope by BOTH active portal route and verified JWT roles.
 * Never mixes alerts across roles for multi-role accounts (e.g. Admin + BOM),
 * and leaves /manager/* to the existing ManagerBell.
 */
export function resolveNotificationPortal(pathname, user) {
  if (!pathname || !user) return null;
  const roles = (Array.isArray(user.roles) ? user.roles : []).map((r) => norm(r)).filter(Boolean);
  if (roles.length === 0) return null;

  if (pathname.startsWith("/manager")) return null;
  if (pathname.startsWith("/staff") && hasAnyRole(roles, [...STAFF_ROLES, ...MANAGER_ROLES])) return "staff";
  if (pathname.startsWith("/ops") && hasAnyRole(roles, BUSINESS_OPERATIONS_ROLES)) return "bom";
  if (pathname.startsWith("/admin") && hasAnyRole(roles, ADMIN_ROLES)) return "admin";
  return null;
}

export function buildStaffAlerts(snapshot = {}, lang = "vi", todayStr = getVietnamTodayIso()) {
  const en = lang === "en";
  const L = (vi, english) => (en ? english : vi);
  const alerts = [];

  const reservations = toList(snapshot.reservations);
  const dueCheckIns = reservations.filter((r) => {
    if (!CHECKIN_DUE_STATUSES.has(norm(r?.status))) return false;
    const rawDate = String(r?.startDate || r?.checkInDate || "").slice(0, 10);
    return Boolean(rawDate) && rawDate <= todayStr;
  });
  if (dueCheckIns.length > 0) {
    alerts.push({
      id: "staff-checkin-due",
      group: "urgent",
      iconKey: "checkin",
      count: dueCheckIns.length,
      title: L(
        `${dueCheckIns.length} đơn nhận kho đến hạn hôm nay`,
        `${dueCheckIns.length} check-in(s) due today`,
      ),
      detail: L(
        "Chưa hoàn tất bàn giao cho khách tại quầy",
        "Pending counter handover and PIN activation",
      ),
      to: "/staff/dashboard?tab=checkin",
    });
  }

  const tickets = toList(snapshot.tickets);
  const openTickets = tickets.filter((tk) => !RESOLVED_TICKET_STATUSES.has(norm(tk?.status)));
  if (openTickets.length > 0) {
    const callTickets = openTickets.filter((tk) => String(tk?.ticketNo || "").toUpperCase().startsWith("TCK-CALL-"));
    const urgentTickets = openTickets.filter((tk) => ["urgent", "high"].includes(norm(tk?.priority)));
    const isUrgent = callTickets.length > 0 || urgentTickets.length > 0;
    const detail = callTickets.length > 0
      ? L(
          `Gồm ${callTickets.length} yêu cầu gọi nhắc quá hạn (TCK-CALL)`,
          `Includes ${callTickets.length} overdue follow-up call(s) (TCK-CALL)`,
        )
      : L(
          "Yêu cầu hỗ trợ đang được giao cho bạn xử lý",
          "Assigned support tickets awaiting your action",
        );

    alerts.push({
      id: "staff-tickets",
      group: isUrgent ? "urgent" : "approval",
      iconKey: "ticket",
      count: openTickets.length,
      title: L(
        `${openTickets.length} ticket hỗ trợ được giao đang mở`,
        `${openTickets.length} open assigned ticket(s)`,
      ),
      detail,
      to: "/staff/dashboard?tab=issues",
    });
  }

  const inspections = toList(snapshot.inspections);
  const pendingInspections = inspections.filter((item) => {
    const status = norm(item?.status);
    if (!status) return false;
    return PENDING_INSPECTION_STATUSES.has(status) || !CLOSED_INSPECTION_STATUSES.has(status);
  });
  if (pendingInspections.length > 0) {
    alerts.push({
      id: "staff-inspections",
      group: "approval",
      iconKey: "inspection",
      count: pendingInspections.length,
      title: L(
        `${pendingInspections.length} lịch nghiệm thu trả kho được phân công`,
        `${pendingInspections.length} assigned move-out inspection(s)`,
      ),
      detail: L(
        "Cần kiểm tra tình trạng kho và gửi biên bản nghiệm thu",
        "Inspect unit condition and submit move-out report",
      ),
      to: "/staff/inspections",
    });
  }

  const refundsQueue = toList(snapshot.refundsQueue);
  const counterCashRefunds = refundsQueue.filter((item) => {
    const status = norm(item?.status);
    if (status === "pending_counter_payout") return true;
    return norm(item?.provider) === "cash" && ["pending", "approved"].includes(status);
  });
  if (counterCashRefunds.length > 0) {
    alerts.push({
      id: "staff-cash-refunds",
      group: "urgent",
      iconKey: "refund",
      count: counterCashRefunds.length,
      title: L(
        `${counterCashRefunds.length} khoản hoàn cọc tiền mặt chờ chi tại quầy`,
        `${counterCashRefunds.length} counter cash refund(s) awaiting payout`,
      ),
      detail: L(
        "Cần xác nhận chi trả tiền mặt cho khách sau trả kho",
        "Confirm cash payout after move-out settlement",
      ),
      to: "/staff/dashboard?tab=moveout",
    });
  }

  const overdueAgreements = toList(snapshot.overdueAgreements);
  if (overdueAgreements.length > 0) {
    const unlocked = overdueAgreements.filter(
      (ag) => !LOCKED_CREDENTIAL_STATUSES.has(norm(ag?.credentialStatus)),
    );
    if (unlocked.length > 0) {
      alerts.push({
        id: "staff-overdue-lock",
        group: "urgent",
        iconKey: "overdue",
        count: unlocked.length,
        title: L(
          `${unlocked.length} hợp đồng quá hạn cần khóa/kiểm tra`,
          `${unlocked.length} overdue agreement(s) needing access lock`,
        ),
        detail: L(
          "Kiểm tra tình trạng khóa thực tế và khóa mã PIN truy cập",
          "Verify physical lock and suspend PIN access",
        ),
        to: "/staff/dashboard?tab=access#overdue",
      });
    } else {
      alerts.push({
        id: "staff-overdue-monitor",
        group: "notice",
        iconKey: "overdue",
        count: overdueAgreements.length,
        title: L(
          `${overdueAgreements.length} hợp đồng quá hạn đã khóa PIN`,
          `${overdueAgreements.length} overdue agreement(s) with locked PIN`,
        ),
        detail: L(
          "Đang theo dõi tại cơ sở phụ trách",
          "Under monitoring at your assigned facility",
        ),
        to: "/staff/dashboard?tab=access#overdue",
      });
    }
  }

  return sortAlerts(alerts);
}

export function buildBomAlerts(snapshot = {}, lang = "vi", todayStr = getVietnamTodayIso()) {
  const en = lang === "en";
  const L = (vi, english) => (en ? english : vi);
  const alerts = [];
  const unavailable = snapshot.unavailable || {};

  const delinquentCases = toList(snapshot.delinquentCases);
  const openDelinquent = delinquentCases.filter((item) => !CLOSED_DELINQUENT_STATUSES.has(norm(item?.status)));
  if (openDelinquent.length > 0) {
    const unwaivedCount = openDelinquent.filter((item) => !item?.isWaived && Number(item?.lateFeeAmount || 0) > 0).length;
    alerts.push({
      id: "bom-delinquent",
      group: "urgent",
      iconKey: "delinquent",
      count: openDelinquent.length,
      title: L(
        `${openDelinquent.length} hồ sơ quá hạn toàn mạng lưới`,
        `${openDelinquent.length} network delinquent case(s)`,
      ),
      detail: unwaivedCount > 0
        ? L(
            `Có ${unwaivedCount} hồ sơ đang phát sinh phí trễ hạn cần theo dõi`,
            `${unwaivedCount} case(s) with active late fees for review`,
          )
        : L(
            "Theo dõi dư nợ quá hạn và xét miễn phí trễ hạn (FR-4-12)",
            "Monitor overdue balances and late-fee waivers (FR-4-12)",
          ),
      to: "/ops/delinquent",
    });
  }

  const compensationClaims = toList(snapshot.compensationClaims);
  const openClaims = compensationClaims.filter((item) => !CLOSED_CLAIM_STATUSES.has(norm(item?.status)));
  if (openClaims.length > 0) {
    alerts.push({
      id: "bom-compensation",
      group: "approval",
      iconKey: "claim",
      count: openClaims.length,
      title: L(
        `${openClaims.length} yêu cầu bồi thường hàng hóa đang mở`,
        `${openClaims.length} open goods compensation claim(s)`,
      ),
      detail: L(
        "Cần rà soát mức bồi thường và phê duyệt xử lý (FR-4-16)",
        "Review claim amount and incident resolution (FR-4-16)",
      ),
      to: "/ops/compensation",
    });
  }

  const policies = toList(snapshot.policies);
  const scheduledPolicies = policies.filter((p) => norm(p?.state || p?.status) === "scheduled");
  if (scheduledPolicies.length > 0) {
    alerts.push({
      id: "bom-policies-scheduled",
      group: "notice",
      iconKey: "policy",
      count: scheduledPolicies.length,
      title: L(
        `${scheduledPolicies.length} phiên bản chính sách chờ kích hoạt`,
        `${scheduledPolicies.length} scheduled policy version(s)`,
      ),
      detail: L(
        "Chính sách đã lên lịch hiệu lực, kiểm tra trước ngày áp dụng",
        "Scheduled for future effective date — review before activation",
      ),
      to: "/ops/policies",
    });
  }

  const canCheckRates = !unavailable.facilities && !unavailable.unitTypes && !unavailable.rates;
  const canCheckFees = !unavailable.fees;

  let missingRatePairs = 0;
  if (canCheckRates) {
    const activeFacilities = toList(snapshot.facilities).filter((f) => norm(f?.status || "active") === "active");
    const activeUnitTypes = toList(snapshot.unitTypes).filter(
      (ut) => ut?.isActive !== false && norm(ut?.status || "active") !== "inactive",
    );
    const activeRateKeys = new Set(
      toList(snapshot.rates)
        .filter((r) => {
          const from = String(r?.validFrom || "").slice(0, 10);
          const to = r?.validTo ? String(r.validTo).slice(0, 10) : "";
          return (!from || from <= todayStr) && (!to || to > todayStr);
        })
        .map((r) => `${r.facilityId}:${r.unitTypeId}`),
    );
    for (const f of activeFacilities) {
      for (const ut of activeUnitTypes) {
        if (!activeRateKeys.has(`${f.id}:${ut.id}`)) {
          missingRatePairs += 1;
        }
      }
    }
  }

  let missingLateFee = false;
  if (canCheckFees) {
    const activeLateFees = toList(snapshot.fees).filter((fee) => {
      if (norm(fee?.feeType) !== "late_fee" || fee?.isActive === false) return false;
      const from = String(fee?.validFrom || "").slice(0, 10);
      const to = fee?.validTo ? String(fee.validTo).slice(0, 10) : "";
      return (!from || from <= todayStr) && (!to || to > todayStr);
    });
    missingLateFee = activeLateFees.length === 0;
  }

  if (missingRatePairs > 0 || missingLateFee) {
    const parts = [];
    if (missingRatePairs > 0) {
      parts.push(L(`${missingRatePairs} cặp cơ sở/loại kho chưa có giá`, `${missingRatePairs} facility/unit-type pair(s) missing rate`));
    }
    if (missingLateFee) {
      parts.push(L("thiếu quy tắc phí trễ hạn (late_fee)", "missing active late_fee rule"));
    }
    alerts.push({
      id: "bom-pricing-gaps",
      group: "urgent",
      iconKey: "pricing",
      count: missingRatePairs + (missingLateFee ? 1 : 0),
      title: L(
        "Cấu hình biểu giá / phí phạt chưa đầy đủ",
        "Incomplete pricing or late-fee configuration",
      ),
      detail: parts.join(" • "),
      to: "/ops/pricing",
    });
  }

  const overview = snapshot.overview;
  if (overview && !unavailable.overview) {
    const breakdown = Array.isArray(overview.facilityBreakdown) ? overview.facilityBreakdown : [];
    const highOccupancy = breakdown.filter(
      (f) => norm(f?.status || "active") === "active" && Number(f?.occupancyRate || 0) >= 85,
    );
    const maintenanceUnits = Number(overview?.occupancyKpi?.maintenanceUnits || 0);
    if (highOccupancy.length > 0 || maintenanceUnits > 0) {
      const detailParts = [];
      if (highOccupancy.length > 0) {
        detailParts.push(
          L(
            `${highOccupancy.length} cơ sở lấp đầy ≥ 85%`,
            `${highOccupancy.length} facility/facilities at ≥ 85% occupancy`,
          ),
        );
      }
      if (maintenanceUnits > 0) {
        detailParts.push(
          L(
            `${maintenanceUnits} ô đang bảo trì`,
            `${maintenanceUnits} unit(s) in maintenance`,
          ),
        );
      }
      alerts.push({
        id: "bom-capacity",
        group: highOccupancy.length > 0 ? "approval" : "notice",
        iconKey: "capacity",
        count: highOccupancy.length + (maintenanceUnits > 0 ? 1 : 0),
        title: L(
          "Cảnh báo công suất toàn mạng lưới",
          "Network capacity alert",
        ),
        detail: detailParts.join(" • "),
        to: "/ops/capacity",
      });
    }
  }

  return sortAlerts(alerts);
}

export function buildAdminAlerts(snapshot = {}, lang = "vi") {
  const en = lang === "en";
  const L = (vi, english) => (en ? english : vi);
  const alerts = [];

  const summary = snapshot.loginHistoryReport?.summary || {};
  const suspicious = Number(summary.suspiciousAttemptsCount || 0);
  const lockedAttempts = Number(summary.lockedAttempts || 0);
  const blockedAttempts = Number(summary.blockedAttempts || 0);
  const securityTotal = suspicious + lockedAttempts + blockedAttempts;
  if (securityTotal > 0) {
    alerts.push({
      id: "admin-security-logins",
      group: "urgent",
      iconKey: "security",
      count: securityTotal,
      title: L(
        `Cảnh báo bảo mật đăng nhập (${suspicious} bất thường)`,
        `Login security alert (${suspicious} suspicious)`,
      ),
      detail: L(
        `Bị khóa: ${lockedAttempts} • Bị chặn: ${blockedAttempts}`,
        `Locked: ${lockedAttempts} • Blocked: ${blockedAttempts}`,
      ),
      to: "/admin/login-history",
    });
  }

  const lockedCount = Number(snapshot.lockedUsersCount || 0);
  const disabledCount = Number(snapshot.disabledUsersCount || 0);
  const restrictedCount = lockedCount + disabledCount;
  if (restrictedCount > 0) {
    alerts.push({
      id: "admin-restricted-users",
      group: "approval",
      iconKey: "userLock",
      count: restrictedCount,
      title: L(
        `${restrictedCount} tài khoản đang bị khóa / vô hiệu hóa`,
        `${restrictedCount} locked or disabled account(s)`,
      ),
      detail: L(
        `Khóa: ${lockedCount} • Vô hiệu hóa: ${disabledCount}`,
        `Locked: ${lockedCount} • Disabled: ${disabledCount}`,
      ),
      to: "/admin/users",
    });
  }

  const activeUsers = toList(snapshot.activeUsers);
  const unassignedOpsStaff = activeUsers.filter((u) => {
    const status = norm(u?.status || "active");
    if (status && status !== "active") return false;
    const roles = (Array.isArray(u?.roles) ? u.roles : []).map((r) => norm(r));
    const isFacilityPerson = hasAnyRole(roles, [...STAFF_ROLES, ...MANAGER_ROLES]);
    if (!isFacilityPerson) return false;
    return !Array.isArray(u?.assignedFacilityIds) || u.assignedFacilityIds.length === 0;
  });
  if (unassignedOpsStaff.length > 0) {
    alerts.push({
      id: "admin-unassigned-staff",
      group: "approval",
      iconKey: "unassigned",
      count: unassignedOpsStaff.length,
      title: L(
        `${unassignedOpsStaff.length} nhân sự cơ sở chưa được gán cơ sở`,
        `${unassignedOpsStaff.length} staff/manager account(s) without facility`,
      ),
      detail: L(
        "Cần phân công cơ sở để nhân sự vận hành đúng phạm vi",
        "Assign a facility so staff/managers can operate",
      ),
      to: "/admin/users",
    });
  }

  const facilities = toList(snapshot.facilities);
  const inactiveFacilities = facilities.filter((f) => norm(f?.status || "active") !== "active");
  if (inactiveFacilities.length > 0) {
    alerts.push({
      id: "admin-inactive-facilities",
      group: "notice",
      iconKey: "facility",
      count: inactiveFacilities.length,
      title: L(
        `${inactiveFacilities.length} cơ sở đang ngừng hoạt động`,
        `${inactiveFacilities.length} inactive/suspended facility/facilities`,
      ),
      detail: L(
        "Kiểm tra trạng thái vận hành cơ sở trong hệ thống",
        "Review facility status in system administration",
      ),
      to: "/admin/facilities",
    });
  }

  const auditLogs = toList(snapshot.auditLogs24h);
  const criticalLogs = auditLogs.filter(
    (log) => CRITICAL_AUDIT_PATTERN.test(`${log?.action || ""} ${log?.entityType || ""}`),
  );
  if (criticalLogs.length > 0) {
    alerts.push({
      id: "admin-audit-24h",
      group: "notice",
      iconKey: "audit",
      count: criticalLogs.length,
      title: L(
        `${criticalLogs.length} thay đổi quản trị quan trọng trong 24h`,
        `${criticalLogs.length} critical audit event(s) in last 24h`,
      ),
      detail: L(
        "Liên quan phân quyền, trạng thái tài khoản, cơ sở hoặc chính sách",
        "Covers roles, account status, facilities, or policy changes",
      ),
      to: "/admin/audit-log",
    });
  }

  return sortAlerts(alerts);
}
