/**
 * DataDemo — DỮ LIỆU MẪU cho toàn bộ cổng Manager.
 * Chỉ dùng để xem trước giao diện khi backend chưa có dữ liệu.
 * Bật/tắt bằng nút "Dữ liệu mẫu" (trang Tổng quan, Ô kho) hoặc thêm ?demo=1 vào URL.
 *
 * Mọi trang dùng CHUNG một "thế giới" dữ liệu (getDemoWorld): cùng ô kho, khách thuê,
 * nhân viên, hợp đồng. Nhờ vậy mã kho / tên khách / số hợp đồng khớp nhau giữa các tab.
 * Khi bật, apiClient trả dữ liệu từ demoApi() thay vì gọi backend cho các API /manager/...
 * Không ảnh hưởng dữ liệu thật: khi tắt, các trang gọi API như bình thường.
 */

const STORAGE_KEY = "gobox_manager_dashboard_demo";

export function isManagerDemoOn() {
  try {
    const q = new URLSearchParams(window.location.search).get("demo");
    if (q === "1") localStorage.setItem(STORAGE_KEY, "1");
    if (q === "0") localStorage.removeItem(STORAGE_KEY);
    return localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setManagerDemo(on) {
  try {
    if (on) localStorage.setItem(STORAGE_KEY, "1");
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* trình duyệt chặn localStorage: bỏ qua */
  }
  world = null; // bật lại thì dữ liệu mẫu về như ban đầu
  window.dispatchEvent(new Event("gobox-manager-demo"));
}

const DAY = 24 * 60 * 60 * 1000;
const dayFromNow = (n) => {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  return new Date(d.getTime() + n * DAY).toISOString();
};
const isoDay = (offset) => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offset);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const atTime = (offsetDays, hm) => {
  const [h, m] = hm.split(":").map(Number);
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
};
const daysBetween = (a, b) => Math.round((new Date(b).setHours(0, 0, 0, 0) - new Date(a).setHours(0, 0, 0, 0)) / DAY);
const slug = (s) =>
  String(s)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/^\.|\.$/g, "");

/* ---------- Cơ sở ---------- */
export const DEMO_FACILITY = { code: "HCM-TD", name: "Thu Duc Self Storage", city: "Hồ Chí Minh", district: "TP. Thủ Đức", ward: "Phường Linh Trung", address: "12 Đường số 9, KCX Linh Trung", openingTime: "06:00", closingTime: "22:00" };

/* Một cơ sở khác (để xem trường hợp khách chuyển cơ sở) */
export const DEMO_OTHER_FACILITY = { id: 9002, code: "HN-CG", name: "Cau Giay Self Storage" };
function otherFacilityUnits() {
  const rows = [
    ["STD", "S", 4, "Kho thường Nhỏ", 890000],
    ["STD", "M", 12, "Kho thường Vừa", 2200000],
    ["STD", "M", 20, "Kho thường Vừa", 3200000],
    ["STD", "L", 40, "Kho thường Lớn", 6100000],
    ["FRZ", "S", 8, "Kho lạnh Nhỏ", 3100000],
    ["FRZ", "M", 12, "Kho lạnh Vừa", 4300000],
  ];
  const seq = {};
  return rows.map(([kind, size, area, type, price], i) => {
    const key = `${kind}-${size}`;
    seq[key] = (seq[key] || 0) + 1;
    return {
      id: 9100 + i,
      unitCode: `V2-HN-CG-${key}-${seq[key] + 4}`,
      unitTypeName: type,
      categoryName: kind === "FRZ" ? "Kho lạnh" : "Kho thường",
      storageCategory: kind === "FRZ" ? "cold" : "standard",
      areaM2: area,
      customMonthlyRate: price,
      physicalStatus: i === 3 ? "occupied" : "available",
    };
  });
}

/* ---------- Ô kho: 84 ô (kho thường + kho lạnh), 65 ô đang thuê ---------- */
const UNIT_GROUPS = [
  // [tên loại, nhóm, diện tích m², tổng, đang thuê, giữ chỗ, bảo trì, giá/tháng]
  ["Kho thường", "standard", 2, 10, 8, 1, 0, 490000],
  ["Kho thường", "standard", 4, 14, 11, 1, 1, 890000],
  ["Kho thường", "standard", 8, 10, 8, 1, 0, 1550000],
  ["Kho thường", "standard", 12, 8, 6, 0, 1, 2200000],
  ["Kho thường", "standard", 20, 10, 7, 1, 0, 3200000],
  ["Kho thường", "standard", 40, 5, 4, 0, 0, 6100000],
  ["Kho thường", "standard", 60, 3, 2, 0, 1, 8800000],
  ["Kho thường", "standard", 120, 3, 2, 1, 0, 14500000],
  ["Kho lạnh", "cold", 4, 8, 7, 0, 0, 1650000],
  ["Kho lạnh", "cold", 8, 5, 4, 1, 0, 3100000],
  ["Kho lạnh", "cold", 12, 4, 3, 0, 0, 4300000],
  ["Kho lạnh", "cold", 20, 4, 3, 1, 1, 5900000],
];
const DIMS = { 2: [2, 1], 4: [2, 2], 8: [4, 2], 12: [4, 3], 20: [5, 4], 40: [8, 5], 60: [10, 6], 120: [12, 10] };

// Mã ô kho thật: V2-<thành phố>-<cơ sở>-<STD|FRZ>-<S|M|L>-<số thứ tự>, vd V2-HCM-TD-STD-L-2
const DEMO_FACILITY_CODE = "V2-HCM-TD";
const sizeOf = (area) => (area <= 8 ? ["S", "Nhỏ"] : area <= 20 ? ["M", "Vừa"] : ["L", "Lớn"]);

function buildUnits() {
  const units = [];
  const seq = {};
  let id = 1;
  UNIT_GROUPS.forEach(([name, cat, area, total, occ, res, mnt, price]) => {
    const [sizeCode, sizeName] = sizeOf(area);
    const kind = cat === "cold" ? "FRZ" : "STD";
    for (let i = 0; i < total; i += 1) {
      const status = i < occ ? "occupied" : i < occ + res ? "reserved" : i < occ + res + mnt ? "maintenance" : "available";
      const key = `${kind}-${sizeCode}`;
      seq[key] = (seq[key] || 0) + 1;
      const [len, wid] = DIMS[area] || [area, 1];
      units.push({
        id,
        unitCode: `${DEMO_FACILITY_CODE}-${key}-${seq[key]}`,
        unitTypeName: `${name} ${sizeName}`,
        categoryName: name,
        storageCategory: cat,
        areaM: area,
        lengthM: len,
        widthM: wid,
        monthlyPrice: price,
        zoneLabel: cat === "cold" ? "Khu L" : `Khu ${["A", "B", "C"][id % 3]}`,
        floorLabel: "Tầng 1",
        physicalStatus: status,
      });
      id += 1;
    }
  });
  return units;
}

// Doanh thu tháng này = tổng giá thuê các ô đang thuê
const MONTHLY_RENT_TOTAL = UNIT_GROUPS.reduce((s, g) => s + g[4] * g[7], 0);

/* ---------- Thống kê theo năm: năm nay + 3 năm trước ---------- */
const THIS_YEAR = new Date().getFullYear();
const currentMonth = new Date().getMonth(); // 0..11
const SEASON = [0.92, 0.8, 0.95, 0.98, 1.0, 1.04, 1.06, 1.08, 1.03, 1.05, 1.1, 1.18];
function revenueYear(base, growth) {
  return SEASON.map((k, m) => Math.round((base * (1 + growth * m) * k) / 100000) * 100000);
}
const thisYearBase = MONTHLY_RENT_TOTAL / (SEASON[currentMonth] * (1 + 0.018 * currentMonth));
export const DEMO_REVENUE_BY_YEAR = {
  [THIS_YEAR]: revenueYear(thisYearBase, 0.018).map((v, m) => (m === currentMonth ? MONTHLY_RENT_TOTAL : m < currentMonth ? v : null)),
  [THIS_YEAR - 1]: revenueYear(thisYearBase * 0.86, 0.017),
  [THIS_YEAR - 2]: revenueYear(thisYearBase * 0.73, 0.016),
  [THIS_YEAR - 3]: revenueYear(thisYearBase * 0.6, 0.015),
};

// Lấp đầy (%) từng tháng theo loại kho
const TYPE_DEFS = [
  { key: "std-2", name: "Kho thường", area: 2, cold: false, base: [62, 70, 76, 80] },
  { key: "std-4", name: "Kho thường", area: 4, cold: false, base: [60, 68, 74, 79] },
  { key: "std-8", name: "Kho thường", area: 8, cold: false, base: [58, 66, 73, 80] },
  { key: "std-12", name: "Kho thường", area: 12, cold: false, base: [50, 58, 66, 75] },
  { key: "std-20", name: "Kho thường", area: 20, cold: false, base: [48, 56, 63, 70] },
  { key: "std-40", name: "Kho thường", area: 40, cold: false, base: [55, 64, 72, 80] },
  { key: "std-60", name: "Kho thường", area: 60, cold: false, base: [38, 46, 55, 67] },
  { key: "std-120", name: "Kho thường", area: 120, cold: false, base: [40, 50, 58, 67] },
  { key: "cold-4", name: "Kho lạnh", area: 4, cold: true, base: [62, 74, 82, 88] },
  { key: "cold-8", name: "Kho lạnh", area: 8, cold: true, base: [50, 62, 72, 80] },
  { key: "cold-12", name: "Kho lạnh", area: 12, cold: true, base: [55, 64, 70, 75] },
  { key: "cold-20", name: "Kho lạnh", area: 20, cold: true, base: [40, 52, 64, 75] },
];
const WAVE = [-4, -6, -2, 0, 1, 2, 3, 3, 1, 2, 4, 5];
export const DEMO_OCCUPANCY_BY_TYPE_BY_YEAR = Object.fromEntries(
  [3, 2, 1, 0].map((ago, yi) => {
    const year = THIS_YEAR - ago;
    return [
      year,
      TYPE_DEFS.map((t) => ({
        key: t.key,
        name: t.name,
        area: t.area,
        cold: t.cold,
        months: WAVE.map((w, m) => {
          if (ago === 0 && m > currentMonth) return null;
          return Math.max(5, Math.min(100, t.base[yi] + w + Math.round(m / 4)));
        }),
      })),
    ];
  })
);

/* ---------- 12 nhân viên ----------
   workStart/workEnd: giờ làm việc trong ngày. Online = đang trong giờ làm. */
export const DEMO_STAFF = [
  { id: 1, name: "Trần Văn Hùng", code: "NV001", phone: "0901 234 001", workStart: "08:00", workEnd: "19:00", position: "Trưởng ca" },
  { id: 2, name: "Phạm Thu Trang", code: "NV002", phone: "0901 234 002", workStart: "08:00", workEnd: "12:00", position: "Nhân viên vận hành" },
  { id: 3, name: "Đỗ Minh Khoa", code: "NV003", phone: "0901 234 003", workStart: "07:00", workEnd: "16:00", position: "Kỹ thuật kho lạnh" },
  { id: 4, name: "Vũ Ngọc Lan", code: "NV004", phone: "0901 234 004", workStart: "11:00", workEnd: "16:00", position: "Nhân viên vận hành" },
  { id: 5, name: "Nguyễn Quốc Bảo", code: "NV005", phone: "0901 234 005", workStart: "07:00", workEnd: "18:00", position: "Nhân viên vận hành" },
  { id: 6, name: "Lê Thị Hồng", code: "NV006", phone: "0901 234 006", workStart: "08:00", workEnd: "17:00", position: "Nhân viên vệ sinh" },
  { id: 7, name: "Hoàng Anh Tuấn", code: "NV007", phone: "0901 234 007", workStart: "08:00", workEnd: "15:00", position: "Nhân viên vận hành" },
  { id: 8, name: "Bùi Minh Châu", code: "NV008", phone: "0901 234 008", workStart: "09:00", workEnd: "18:00", position: "Chăm sóc khách hàng" },
  { id: 9, name: "Phan Đức Long", code: "NV009", phone: "0901 234 009", workStart: "09:00", workEnd: "17:00", position: "Nhân viên vận hành" },
  { id: 10, name: "Võ Thị Mai", code: "NV010", phone: "0901 234 010", workStart: "09:00", workEnd: "17:00", position: "Nhân viên vệ sinh" },
  { id: 11, name: "Đặng Gia Huy", code: "NV011", phone: "0901 234 011", workStart: "10:00", workEnd: "19:00", position: "Kỹ thuật bảo trì" },
  { id: 12, name: "Trương Ngọc Ánh", code: "NV012", phone: "0901 234 012", workStart: "13:00", workEnd: "21:00", position: "Trưởng ca" },
];
const staffById = new Map(DEMO_STAFF.map((s) => [s.id, s]));

/* ---------- Khách thuê: 30 cá nhân (1–2 ô) + 5 công ty (3–5 ô) ---------- */
const DEMO_PEOPLE = [
  ["Nguyễn Văn An", 2], ["Trần Thị Bích", 1], ["Lê Hoàng Phúc", 2], ["Phạm Minh Châu", 1], ["Võ Thanh Hải", 1],
  ["Đặng Thu Trang", 2], ["Bùi Quốc Khánh", 2], ["Hồ Ngọc Lan", 1], ["Ngô Đức Thịnh", 2], ["Mai Anh Thư", 2],
  ["Lý Bảo Ngọc", 1], ["Nguyễn Minh Anh", 2], ["Trần Gia Hân", 1], ["Phạm Quang Vinh", 2], ["Hồ Gia Bảo", 1],
  ["Bùi Thanh Tâm", 2], ["Đinh Thu Hà", 2], ["Vương Kim Ngân", 1], ["Ngô Thanh Tùng", 1], ["Hoàng Minh Quân", 2],
  ["Kiều Thanh Bình", 2], ["Lâm Thu Hà", 1], ["Dương Hữu Nghĩa", 2], ["Phan Minh Châu", 1], ["Tạ Quốc Huy", 1],
  ["Đoàn Văn Lực", 2], ["Nguyễn Thị Yến", 1], ["Trịnh Quốc Việt", 1], ["Mai Phương Thảo", 2], ["Lý Thành Đạt", 1],
];
const DEMO_COMPANIES = [
  ["Công ty TNHH Phát Đạt", 5], ["Công ty CP Gốm Việt", 4], ["Công ty TNHH Sao Mai", 3],
  ["Công ty TNHH Hải Sản Biển Đông", 5], ["Công ty TNHH Bình Minh", 3],
];
const BANKS = ["Vietcombank", "Techcombank", "MB Bank", "ACB", "BIDV", "VPBank"];

function buildCustomers() {
  return [...DEMO_PEOPLE, ...DEMO_COMPANIES].map(([name, units], i) => {
    const company = name.startsWith("Công ty");
    return {
      id: 101 + i,
      customerId: 101 + i,
      customerCode: `KH-${1001 + i}`,
      fullName: name,
      plannedUnits: units,
      isCompany: company,
      phoneNumber: company ? `028 38${String(10 + i).padStart(2, "0")} ${String(4100 + i * 37).slice(-4)}` : `09${i % 10} ${String(100 + ((i * 371) % 900)).padStart(3, "0")} ${String(1000 + ((i * 5113) % 9000)).slice(-3)}`,
      email: company ? `kho@${slug(name.replace("Công ty TNHH ", "").replace("Công ty CP ", ""))}.vn` : `${slug(name)}@gmail.com`,
      identityNumber: company ? "" : `0792${String(10000000 + i * 104729).slice(-8)}`,
      address: company ? `${10 + i} Xa lộ Hà Nội, TP. Thủ Đức` : `${20 + i * 3} Võ Văn Ngân, TP. Thủ Đức`,
      bankName: BANKS[i % BANKS.length],
      bankAccountNumber: `${1903 + i}${String(100000 + i * 7331).slice(-6)}`,
      bankAccountHolder: slug(name).replace(/\./g, " ").toUpperCase(),
    };
  });
}

/* ---------- Dựng "thế giới" dữ liệu mẫu (một lần, dùng chung) ---------- */
let world = null;

export function getDemoWorld() {
  if (!world) world = buildWorld();
  return world;
}

function buildWorld() {
  const units = buildUnits();
  const unitByCode = new Map(units.map((u) => [u.unitCode, u]));
  const customers = buildCustomers();
  const custByName = new Map(customers.map((c) => [c.fullName, c]));

  /* Hợp đồng: mỗi ô đang thuê một hợp đồng. Xáo thứ tự cố định để các ô cùng khách không liền nhau. */
  const slots = [];
  customers.forEach((c) => {
    for (let j = 0; j < c.plannedUnits; j += 1) slots.push(c);
  });
  let step = 17;
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  while (gcd(step, slots.length) !== 1) step += 1;
  const tenants = slots.map((_, i) => slots[(i * step) % slots.length]);

  const rented = units.filter((u) => u.physicalStatus === "occupied");
  const agreements = rented.map((u, i) => {
    const c = tenants[i % tenants.length];
    const start = -30 * (1 + (i % 11)) - (i % 17);
    // khoảng 1/20 hợp đồng đã quá hạn trả kho
    const end = i % 20 === 7 ? -1 - (i % 9) : 3 + ((i * 7) % 180);
    return agreementOf(5000 + i, `AGR-${1100 + i}`, c, u, isoDay(start), isoDay(end), end < 0 ? "overdue" : "active");
  });

  // 2 hợp đồng đã kết thúc (khách đã trả kho, ô đang trống) — đang chờ/đã hoàn cọc
  const freeUnits = units.filter((u) => u.physicalStatus === "available");
  const pastCustomers = [custByName.get("Trần Thị Bích"), custByName.get("Hồ Ngọc Lan")];
  const pastAgreements = pastCustomers.map((c, k) =>
    agreementOf(4900 + k, `AGR-${1080 + k}`, c, freeUnits[k], isoDay(-200 - k * 40), isoDay(-3 - k * 6), "completed")
  );

  /* Công nợ: 8 hợp đồng đang nợ cước */
  const debtPlan = [
    [5, 9, "grace"], [12, 21, "grace"], [19, 33, "delinquent"], [26, 45, "delinquent"],
    [33, 52, "delinquent"], [41, 61, "termination_started"], [48, 14, "grace"], [56, 18, "cured"],
  ];
  const debts = debtPlan.map(([idx, overdueDays, status], k) => {
    const a = agreements[idx];
    const months = Math.max(1, Math.ceil(overdueDays / 30));
    const debt = status === "cured" ? 0 : months * a.monthlyRent + (overdueDays > 30 ? Math.round(a.monthlyRent * 0.05) : 0);
    if (status !== "cured") {
      a.outstandingBalance = debt;
      a.totalDebt = debt;
    }
    const actionsPlan = [
      ["reminder_sent", "Đã gửi email và SMS nhắc thanh toán cước tháng.", 1, overdueDays - 3],
      ...(overdueDays > 15 ? [["customer_contacted", "Đã gọi điện, khách hẹn chuyển khoản trong tuần.", 8, overdueDays - 12]] : []),
      ...(overdueDays > 30 ? [["late_fee_added", "Cộng phí trễ hạn 5% theo hợp đồng.", 1, overdueDays - 31]] : []),
      ...(overdueDays > 40 ? [["credential_suspended", "Tạm khóa mã PIN và quyền ra vào kho do quá hạn thanh toán.", 12, overdueDays - 41]] : []),
      ...(status === "termination_started" ? [["termination_started", "Bắt đầu thủ tục thanh lý hợp đồng.", 1, 2]] : []),
      ...(status === "cured" ? [["customer_contacted", "Khách đã thanh toán đủ, đóng hồ sơ nợ.", 8, 1]] : []),
    ];
    return {
      id: 300 + k,
      agreementId: a.id,
      agreementNo: a.agreementNo,
      customerId: a.customerId,
      customerName: a.customerName,
      customerPhone: a.customerPhone,
      unitCode: a.unitCode,
      overdueDays,
      currentDebt: debt,
      outstandingSnapshot: debt || a.monthlyRent,
      deductedDepositAmount: 0,
      createdAt: dayFromNow(-overdueDays), // mở hồ sơ nợ từ ngày bắt đầu quá hạn
      graceEndsAt: dayFromNow(15 - overdueDays),
      status,
      actions: actionsPlan.map(([actionType, note, staffId, ago], j) => ({
        id: 3000 + k * 10 + j,
        actionType,
        details: JSON.stringify({ note }),
        performedByName: staffById.get(staffId)?.name || "Hệ thống",
        occurredAt: dayFromNow(-Math.max(0, ago)),
        createdAt: dayFromNow(-Math.max(0, ago)),
      })),
    };
  });

  /* Hết hạn & trả kho: hợp đồng hết hạn trong 30 ngày + quá hạn trả + 2 hợp đồng đã trả kho */
  const soon = agreements
    .filter((a) => a.status === "active" && daysBetween(new Date(), a.endDate) <= 30)
    .sort((x, y) => new Date(x.endDate) - new Date(y.endDate));
  const overdueReturn = agreements.filter((a) => a.status === "overdue");
  const moveOuts = [];
  soon.forEach((a, k) => {
    const mode = k % 4;
    const staff = mode === 0 ? null : DEMO_STAFF[(k * 5 + 1) % DEMO_STAFF.length];
    const requested = mode === 2 || k < 2;
    moveOuts.push({
      ...pickMoveOut(a),
      isMoveOutRequested: requested,
      requestedMoveOutDate: k < 2 ? isoDay(0) : a.endDate, // 2 khách trả kho hôm nay
      assignedStaffId: staff?.id ?? null,
      assignedStaffName: staff?.name ?? null,
      inspectionStatus: staff ? "assigned" : "unassigned",
      postInspectionStatus: mode === 2 ? "inspecting" : null,
    });
  });
  overdueReturn.forEach((a, k) => {
    const lateDays = -daysBetween(new Date(), a.endDate);
    const staff = DEMO_STAFF[(k * 3 + 2) % DEMO_STAFF.length];
    moveOuts.push({
      ...pickMoveOut(a),
      isMoveOutRequested: false,
      requestedMoveOutDate: a.endDate,
      assignedStaffId: staff.id,
      assignedStaffName: staff.name,
      inspectionStatus: "completed",
      postInspectionStatus: "waiting_penalty_payment",
      penaltyAmount: Math.round((a.monthlyRent / 30) * lateDays * 1.5 / 1000) * 1000,
    });
  });
  pastAgreements.forEach((a, k) => {
    const staff = DEMO_STAFF[k === 0 ? 4 : 6];
    const deduction = k === 0 ? 0 : 350000;
    moveOuts.push({
      ...pickMoveOut(a),
      status: "completed",
      isMoveOutRequested: true,
      requestedMoveOutDate: a.endDate,
      assignedStaffId: staff.id,
      assignedStaffName: staff.name,
      inspectionStatus: "completed",
      postInspectionStatus: k === 0 ? "refunded" : "waiting_manager_payout",
      penaltyAmount: deduction,
      refundAmount: a.depositAmount - deduction,
    });
  });

  /* Hoàn cọc: từ các ca trả kho đã nghiệm thu */
  const refunds = moveOuts
    .filter((m) => ["refunded", "waiting_manager_payout"].includes(m.postInspectionStatus))
    .map((m, k) => {
      const c = customers.find((x) => x.id === m.customerId);
      return {
        refundId: 700 + k,
        id: 700 + k,
        agreementId: m.agreementId,
        agreementNo: m.agreementNo,
        customerName: m.customerName,
        customerPhone: c.phoneNumber,
        unitCode: m.unitCode,
        refundType: "deposit",
        status: m.postInspectionStatus === "refunded" ? "completed" : "pending_manager_payout",
        originalDeposit: m.depositAmount,
        estimatedDeductions: m.penaltyAmount || 0,
        recommendedRefundAmount: m.refundAmount,
        amount: m.refundAmount,
        reason: JSON.stringify({ note: m.penaltyAmount ? "Trừ phí vệ sinh và sửa bản lề cửa sau nghiệm thu." : "Khách trả kho đúng hạn, ô sạch sẽ, hoàn đủ cọc." }),
        bankName: c.bankName,
        bankAccountNumber: c.bankAccountNumber,
        bankAccountHolder: c.bankAccountHolder,
        transactionReference: m.postInspectionStatus === "refunded" ? `FT${String(26340000 + k * 97)}` : "",
        createdAt: dayFromNow(-2 - k),
      };
    });

  /* Yêu cầu hỗ trợ (ticket) */
  const coldRented = agreements.filter((a) => a.unitCode.includes("FRZ"));
  const stdRented = agreements.filter((a) => a.unitCode.includes("STD"));
  const ticketPlan = [
    [coldRented[2], "Nhiệt độ kho lạnh tăng lên 9°C", "Khách báo nhiệt kế trong ô hiển thị 9°C, hàng thủy sản có nguy cơ hỏng.", "Sự cố nhiệt độ", "in_progress", 3, "Severe_Need_Relocation", "Máy nén hỏng, cần chuyển hàng của khách sang ô lạnh khác trong hôm nay.", -1, "urgent"],
    [stdRented[4], "Cửa cuốn bị kẹt, không mở được", "Cửa cuốn chỉ mở được nửa chừng rồi kẹt lại.", "Sự cố thiết bị", "open", null, null, null, 0, "high"],
    [stdRented[9], "Mã PIN ra vào không hoạt động", "Khách nhập mã PIN nhiều lần nhưng cổng không mở.", "Ra vào kho", "open", null, null, null, 0, "normal"],
    [stdRented[14], "Phát hiện dấu hiệu thấm nước trên trần", "Góc trái trần ô có vệt nước sau trận mưa tối qua.", "Sự cố thiết bị", "in_progress", 11, null, null, -1, "high"],
    [coldRented[5], "Đèn trong ô kho lạnh bị chập chờn", "Đèn LED trong ô nhấp nháy liên tục.", "Sự cố thiết bị", "in_progress", 3, null, null, -2, "normal"],
    [stdRented[20], "Khóa cửa ô bị gỉ, khó mở", "Ổ khóa bị gỉ, phải dùng nhiều lực mới mở được.", "Sự cố thiết bị", "assigned", 7, null, null, -2, "normal"],
    [stdRented[27], "Bản lề cửa ô bị cong", "Bản lề phía dưới bị cong khi khách chuyển đồ cồng kềnh.", "Hư hại ô kho", "resolved", 11, "Resolved", "Đã thay bản lề mới. Đề xuất thu phí sửa chữa do khách va đập.", -5, "normal"],
    [stdRented[33], "Xin hỗ trợ xe đẩy khi nhận hàng", "Khách cần mượn xe đẩy và người hỗ trợ bốc xếp.", "Hỗ trợ khách hàng", "resolved", 9, "Resolved", "Đã hỗ trợ bốc xếp 30 phút.", -6, "low"],
    [stdRented[38], "Hỏi về hóa đơn VAT tháng trước", "Khách cần xuất lại hóa đơn VAT theo tên công ty.", "Thanh toán", "closed", 8, "Resolved", "Đã gửi lại hóa đơn qua email.", -9, "low"],
  ];
  const tickets = ticketPlan.map(([a, subject, description, category, status, staffId, reportResult, reportNote, ago, priority], k) => {
    const st = staffId ? staffById.get(staffId) : null;
    return {
      id: 450 + k,
      ticketNo: `TK-${String(450 + k).padStart(4, "0")}`,
      subject,
      description,
      category,
      priority,
      status,
      customerId: a.customerId,
      customerName: a.customerName,
      customerPhone: a.customerPhone,
      unitCode: a.unitCode,
      agreementId: a.id,
      agreementNo: a.agreementNo,
      assignedEmployeeId: st?.id ?? null,
      assignedEmployeeName: st?.name ?? null,
      reportResult,
      reportNote,
      resolution: reportResult === "Resolved" ? reportNote : null,
      notes: null,
      evidenceUrls: [],
      createdAt: atTime(ago, `${String(8 + k).padStart(2, "0")}:${k % 2 ? "15" : "40"}`),
    };
  });

  /* Đề xuất phụ phí (từ ticket) */
  const chargePlan = [
    [6, "Thay bản lề cửa ô do va đập khi chuyển đồ", 350000, "pending"],
    [3, "Xử lý chống thấm phần trần bị khách khoan vít", 820000, "pending"],
    [5, "Thay ổ khóa mới theo yêu cầu khách", 250000, "approved"],
    [7, "Phí bốc xếp ngoài giờ", 150000, "rejected"],
  ];
  const chargeProposals = chargePlan.map(([ti, description, amount, status], k) => {
    const t = tickets[ti];
    return {
      id: 600 + k,
      ticketId: t.id,
      ticketTitle: t.subject,
      agreementId: t.agreementId,
      agreementNo: t.agreementNo,
      customerName: t.customerName,
      unitCode: t.unitCode,
      description,
      amount,
      status,
      proposedByStaffName: t.assignedEmployeeName || DEMO_STAFF[10].name,
      createdAt: dayFromNow(-1 - k),
    };
  });

  /* Chuyển ô kho — đủ các trường hợp: chờ duyệt (có/không có ô đích, xin ô nhỏ hơn), chờ thanh toán chênh lệch,
     đã thanh toán, đã duyệt, đã lên lịch, đã chuyển xong, bị từ chối, khách tự hủy */
  const usedTargets = new Set();
  const pickTarget = (u, dir, take = false) => {
    const found =
      units
        .filter((x) => x.storageCategory === u.storageCategory && x.physicalStatus === "available" && !usedTargets.has(x.id) && (dir > 0 ? x.areaM > u.areaM : x.areaM < u.areaM))
        .sort((a, b) => (dir > 0 ? a.areaM - b.areaM : b.areaM - a.areaM))[0] || null;
    if (found && take) usedTargets.add(found.id);
    return found;
  };
  const typeName = (u, dir) => {
    const t = pickTarget(u, dir);
    if (t) return t.unitTypeName;
    const [, name] = sizeOf(dir > 0 ? u.areaM * 4 : Math.max(2, u.areaM / 4));
    return `${u.categoryName} ${name}`;
  };
  const transferPlan = [
    // [hợp đồng, trạng thái, lý do, ngày chuyển (so với hôm nay), lớn/nhỏ hơn, tạo cách đây (ngày), có gợi ý ô đích]
    [stdRented[2], "pending", "Cần ô lớn hơn để chứa thêm hàng mùa Tết.", 5, 1, 3, true],
    [coldRented[1], "pending", "Muốn chuyển sang ô kho lạnh rộng hơn.", 9, 1, 2, true],
    [stdRented[40], "pending", "Cần ô thật lớn để chứa máy móc, chưa có ô trống phù hợp.", 14, 1, 1, false],
    [stdRented[11], "pending", "Đã thanh lý bớt hàng, muốn chuyển sang ô nhỏ hơn cho rẻ.", 7, -1, 0, true],
    [stdRented[6], "pending_payment", "Nâng cấp ô lớn hơn — chờ khách thanh toán phần chênh lệch.", 4, 1, 4, true],
    [coldRented[8], "paid", "Khách đã thanh toán chênh lệch, chờ quản lý xác nhận.", 3, 1, 5, true],
    [stdRented[17], "approved", "Gom hàng về một ô lớn để tiết kiệm chi phí.", 2, 1, 6, true],
    [stdRented[29], "scheduled", "Đã hẹn chuyển hàng cuối tuần.", 6, 1, 8, true],
    [stdRented[35], "completed", "Chuyển sang ô gần thang máy cho tiện bốc xếp.", -4, 1, 15, true],
    [stdRented[24], "rejected", "Muốn đổi sang ô gần cửa ra vào.", -6, -1, 10, false],
    [coldRented[12], "cancelled", "Khách đổi ý, giữ nguyên ô hiện tại.", -2, 1, 9, true],
    [stdRented[44], "pending", "Khách chuyển nhà ra Hà Nội, muốn chuyển hàng sang cơ sở Cầu Giấy.", 12, 1, 2, false, DEMO_OTHER_FACILITY],
  ];
  const transfers = transferPlan.map(([a, status, reason, offset, dir, createdAgo, suggest, otherFacility], k) => {
    const from = unitByCode.get(a.unitCode);
    const reqType = otherFacility ? "Kho thường Vừa" : typeName(from, dir);
    const to = suggest && status !== "rejected" ? pickTarget(from, dir, true) : null;
    return {
      requestedFacilityId: otherFacility ? otherFacility.id : "__CURRENT__",
      requestedFacilityName: otherFacility ? otherFacility.name : undefined,
      id: 800 + k,
      agreementId: a.id,
      agreementNo: a.agreementNo,
      customerId: a.customerId,
      customerName: a.customerName,
      customerPhone: a.customerPhone,
      fromUnitId: from.id,
      fromUnitCode: from.unitCode,
      requestedUnitTypeName: to ? to.unitTypeName : reqType,
      toUnitId: to?.id ?? null,
      toUnitCode: to?.unitCode ?? null,
      requestedEffectiveDate: isoDay(offset),
      reason,
      status,
      reviewNotes: status === "rejected" ? "Khu gần cửa đã kín ô, hẹn khách khi có ô trống." : status === "cancelled" ? "Khách hủy qua điện thoại." : null,
      createdAt: atTime(-createdAgo, `${String(8 + (k % 9)).padStart(2, "0")}:${k % 2 ? "20" : "45"}`),
    };
  });

  // Khách của cơ sở Cầu Giấy xin chuyển vào cơ sở này (quản lý cơ sở Cầu Giấy là người duyệt)
  const inTarget = pickTarget({ storageCategory: "standard", areaM: 8 }, 1, true);
  transfers.push({
    id: 800 + transfers.length,
    agreementId: 7001,
    agreementNo: "AGR-HN-0412",
    customerId: 7001,
    customerName: "Phan Thị Kim Oanh",
    customerPhone: "098 765 4123",
    fromUnitId: 9199,
    fromUnitCode: "V2-HN-CG-STD-M-3",
    fromFacilityName: DEMO_OTHER_FACILITY.name,
    requestedFacilityId: "__CURRENT__",
    requestedUnitTypeName: inTarget ? inTarget.unitTypeName : "Kho thường Vừa",
    toUnitId: inTarget?.id ?? null,
    toUnitCode: inTarget?.unitCode ?? null,
    requestedEffectiveDate: isoDay(10),
    reason: "Chuyển công tác vào TP.HCM, muốn gửi hàng gần nơi ở mới.",
    status: "pending",
    reviewNotes: null,
    createdAt: atTime(-1, "15:20"),
  });

  /* Giữ chỗ chờ nhận kho: ô "giữ chỗ" do khách đang thuê 1 ô đặt thêm */
  const oneUnitPeople = customers.filter((c) => !c.isCompany && c.plannedUnits === 1);
  const reserved = units.filter((u) => u.physicalStatus === "reserved");
  const reservations = reserved.map((u, k) => {
    const c = oneUnitPeople[(k * 3) % oneUnitPeople.length];
    return {
      id: 900 + k,
      reservationNo: `RSV-${String(1000 + k * 7).padStart(5, "0")}`,
      customerId: c.id,
      customerName: c.fullName,
      customerPhone: c.phoneNumber,
      unitId: u.id,
      unitCode: u.unitCode,
      checkInDate: isoDay(k < 4 ? 0 : k - 2), // 4 khách nhận kho hôm nay
    };
  });

  /* Lịch làm việc tuần này (ca = loại việc · mã ô) — trang Lịch làm việc + Việc hôm nay */
  const maint = units.filter((u) => u.physicalStatus === "maintenance");
  const todayPlan = [
    // [giờ bắt đầu, kết thúc, loại, nội dung / tên khách, mã ô, nhân viên, trạng thái]
    ["07:00", "08:00", "inspection", "Kiểm tra nhiệt độ kho lạnh", coldRented.slice(0, 2).map((a) => a.unitCode).join(", "), [3]],
    ["08:00", "08:30", "checkin", reservations[0].customerName, reservations[0].unitCode, [1]],
    ["08:00", "09:00", "cleaning", "Dọn ô chuẩn bị giao khách", reservations[1].unitCode, [6]],
    ["08:15", "08:45", "checkout", moveOuts[0]?.customerName, moveOuts[0]?.unitCode, [2], "late"],
    ["09:00", "09:30", "checkin", reservations[1].customerName, reservations[1].unitCode, [8, 9]],
    ["09:00", "10:00", "maintenance", "Sửa máy nén kho lạnh", tickets[0].unitCode, [3, 11]],
    ["10:00", "10:30", "checkin", reservations[2].customerName, reservations[2].unitCode, []],
    ["10:00", "11:00", "maintenance", "Thay khoá cửa ô", maint[0].unitCode, [11]],
    ["11:00", "11:45", "inspection", "Nghiệm thu ô sau khi trả", moveOuts[0]?.unitCode, [2, 4]],
    ["13:30", "14:00", "checkin", reservations[3].customerName, reservations[3].unitCode, [12]],
    ["14:00", "14:30", "checkout", moveOuts[1]?.customerName, moveOuts[1]?.unitCode, [7]],
    ["14:30", "15:30", "cleaning", "Dọn ô vừa trả", freeUnits[0].unitCode, [10]],
    ["15:00", "16:00", "maintenance", "Kiểm tra chống thấm trần", tickets[3].unitCode, [11]],
    ["16:00", "16:30", "inspection", "Nghiệm thu ô sau khi trả", moveOuts[1]?.unitCode, [5, 9]],
    ["16:00", "17:00", "cleaning", "Tổng vệ sinh ô trống", freeUnits.slice(2, 4).map((u) => u.unitCode).join(", "), [6, 10]],
    ["18:00", "18:45", "inspection", "Kiểm tra khoá cửa cuối ngày", maint.slice(1, 3).map((u) => u.unitCode).join(", "), [1, 12]],
  ].filter((t) => t[4]);
  const tasksToday = todayPlan.map(([start, end, type, title, unit, staffIds, status], i) => ({
    id: `demo-task-${i + 1}`,
    start: atTime(0, start),
    end: atTime(0, end),
    type,
    title,
    unit,
    staff: staffIds.map((id) => staffById.get(id)).filter(Boolean),
    status: status || null,
  }));

  // Các ngày khác trong tuần (thứ Hai → Chủ nhật)
  const now = new Date();
  const mondayOffset = -((now.getDay() + 6) % 7);
  const otherPlan = [];
  for (let d = 0; d < 7; d += 1) {
    const off = mondayOffset + d;
    if (off === 0) continue;
    const pool = [
      ["08:00", "09:00", "cleaning", "Dọn ô", freeUnits[(d + 1) % freeUnits.length].unitCode, [6 + (d % 2) * 4]],
      ["09:30", "10:30", "inspection", "Kiểm tra nhiệt độ kho lạnh", coldRented[(d + 3) % coldRented.length].unitCode, [3]],
      ["13:00", "14:00", "maintenance", "Bảo trì định kỳ", maint[d % maint.length].unitCode, [11]],
      ...reservations
        .filter((x, k) => k >= 4 && x.checkInDate === isoDay(off))
        .map((x) => ["14:00", "14:30", "checkin", x.customerName, x.unitCode, [1 + (d % 3) * 4]]),
      ["18:00", "18:45", "inspection", "Kiểm tra khoá cửa cuối ngày", stdRented[(d * 7) % stdRented.length].unitCode, [d % 2 ? 1 : 12]],
    ];
    // ngày nào có khách giữ chỗ đến nhận kho thì luôn có việc "Nhận kho"
    const n = 3 + (d % 3);
    pool.filter((t, k) => k < n || t[2] === "checkin").forEach((t) => otherPlan.push([off, ...t]));
  }
  const TAG = { checkin: "Nhận kho", checkout: "Trả kho", cleaning: "Dọn dẹp", inspection: "Kiểm tra", maintenance: "Bảo trì" };
  const roster = [];
  let shiftId = 2000;
  [...todayPlan.map((t) => [0, ...t]), ...otherPlan].forEach(([off, start, end, type, , unit, staffIds]) => {
    shiftId += 1;
    staffIds.forEach((sid) => {
      const st = staffById.get(sid);
      roster.push({
        shiftId,
        shiftName: `${TAG[type]} · ${unit}`,
        startsAt: atTime(off, start),
        endsAt: atTime(off, end),
        employeeId: st.id,
        employeeName: st.name,
        employeeCode: st.code,
        dutyRole: "staff",
        status: "scheduled",
      });
    });
  });

  return {
    units,
    customers,
    agreements: [...agreements, ...pastAgreements],
    debts,
    moveOuts,
    refunds,
    tickets,
    chargeProposals,
    transfers,
    reservations,
    tasksToday,
    roster,
    staff: DEMO_STAFF.map((s) => ({ ...s, isActive: true })),
    nextId: 10000,
  };
}

function agreementOf(id, agreementNo, c, u, startDate, endDate, status) {
  return {
    id,
    agreementNo,
    customerId: c.id,
    customerName: c.fullName,
    customerPhone: c.phoneNumber,
    customerEmail: c.email,
    customerAddress: c.address,
    customerIdentityNumber: c.identityNumber,
    storageUnitId: u.id,
    unitId: u.id,
    unitCode: u.unitCode,
    unitTypeName: u.unitTypeName,
    startDate,
    endDate,
    status,
    monthlyRent: u.monthlyPrice,
    depositAmount: u.monthlyPrice,
    outstandingBalance: 0,
    totalDebt: 0,
    createdAt: `${startDate}T09:00:00`,
    signedAt: `${startDate}T09:30:00`,
    facilityName: DEMO_FACILITY.name,
    facilityCode: DEMO_FACILITY.code,
  };
}

function pickMoveOut(a) {
  return {
    id: a.id,
    agreementId: a.id,
    agreementNo: a.agreementNo,
    customerId: a.customerId,
    customerName: a.customerName,
    customerPhone: a.customerPhone,
    unitCode: a.unitCode,
    unitTypeName: a.unitTypeName,
    endDate: a.endDate,
    depositAmount: a.depositAmount,
    status: a.status,
    penaltyAmount: 0,
    refundAmount: a.depositAmount,
  };
}

/* ---------- Trang Tổng quan ---------- */
export function buildManagerDashboardDemo() {
  const w = getDemoWorld();
  const { units } = w;
  const count = (s) => units.filter((u) => u.physicalStatus === s).length;
  const occupied = count("occupied");
  const activeDebts = w.debts.filter((d) => !["cured", "waived"].includes(d.status));
  const openTickets = w.tickets.filter((t) => !["resolved", "closed", "completed", "cancelled"].includes(t.status));
  const coldTicket = w.tickets[0];
  const maint = units.filter((u) => u.physicalStatus === "maintenance");
  const lateReservations = w.reservations.slice(-2);

  const data = {
    totalUnits: units.length,
    occupiedUnits: occupied,
    availableUnits: count("available"),
    reservedUnits: count("reserved"),
    maintenanceUnits: count("maintenance"),
    occupancyRate: Math.round((occupied / units.length) * 1000) / 10,
    lastMonthOccupancyRate: 74.1,
    thisMonthRevenue: MONTHLY_RENT_TOTAL,
    lastMonthRevenue: DEMO_REVENUE_BY_YEAR[THIS_YEAR][currentMonth - 1] ?? Math.round(MONTHLY_RENT_TOTAL * 0.94),
    monthlyRevenueTarget: Math.round((MONTHLY_RENT_TOTAL * 1.1) / 1000000) * 1000000,
    totalOutstandingDebt: activeDebts.reduce((s, d) => s + d.currentDebt, 0),
    alerts: [
      { tone: "bad", icon: "thermometer", title: `Kho lạnh ${coldTicket.unitCode} báo 9°C (ngưỡng 5°C)`, detail: `${coldTicket.ticketNo} · ${coldTicket.customerName}`, action: "Xem sự cố", to: "/manager/tickets" },
      ...w.debts
        .filter((d) => d.status === "termination_started")
        .map((d) => ({ tone: "bad", icon: "lock", title: `Ô ${d.unitCode} đang thanh lý hợp đồng`, detail: `${d.agreementNo} · ${d.customerName} · cần xác nhận thu hồi ô`, action: "Xử lý", to: "/manager/delinquent-cases" })),
      { tone: "warn", icon: "wrench", title: `${maint.length} ô đang bảo trì`, detail: maint.map((u) => u.unitCode).slice(0, 3).join(" · "), action: "Xem ô kho", to: "/manager/units" },
      { tone: "warn", icon: "clock", title: `${lateReservations.length} khách giữ chỗ sắp đến hạn nhận kho`, detail: lateReservations.map((r) => `${r.unitCode} · ${r.customerName}`).join(" · "), action: "Liên hệ", to: "/manager/units" },
    ],
    openTicketsCount: openTickets.length,
    urgentTicketsCount: w.tickets.filter((t) => ["urgent", "high"].includes(t.priority) && openTickets.includes(t)).length,
    dailySchedule: {
      todayCheckInsCount: w.tasksToday.filter((t) => t.type === "checkin").length,
      todayCheckOutsCount: w.tasksToday.filter((t) => t.type === "checkout").length,
      todayInspectionsCount: w.tasksToday.filter((t) => t.type === "inspection").length,
    },
    revenueByMonth: DEMO_REVENUE_BY_YEAR[THIS_YEAR].map((v, m) => ({ label: `T${m + 1}`, revenue: v })),
    revenueByYear: DEMO_REVENUE_BY_YEAR,
    occupancyByTypeByYear: DEMO_OCCUPANCY_BY_TYPE_BY_YEAR,
  };

  const expiring = w.moveOuts.filter((m) => m.status !== "completed");
  return {
    data,
    units,
    expiring,
    debts: w.debts,
    charges: w.chargeProposals,
    refunds: w.refunds,
    agreements: w.agreements,
    staff: DEMO_STAFF,
    tasks: buildDemoTasks(),
    pendingTransferCount: w.transfers.filter((t) => ["pending", "pending_payment", "paid"].includes(t.status)).length,
  };
}

export function buildDemoTasks() {
  return getDemoWorld().tasksToday.map((t) => ({ ...t, staff: [...t.staff] }));
}

/* ---------- Ô tìm kiếm trên header ---------- */
export function buildManagerSearchDemo() {
  const w = getDemoWorld();
  return { customers: w.customers, agreements: w.agreements, units: w.units, tickets: w.tickets };
}

/* ---------- Trang Ô kho & mặt bằng ----------
   Người phụ trách = nhân viên được giao việc gần nhất cho ô đó trên Lịch làm việc. */
export function buildManagerUnitsDemo() {
  const w = getDemoWorld();
  const units = w.units.map((u, i) => ({
    id: u.id,
    unitCode: u.unitCode,
    categoryName: u.categoryName,
    unitTypeName: u.unitTypeName,
    storageCategory: u.storageCategory,
    areaM2: u.areaM,
    lengthM: u.lengthM,
    widthM: u.widthM,
    customMonthlyRate: u.monthlyPrice,
    zoneLabel: u.zoneLabel,
    floorLabel: u.floorLabel,
    physicalStatus: u.physicalStatus,
    isListed: u.physicalStatus !== "maintenance" && i % 9 !== 4,
    notes: "",
    imageUrl: "",
    isDemo: true,
  }));
  const tenantByUnit = {};
  w.agreements.filter((a) => a.status !== "completed").forEach((a) => {
    tenantByUnit[a.unitCode] = a;
  });
  return { units, tenantByUnit, ownerByUnit: ownersFromRoster(w.roster) };
}

function ownersFromRoster(roster) {
  const map = {};
  roster
    .slice()
    .sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt))
    .forEach((r) => {
      const part = String(r.shiftName || "").split("·")[1];
      if (!part) return;
      part.split(",").map((c) => c.trim()).filter(Boolean).forEach((code) => {
        map[code] = r.employeeName;
      });
    });
  return map;
}

/* ======================================================================
   demoApi — trả lời các API /manager/... bằng dữ liệu mẫu (apiClient gọi khi bật demo).
   Trả về `undefined` nếu không xử lý URL đó (apiClient sẽ gọi backend thật).
   ====================================================================== */
const matchPath = (path, pattern) => {
  const m = path.match(pattern);
  return m ? m.slice(1).map(decodeURIComponent) : null;
};
const normalize = (v = "") =>
  String(v).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
const paged = (items) => ({ items, totalCount: items.length, pageNumber: 1, pageSize: items.length || 1 });

function staffDto(s) {
  return {
    id: s.id,
    userId: s.id,
    employeeId: s.id,
    employeeCode: `SE${String(240000 + Number(s.id)).padStart(6, "0").slice(-6)}`,
    identityNumber: `0792${String(87000000 + Number(s.id) * 104729).slice(-8)}`,
    fullName: s.name,
    name: s.name,
    email: s.email || `${slug(s.name)}@gobox.vn`,
    phoneNumber: s.phone,
    position: s.position,
    role: "staff",
    assignmentRole: "staff",
    employmentStatus: s.isActive === false ? "inactive" : "active",
    isActive: s.isActive !== false,
  };
}

function customersDto(w) {
  return w.customers.map((c) => {
    const mine = w.agreements.filter((a) => a.customerId === c.id);
    const active = mine.filter((a) => a.status !== "completed");
    return {
      id: c.id,
      customerId: c.id,
      customerCode: c.customerCode,
      fullName: c.fullName,
      identityNumber: c.identityNumber || "",
      phoneNumber: c.phoneNumber,
      email: c.email,
      unitCode: active.map((a) => a.unitCode).join(", "),
      agreementNo: active.map((a) => a.agreementNo).join(", ") || mine.map((a) => a.agreementNo).join(", "),
      activeAgreements: active.length,
      totalAgreements: mine.length,
    };
  });
}

function agreementDetail(w, a) {
  const u = w.units.find((x) => x.id === a.storageUnitId) || {};
  const c = w.customers.find((x) => x.id === a.customerId) || {};
  const start = new Date(a.startDate);
  const months = Math.max(1, Math.min(6, Math.round((Date.now() - start) / (30 * DAY))));
  const invoices = Array.from({ length: months }, (_, k) => {
    const issue = new Date(start.getTime() + k * 30 * DAY);
    const last = k === months - 1;
    const unpaid = last && a.outstandingBalance > 0;
    return {
      id: a.id * 10 + k,
      invoiceNo: `INV-${a.agreementNo.slice(4)}-${String(k + 1).padStart(2, "0")}`,
      issueDate: issue.toISOString(),
      dueDate: new Date(issue.getTime() + 7 * DAY).toISOString(),
      totalAmount: a.monthlyRent,
      paidAmount: unpaid ? 0 : a.monthlyRent,
      status: unpaid ? "overdue" : "paid",
    };
  });
  const cold = u.storageCategory === "cold";
  const storedItems = (cold
    ? [["Thùng tôm đông lạnh", 12, "Thực phẩm đông lạnh", 18000000, "medium"], ["Cá basa phi lê", 20, "Thực phẩm đông lạnh", 9500000, "low"]]
    : [["Thùng đồ gia dụng", 8, "Đồ gia dụng", 6000000, "low"], ["Tủ quần áo gỗ", 1, "Nội thất", 4500000, "low"], ["Thùng hồ sơ", 15, "Tài liệu", 2000000, "low"]]
  ).map(([itemName, quantity, category, estimatedValue, riskClassification], k) => ({ id: a.id * 10 + k, itemName, quantity, category, estimatedValue, riskClassification }));
  return {
    ...a,
    customerEmail: c.email,
    customerAddress: c.address,
    customerIdentityNumber: c.identityNumber,
    emergencyContactName: c.isCompany ? "Phòng hành chính" : "Người thân",
    emergencyContactPhone: "0909 000 111",
    unitAreaM: u.areaM,
    unitLengthM: u.lengthM,
    unitWidthM: u.widthM,
    unitHeightM: 2.5,
    unitVolumeM: Math.round((u.areaM || 0) * 2.5 * 10) / 10,
    zoneLabel: u.zoneLabel,
    floorLabel: u.floorLabel,
    climateControlled: cold,
    facilityAddress: DEMO_FACILITY.address,
    facilityWard: DEMO_FACILITY.ward,
    facilityDistrict: DEMO_FACILITY.district,
    facilityCity: DEMO_FACILITY.city,
    facilityOpeningTime: DEMO_FACILITY.openingTime,
    facilityClosingTime: DEMO_FACILITY.closingTime,
    goodsCategories: storedItems.map((s) => s.category).filter((v, i, arr) => arr.indexOf(v) === i).join(", "),
    goodsDescription: cold ? "Hàng thủy sản đông lạnh, bảo quản dưới -18°C." : "Đồ gia dụng và hồ sơ lưu trữ.",
    checkedInAt: `${a.startDate}T10:00:00`,
    invoices,
    storedItems,
  };
}

function mapLayout(w) {
  const areas = [
    { areaId: 1, code: "F1-ZA", name: "Tầng 1 - Khu A" },
    { areaId: 2, code: "F1-ZB", name: "Tầng 1 - Khu B" },
    { areaId: 3, code: "F2-ZA", name: "Tầng 2 - Khu lạnh" },
  ];
  const std = w.units.filter((u) => u.storageCategory !== "cold");
  const cold = w.units.filter((u) => u.storageCategory === "cold");
  const half = Math.ceil(std.length / 2);
  const groups = [std.slice(0, half), std.slice(half), cold];
  const unitPositions = [];
  groups.forEach((list, ai) => {
    list.slice(0, 42).forEach((u, k) => {
      unitPositions.push({
        unitId: u.id,
        unitCode: u.unitCode,
        areaId: areas[ai].areaId,
        x: 5 + (k % 6) * 27,
        y: 5 + Math.floor(k / 6) * 21,
        physicalStatus: u.physicalStatus,
        areaM2: u.areaM,
      });
    });
  });
  return { facilityName: DEMO_FACILITY.name, areas, unitPositions };
}

/**
 * @param {string} method  get | post | put | patch | delete
 * @param {string} url     đường dẫn tương đối, vd "/manager/facilities/3/agreements"
 * @param {object} params  query params
 * @param {object} body    payload của POST/PUT
 * @returns {*} data trả về (sẽ được bọc thành { success: true, data }) hoặc undefined nếu không xử lý
 */
export function demoApi(method, url, params = {}, body = {}) {
  const path = String(url || "").split("?")[0].replace(/^\/+/, "/").replace(/^\/(api\/)?(v1\/)?/, "/");
  if (!path.startsWith("/manager/")) return undefined;
  if (path === "/manager/my-facilities" || path.startsWith("/manager/pricing") || path.includes("/pricing/")) return undefined;
  const w = getDemoWorld();
  const m = method.toLowerCase();
  let r;

  if (m === "get") {
    if (matchPath(path, /\/facilities\/[^/]+\/agreements$/)) {
      const q = normalize(params?.search || "");
      const st = String(params?.status || "").toLowerCase();
      return paged(w.agreements.filter((a) => (!st || a.status === st) && (!q || normalize(`${a.agreementNo} ${a.customerName} ${a.unitCode}`).includes(q))));
    }
    if ((r = matchPath(path, /^\/manager\/agreements\/([^/]+)$/))) {
      const a = w.agreements.find((x) => String(x.id) === r[0]);
      return a ? agreementDetail(w, a) : null;
    }
    if ((r = matchPath(path, /\/facilities\/([^/]+)\/units$/))) {
      if (String(r[0]) === String(DEMO_OTHER_FACILITY.id)) return paged(otherFacilityUnits());
      return paged(buildManagerUnitsDemo().units);
    }
    if (matchPath(path, /\/facilities\/[^/]+\/map-layout$/)) return mapLayout(w);
    if ((r = matchPath(path, /\/facilities\/([^/]+)\/transfer-requests$/))) {
      const current = Number(r[0]) || r[0];
      return w.transfers.map((t) => ({ ...t, requestedFacilityId: t.requestedFacilityId === "__CURRENT__" ? current : t.requestedFacilityId }));
    }
    if (matchPath(path, /\/facilities\/[^/]+\/staff$/) || path === "/manager/staffs") return w.staff.map(staffDto);
    if (matchPath(path, /\/facilities\/[^/]+\/charge-proposals$/)) return w.chargeProposals;
    if ((r = matchPath(path, /^\/manager\/tickets\/([^/]+)\/charge-proposals$/))) return w.chargeProposals.filter((c) => String(c.ticketId) === r[0]);
    if (matchPath(path, /^\/manager\/tickets\/[^/]+\/messages$/)) return [];
    if (matchPath(path, /\/facilities\/[^/]+\/refund-approvals$/)) return w.refunds;
    if (matchPath(path, /\/facilities\/[^/]+\/shifts$/)) {
      const seen = new Map();
      w.roster.forEach((x) => seen.has(x.shiftId) || seen.set(x.shiftId, { id: x.shiftId, shiftName: x.shiftName, startsAt: x.startsAt, endsAt: x.endsAt, status: "scheduled" }));
      return [...seen.values()];
    }
    if (matchPath(path, /\/facilities\/[^/]+\/shift-roster$/)) {
      const from = params?.fromDate ? new Date(params.fromDate).getTime() : -Infinity;
      const to = params?.toDate ? new Date(params.toDate).getTime() : Infinity;
      return w.roster.filter((x) => {
        const t = new Date(x.startsAt).getTime();
        return t >= from && t <= to;
      });
    }
    if (matchPath(path, /\/facilities\/[^/]+\/delinquency-cases$/)) {
      const st = params?.status;
      return w.debts.filter((d) => !st || d.status === st);
    }
    if (matchPath(path, /\/facilities\/[^/]+\/expiring-cases$/)) return w.moveOuts;
    if (matchPath(path, /\/facilities\/[^/]+\/check-ins$/)) return w.reservations;
    if (path === "/manager/tickets") {
      const q = normalize(params?.search || "");
      return w.tickets.filter((t) => !q || normalize(`${t.ticketNo} ${t.subject} ${t.customerName} ${t.unitCode} ${t.agreementNo}`).includes(q));
    }
    if (path === "/manager/customers" || matchPath(path, /\/facilities\/[^/]+\/customers$/)) return customersDto(w);
    if (matchPath(path, /\/facilities\/[^/]+\/dashboard$/)) return buildManagerDashboardDemo().data;
    return [];
  }

  /* ---- Thao tác ghi: cập nhật dữ liệu mẫu trong bộ nhớ (mất khi tắt/bật lại demo) ---- */
  if ((r = matchPath(path, /^\/manager\/transfer-requests\/([^/]+)\/decide$/))) {
    const t = w.transfers.find((x) => String(x.id) === r[0]);
    if (t) {
      t.status = String(body?.decision || "approved").toLowerCase();
      const target = body?.targetUnitId
        ? [...w.units, ...otherFacilityUnits()].find((u) => u.id === Number(body.targetUnitId))
        : null;
      if (target) Object.assign(t, { toUnitId: target.id, toUnitCode: target.unitCode });
    }
    return t || {};
  }
  if ((r = matchPath(path, /^\/manager\/charge-proposals\/([^/]+)\/decide$/))) {
    const c = w.chargeProposals.find((x) => String(x.id) === r[0]);
    if (c) c.status = String(body?.decision || "approved").toLowerCase();
    return c || {};
  }
  if ((r = matchPath(path, /^\/manager\/refund-approvals\/([^/]+)\/(decide|payout)$/)) || (r = matchPath(path, /^\/manager\/refunds\/([^/]+)\/process-payout$/))) {
    const f = w.refunds.find((x) => String(x.refundId) === r[0]);
    if (f) {
      const rejected = String(body?.decision || "").toLowerCase() === "rejected";
      f.status = rejected ? "rejected" : r[1] === "decide" ? "approved" : "completed";
      if (body?.transactionReference) f.transactionReference = body.transactionReference;
      if (f.status === "completed") {
        const mo = w.moveOuts.find((x) => x.agreementId === f.agreementId);
        if (mo) mo.postInspectionStatus = "refunded";
      }
    }
    return f || {};
  }
  if ((r = matchPath(path, /^\/manager\/tickets\/([^/]+)\/close$/))) {
    const t = w.tickets.find((x) => String(x.id) === r[0]);
    if (t) t.status = "closed";
    return t || {};
  }
  if ((r = matchPath(path, /^\/manager\/tickets\/([^/]+)\/assign-staff$/))) {
    const t = w.tickets.find((x) => String(x.id) === r[0]);
    const st = staffById.get(Number(body?.employeeId || body?.staffId));
    if (t && st) Object.assign(t, { status: "assigned", assignedEmployeeId: st.id, assignedEmployeeName: st.name });
    return t || {};
  }
  if ((r = matchPath(path, /^\/manager\/delinquency-cases\/([^/]+)\/actions$/))) {
    const d = w.debts.find((x) => String(x.id) === r[0]);
    if (d) {
      d.actions.unshift({ id: (w.nextId += 1), actionType: body?.actionType || "note", details: JSON.stringify({ note: body?.note || "" }), performedByName: "Quản lý cơ sở", occurredAt: new Date().toISOString(), createdAt: new Date().toISOString() });
      if (body?.updateCaseStatus) d.status = body.updateCaseStatus;
      if (body?.lateFeeAmount) d.currentDebt += Number(body.lateFeeAmount) || 0;
    }
    return d || {};
  }
  if ((r = matchPath(path, /^\/manager\/agreements\/([^/]+)\/assign-inspection$/))) {
    const mo = w.moveOuts.find((x) => String(x.agreementId) === r[0]);
    const st = staffById.get(Number(body?.employeeId));
    if (mo && st) Object.assign(mo, { inspectionStatus: "assigned", assignedStaffId: st.id, assignedStaffName: st.name });
    return mo || {};
  }
  if ((r = matchPath(path, /\/facilities\/[^/]+\/shifts$/)) && m === "post") {
    const id = (w.nextId += 1);
    w.pendingShifts = { ...(w.pendingShifts || {}), [id]: { shiftName: body?.shiftName, startsAt: body?.startsAt, endsAt: body?.endsAt } };
    return { id, shiftId: id, ...body };
  }
  if (matchPath(path, /\/facilities\/[^/]+\/shift-assignments$/) && m === "post") {
    const sh = (w.pendingShifts || {})[body?.shiftId];
    const st = staffById.get(Number(body?.employeeId));
    if (sh && st) w.roster.push({ shiftId: body.shiftId, ...sh, employeeId: st.id, employeeName: st.name, employeeCode: st.code, dutyRole: body?.dutyRole || "staff", status: "scheduled" });
    return { ok: true };
  }
  if ((r = matchPath(path, /\/facilities\/[^/]+\/shift-assignments\/([^/]+)\/([^/]+)$/)) && m === "delete") {
    w.roster = w.roster.filter((x) => !(String(x.shiftId) === r[0] && String(x.employeeId) === r[1]));
    return { ok: true };
  }
  if ((r = matchPath(path, /^\/manager\/staffs\/([^/]+)\/status$/))) {
    const st = w.staff.find((x) => String(x.id) === r[0]);
    if (st) st.isActive = Boolean(body?.isActive);
    return st ? staffDto(st) : {};
  }
  if ((r = matchPath(path, /^\/manager\/staffs\/([^/]+)$/)) && m === "put") {
    const st = w.staff.find((x) => String(x.id) === r[0]);
    if (st) Object.assign(st, { name: body?.fullName || st.name, phone: body?.phoneNumber || st.phone, position: body?.position || st.position });
    return st ? staffDto(st) : {};
  }
  if (path === "/manager/staffs" && m === "post") {
    const id = (w.nextId += 1);
    const st = { id, name: body?.fullName || "Nhân viên mới", code: `NV${String(id).slice(-3)}`, phone: body?.phoneNumber || "", email: body?.email, position: body?.position || "Nhân viên vận hành", isActive: true };
    w.staff.push(st);
    return staffDto(st);
  }
  if ((r = matchPath(path, /^\/manager\/agreements\/([^/]+)\/(reassign-unit|emergency-cancel-refund|liquidate)$/))) {
    return { ok: true, agreementId: Number(r[0]) };
  }
  // Các thao tác khác (tạo ticket, giao việc, cập nhật ô...): báo thành công, không đổi dữ liệu
  return { ok: true };
}
