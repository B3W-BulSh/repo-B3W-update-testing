import { useState, useMemo, useEffect, useLayoutEffect, useRef } from "react";
import { Snowflake } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useRentalPreview } from "../hooks/useRentalPreview";
import { useAuth } from "../hooks/useAuth";
import { useLanguage } from "../context/LanguageContext";
import { toLocalIsoDate, todayInTimeZone } from "../constants/sepayConfig";
import CheckInPass from "../components/CheckInPass";
import rentalService from "../api/customerRentalService";
import Header from "../components/Header";
import Footer from "../components/Footer";
import PageBackground from "../components/PageBackground";
import { BRAND_NAME } from "../constants/brand";
import RentalRenewal from "../components/RentalRenewal";
import UnitInformation from "../components/UnitInformation";
import { CardSkeleton } from "../components/SkeletonLoader";
import EmptyRental from "../components/EmptyRental";
import RentalActionDialog from "../components/RentalActionDialog";
import { rentalModelCode } from "../domain/usecases/rentalModelCode";
import RentalUnitModel from "../components/RentalUnitModel";
import "../styles/customer-my-units.css";
import HandoverReportModal from "../components/HandoverReportModal";
import UnitLocationMapDialog from "../components/UnitLocationMapDialog";
import { canAccessStorageAgreement, isEndedAgreementStatus } from "../domain/usecases/storageEntryAccess";

export default function CustomerMyUnits() {
  const navigate = useNavigate();
  const pageRef = useRef(null);
  useLayoutEffect(() => {
    const page = pageRef.current;
    const topOf = element => {
      let top = 0;
      for (let node = element; node; node = node.offsetParent) top += node.offsetTop;
      return top;
    };
    const update = () => {
      page.style.setProperty("--rental-page-top", `${topOf(page)}px`);
      const layout = page.querySelector(".rental-layout");
      if (layout) page.style.setProperty("--rental-layout-top", `${topOf(layout)}px`);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(document.body);
    observer.observe(page);
    window.addEventListener("resize", update);
    return () => { observer.disconnect(); window.removeEventListener("resize", update); };
  }, []);
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const { t, lang, formatDate, formatCurrency } = useLanguage();

  const [allRentals, setAllRentals] = useState([]);
  const activeRentals = useRentalPreview(allRentals);
  const [rentalsLoading, setRentalsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  const [activeTab, setActiveTab] = useState("active");
  const [selectedGalleryUnitId, setSelectedGalleryUnitId] = useState(null);
  const [renewalUnit, setRenewalUnit] = useState(null);
  const [rentalAction, setRentalAction] = useState(null);

  const [handoverData, setHandoverData] = useState(null);
  const [handoverLoading, setHandoverLoading] = useState(false);
  const [handoverError, setHandoverError] = useState("");
  const [isHandoverModalOpen, setIsHandoverModalOpen] = useState(false);
  const handoverRequest = useRef(0);
  const [locationMapUnit, setLocationMapUnit] = useState(null);

  const handleCloseHandover = () => {
    handoverRequest.current += 1;
    setIsHandoverModalOpen(false);
  };

  const handleOpenHandover = async (unit) => {
    const requestId = ++handoverRequest.current;
    setIsHandoverModalOpen(true);
    setHandoverLoading(true);
    setHandoverError("");
    setHandoverData(null);
    try {
      const data = await rentalService.getHandoverRecord(unit.agreementId);
      if (requestId === handoverRequest.current) setHandoverData(data);
    } catch (err) {
      if (requestId === handoverRequest.current) {
        setHandoverError(err.status === 404
          ? t("customer.handover_pending_notice", "Chưa có biên bản được ghi nhận. Nhân viên tại cơ sở sẽ lập biên bản sau khi kiểm tra và bàn giao thực tế.")
          : err.message || t("common.error", "Error loading record"));
      }
    } finally {
      if (requestId === handoverRequest.current) setHandoverLoading(false);
    }
  };

  useEffect(() => {
    if (!user) {
      setAllRentals([]);
      setRentalsLoading(false);
      return;
    }

    let active = true;
    setRentalsLoading(true);
    setErrorMessage("");

    rentalService
      .getMyRentals()
      .then((data) => {
        if (!active) return;
        const list = Array.isArray(data) ? data : [];
        const activeList = list;
        setAllRentals(activeList);
      })
      .catch((err) => {
        if (active) setErrorMessage(err.message || t("common.error", "Failed to load rentals"));
      })
      .finally(() => {
        if (active) setRentalsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [user, t]);

  const units = useMemo(() => {
    return activeRentals.map((r) => {
      const rawStatus = (r.status || "").toLowerCase();
      const isTerminated = isEndedAgreementStatus(rawStatus);
      const isMoveOut = rawStatus === "move_out_scheduled" || rawStatus === "checkout_pending";
      const isOverdue = !isTerminated && !isMoveOut && (rawStatus === "overdue" || rawStatus === "defaulted" || Boolean(r.hasOverdueDebt));
      const isExpiringSoon = !isTerminated && !isMoveOut && !isOverdue && (
        rawStatus === "expiring_soon" ||
        Boolean(r.isExpiringSoon) ||
        (r.endDate ? Math.ceil((new Date(r.endDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)) <= 7 : false)
      );

      let status = "active";
      let statusLabel = t("status.occupied", "Đang thuê");

      const upcoming = !r.checkedInAt && !isTerminated && !isMoveOut && !isOverdue && r.startDate > (r.facilityToday || toLocalIsoDate(todayInTimeZone()));
      if (upcoming) {
        status = "upcoming";
        statusLabel = lang === "vi" ? "Sắp bắt đầu" : "Upcoming";
      } else if (["draft", "scheduled"].includes(rawStatus)) {
        status = "pending";
        statusLabel = t("status.awaiting_checkin", "Chờ nhận kho");
      } else if (isTerminated) {
        status = "terminated";
        statusLabel = t("status.terminated", "Đã trả kho");
      } else if (isMoveOut) {
        status = "move_out";
        statusLabel = t("status.move_out", "Đang trả kho");
      } else if (isOverdue) {
        status = "overdue";
        statusLabel = t("status.overdue_locked", "Quá hạn / Đã khóa PIN");
      } else if (isExpiringSoon) {
        status = "renew";
        statusLabel = t("my_units.expiring_soon", "Sắp hết hạn");
      }

      const displayUnitCode = r.unitCode || (r.agreementNo ? `#${r.agreementNo}` : "");

      return {
        id: String(r.agreementId),
        agreementId: r.agreementId,
        agreementNo: r.agreementNo,
        storageUnitId: r.storageUnitId,
        facilityId: r.facilityId,
        unitCode: displayUnitCode,
        unitTypeCode: r.unitTypeCode || "STANDARD",
        facilityName: r.facilityName || BRAND_NAME,
        status,
        statusLabel,
        contractDate: `#${r.agreementNo || "AGR-2026"}`,
        contractLeft: isTerminated
          ? t("status.terminated", "Đã thanh lý & trả kho")
          : r.endDate
          ? `${t("common.due_date", "Hạn thanh toán")}: ${formatDate(r.endDate)}`
          : t("status.active", "Hoạt động"),
        endDate: r.endDate,
        rawRental: r,
        penaltyInvoiceId: r.penaltyInvoiceId,
        penaltyInvoiceNo: r.penaltyInvoiceNo,
        penaltyAmount: Number(r.penaltyAmount || 0),
        latestInspectionSummary: r.latestInspectionSummary,
        rawStatus,
      };
    });
  }, [activeRentals, t, formatDate, lang]);

  const text = (vi, en) => lang === "vi" ? vi : en;
  const tabs = [
    { id: "active", label: `${text("Đang sử dụng", "Current")} (${units.filter(u => u.status !== "terminated").length})` },
    { id: "ended", label: `${text("Lịch sử", "History")} (${units.filter(u => u.status === "terminated").length})` },
  ];
  const filteredUnits = units.filter(u => activeTab === "ended" ? u.status === "terminated" : u.status !== "terminated");

  const activeGalleryUnit = useMemo(() => {
    if (!filteredUnits || filteredUnits.length === 0) return null;
    return filteredUnits.find((u) => String(u.id) === String(selectedGalleryUnitId)) || filteredUnits[0];
  }, [filteredUnits, selectedGalleryUnitId]);

  useEffect(() => {
    const agreementId = searchParams.get("agreementId");
    if (!agreementId || rentalsLoading) return;
    const match = units.find(unit => String(unit.agreementId) === agreementId);
    if (match) {
      setSelectedGalleryUnitId(match.id);
      setActiveTab(match.status === "terminated" ? "ended" : "active");
      if (searchParams.get("action") === "access" && match.rawRental.checkedInAt && canAccessStorageAgreement(match.rawRental)) setRentalAction({ kind: "access", unit: match });
    }
    const next = new URLSearchParams(searchParams); next.delete("agreementId");
    next.delete("action");
    setSearchParams(next, { replace: true });
  }, [searchParams, rentalsLoading, units, setSearchParams]);

  const selectedIndex = filteredUnits.findIndex(u => u.id === activeGalleryUnit?.id);
  const selectRelative = (offset) => {
    if (filteredUnits.length < 2) return;
    const unit = filteredUnits[(selectedIndex + offset + filteredUnits.length) % filteredUnits.length];
    if (unit) setSelectedGalleryUnitId(unit.id);
  };
  const vacant = !activeGalleryUnit;
  const rental = activeGalleryUnit?.rawRental;
  const modelCode = rentalModelCode(rental);
  const cold = modelCode.startsWith("FRZ-");

  return (
    <div ref={pageRef} className="rental-page relative flex flex-col bg-ds-sunken text-ds-ink dark:bg-zinc-950 dark:text-zinc-100">
      <PageBackground />
      <Header active="my-units" />

      <main className="rental-workspace" aria-label={t("my_units.title", "My Units")}>
        {!user && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 text-xs font-semibold text-blue-900">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] text-zinc-900 dark:text-zinc-100">info</span>
              <span>{t("auth.sign_in", "Sign In")}</span>
            </div>
            <button
              type="button"
              onClick={() => navigate("/login", { state: { from: { pathname: "/customer/my-units" } } })}
              className="rounded-lg bg-zinc-900 text-white px-3.5 py-1.5 font-bold text-white shadow-xs hover:bg-zinc-800 transition"
            >
              {t("auth.sign_in", "Sign In")}
            </button>
          </div>
        )}

        {errorMessage && (
          <div className="mt-4 flex items-center gap-2 rounded-[6px] border border-[#F87168] bg-[#FFECEB] p-3 text-[14px] text-[#AE2E24]">
            <span className="material-symbols-outlined text-[18px]">error</span>
            {errorMessage}
          </div>
        )}

        <section className="rental-content">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ds-line pb-3 dark:border-zinc-800">

            <div className="inline-flex flex-wrap gap-1 rounded-[6px] bg-ds-list p-1 dark:bg-zinc-900">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={activeTab === tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`h-9 rounded-[4px] px-3 text-[14px] font-medium transition ${
                    activeTab === tab.id
                      ? "bg-white text-ds-primary-active shadow-[0_1px_1px_rgba(9,30,66,0.25)] dark:bg-zinc-800 dark:text-white"
                      : "text-ds-muted hover:text-ds-navy dark:text-zinc-400"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {rentalsLoading ? (
            <div className="mt-6">
              <CardSkeleton count={3} />
            </div>
          ) : vacant && (!user || errorMessage) ? null : vacant && activeTab === "ended" ? (
            <p className="rental-empty-history">{text("Chưa có hợp đồng thuê kho nào kết thúc.", "No past rentals yet.")}</p>
          ) : (
            <div className={vacant ? "rental-layout rental-vacant" : "rental-layout"}>
              {vacant ? <EmptyRental text={text} /> : (
              <aside className={`rental-visual${cold ? " is-cold" : ""}`} aria-label={text("Chọn kho", "Choose a unit")}>
                <div className="rental-visual-scene">
                  {filteredUnits.length > 1 && <button type="button" className="rental-step rental-step-up" onClick={() => selectRelative(-1)} aria-label={text("Kho trước", "Previous unit")}><span className="material-symbols-outlined" aria-hidden="true">keyboard_arrow_up</span></button>}
                  <RentalUnitModel unit={activeGalleryUnit} code={modelCode} />
                  {filteredUnits.length > 1 && <button type="button" className="rental-step rental-step-down" onClick={() => selectRelative(1)} aria-label={text("Kho tiếp theo", "Next unit")}><span className="material-symbols-outlined" aria-hidden="true">keyboard_arrow_down</span></button>}
                </div>
                <div className="rental-selector">
                  <span className="rental-position" aria-live="polite">{String(selectedIndex + 1).padStart(2, "0")} <span>/ {String(filteredUnits.length).padStart(2, "0")}</span></span>
                </div>
              </aside>
              )}
              <div className="rental-info" key={activeGalleryUnit?.id ?? "vacant"}>
                  <div className="rental-info-header">
                    {!["terminated"].includes(activeGalleryUnit?.status) && activeGalleryUnit?.rawStatus !== "checkout_pending" && !activeGalleryUnit?.penaltyAmount && (
                      <div className="rental-top-actions">
                        {activeGalleryUnit?.status !== "pending" && <button type="button" disabled={vacant} className="rental-return-button" onClick={() => {
                          if (activeGalleryUnit?.status !== "upcoming") {
                            setRentalAction({ kind: "return", unit: activeGalleryUnit });
                          } else if (rental.cancellableReservationId) {
                            navigate(`/customer/reservations/${rental.cancellableReservationId}`);
                          } else {
                            navigate("/customer/support", { state: { agreementId: rental.agreementId, requestKind: "preStartCancellation" } });
                          }
                        }}><span className="material-symbols-outlined" aria-hidden="true">output</span>{activeGalleryUnit?.status === "upcoming" ? text("Hủy trước ngày nhận kho", "Cancel before move-in") : text("Trả kho", "Move out")}</button>}
                        <button type="button" disabled={vacant} className="rental-transfer-button" onClick={() => setRentalAction({ kind: "transfer", unit: activeGalleryUnit })}><span className="material-symbols-outlined" aria-hidden="true">swap_horiz</span>{text("Chuyển kho", "Transfer")}</button>
                      </div>
                    )}
                    <div className="rental-header-content">
                      <div>
                        <div className="rental-title-row">
                          <h3 className="font-display text-[24px] font-medium">
                            {vacant ? text("Không có kho thuê khả dụng", "No active rental available") : activeGalleryUnit.unitCode}
                          </h3>
                          {!vacant && <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                              activeGalleryUnit?.status === "overdue"
                                ? "bg-rose-50 text-rose-700 border border-rose-200"
                                : activeGalleryUnit?.status === "renew"
                                ? "bg-amber-50 text-amber-700 border border-amber-200"
                                : activeGalleryUnit?.status === "terminated"
                                ? "bg-slate-100 text-slate-700 border border-slate-300"
                                : activeGalleryUnit?.status === "move_out"
                                ? "bg-blue-50 text-blue-700 border border-blue-200"
                                : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            }`}
                          >
                            {activeGalleryUnit?.statusLabel}{activeGalleryUnit?.status === "upcoming" && ` · ${text("Nhận kho", "Move-in")} ${formatDate(rental.startDate)}`}
                          </span>}
                        </div>
                        <p className="rental-category">
                          {vacant ? "—" : <>
<span className={`rental-type-tag ${cold ? "is-cold" : "is-standard"}`}>
                            <span className="material-symbols-outlined" aria-hidden="true">{cold ? "ac_unit" : "warehouse"}</span>
                            {text(cold ? "Kho đông lạnh" : "Kho thường", cold ? "Cold storage" : "Standard storage")}
                            {cold && (
                              <span className="rental-snow" aria-hidden="true">
                                {[9, 7, 10, 8, 10, 7].map((size, index) => (
                                  <Snowflake key={index} size={size} />
                                ))}
                              </span>
                            )}
                          </span>
                          {rental.areaM2 != null && <span>{rental.areaM2} m²</span>}
                                                </>}
                        </p>
                        <dl className="rental-facts">
                          <div><dt>{text("Thuê đến", "Rental ends")}</dt><dd>{rental?.endDate ? formatDate(rental.endDate) : "—"}</dd></div>
                          <div><dt>{text("Giá thuê / tháng", "Monthly rent")}</dt><dd>{rental?.monthlyRate != null ? formatCurrency(rental.monthlyRate) : "—"}</dd></div>
                        </dl>
                      </div>
                    </div>

                    <div className="rental-primary-actions">
                      {!vacant && rental?.checkInReservationId && !rental.checkedInAt && (
                        <CheckInPass key={rental.checkInReservationId} rental={rental} text={text}
                          date={formatDate(rental.startDate)} onRefresh={setAllRentals} />
                      )}
                      {(vacant || (rental?.checkedInAt && canAccessStorageAgreement(activeGalleryUnit.rawRental))) && <div className="rental-access-actions"><button
                        type="button" disabled={vacant}
                        onClick={() => setRentalAction({ kind: "access", unit: activeGalleryUnit })}
                        className="inline-flex h-10 items-center gap-1.5 rounded-[6px] bg-ds-primary px-4 text-[14px] font-medium text-white transition hover:bg-ds-primary-hover active:bg-ds-primary-active"
                      >
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">pin</span>
                        {text("PIN & chia sẻ", "PIN & sharing")}
                      </button>
                      <button
                        type="button" disabled={vacant}
                        onClick={() => navigate(`/customer/storage-pass?agreementId=${activeGalleryUnit.agreementId}`)}
                        className="inline-flex h-10 items-center gap-1.5 rounded-[6px] bg-ds-primary px-4 text-[14px] font-medium text-white transition hover:bg-ds-primary-hover active:bg-ds-primary-active"
                      >
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">login</span>
                        {text("Vào kho", "Enter storage")}
                      </button></div>}

                      {(vacant || (activeGalleryUnit?.status !== "terminated" &&
                        activeGalleryUnit?.status !== "move_out" &&
                        activeGalleryUnit.endDate &&
                        Math.ceil((new Date(activeGalleryUnit.endDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)) <= 7)) && (
                        <button
                          type="button" disabled={vacant}
                          onClick={() => setRenewalUnit(activeGalleryUnit)}
                          className="inline-flex h-10 items-center gap-1.5 rounded-[6px] border border-ds-primary bg-white px-4 text-[14px] font-medium text-ds-primary-active transition hover:bg-ds-primary-soft dark:bg-transparent dark:text-[#85B8FF]"
                        >
                          <span className="material-symbols-outlined text-[16px]">autorenew</span>
                          {t("my_units.renew", "Renew")}
                        </button>
                      )}

                      {activeGalleryUnit?.status === "overdue" &&
                        activeGalleryUnit.endDate &&
                        Math.ceil((new Date(activeGalleryUnit.endDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)) > 7 && (
                        <button
                          type="button" disabled={vacant}
                          onClick={() => navigate("/customer/billing")}
                          className="inline-flex h-10 items-center gap-1.5 rounded-[6px] bg-[#C9372C] px-4 text-[14px] font-medium text-white transition hover:bg-[#AE2E24]"
                        >
                          <span className="material-symbols-outlined text-[16px]">receipt_long</span>
                          {t("billing.pay_monthly_invoice", "Thanh toán hóa đơn tháng")}
                        </button>
                      )}

                      <button
                        type="button" disabled={vacant}
                        onClick={() => setLocationMapUnit(activeGalleryUnit)}
                        className="rental-location-map-btn"
                        title={text("Vị trí kho", "Unit location")}
                        data-testid="btn-unit-location"
                      >
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">map</span>
                        {text("Vị trí kho", "Unit location")}
                      </button>

                      {rental?.checkedInAt && <button
                        type="button" disabled={vacant}
                        onClick={() => handleOpenHandover(activeGalleryUnit)}
                        className="inline-flex h-10 items-center gap-1.5 rounded-[6px] px-3 text-[14px] font-medium text-ds-navy transition hover:bg-ds-list cursor-pointer dark:text-zinc-200"
                        title={t("customer.view_handover", "Biên bản bàn giao")}
                        data-testid="btn-view-handover"
                      >
                        <span className="material-symbols-outlined text-[16px]">description</span>
                        {t("customer.view_handover", "Biên bản bàn giao")}
                      </button>}

                      <button
                        type="button" disabled={vacant}
                        onClick={() => navigate("/customer/support", { state: { agreementId: activeGalleryUnit.agreementId, unitCode: activeGalleryUnit.unitCode } })}
                        className="inline-flex h-10 items-center gap-1.5 rounded-[6px] px-3 text-[14px] font-medium text-[#AE2E24] transition hover:bg-[#FFECEB] cursor-pointer"
                        title={t("my_units.report_issue", "Report Issue")}
                      >
                        <span className="material-symbols-outlined text-[16px]">report_problem</span>
                        {t("my_units.report_issue", "Report Issue")}
                      </button>
                    </div>
                  </div>

                  <details className="rental-details" inert={vacant || undefined}>
                    <summary>{text("Chi tiết kho & hợp đồng", "Unit & agreement details")}<span className="material-symbols-outlined" aria-hidden="true">expand_more</span></summary>
                    {!vacant && <UnitInformation rental={activeGalleryUnit.rawRental} className="mt-4" />}
                  </details>


                </div>
            </div>
          )}
        </section>
      </main>

      {rentalAction && (
        <RentalActionDialog action={rentalAction.kind} unit={rentalAction.unit} onClose={() => setRentalAction(null)} />
      )}
      {renewalUnit && (
        <RentalRenewal
          key={renewalUnit.id}
          unit={renewalUnit}
          onClose={() => setRenewalUnit(null)}
        />
      )}


      {isHandoverModalOpen && (
        <HandoverReportModal
          record={handoverData}
          loading={handoverLoading}
          error={handoverError}
          onClose={handleCloseHandover}
        />
      )}

      {locationMapUnit && (
        <UnitLocationMapDialog
          key={locationMapUnit.agreementId}
          agreementId={locationMapUnit.agreementId}
          fallbackUnitCode={locationMapUnit.unitCode}
          fallbackFacilityName={locationMapUnit.facilityName}
          onClose={() => setLocationMapUnit(null)}
        />
      )}

      <Footer />
    </div>
  );
}
