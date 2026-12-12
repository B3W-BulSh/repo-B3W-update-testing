import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import { useAccessControl } from "../hooks/useAccessControl";
import { useLanguage } from "../context/LanguageContext";
import { apiErrorText } from "../domain/usecases/apiErrorText";
import {
  isAwaitingHandoverRental,
  isSuspendedStorageRental,
  parseValidAgreementId,
} from "../domain/usecases/storageEntryAccess";
import Header from "../components/Header";
import PageBackground from "../components/PageBackground";
import StoragePinField from "../components/StoragePinField";
import StorageDeclareItemsDialog from "../components/StorageDeclareItemsDialog";
import "../styles/customer-my-units.css";
import "../styles/customer-storage-entry.css";

export default function CustomerStoragePass() {
  const navigate = useNavigate();
  const pageRef = useRef(null);
  useLayoutEffect(() => {
    const page = pageRef.current;
    const updateHeight = () => {
      let top = 0;
      for (let node = page; node; node = node.offsetParent) top += node.offsetTop;
      page.style.setProperty("--entry-top", `${top}px`);
    };
    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(document.body);
    const header = document.querySelector(".gobox-customer-header");
    if (header) observer.observe(header);
    window.addEventListener("resize", updateHeight);
    return () => { observer.disconnect(); window.removeEventListener("resize", updateHeight); };
  }, []);
  const { t, lang } = useLanguage();
  const isVi = lang === "vi";
  const [searchParams] = useSearchParams();
  const urlAgreementId = parseValidAgreementId(searchParams.get("agreementId"));

  const ITEM_CATEGORIES = useMemo(() => [
    { value: "household", label: t("storage_pass.cat_household", "Đồ gia dụng / Nội thất") },
    { value: "documents", label: t("storage_pass.cat_documents", "Hồ sơ / Giấy tờ") },
    { value: "commercial", label: t("storage_pass.cat_business", "Hàng hóa kinh doanh") },
    { value: "electronics", label: t("storage_pass.cat_fragile", "Thiết bị điện tử / Dễ vỡ") },
    { value: "personal", label: t("storage_pass.cat_seasonal", "Đồ mùa vụ / Thể thao") },
    { value: "other", label: t("storage_pass.cat_other", "Khác") },
  ], [t]);

  const CATEGORY_LABELS = useMemo(() => Object.fromEntries(ITEM_CATEGORIES.map((c) => [c.value, c.label])), [ITEM_CATEGORIES]);

  const createEmptyItemRow = () => ({
    itemName: "",
    quantity: 1,
    category: "household",
  });

  const {
    selectedRental,
    selectedRentalId,
    isUnitUnlocked,
    verifyUnlockPin,
    lockUnit,
    storedItems,
    itemsLoading,
    itemsError,
    handleDeclareItems,
    handleDeleteStoredItem,
    credentials,
    credentialsLoading,
    rentalsLoading,
  } = useAccessControl({ agreementId: urlAgreementId });

  const [navigatingBack, setNavigatingBack] = useState(false);

  const handleBackToAccess = () => {
    if (navigatingBack) return;
    setNavigatingBack(true);
    setTimeout(() => {
      navigate(selectedRentalId ? `/customer/my-units?agreementId=${selectedRentalId}` : "/customer/my-units");
    }, 240);
  };

  const [unlockPin, setUnlockPin] = useState("");
  const [unlockError, setUnlockError] = useState("");
  const [unlockLoading, setUnlockLoading] = useState(false);

  const [declareModalOpen, setDeclareModalOpen] = useState(false);
  const [declareRows, setDeclareRows] = useState([createEmptyItemRow()]);
  const [declareSaving, setDeclareSaving] = useState(false);
  const [declareError, setDeclareError] = useState("");

  const handleLockStorage = () => {
    setDeclareModalOpen(false);
    lockUnit(selectedRentalId);
  };

  const activeUnitCode = selectedRental?.unitCode || "";
  const noRental = !rentalsLoading && !selectedRental;
  const isSuspended = isSuspendedStorageRental(selectedRental, credentials);

  // D13/D16 (#52, #75): no QR at all. Access is by PIN only, and only after handover.
  const awaitingHandover = isAwaitingHandoverRental(selectedRental);

  const handleVerifyUnlockSubmit = async (e) => {
    e.preventDefault();
    const pin = unlockPin.trim();
    if (!selectedRental || awaitingHandover || isSuspended || credentialsLoading || unlockLoading) return;
    if (!/^\d{6}$/.test(pin)) {
      setUnlockError(t("auth.otp_placeholder", "Enter PIN"));
      return;
    }
    setUnlockLoading(true);
    setUnlockError("");
    try {
      await verifyUnlockPin(pin);
      setUnlockPin("");
      setUnlockError("");
    } catch (err) {
      setUnlockError(apiErrorText(err, lang, err?.message || t("common.error", "Incorrect PIN")));
    } finally {
      setUnlockLoading(false);
    }
  };

  const handleOpenDeclareModal = () => {
    if (!isUnitUnlocked) return;
    setDeclareRows([createEmptyItemRow()]);
    setDeclareError("");
    setDeclareSaving(false);
    setDeclareModalOpen(true);
  };

  const handleCloseDeclareModal = () => {
    if (declareSaving) return;
    setDeclareModalOpen(false);
  };

  const handleUpdateDeclareRow = (index, patch) => {
    setDeclareRows((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  };

  const handleAddDeclareRow = () => {
    setDeclareRows((prev) => [...prev, createEmptyItemRow()]);
  };

  const handleRemoveDeclareRow = (index) => {
    setDeclareRows((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== index) : prev));
  };

  const handleSaveDeclaredItemsSubmit = async (e) => {
    e.preventDefault();
    if (!isUnitUnlocked || declareSaving) return;
    const validItems = declareRows.filter((it) => it.itemName && it.itemName.trim().length > 0);
    if (validItems.length === 0) {
      setDeclareError(t("common.required", "Please enter at least 1 item"));
      return;
    }
    setDeclareSaving(true);
    setDeclareError("");
    try {
      await handleDeclareItems(validItems);
      setDeclareModalOpen(false);
      setDeclareRows([createEmptyItemRow()]);
    } catch (err) {
      setDeclareError(apiErrorText(err, lang, err?.message || t("common.error", "Failed to save items")));
    } finally {
      setDeclareSaving(false);
    }
  };

  const statusBadgeText = awaitingHandover
    ? (isVi ? "Chờ nhận kho" : "Awaiting handover")
    : isSuspended
    ? (isVi ? "Tạm khóa" : "Suspended")
    : isUnitUnlocked
    ? (isVi ? "Đã mở kho" : "Unlocked")
    : (isVi ? "Đang khóa" : "Locked");

  return (
    <div ref={pageRef} className="storage-entry relative flex flex-col bg-ds-sunken text-ds-ink">
      <PageBackground />
      <Header active="my-units" />
      <motion.main initial={{ opacity: 0 }} animate={{ opacity: navigatingBack ? 0 : 1 }} className={`storage-entry-main${!isUnitUnlocked ? " is-locked" : ""}`}>
        <button type="button" className="storage-entry-back" onClick={handleBackToAccess} disabled={navigatingBack}><span className="material-symbols-outlined" aria-hidden="true">arrow_back</span>{t("common.back", "Back")}</button>
        {rentalsLoading ? <p role="status">{t("common.loading", "Loading...")}</p> : noRental ? (
          <section className="storage-entry-card"><h1>{isVi ? "Kho không khả dụng" : "Storage unavailable"}</h1><p>{isVi ? "Quay lại Kho của tôi để chọn kho cần vào." : "Return to My units to select your storage."}</p></section>
        ) : <>
          <div className="storage-entry-heading"><h1>{activeUnitCode}</h1><span className="storage-entry-status">{statusBadgeText}</span></div>
          <div className="storage-entry-grid">
            <section className="storage-entry-card">
              <span className="material-symbols-outlined storage-entry-icon" aria-hidden="true">{isUnitUnlocked ? "lock_open" : "dialpad"}</span>
              <h2>{isVi ? "Mở kho bằng PIN" : "Unlock with PIN"}</h2>
              {awaitingHandover ? <p>{isVi ? "Mã PIN được kích hoạt sau khi hoàn tất nhận kho tại cơ sở." : "Your PIN becomes active after handover."}</p> : isSuspended ? <p role="status">{isVi ? "Quyền ra vào đang tạm khóa. Vui lòng liên hệ cơ sở." : "Access is suspended. Please contact the facility."}</p> : (
                <form onSubmit={handleVerifyUnlockSubmit} className="storage-entry-pin-form">
                  <StoragePinField key={`${selectedRentalId}-${isUnitUnlocked}`} isVi={isVi} value={unlockPin}
                    onChange={pin => { setUnlockPin(pin); setUnlockError(""); }}
                    verified={isUnitUnlocked} busy={unlockLoading} error={unlockError} />
                  {isUnitUnlocked ? (
                    <>
                      <p>{isVi ? "Bạn có thể thêm và quản lý đồ trong kho." : "You can now manage your stored items."}</p>
                      <button type="button" className="storage-entry-primary" onClick={handleLockStorage}>{isVi ? "Khóa kho" : "Lock storage"}</button>
                    </>
                  ) : (
                    <>
                      {unlockError && <p id="entry-pin-error" role="alert" className="storage-entry-error">{unlockError}</p>}
                      <button type="submit" className="storage-entry-primary" disabled={unlockPin.length !== 6 || unlockLoading || credentialsLoading}>{unlockLoading ? t("common.loading", "Loading...") : (isVi ? "Mở kho" : "Unlock storage")}</button>
                    </>
                  )}
                </form>
              )}
            </section>
            {isUnitUnlocked && <section className="storage-entry-card storage-entry-inventory">
              <div className="storage-entry-inventory-heading"><h2>{isVi ? "Đồ trong kho" : "Stored items"}</h2><button type="button" className="storage-entry-primary" onClick={handleOpenDeclareModal}>{isVi ? "Thêm đồ" : "Add items"}</button></div>
              {itemsError ? <p role="alert" className="storage-entry-error storage-entry-items-error">{itemsError}</p> : itemsLoading ? <p role="status">{t("common.loading","Loading...")}</p> : storedItems?.length ? <div className="storage-entry-table"><table><thead><tr><th>{isVi ? "Tên đồ" : "Item"}</th><th>{isVi ? "Loại" : "Category"}</th><th>{isVi ? "Số lượng" : "Quantity"}</th><th aria-label={isVi ? "Thao tác" : "Actions"} /></tr></thead><tbody>{storedItems.map(item=><tr key={item.id}><td>{item.itemName}</td><td>{CATEGORY_LABELS[item.category] || item.category}</td><td>{item.quantity}</td><td><button type="button" onClick={()=>handleDeleteStoredItem(item.id)}>{t("common.delete","Remove")}</button></td></tr>)}</tbody></table></div> : <div className="storage-entry-empty"><p>{isVi ? "Chưa có đồ được khai báo." : "No items declared yet."}</p></div>}
            </section>}
          </div>
        </>}
      </motion.main>
      {declareModalOpen && isUnitUnlocked && (
        <StorageDeclareItemsDialog
          unitCode={activeUnitCode}
          rows={declareRows}
          categories={ITEM_CATEGORIES}
          saving={declareSaving}
          error={declareError}
          onUpdateRow={handleUpdateDeclareRow}
          onAddRow={handleAddDeclareRow}
          onRemoveRow={handleRemoveDeclareRow}
          onSubmit={handleSaveDeclaredItemsSubmit}
          onClose={handleCloseDeclareModal}
        />
      )}
    </div>
  );
}
