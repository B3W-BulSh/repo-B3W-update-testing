import { useState, useMemo, useEffect, useLayoutEffect, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useRentalPreview } from "../hooks/useRentalPreview";
import { useAuth } from "../hooks/useAuth";
import { useLanguage } from "../context/LanguageContext";
import { toLocalIsoDate, todayInTimeZone } from "../constants/sepayConfig";
import rentalService from "../api/customerRentalService";
import Header from "../components/Header";
import Footer from "../components/Footer";
import PageBackground from "../components/PageBackground";
import { BRAND_NAME } from "../constants/brand";
import RentalRenewal from "../components/RentalRenewal";
import { CardSkeleton } from "../components/SkeletonLoader";
import EmptyRental from "../components/EmptyRental";
import RentalActionDialog from "../components/RentalActionDialog";
import "../styles/customer-my-units.css";
import RentalWorkspace from "../components/RentalWorkspace";
import HandoverReportModal from "../components/HandoverReportModal";
import RentalContractDialog from "../components/RentalContractDialog";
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
  const { t, lang, formatDate } = useLanguage();

  const [allRentals, setAllRentals] = useState([]);
  const activeRentals = useRentalPreview(allRentals);
  const [rentalsLoading, setRentalsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  const [activeTab, setActiveTab] = useState("active");
  const [selectedUnitId, setSelectedUnitId] = useState(null);
  const [renewalUnit, setRenewalUnit] = useState(null);
  const [rentalAction, setRentalAction] = useState(null);

  const [handoverData, setHandoverData] = useState(null);
  const [handoverLoading, setHandoverLoading] = useState(false);
  const [handoverError, setHandoverError] = useState("");
  const [isHandoverModalOpen, setIsHandoverModalOpen] = useState(false);
  const handoverRequest = useRef(0);
  const [locationMapUnit, setLocationMapUnit] = useState(null);
  const [contractUnit, setContractUnit] = useState(null);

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

  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);

  const units = useMemo(() => {
    return activeRentals.map((r) => {
      const rawStatus = (r.status || "").toLowerCase();
      const isTerminated = isEndedAgreementStatus(rawStatus);
      const isMoveOut = rawStatus === "move_out_scheduled" || rawStatus === "checkout_pending";
      const isOverdue = !isTerminated && !isMoveOut && (rawStatus === "overdue" || rawStatus === "defaulted" || Boolean(r.hasOverdueDebt));
      const daysLeft = r.endDate ? Math.ceil((new Date(r.endDate).getTime() - now) / 86400000) : null;
      const isExpiringSoon = !isTerminated && !isMoveOut && !isOverdue && (
        rawStatus === "expiring_soon" ||
        Boolean(r.isExpiringSoon) ||
        (daysLeft != null && daysLeft <= 7)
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
        daysLeft,
        endDate: r.endDate,
        rawRental: r,
        penaltyInvoiceId: r.penaltyInvoiceId,
        penaltyInvoiceNo: r.penaltyInvoiceNo,
        penaltyAmount: Number(r.penaltyAmount || 0),
        latestInspectionSummary: r.latestInspectionSummary,
        rawStatus,
      };
    });
  }, [activeRentals, t, formatDate, lang, now]);

  const text = (vi, en) => lang === "vi" ? vi : en;
  const tabs = [
    { id: "active", label: text("Đang sử dụng", "Current"), count: units.filter(u => u.status !== "terminated").length },
    { id: "ended", label: text("Lịch sử", "History"), count: units.filter(u => u.status === "terminated").length },
  ];
  const filteredUnits = units.filter(u => activeTab === "ended" ? u.status === "terminated" : u.status !== "terminated");

  const activeUnit = useMemo(() => {
    if (!filteredUnits || filteredUnits.length === 0) return null;
    return filteredUnits.find((u) => String(u.id) === String(selectedUnitId)) || filteredUnits[0];
  }, [filteredUnits, selectedUnitId]);

  useEffect(() => {
    const agreementId = searchParams.get("agreementId");
    if (!agreementId || rentalsLoading) return;
    const match = units.find(unit => String(unit.agreementId) === agreementId);
    if (match) {
      setSelectedUnitId(match.id);
      setActiveTab(match.status === "terminated" ? "ended" : "active");
      if (searchParams.get("action") === "access" && match.rawRental.checkedInAt && canAccessStorageAgreement(match.rawRental)) setRentalAction({ kind: "access", unit: match });
    }
    const next = new URLSearchParams(searchParams); next.delete("agreementId");
    next.delete("action");
    setSearchParams(next, { replace: true });
  }, [searchParams, rentalsLoading, units, setSearchParams]);

  const vacant = !activeUnit;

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
          <div className="mu-heading">
            <div className="mu-tabs">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={activeTab === tab.id}
                  onClick={() => setActiveTab(tab.id)}
                >
                  {tab.label} <b>{tab.count}</b>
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
            vacant ? <div className="rental-layout rental-vacant">
              <EmptyRental text={text}/>
              <div className="rental-info">
                <h3>{text("Không có kho thuê khả dụng","No active rental available")}</h3>
                <div className="rental-top-actions">
                  <button disabled>{text("Trả kho","Move out")}</button><button disabled>{text("Chuyển kho","Transfer")}</button>
                </div>
                <div className="rental-access-actions">
                  <button disabled>{text("Xem mã PIN","View PIN")}</button><button disabled>{text("Vào kho","Enter storage")}</button>
                </div>
                <button className="rental-location-map-btn" disabled>{text("Vị trí kho","Unit location")}</button>
                <details className="rental-details" inert><summary>{text("Chi tiết kho & hợp đồng","Unit & agreement details")}</summary></details>
              </div>
            </div> : <RentalWorkspace key={activeTab} units={filteredUnits} unit={activeUnit} text={text}
              select={setSelectedUnitId} onRefresh={setAllRentals} onMap={setLocationMapUnit}
              onRenew={setRenewalUnit} onAction={setRentalAction} onHandover={handleOpenHandover} onContract={setContractUnit}/>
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

      {contractUnit && <RentalContractDialog rental={contractUnit.rawRental} approved onClose={() => setContractUnit(null)} />}

      {locationMapUnit && (
        <UnitLocationMapDialog
          key={locationMapUnit.agreementId}
          agreementId={locationMapUnit.agreementId}
          highlightModel={locationMapUnit.highlightModel}
          fallbackUnitCode={locationMapUnit.unitCode}
          fallbackFacilityName={locationMapUnit.facilityName}
          onClose={() => setLocationMapUnit(null)}
        />
      )}

      <Footer />
    </div>
  );
}
