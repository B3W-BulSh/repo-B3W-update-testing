import { useManagerText } from "../hooks/useManagerText";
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
import { ticketDescription, ticketSubject } from "../domain/usecases/supportTicketText";
import { useSignalR } from "../context/SignalRContext";
import ProtectedImage, { isProtectedUploadUrl, openProtectedFile } from "../components/ProtectedImage";
import tickets from "../api/managerTicketService";
import users from "../api/managerUserService";
import core from "../api/managerCoreService";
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
      ? t("fm.action.cancelled")
      : t("fm.action.closed");
  if (s.isResolved) return t("fm.action.resolved");
  if (s.isSevere) return t("fm.action.relocation");
  const label = {
    open: t("fm.action.open"),
    pending_manager_review: t("fm.action.pending_review"),
    assigned: t("fm.action.assigned"),
    waiting_for_customer: t("fm.action.waiting_for_customer"),
    waiting_for_maintenance: t("fm.action.waiting_for_maintenance"),
    assessed: t("fm.action.assessed"),
  }[x.status?.toLowerCase()];
  if (label) return label;
  return s.isAssigned
    ? t("fm.action.in_progress")
    : t("fm.action.unassigned");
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
      unit: t("fm.action.unit_or_facility_issue"),
      access: t("fm.action.lock_access_or_security"),
      stored_item: t("fm.action.stored_goods_damage_loss"),
      payment: t("fm.action.payment"),
      maintenance: t("fm.action.maintenance_or_cleaning"),
      other: t("fm.action.other"),
    }[v?.toLowerCase()] || v
  );
}
function priority(p, t) {
  return (
    {
      urgent: t("fm.action.urgent"),
      high: t("fm.action.high"),
      normal: t("fm.action.normal"),
      low: t("fm.action.low"),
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
  const t = useManagerText();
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
    all: t("fm.action.all"),
    waiting: t("fm.action.unassigned"),
    working: t("fm.action.in_progress"),
    history: t("fm.action.history"),
  };
  const fields = {
    priority: t("fm.action.priority"),
    category: t("fm.action.category"),
    assignedEmployeeName: t("fm.action.staff"),
    status: t("fm.action.status"),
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
          title={t("fm.action.support_inbox")}
          en={en}
          loading={busy}
          refresh={load}
          updatedAt={updated}
        />
        <button className="ib-main" onClick={() => create(true)}>
          <Plus size={17} />
          {t("fm.action.new_ticket")}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <section className="ib-board" data-open={current?.id === selected}>
        <aside className="ib-queue">
          <div className="ib-tools">
            <div className="ib-search">
              <Search size={18} />
              <input
                aria-label={t("fm.action.search_tickets")}
                type="search"
                value={query}
                onChange={(e) => {
                  search(e.target.value);
                  pick(null);
                }}
                placeholder={t("fm.action.ticket_customer_unit")}
              />
              <button
                aria-label={t("fm.action.filters")}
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
                {t("fm.action.clear_filters")}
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
                <strong>{ticketSubject(x.subject, en ? "en" : "vi")}</strong>
                <span>
                  {[x.customerName, x.unitCode].filter(Boolean).join(" · ")}
                </span>
                <Tags x={x} t={t} />
              </button>
            ))}
            {!current && (
              <p className="ib-empty">
                {busy
                  ? t("fm.action.loading_ticketspage")
                  : error
                    ? t("fm.action.list_unavailable")
                    : filtered
                      ? t("fm.action.no_matches")
                      : t("fm.action.no_tickets_yet")}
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
            {t("fm.action.ticket_details")}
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

function Evidence({ attachments, en }) {
  const files = attachments?.filter(file => isProtectedUploadUrl(file.objectUrl));
  if (!files?.length) return null;
  return <section className="mb-4">
    <h4 className="mb-2 text-sm font-semibold">{en ? "Customer attachments" : "Tệp khách đính kèm"} ({files.length})</h4>
    <div className="flex flex-wrap gap-3">
      {files.map(file => (
        <button key={file.id} type="button" onClick={() => openProtectedFile(file.objectUrl)}
          className="w-28 rounded-lg border border-stone-200 bg-white p-1.5 text-left hover:border-[#295F56]">
          {file.mimeType?.startsWith("image/") && <ProtectedImage src={file.objectUrl} alt=""
            className="mb-1 h-20 w-full rounded object-cover" />}
          <span className="block truncate text-xs underline" title={file.fileName}>{file.fileName}</span>
        </button>
      ))}
    </div>
  </section>;
}

function Detail({ x, t, en, facilityId, staff, units, load, updated, back }) {
  const s = getTicketStage(x),
    locked = s.isClosed || s.isResolved;
  const unit = units.find(
    (u) =>
      u.id === x.storageUnitId || (u.unitCode && u.unitCode === x.unitCode),
  );
  const [tab, show] = useState("info"),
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
    [t("fm.action.customer"), x.customerName],
    [
      t("fm.action.agreement"),
      x.agreementId ? (
        <Link to={"/manager/agreements/" + x.agreementId}>
          {x.agreementNo || "#" + x.agreementId} ↗
        </Link>
      ) : (
        x.agreementNo
      ),
    ],
    [t("fm.action.category_ticketspage"), category(x.category, t)],
    [t("fm.action.created"), date(x.createdAt, en)],
    [t("fm.action.assigned_ticketspage"), date(x.assignedAt, en)],
    [t("fm.action.updated"), date(x.updatedAt, en)],
    [t("fm.action.resolved"), date(x.resolvedAt, en)],
    [t("fm.action.resolution"), x.resolution],
  ];
  return (
    <article className="ib-detail" data-lenis-prevent>
      <button className="ib-back" onClick={back}>
        <ArrowLeft size={16} />
        {t("fm.action.back_to_list")}
      </button>
      <div className="ib-line">
        <b>{x.ticketNo || "#" + x.id}</b>
        <Tags x={x} t={t} />
      </div>
      <h2>{ticketSubject(x.subject, en ? "en" : "vi")}</h2>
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
            {t("fm.action.map")} <ArrowUpRight size={15} />
          </Link>
        )}
      </div>
      <div className="ib-columns">
        <section>
          <h3 className="font-bold">{t("fm.action.messages")}</h3>
          <blockquote className="ib-body border-l-4 border-[#295F56] pl-3 my-3">“{ticketDescription(x.description, en ? "en" : "vi")}”</blockquote>
          <Evidence attachments={x.attachments} en={en} />
          <Chat key={x.id} id={x.id} {...{ locked, t, en, updated }} />
        </section>
        <div>
      {s.isSevere && (
        <button className="ib-main" onClick={() => open(true)}>
          {t("fm.action.emergency_relocation")}
        </button>
      )}
      <div className="ib-owner">
        <strong>{t("fm.action.assigned_to")}</strong>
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
                aria-label={t("fm.action.select_staff")}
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
                      ? t("fm.action.no_staff_available")
                      : t("fm.action.select_staff"))}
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
                      t("fm.action.assignment_saved"),
                    )
                  }
                >
                  {t("fm.action.save")}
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
                  t("fm.action.ticket_closed"),
                )
              }
            >
              {t("fm.action.close_ticket")}
            </button>
          )}
        </div>
        {changed && (
          <input
            aria-label={t("fm.action.assignment_notes")}
            placeholder={t("fm.action.assignment_notes_optional")}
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
          fees:
            t("fm.action.charges") + (count != null ? " (" + count + ")" : ""),
          info: t("fm.action.details"),
        }).map(([id, name]) => (
          <button key={id} aria-pressed={tab === id} onClick={() => show(id)}>
            {name}
          </button>
        ))}
      </nav>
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
        </div>
      </div>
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
  const [readError, setReadError] = useState("");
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
    const readMessages = () => tickets
      .getTicketMessages(id)
      .then((rows) => {
        if (!active) return;
        setReadError("");
        set(previous => previous?.length === rows.length && previous?.at(-1)?.id === rows.at(-1)?.id ? previous : rows);
      })
      .catch((e) => {
        if (active) setReadError(e.message);
      });
    readMessages();
    const timer = setInterval(() => {
      if (!document.hidden && !locked) readMessages();
    }, 15000);
    return () => {
      clearInterval(timer);
      active = false;
    };
  }, [id, updated, revision, locked]);
  useEffect(() => {
    if (thread.current) thread.current.scrollTop = thread.current.scrollHeight;
  }, [messages]);
  async function send() {
    wait(true);
    fail("");
    try {
      await tickets.sendMessage(id, {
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
                ? t("fm.action.internal")
                : t("fm.action.public")}{" "}
              · {date(m.createdAt, en)}
            </small>
            <p className="ib-body">{m.body}</p>
          </div>
        ))}
        {!readError && !messages?.length && (
          <p className="ib-empty">
            {messages
              ? t("fm.action.no_messages_yet")
              : t("fm.action.loading_ticketspage")}
          </p>
        )}
      </div>
      {(readError || error) && <p role="alert">{readError || error}</p>}
      {!locked && (
        <div className="ib-compose" data-private={internal}>
          <div className="ib-groups">
            <button
              disabled={busy}
              aria-pressed={internal}
              onClick={() => switchTo("internal")}
            >
              <LockKeyhole size={14} />
              {t("fm.action.internal_note")}
            </button>
            <button
              disabled={busy}
              aria-pressed={!internal}
              onClick={() => switchTo("public")}
            >
              <MessageSquare size={14} />
              {t("fm.action.reply_to_customer")}
            </button>
          </div>
          <textarea
            disabled={busy}
            maxLength={255}
            rows={3}
            aria-label={t("fm.action.message")}
            value={drafts[mode]}
            onChange={(e) => write({ ...drafts, [mode]: e.target.value })}
            placeholder={
              internal
                ? t("fm.action.only_staff_can_see_this_note")
                : t("fm.action.write_a_customer_reply")
            }
          />
          <button
            className="ib-main"
            disabled={busy || !drafts[mode].trim()}
            onClick={send}
          >
            <Send size={15} />
            {internal
              ? t("fm.action.save_note")
              : t("fm.action.send_to_customer")}
          </button>
        </div>
      )}
    </>
  );
}
