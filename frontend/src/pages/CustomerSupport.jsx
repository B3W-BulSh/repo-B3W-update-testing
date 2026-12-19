import { useEffect, useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import SupportTicketDetail from "../components/SupportTicketDetail";
import { useSupport } from "../hooks/useSupport";
import { useAuth } from "../hooks/useAuth";
import { useLanguage } from "../context/LanguageContext";
import { ticketSubject } from "../domain/usecases/supportTicketText";
import SupportDropdown from "../components/SupportDropdown";
import { SUPPORT_CATEGORIES } from "../data/supportCategories";
import Header from "../components/Header";
import Footer from "../components/Footer";
import PageBackground from "../components/PageBackground";
import MediaUpload from "../components/MediaUpload";
import { openProtectedFile } from "../components/ProtectedImage";
import { useStorageNames } from "../hooks/useStorageNames";

function CustomerSupport() {
  const names = useStorageNames();
  const navigate = useNavigate();
  const location = useLocation();
  const sourceAgreement = location.state?.agreementId;
  const unitsUrl = sourceAgreement
    ? "/customer/my-units?agreementId=" + encodeURIComponent(sourceAgreement)
    : "/customer/my-units";
  const { user } = useAuth();
  const { lang, t, translateStatus, formatDate } = useLanguage();
  const [uploading, setUploading] = useState(false);
  const [detailTicketId, setDetailTicketId] = useState(null);

  const {
    ticketTabs,
    activeTicketTab,
    setActiveTicketTab,
    priority,
    setPriority,
    allowMasterKey,
    setAllowMasterKey,
    filteredTickets,
    facilityName,
    hasSelectedRental,
    activeRentals,
    rentalsLoading,
    selectedUnitCode,
    setSelectedUnitCode,
    category,
    setCategory,
    description,
    setDescription,
    attachments,
    addAttachment,
    removeAttachment,
    submitSuccess,
    submitError,
    submitting,
    ticketsLoading,
    ticketsError,
    addTicket,
    updateTicket,
  } = useSupport();


  useEffect(() => {
    if (location.state?.agreementId) {
      setSelectedUnitCode(String(location.state.agreementId));
    }
    if (location.state?.requestKind === "preStartCancellation") {
      setCategory("other");
      setDescription(t("support.request_prestart_cancel", "Tôi muốn hủy hợp đồng trước ngày nhận kho. Vui lòng kiểm tra tình trạng bàn giao và khoản hoàn áp dụng."));
    }
  }, [location.state, setSelectedUnitCode, setCategory, setDescription, t]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!uploading) void addTicket();
  };

  return (
    <div className="relative flex min-h-screen flex-col text-zinc-900">
      <PageBackground />
      <Header active="support" />

      <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6 lg:px-6">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {user && (
              <Link
                to={unitsUrl}
                replace
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--gb-line)] bg-white px-4 text-sm font-semibold text-[var(--gb-teal)] transition-colors hover:border-[var(--gb-teal)] hover:bg-[var(--gb-support)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--gb-teal)]"
              >
                <ArrowLeft size={18} aria-hidden="true" />
                {lang === "vi" ? "Quay lại Kho của tôi" : "Back to My Units"}
              </Link>
            )}
            {facilityName && <div className="flex items-center gap-2 text-sm font-semibold text-stone-600">
              <span aria-hidden="true" className="material-symbols-outlined">support_agent</span>
              {names.facility(facilityName)}
            </div>}
          </div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("support.title", "Support Tickets")}</h1>
          <p className="text-sm text-stone-600">{t("support.subtitle", "Submit maintenance or assistance requests")}</p>
        </div>

        {!user && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 text-xs font-semibold text-blue-900">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] text-zinc-900 dark:text-zinc-100">info</span>
              <span>{t("auth.sign_in", "Sign In")}</span>
            </div>
            <button
              type="button"
              onClick={() => navigate("/login", { state: { from: { pathname: "/customer/support" } } })}
              className="rounded-lg bg-zinc-900 text-white px-3.5 py-1.5 font-bold text-white shadow-xs hover:bg-zinc-800 transition"
            >
              {t("auth.sign_in", "Sign In")}
            </button>
          </div>
        )}

        <section id="request-form" className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="min-w-0 rounded-2xl border border-stone-200 bg-white p-4 sm:p-6 shadow-sm">
            <div className="flex items-center gap-2 border-b border-stone-200 pb-3">
              <span className="material-symbols-outlined text-[20px] text-zinc-900 dark:text-zinc-100">add_task</span>
              <h2 className="text-base font-bold text-zinc-900">{t("support.create_new_ticket", "New Request")}</h2>
            </div>

            {submitSuccess && (
              <div role="status" className="mt-3 flex items-center gap-2 rounded-xl border border-[#bbf7d0] bg-[#f0fdf4] p-3 text-xs font-medium text-[#166534]">
                <span className="material-symbols-outlined text-[18px]">check_circle</span>
                {t("support.ticket_created", "Ticket submitted successfully")}
              </div>
            )}

            {submitError && (
              <div role="alert" className="mt-3 flex items-center gap-2 rounded-xl border border-[#fecdca] bg-[#fff1f1] p-3 text-xs font-medium text-[#b3261e]">
                <span className="material-symbols-outlined text-[18px]">error</span>
                {submitError}
              </div>
            )}

            <form className="mt-4 space-y-3.5" onSubmit={handleSubmit}>
              <fieldset disabled={submitting} className="space-y-3">
                <div>
                  <SupportDropdown
                    label={t("common.unit", "Storage Unit")}
                    icon="warehouse"
                    disabled={rentalsLoading || activeRentals.length === 0}
                    value={selectedUnitCode}
                    onChange={(value) => {
                      setSelectedUnitCode(value);
                      setAllowMasterKey(false);
                    }}
                    placeholder={rentalsLoading ? t("common.loading", "Loading...") : t("common.no_data", "No unit")}
                    options={activeRentals.map((unit) => ({
                      value: String(unit.agreementId),
                      label: `${t("common.unit", "Unit")} ${unit.unitCode} · ${names.facility(unit.facilityName)}`,
                    }))}
                  />
                </div>

                <div>
                  <SupportDropdown
                    label={t("support.category", "Category")}
                    icon="category"
                    value={category}
                    onChange={setCategory}
                    options={SUPPORT_CATEGORIES.map((item) => ({ value: item.value, label: t("support.cat_" + item.value, item.label) }))}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">{t("support.priority", "Priority")}</label>
                  <div className="flex gap-2 text-xs">
                    <label className="flex flex-1 cursor-pointer items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 p-2.5 transition hover:bg-white">
                      <input
                        type="radio"
                        name="priority"
                        checked={priority === "normal"}
                        onChange={() => setPriority("normal")}
                        className="h-3.5 w-3.5 accent-[#1d5fe5]"
                      />
                      <span className="font-semibold text-zinc-900">{t("status.normal", "Normal")}</span>
                    </label>
                    <label className="flex flex-1 cursor-pointer items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 p-2.5 transition hover:bg-white">
                      <input
                        type="radio"
                        name="priority"
                        checked={priority === "urgent"}
                        onChange={() => setPriority("urgent")}
                        className="h-3.5 w-3.5 accent-[#c0362c]"
                      />
                      <span className="font-semibold text-[color:var(--ct-danger,#c0362c)]">{t("status.urgent", "Urgent")}</span>
                    </label>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">{t("common.details", "Details")}</label>
                  <textarea
                    required
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={t("support.description", "Describe your request...")}
                    className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs outline-none transition focus:border-zinc-900 dark:border-zinc-100 focus:bg-white"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">{t("support.attachment", "Attachments")}</label>
                  <MediaUpload label={t("common.upload", "Upload")} accept="image/*" multiple dropzone disabled={submitting} onUploadingChange={setUploading} onUploaded={addAttachment} />
                  {attachments.length > 0 && (
                    <ul className="mt-2 w-full space-y-1.5 text-left text-xs">
                      {attachments.map((file) => (
                        <li key={file.url} className="flex items-center justify-between gap-2 rounded-xl bg-stone-50 border border-stone-200 p-2">
                          <button
                            type="button"
                            onClick={() => openProtectedFile(file.url)}
                            className="min-w-0 truncate text-left text-zinc-900 dark:text-zinc-100 underline font-medium text-xs cursor-pointer"
                          >
                            {file.originalName || file.fileName}
                          </button>
                          <button type="button" onClick={() => removeAttachment(file.url)} className="text-red-600 font-semibold text-xs hover:underline">
                            {t("common.delete", "Remove")}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <label className="flex items-center gap-2 text-xs text-[#3a475a] cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={allowMasterKey}
                    onChange={() => setAllowMasterKey((v) => !v)}
                    className="h-4 w-4 shrink-0 rounded accent-zinc-900"
                  />
                  <span>{lang === "vi" ? "Tôi cho phép nhân viên dùng chìa khóa tổng để kiểm tra ô kho này khi tôi vắng mặt." : "I allow staff to use the master key to inspect this unit in my absence."}</span>
                </label>

                {!rentalsLoading && !activeRentals.length && (
                  <p role="status" className="text-sm">{lang === "vi" ? "Bạn chưa có ô kho để gửi yêu cầu." : "You have no rentals for a support request."} <a className="underline" href="/help">{t("nav.support", "Help")}</a></p>
                )}
                <button
                  type="submit"
                  disabled={submitting || uploading || rentalsLoading || ticketsLoading || !hasSelectedRental}
                  className="mt-2 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-zinc-900 text-white text-xs font-bold text-white transition hover:bg-zinc-800 disabled:opacity-50 shadow-sm"
                >
                  <span className="material-symbols-outlined text-[16px]">send</span>
                  {submitting ? t("common.loading", "Submitting...") : t("support.submit_ticket", "Submit Request")}
                </button>
              </fieldset>
            </form>
          </div>

          <div className="min-w-0 rounded-2xl border border-stone-200 bg-white p-4 sm:p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-3">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[20px] text-zinc-900 dark:text-zinc-100">list_alt</span>
                <h2 className="text-base font-bold text-zinc-900">{t("support.my_tickets", "My Tickets")}</h2>
              </div>

              <div className="flex flex-wrap gap-1 rounded-xl bg-stone-100 p-1 border border-stone-200">
                {ticketTabs.map((tab) => (
                  <button
                    key={tab.id}
                    aria-pressed={activeTicketTab === tab.id}
                    onClick={() => setActiveTicketTab(tab.id)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                      activeTicketTab === tab.id ? "bg-zinc-900 text-white shadow-xs" : "text-[#58657a] hover:text-zinc-900"
                    }`}
                  >
                    {tab.label} ({tab.count})
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 space-y-2.5">
              {ticketsError && (
                <p role="alert" className="text-xs text-red-600 font-semibold">{ticketsError}</p>
              )}
              {ticketsLoading ? (
                <div className="flex items-center justify-center gap-2 py-10 text-xs text-[#58657a]">
                  <span className="material-symbols-outlined animate-spin text-[18px] text-zinc-900 dark:text-zinc-100">progress_activity</span>
                  {t("common.loading", "Loading...")}
                </div>
              ) : ticketsError && filteredTickets.length === 0 ? null : filteredTickets.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-stone-200 bg-stone-50 py-12 px-6 text-center">
                  <span className="material-symbols-outlined text-[32px] text-stone-600">support_agent</span>
                  <div className="mt-2 text-xs font-semibold text-slate-600">{t("common.no_data", "No tickets found")}</div>
                </div>
              ) : (
                filteredTickets.map((ticket) => (
                  <div
                    key={ticket.id}
                    className="flex flex-col items-start gap-3 rounded-xl border border-stone-200 sm:flex-row sm:items-center sm:justify-between bg-stone-50 p-3 text-xs transition hover:border-stone-200 hover:bg-white hover:shadow-xs"
                  >
                    <div className="w-full min-w-0 sm:flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100 shrink-0">{ticket.ticketNo}</span>
                        <span
                          className={`rounded-full px-2 py-1 text-xs font-semibold ${
                            ticket.status === "cancelled" ? "bg-stone-200 text-stone-700"
                              : ticket.group === "finished" ? "bg-emerald-50 text-emerald-800"
                              : ticket.group === "pending" || ticket.status === "waiting_for_customer"
                              ? "bg-amber-100 text-amber-900" : "bg-sky-50 text-sky-900"
                          }`}
                        >
                          {translateStatus(ticket.status)}
                        </span>
                      </div>
                      <p className="mt-1 truncate font-medium text-slate-800">{ticketSubject(ticket.title, lang)}</p>
                      <div className="mt-0.5 text-xs text-stone-600">{formatDate(ticket.createdAt, { dateStyle: "medium", timeStyle: "short" })}</div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setDetailTicketId(ticket.id)}
                      className="inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-xl border border-stone-200 bg-white px-3 text-xs font-semibold text-zinc-900 dark:text-zinc-100 shadow-xs transition hover:bg-stone-50 hover:border-stone-200"
                    >
                      <span className="material-symbols-outlined text-[15px]">visibility</span>
                      {t("common.details", "Details")}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      </main>

      {detailTicketId != null && (
        <SupportTicketDetail
          key={detailTicketId}
          ticketId={detailTicketId}
          onClose={() => setDetailTicketId(null)}
          onTicketUpdated={updateTicket}
        />
      )}
      <Footer />
    </div>
  );
}

export default CustomerSupport;
