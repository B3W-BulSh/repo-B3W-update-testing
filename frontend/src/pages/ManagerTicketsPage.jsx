import { useState, useCallback, useEffect, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Plus,
  Inbox,
  Search,
  SlidersHorizontal,
  ArrowLeft,
  LockKeyhole,
  Send,
  ArrowUpRight,
  MessageSquare,
  CheckCircle2,
} from "lucide-react";
import { useManagerFacility } from "../context/ManagerFacilityContext";
import { useLanguage } from "../context/LanguageContext";
import { useSignalR } from "../context/SignalRContext";
import tickets from "../api/managerTicketService";
import users from "../api/managerUserService";
import core from "../api/managerCoreService";
import support from "../api/staffSupportService";
import {
  getTicketStage,
  bucket,
  rank,
  normalize,
  collectPages,
} from "../domain/usecases/managerInbox";
import ManagerPageHeader from "../components/ManagerPageHeader";
import EmergencyReassignModal from "../components/EmergencyReassignModal";
import CreateTicket from "../components/ManagerCreateTicketModal";
import Charges from "../components/ManagerTicketChargeSection";
import StaffAvatar from "../components/StaffAvatar";
import { models } from "../components/rentalModels";
import { rentalModelCode } from "../domain/usecases/rentalModelCode";
import "../styles/manager-inbox.css";

const date = (d, en) =>
  d
    ? new Date(d).toLocaleString(en ? "en-GB" : "vi-VN", {
        timeZone: "Asia/Ho_Chi_Minh",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";
function stage(x, t) {
  const s = getTicketStage(x);
  if (s.isClosed)
    return x.status?.toLowerCase() === "cancelled"
      ? t("Đã hủy", "Cancelled")
      : t("Đã đóng", "Closed");
  if (s.isResolved) return t("Đã xử lý", "Resolved");
  if (s.isSevere) return t("Cần đổi ô", "Relocation");
  const label = {
    open: t("Mới", "Open"),
    pending_manager_review: t("Chờ quản lý", "Pending review"),
    assigned: t("Đã phân công", "Assigned"),
    waiting_for_customer: t("Chờ khách", "Waiting for customer"),
    waiting_for_maintenance: t("Chờ bảo trì", "Waiting for maintenance"),
    assessed: t("Đã đánh giá", "Assessed"),
  }[x.status?.toLowerCase()];
  if (label) return label;
  return s.isAssigned
    ? t("Đang xử lý", "In progress")
    : t("Chưa phân công", "Unassigned");
}
function Tags({ x, t }) {
  return (
    <span className="ib-tags">
      <span data-rank={rank(x)}>{priority(x.priority, t)}</span>
      <span>{stage(x, t)}</span>
    </span>
  );
}
function category(v, t) {
  return (
    {
      unit: t("Ô kho", "Unit"),
      stored_item: t("Hàng lưu kho", "Stored goods"),
      access: t("Ra vào / ổ khóa", "Access"),
      cleaning: t("Vệ sinh", "Cleaning"),
      maintenance: t("Bảo trì", "Maintenance"),
      incident: t("Sự cố", "Incident"),
      payment: t("Thanh toán", "Payment"),
      security: t("An ninh", "Security"),
      other: t("Khác", "Other"),
      goods_damage: t("Hư hại hàng hóa", "Goods damage"),
      goods_loss: t("Mất hàng", "Goods loss"),
    }[v?.toLowerCase()] || v
  );
}
function priority(p, t) {
  return (
    {
      urgent: t("Khẩn cấp", "Urgent"),
      high: t("Ưu tiên cao", "High"),
      normal: t("Thông thường", "Normal"),
      low: t("Thấp", "Low"),
    }[p?.toLowerCase()] ||
    p ||
    "—"
  );
}
export default function ManagerTicketsPage() {
  const { facilityId } = useManagerFacility();
  const [params] = useSearchParams();
  return facilityId ? (
    <InboxPage
      key={facilityId}
      facilityId={facilityId}
      initial={params.get("q") || ""}
    />
  ) : null;
}
function InboxPage({ facilityId, initial }) {
  const en = useLanguage().lang === "en";
  const t = (vi, eng) => (en ? eng : vi);
  const { subscribe, joinFacility, recentEvent } = useSignalR();
  const [items, setItems] = useState([]),
    [staff, setStaff] = useState([]),
    [units, setUnits] = useState([]);
  const [busy, setBusy] = useState(true),
    [updated, setUpdated] = useState(null),
    [error, setError] = useState("");
  const [selected, pick] = useState(null),
    [creating, create] = useState(false);
  const [query, search] = useState(initial),
    [group, choose] = useState("all"),
    [filters, filter] = useState({}),
    [expanded, expand] = useState(false);
  const seq = useRef(0);
  const load = useCallback(async () => {
    const current = ++seq.current;
    setBusy(true);
    try {
      const list = await tickets.getTickets({ facilityId });
      if (seq.current !== current) return;
      setItems(list);
      setUpdated(new Date());
      setError("");
    } catch (e) {
      if (seq.current === current) setError(e.message);
    } finally {
      if (seq.current === current) setBusy(false);
    }
  }, [facilityId]);
  useEffect(() => {
    load();
    joinFacility(facilityId);
    return subscribe("TicketUpdated", load);
  }, [load, facilityId, subscribe, joinFacility]);
  useEffect(() => {
    if (["ticket", "task"].includes(recentEvent?.type)) load();
  }, [recentEvent, load]);
  useEffect(() => {
    users
      .getStaffs(facilityId, { pageSize: 100 })
      .then(setStaff)
      .catch(() => setStaff([]));
    collectPages((page) => core.getUnits(facilityId, page))
      .then(setUnits)
      .catch(() => setUnits([]));
  }, [facilityId]);
  useEffect(() => search(initial), [initial]);
  function reset() {
    search("");
    filter({});
    choose("all");
    pick(null);
  }
  const groups = {
    all: t("Tất cả", "All"),
    waiting: t("Chưa phân công", "Unassigned"),
    working: t("Đang xử lý", "In progress"),
    history: t("Lịch sử", "History"),
  };
  const fields = {
    priority: t("Ưu tiên", "Priority"),
    category: t("Loại", "Category"),
    assignedEmployeeName: t("Nhân viên", "Staff"),
    status: t("Trạng thái", "Status"),
  };
  const matches = items.filter(
    (x) =>
      Object.entries(filters).every(([k, v]) => !v || x[k] === v) &&
      normalize(
        [
          x.ticketNo,
          x.id,
          x.subject,
          x.customerName,
          x.unitCode,
          x.agreementNo,
          x.assignedEmployeeName,
        ].join(" "),
      ).includes(normalize(query)),
  );
  const list = matches
    .filter((x) => group === "all" || bucket(x) === group)
    .sort(
      (a, b) =>
        rank(a) - rank(b) ||
        Date.parse(b.updatedAt || b.createdAt) -
          Date.parse(a.updatedAt || a.createdAt),
    );
  const [pinned, pin] = useState(null);
  const current = list.find((x) => x.id === (selected ?? pinned)) || list[0];
  useEffect(() => pin(current?.id), [current?.id]);

  const filtered =
    query || group !== "all" || Object.values(filters).some(Boolean);
  return (
    <div className="fm-dashboard fm-layout fm-inbox">
      <div className="ib-head">
        <ManagerPageHeader
          title={t("Yêu cầu hỗ trợ", "Support inbox")}
          en={en}
          loading={busy}
          refresh={load}
          updatedAt={updated}
        />
        <button className="ib-main" onClick={() => create(true)}>
          <Plus size={17} />
          {t("Tạo yêu cầu", "New ticket")}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <section className="ib-board" data-open={current?.id === selected}>
        <aside className="ib-queue">
          <div className="ib-tools">
            <div className="ib-search">
              <Search size={18} />
              <input
                aria-label={t("Tìm yêu cầu", "Search tickets")}
                type="search"
                value={query}
                onChange={(e) => {
                  search(e.target.value);
                  pick(null);
                }}
                placeholder={t(
                  "Mã yêu cầu, tên khách, ô kho…",
                  "Ticket, customer, unit…",
                )}
              />
              <button
                aria-label={t("Bộ lọc", "Filters")}
                aria-expanded={expanded}
                onClick={() => expand(!expanded)}
              >
                <SlidersHorizontal size={17} />
                {Object.values(filters).filter(Boolean).length || null}
              </button>
            </div>
            {expanded && (
              <div className="ib-pair">
                {Object.entries(fields).map(([k, label]) => (
                  <select
                    key={k}
                    aria-label={label}
                    value={filters[k] || ""}
                    onChange={(e) => {
                      filter({ ...filters, [k]: e.target.value });
                      pick(null);
                    }}
                  >
                    <option value="">{label}</option>
                    {[...new Set(items.map((x) => x[k]).filter(Boolean))].map(
                      (v) => (
                        <option value={v} key={v}>
                          {k === "priority"
                            ? priority(v, t)
                            : k === "category"
                              ? category(v, t)
                              : k === "status"
                                ? stage({ status: v }, t)
                                : v}
                        </option>
                      ),
                    )}
                  </select>
                ))}
              </div>
            )}
            <div className="ib-groups">
              {Object.entries(groups).map(([id, label]) => (
                <button
                  key={id}
                  aria-pressed={id === group}
                  onClick={() => {
                    choose(id);
                    pick(null);
                  }}
                >
                  {label}{" "}
                  <b>
                    {id === "all"
                      ? matches.length
                      : matches.filter((x) => bucket(x) === id).length}
                  </b>
                </button>
              ))}
            </div>
            {filtered && (
              <button className="ib-link" onClick={reset}>
                {t("Xóa bộ lọc", "Clear filters")}
              </button>
            )}
          </div>
          <div className="ib-list" data-lenis-prevent>
            {list.map((x) => (
              <button
                key={x.id}
                className="ib-row"
                aria-current={current.id === x.id}
                onClick={() => pick(x.id)}
              >
                <small>
                  {x.ticketNo || "#" + x.id}
                  <time>{date(x.createdAt, en)}</time>
                </small>
                <strong>{x.subject}</strong>
                <span>
                  {[x.customerName, x.unitCode].filter(Boolean).join(" · ")}
                </span>
                <Tags x={x} t={t} />
              </button>
            ))}
            {!current && (
              <p className="ib-empty">
                {busy
                  ? t("Đang tải…", "Loading…")
                  : error
                    ? t("Không thể tải danh sách", "List unavailable")
                    : filtered
                      ? t("Không tìm thấy yêu cầu", "No matches")
                      : t("Chưa có yêu cầu hỗ trợ", "No tickets yet")}
              </p>
            )}
          </div>
        </aside>
        {current ? (
          <Detail
            key={current.id}
            x={current}
            {...{ staff, units, t, en, facilityId, load, updated }}
            back={() => pick(null)}
          />
        ) : (
          <div className="ib-placeholder">
            <Inbox size={38} strokeWidth={1.3} />
            {t("Chi tiết yêu cầu", "Ticket details")}
          </div>
        )}
      </section>
      {creating && (
        <CreateTicket
          {...{ facilityId, t, staff }}
          close={() => create(false)}
          done={(x) => {
            create(false);
            reset();
            pick(x?.id);
            load();
          }}
        />
      )}
    </div>
  );
}

function Detail({ x, t, en, facilityId, staff, units, load, updated, back }) {
  const s = getTicketStage(x),
    locked = s.isClosed || s.isResolved;
  const unit = units.find(
    (u) =>
      u.id === x.storageUnitId || (u.unitCode && u.unitCode === x.unitCode),
  );
  const [tab, show] = useState("chat"),
    [relocate, open] = useState(false);
  const [employee, setEmployee] = useState(""),
    [notes, note] = useState("");
  const [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [notice, notify] = useState("");
  const [count, setCount] = useState(null);
  const changed = employee && employee !== String(x.assignedEmployeeId);
  async function act(action, message) {
    wait(true);
    fail("");
    notify("");
    try {
      await action();
      setEmployee("");
      note("");
      notify(message);
      await load();
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  const fields = [
    [t("Khách hàng", "Customer"), x.customerName],
    [
      t("Hợp đồng", "Agreement"),
      x.agreementId ? (
        <Link to={"/manager/agreements/" + x.agreementId}>
          {x.agreementNo || "#" + x.agreementId} ↗
        </Link>
      ) : (
        x.agreementNo
      ),
    ],
    [t("Loại yêu cầu", "Category"), category(x.category, t)],
    [t("Tạo lúc", "Created"), date(x.createdAt, en)],
    [t("Phân công", "Assigned"), date(x.assignedAt, en)],
    [t("Cập nhật", "Updated"), date(x.updatedAt, en)],
    [t("Đã xử lý", "Resolved"), date(x.resolvedAt, en)],
    [t("Kết quả", "Resolution"), x.resolution],
  ];
  return (
    <article className="ib-detail" data-lenis-prevent>
      <button className="ib-back" onClick={back}>
        <ArrowLeft size={16} />
        {t("Danh sách", "Back to list")}
      </button>
      <div className="ib-line">
        <b>{x.ticketNo || "#" + x.id}</b>
        <Tags x={x} t={t} />
      </div>
      <h2>{x.subject}</h2>
      <div className="ib-context">
        {unit && <img src={models[rentalModelCode(unit)].image} alt="" />}
        <div>
          <strong>
            {[x.customerName, x.unitCode].filter(Boolean).join(" · ")}
          </strong>
          <small>
            {date(x.createdAt, en)} · {category(x.category, t)}
          </small>
        </div>
        {x.unitCode && (
          <Link to="/manager/units">
            {t("Bản đồ", "Map")} <ArrowUpRight size={15} />
          </Link>
        )}
      </div>
      <p className="ib-body">{x.description}</p>
      {s.isSevere && (
        <button className="ib-main" onClick={() => open(true)}>
          {t("Đổi ô khẩn cấp", "Emergency relocation")}
        </button>
      )}
      <div className="ib-owner">
        <strong>{t("Người phụ trách", "Assigned to")}</strong>
        <div className="ib-line">
          {x.assignedEmployeeName && (
            <StaffAvatar name={x.assignedEmployeeName} size={30} />
          )}
          {locked ? (
            <span>{x.assignedEmployeeName || "—"}</span>
          ) : (
            <>
              <select
                disabled={busy || !staff.length}
                aria-label={t("Chọn nhân viên", "Select staff")}
                value={employee}
                onChange={(e) => {
                  setEmployee(e.target.value);
                  notify("");
                  fail("");
                }}
              >
                <option value="">
                  {x.assignedEmployeeName ||
                    (!staff.length
                      ? t("Chưa có danh sách nhân viên", "No staff available")
                      : t("Chọn nhân viên", "Select staff"))}
                </option>
                {staff
                  .filter((m) => m.id !== x.assignedEmployeeId)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.fullName}
                    </option>
                  ))}
              </select>
              {changed && (
                <button
                  className="ib-main"
                  disabled={busy}
                  onClick={() =>
                    act(
                      () =>
                        tickets.assignStaff(x.id, { staffId: employee, notes }),
                      t("Đã phân công nhân viên", "Assignment saved"),
                    )
                  }
                >
                  {t("Lưu", "Save")}
                </button>
              )}
            </>
          )}
          {s.isResolved && (
            <button
              className="ib-main"
              disabled={busy}
              onClick={() =>
                act(
                  () => tickets.closeTicket(x.id),
                  t("Đã đóng yêu cầu", "Ticket closed"),
                )
              }
            >
              {t("Đóng yêu cầu", "Close ticket")}
            </button>
          )}
        </div>
        {changed && (
          <input
            aria-label={t("Ghi chú phân công", "Assignment notes")}
            placeholder={t(
              "Ghi chú phân công (tùy chọn)",
              "Assignment notes (optional)",
            )}
            value={notes}
            onChange={(e) => note(e.target.value)}
          />
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {notice && (
        <p role="status">
          <CheckCircle2 size={16} />
          {notice}
        </p>
      )}
      <nav className="ib-tabs">
        {Object.entries({
          chat: t("Trao đổi", "Messages"),
          fees:
            t("Phụ phí", "Charges") + (count != null ? " (" + count + ")" : ""),
          info: t("Thông tin", "Details"),
        }).map(([id, name]) => (
          <button key={id} aria-pressed={tab === id} onClick={() => show(id)}>
            {name}
          </button>
        ))}
      </nav>
      <div hidden={tab !== "chat"}>
        <Chat id={x.id} {...{ locked, t, en, updated }} />
      </div>
      <div hidden={tab !== "fees"}>
        <Charges ticketId={x.id} {...{ locked, t, en, updated, setCount }} />
      </div>
      {tab === "info" && (
        <dl>
          {fields.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value || "—"}</dd>
            </div>
          ))}
        </dl>
      )}
      {relocate && (
        <EmergencyReassignModal
          isOpen
          ticket={x}
          facilityId={facilityId}
          onClose={() => open(false)}
          onSuccess={load}
        />
      )}
    </article>
  );
}

function Chat({ id, t, en, locked, updated }) {
  const thread = useRef(null);
  const [messages, set] = useState(null),
    [error, fail] = useState("");
  const [drafts, write] = useState({ internal: "", public: "" }),
    [mode, switchTo] = useState("internal");
  const [busy, wait] = useState(false),
    [revision, reload] = useState(0);
  const internal = mode === "internal";
  useEffect(() => {
    let active = true;
    fail("");
    tickets
      .getTicketMessages(id)
      .then((rows) => {
        if (active) set(rows);
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    return () => {
      active = false;
    };
  }, [id, updated, revision]);
  useEffect(() => {
    if (thread.current) thread.current.scrollTop = thread.current.scrollHeight;
  }, [messages]);
  async function send() {
    wait(true);
    fail("");
    try {
      await support.sendMessage(id, {
        body: drafts[mode].trim(),
        isInternal: internal,
      });
      write((prev) => ({ ...prev, [mode]: "" }));
      reload((n) => n + 1);
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <div ref={thread} className="ib-thread" data-lenis-prevent>
        {messages?.map((m) => (
          <div key={m.id} data-private={m.isInternal}>
            <small>
              <strong>{m.authorName || m.authorRole}</strong> ·{" "}
              {m.isInternal
                ? t("Nội bộ", "Internal")
                : t("Công khai", "Public")}{" "}
              · {date(m.createdAt, en)}
            </small>
            <p className="ib-body">{m.body}</p>
          </div>
        ))}
        {!error && !messages?.length && (
          <p className="ib-empty">
            {messages
              ? t("Chưa có trao đổi", "No messages yet")
              : t("Đang tải…", "Loading…")}
          </p>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {!locked && (
        <div className="ib-compose" data-private={internal}>
          <div className="ib-groups">
            <button
              disabled={busy}
              aria-pressed={internal}
              onClick={() => switchTo("internal")}
            >
              <LockKeyhole size={14} />
              {t("Ghi chú nội bộ", "Internal note")}
            </button>
            <button
              disabled={busy}
              aria-pressed={!internal}
              onClick={() => switchTo("public")}
            >
              <MessageSquare size={14} />
              {t("Trả lời khách", "Reply to customer")}
            </button>
          </div>
          <textarea
            disabled={busy}
            rows={3}
            aria-label={t("Nội dung", "Message")}
            value={drafts[mode]}
            onChange={(e) => write({ ...drafts, [mode]: e.target.value })}
            placeholder={
              internal
                ? t(
                    "Chỉ nhân viên đọc được ghi chú này…",
                    "Only staff can see this note…",
                  )
                : t("Viết phản hồi cho khách hàng…", "Write a customer reply…")
            }
          />
          <button
            className="ib-main"
            disabled={busy || !drafts[mode].trim()}
            onClick={send}
          >
            <Send size={15} />
            {internal
              ? t("Lưu ghi chú", "Save note")
              : t("Gửi cho khách", "Send to customer")}
          </button>
        </div>
      )}
    </>
  );
}
