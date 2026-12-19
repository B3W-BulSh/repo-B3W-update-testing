import { useCallback, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Popover } from "@ark-ui/react/popover";
import { Portal } from "@ark-ui/react/portal";
import { Combobox, createListCollection } from "@ark-ui/react/combobox";
import { ArrowRight, ArrowUpRight, ChevronDown, Funnel, MapPin, Package, Snowflake, X } from "lucide-react";
import { useCustomerText } from "../hooks/useCustomerText";
import { useAuth } from "../hooks/useAuth";
import { useModalDialog } from "../hooks/useModalDialog";
import { groupCatalogOffers } from "../domain/usecases/catalogBooking";
import {
  DEFAULT_PRICING_FILTERS,
  buildBookingSelectionPath,
  countActivePricingFilters,
  addressSearchKey,
  cityTag,
  parsePricingFiltersFromParams,
  writePricingFiltersToParams,
} from "../domain/usecases/pricingBookingFlow";
import { CUSTOMER_ROLES, hasAnyRole } from "../constants/roles";
import { appUrl, portals, crossOriginUrl } from "../config/portals";
import Header from "../components/Header";
import Footer from "../components/Footer";
import { TYPE_INFO, isFrozen, num, useStorageCatalog } from "../data/storageCatalog";

import "../styles/public-pricing.css";
import { UNIT_TYPE_PHOTOS } from "../constants/unitTypePhotos";
import { useStorageNames } from "../hooks/useStorageNames";

function CardBranches({ facilities, isVi }) {
  const names = useStorageNames();
  const branches = [...new Map(facilities.filter(f => f?.name).map(f => [f.id ?? f.name, f])).values()];
  const count = branches.length;
  if (!count) return null;
  const label = isVi ? "Có tại " + count + " chi nhánh" : "Offered at " + count + (count === 1 ? " branch" : " branches");
  return (
    <Popover.Root lazyMount unmountOnExit positioning={{ placement: "bottom-start", gutter: 6 }}>
      <Popover.Trigger className="pricing-card-facilities">
        <MapPin size={15} aria-hidden="true" />
        {label}
        <ChevronDown size={16} aria-hidden="true" />
      </Popover.Trigger>
      <Portal>
        <Popover.Positioner className="pricing-branches-positioner">
          <Popover.Content className="pricing-branches" aria-label={label} data-lenis-prevent>
            <Popover.CloseTrigger aria-label={isVi ? "Đóng" : "Close"}><X size={17} /></Popover.CloseTrigger>
            <ul>
              {branches.map(f => (
                <li key={f.id ?? f.name}>
                  <strong>{names.facility(f.name)}</strong>
                  <span>{names.address(f.address || f.addressLine, f.city)}</span>
                  {f.openingTime && f.closingTime && <span>{f.openingTime.slice(0, 5)} – {f.closingTime.slice(0, 5)}</span>}
                </li>
              ))}
            </ul>
          </Popover.Content>
        </Popover.Positioner>
      </Portal>
    </Popover.Root>
  );
}

function PricingPhoto({ type }) {
  const { lang } = useCustomerText();
  const src = UNIT_TYPE_PHOTOS[type.code];
  return src ? (
    <img
      className="pricing-photo"
      src={src}
      width="1825"
      height="862"
      loading="lazy"
      alt={
        lang === "vi"
          ? `Minh họa ${isFrozen(type) ? "kho đông lạnh" : "kho thường"} ${num(type.areaM2)} m²`
          : `${num(type.areaM2)} m² ${isFrozen(type) ? "frozen" : "standard"} storage illustration`
      }
    />
  ) : (
    <UnitTypeVisual area={type.areaM2} />
  );
}

export function UnitTypeVisual({ area, className = "h-[150px]" }) {
  return (
    <div className={`relative flex items-center justify-center rounded-[6px] bg-ds-list dark:bg-zinc-800 ${className}`}>
      <svg width="120" height="100" viewBox="0 0 120 100" fill="none" aria-hidden="true">
        <path d="M60 8l46 22v42L60 94 14 72V30z" fill="#DEEBFF" stroke="#0065FF" strokeWidth="2" />
        <path d="M60 52l46-22M60 52v42M60 52L14 30" stroke="#0065FF" strokeWidth="2" />
        <path d="M34 40v34l20 10V50z" fill="#FFFFFF" stroke="#0065FF" strokeWidth="1.5" />
      </svg>
      {area != null && (
        <span className="absolute left-2.5 top-2.5 rounded-[4px] bg-ds-navy px-2 py-1 text-[12px] font-semibold text-white">
          {num(area)} m²
        </span>
      )}
    </div>
  );
}

function sizeHeadingName(type, lang) {
  const info = TYPE_INFO[type?.code];
  if (lang === "en") return info?.shortEn || type?.name || "Storage";
  return info?.shortVi || info?.vi || type?.name || "Ô kho";
}

function availabilityBadgeText(count, fromRate, lang) {
  const isVi = lang === "vi";
  if (fromRate == null) return isVi ? "Chưa có giá" : "Pricing unavailable";
  if (count <= 0) return isVi ? "Tạm hết chỗ" : "Currently full";
  return isVi ? `Hiện còn ${count} ô` : `${count} currently available`;
}

function StorageDetailDialog({
  typeOffers,
  focusLocations = false,
  roleNotice,
  onBookFacility,
  onClose,
}) {
  const names = useStorageNames();
  const { tx, lang, money: localizedMoney } = useCustomerText();
  const isVi = lang === "vi";
  const dialogRef = useRef(null);
  const titleId = useId();
  const locationsHeadingId = useId();
  useModalDialog(dialogRef);

  const type = typeOffers[0]?.type;
  if (!type) return null;

  const info = TYPE_INFO[type.code];
  const title = `${sizeHeadingName(type, lang)} · ${num(type.areaM2)} m²`;
  const totalAvailable = typeOffers.reduce((sum, offer) => sum + offer.count, 0);
  const anyBookable = totalAvailable > 0;

  const periodSummary = isVi
      ? "Số ô còn trống phản ánh tình trạng hiện tại. Khả dụng chính xác sẽ được kiểm tra theo ngày và thời hạn thuê của bạn."
      : "Counts reflect current availability. Exact availability is verified for your rental dates and term.";

  const handleBackdropClick = (event) => {
    if (event.target !== dialogRef.current || event.detail === 0) return;
    const rect = dialogRef.current.getBoundingClientRect();
    const outside =
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom;
    if (outside) onClose();
  };

  return createPortal(
    <dialog
      ref={dialogRef}
      className="public-font-trial gobox-pricing-dialog"
      data-lenis-prevent
      aria-labelledby={titleId}
      onClick={handleBackdropClick}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="pricing-dialog-top">
        <span className={`pricing-type-badge ${isFrozen(type) ? "pricing-type-badge-frozen" : "pricing-type-badge-standard"}`}>
          {isFrozen(type) ? <Snowflake size={15} aria-hidden="true" /> : <Package size={15} aria-hidden="true" />}
          {isFrozen(type) ? tx("Kho đông lạnh") : tx("Kho thường")}
        </span>
        <button
          type="button"
          autoFocus={!focusLocations}
          onClick={onClose}
          aria-label={isVi ? "Đóng" : "Close"}
          className="pricing-close-icon"
        >
          <X size={20} aria-hidden="true" />
        </button>
      </div>

      <section className="pricing-dialog-section">
        <div className="pricing-detail-summary">
          <div className="pricing-detail-photo">
            <PricingPhoto type={type} />
          </div>
          <div className="pricing-detail-info">
            <h2 id={titleId}>{title}</h2>
            <p className="pricing-detail-fit">{tx(info?.fits || type.description)}</p>
            <dl className="pricing-specs">
              <div>
                <dt>{tx("Dài × Rộng")}</dt>
                <dd>{num(type.lengthM)} × {num(type.widthM)} m</dd>
              </div>
              <div>
                <dt>{tx("Chiều cao")}</dt>
                <dd>{num(type.heightM)} m</dd>
              </div>
              <div>
                <dt>{tx("Thể tích")}</dt>
                <dd>{num(type.volumeM3)} m³</dd>
              </div>
              <div>
                <dt>{isVi ? "Hiện còn trống" : "Currently available"}</dt>
                <dd>{totalAvailable}</dd>
              </div>
            </dl>
            {type.maxWeightKg > 0 && (
              <p className="pricing-detail-weight">
                {tx("Tải trọng tối đa:")} {num(type.maxWeightKg)} kg
              </p>
            )}
          </div>
        </div>
      </section>

      <section aria-labelledby={locationsHeadingId} className="pricing-dialog-section">
        <div className="pricing-locations-head">
          <h3 id={locationsHeadingId}>
            {focusLocations
              ? (isVi ? "Chọn cơ sở để đặt kho" : "Choose a facility to book")
              : (isVi ? "Cơ sở có lựa chọn này" : "Available facilities")}
          </h3>
          <p className="pricing-period-note">{periodSummary}</p>
        </div>

        {roleNotice && (
          <div role="alert" className="pricing-inline-alert">
            {roleNotice}
          </div>
        )}

        {!anyBookable && (
          <div role="status" className="pricing-inline-notice">
            {isVi
                ? "Loại kho này tạm hết chỗ tại các cơ sở đang xem. Vui lòng chọn cơ sở hoặc kích thước khác."
                : "This unit type is currently full at the displayed facilities. Please choose another location or size."}
          </div>
        )}

        <ul className="pricing-location-list">
          {typeOffers.map((offer, index) => {
            const bookable = offer.count > 0 && offer.fromRate != null;
            return (
              <li key={offer.facility.id} className="pricing-location-row">
                <div className="pricing-location-meta">
                  <strong className="pricing-location-name">{names.facility(offer.facility.name)} {offer.facility.city && <small className="pricing-city-tag">{cityTag(offer.facility.city)}</small>}</strong>
                  <span className="pricing-location-address">
                    {names.address(offer.facility.address, offer.facility.city)}
                    {offer.facility.openingTime
                      ? ` · ${offer.facility.openingTime.slice(0, 5)} - ${(offer.facility.closingTime || "").slice(0, 5)}`
                      : ""}
                  </span>
                  <div className="pricing-location-pricing">
                    <span className="pricing-location-rate">
                      {offer.fromRate != null ? (
                        <>
                          <strong>{localizedMoney(offer.fromRate)}</strong>
                          <span>{tx("/tháng")}</span>
                        </>
                      ) : (
                        tx("Chưa có giá")
                      )}
                    </span>
                    <span className={`pricing-location-stock ${bookable ? "is-free" : "is-full"}`}>
                      {availabilityBadgeText(offer.count, offer.fromRate, lang)}
                    </span>
                  </div>
                </div>

                <div className="pricing-location-actions">
                  <button
                    type="button"
                    autoFocus={focusLocations && index === 0 && bookable}
                    disabled={!bookable}
                    onClick={() => onBookFacility(offer.facility.id, type.id)}
                    className="pricing-primary pricing-rent-here"
                  >
                    {bookable ? (isVi ? "Thuê tại đây" : "Rent here") : (isVi ? "Hết chỗ" : "Full")}
                    {bookable && <ArrowRight size={16} aria-hidden="true" />}
                  </button>
                  <Link
                    className="pricing-secondary-link"
                    to={`/locations?facilityId=${offer.facility.id}`}
                    onClick={onClose}
                  >
                    {isVi ? "Xem cơ sở" : "View location"}
                    <ArrowUpRight size={15} aria-hidden="true" />
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <div className="pricing-dialog-footer">
        <button type="button" onClick={onClose} className="pricing-close-button">
          {isVi ? "Đóng" : "Close"}
        </button>
      </div>
    </dialog>,
    document.body
  );
}

function addressOf(facility) {
  return [cityTag(facility.city), facility.address || facility.addressLine].filter(Boolean).join(" · ") || facility.name;
}

// Both inputs edit the same facility ID. Only the text being typed is local.
function AddressFilter({ facilities, selected, isVi, onSelect }) {
  const [query, setQuery] = useState("");
  const label = isVi ? "Địa chỉ kho" : "Storage address";
  const all = isVi ? "Tất cả địa chỉ" : "All addresses";
  const options = useMemo(() => {
    const keyword = addressSearchKey(query);
    const items = facilities
      .filter(f => addressSearchKey([addressOf(f), f.city].join(" ")).includes(keyword))
      .map(f => ({ value: String(f.id), label: addressOf(f), detail: f.name }));
    if (!keyword) items.unshift({ value: "all", label: all });
    return createListCollection({ items });
  }, [facilities, query, all]);

  const selectedLabel = selected ? addressOf(selected) : "";
  return (
    <Combobox.Root className="pricing-filter-field pricing-address" collection={options}
      openOnClick inputBehavior="autohighlight" value={[selected ? String(selected.id) : "all"]}
      inputValue={query || selectedLabel}
      onInputValueChange={({ inputValue, reason }) => {
        if (reason !== "input-change") return;
        setQuery(inputValue);
        if (!inputValue && selected) onSelect("all");
      }}
      onOpenChange={({ open }) => { if (!open) setQuery(""); }}
      onValueChange={({ value }) => {
        setQuery("");
        onSelect(value[0] || "all");
      }}
    >
      <Combobox.Label>{label}</Combobox.Label>
      <Combobox.Control className="pricing-address-control" data-active={Boolean(selected) && !query}>
        <Combobox.Input placeholder={all}
          autoComplete="off" onFocus={event => event.target.select()} />
        <Combobox.Trigger aria-label={isVi ? "Mở danh sách địa chỉ" : "Show addresses"}>
          <ChevronDown size={16} />
        </Combobox.Trigger>
      </Combobox.Control>
      <Combobox.Positioner>
        <Combobox.Content className="pricing-address-list">
          {options.items.map(item => (
            <Combobox.Item key={item.value} item={item}>
              <Combobox.ItemText>{item.label}</Combobox.ItemText>
              {item.detail && <small>{item.detail}</small>}
            </Combobox.Item>
          ))}
          <Combobox.Empty>{isVi ? "Không tìm thấy kho phù hợp" : "No matching locations"}</Combobox.Empty>
        </Combobox.Content>
      </Combobox.Positioner>
    </Combobox.Root>
  );
}

export default function StorageCatalog() {
  const { tx, lang, money: localizedMoney } = useCustomerText();
  const isVi = lang === "vi";
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const { filters: appliedFilters, mode: storageMode } = useMemo(
    () => {
      // Dates and rental terms are chosen during booking, even for legacy catalog links.
      const params = new URLSearchParams(searchParams);
      params.delete("startDate");
      params.delete("months");
      return parsePricingFiltersFromParams(params);
    },
    [searchParams]
  );

  const [filterOpen, setFilterOpen] = useState(false);
  const [detailState, setDetailState] = useState(null); // { typeId, focusLocations }
  const [roleNotice, setRoleNotice] = useState("");
  const filterPanelId = useId();
  const fieldPrefix = useId();

  const {
    loading,
    availabilityLoading,
    error,
    availabilityError,
    facilities,
    offers,
    retry,
    retryAvailability,
  } = useStorageCatalog({
    facilityId: appliedFilters.facilityId,
    durationMonths: appliedFilters.durationMonths,
  });

  function commitFilters(patch) {
    // BrowserRouter updates the URL before a pending render finishes.
    // Merge rapid changes against the latest selection, not the last render.
    const params = new URLSearchParams(window.location.search);
    const { filters, mode } = parsePricingFiltersFromParams(params);
    const next = { ...filters, ...patch, startDate: "", durationMonths: "" };
    setSearchParams(writePricingFiltersToParams(params, next, patch.mode ?? mode), { replace: true });
  }

  const toggleFilterPanel = () => {
    setFilterOpen(open => !open);
  };

  const handleClearAllAppliedFilters = () => {
    commitFilters({ ...DEFAULT_PRICING_FILTERS, mode: "all" });
  };
  const closeDetail = useCallback(() => {
    setDetailState(null);
    setRoleNotice("");
  }, []);

  // Unified booking start handler shared by card "Đặt kho ngay" and popup "Thuê tại đây".
  const startBookingSelection = useCallback(
    (facilityId, unitTypeId) => {
      setRoleNotice("");
      const target = buildBookingSelectionPath({
        facilityId,
        unitTypeId,
        durationMonths: appliedFilters.durationMonths,
        step: "details",
      });
      if (!target) return;

      const isCustomer = Boolean(user) && hasAnyRole(user.roles || [], CUSTOMER_ROLES);
      if (user && !isCustomer) {
        setRoleNotice(
          isVi
            ? "Tài khoản nhân viên hoặc quản trị không thể đặt kho trực tiếp. Vui lòng đăng nhập bằng tài khoản Khách hàng."
            : "Staff or management accounts cannot create customer bookings. Please sign in with a Customer account."
        );
        return;
      }

      if (isCustomer) {
        setDetailState(null);
        navigate(target);
        return;
      }

      // Unified app-host entry: if already signed in on app origin, lands directly on the booking form;
      // otherwise RequireAuth routes to the single /login page with `?next=...` preserved.
      setDetailState(null);
      if (window.location.origin === portals.app) {
        navigate(target);
      } else {
        window.location.assign(crossOriginUrl(appUrl(target)));
      }
    },
    [appliedFilters.durationMonths, isVi, navigate, user]
  );

  const selectedSingleFacility = useMemo(() => {
    if (appliedFilters.facilityId === "all") return null;
    return facilities.find((f) => String(f.id) === String(appliedFilters.facilityId)) || null;
  }, [appliedFilters.facilityId, facilities]);

  const modeOffers = useMemo(
    () => storageMode === "all" ? offers : offers.filter((o) => isFrozen(o.type) === (storageMode === "frozen")),
    [offers, storageMode]
  );

  const minAreaValue = Number(appliedFilters.minAreaM2 || 0);
  const cards = useMemo(() => {
    let filtered = appliedFilters.onlyAvailable ? modeOffers.filter((o) => o.count > 0) : modeOffers;
    if (minAreaValue > 0) {
      filtered = filtered.filter((o) => Number(o.type?.areaM2 || 0) >= minAreaValue);
    }
    return groupCatalogOffers(filtered).sort((a, b) => a.type.areaM2 - b.type.areaM2);
  }, [modeOffers, appliedFilters.onlyAvailable, minAreaValue]);

  const activeFilterCount = countActivePricingFilters(appliedFilters) + Number(storageMode !== "all");
  const detailOffers = useMemo(() => {
    if (!detailState) return [];
    return offers.filter((o) => String(o.type.id) === String(detailState.typeId));
  }, [detailState, offers]);

  const handleCardBookClick = (card) => {
    if (card.count <= 0 || card.fromRate == null) return;
    if (selectedSingleFacility) {
      const exactOffer = modeOffers.find(
        (o) => String(o.facility.id) === String(selectedSingleFacility.id) && String(o.type.id) === String(card.type.id)
      );
      if (exactOffer && exactOffer.count > 0 && exactOffer.fromRate != null) {
        startBookingSelection(exactOffer.facility.id, exactOffer.type.id);
        return;
      }
    }
    // Viewing "Tất cả cơ sở": open popup so the customer explicitly selects a facility.
    setRoleNotice("");
    setDetailState({ typeId: card.type.id, focusLocations: true });
  };

  return (
    <div className="public-font-trial gobox-pricing-page flex min-h-screen flex-col">
      <Header />
      <main className="pricing-main" aria-label={isVi ? "Bảng giá và chọn kho" : "Storage pricing"}>
        <h1 className="sr-only">{isVi ? "Bảng giá và chọn kho GoBox" : "GoBox storage pricing"}</h1>

        <div className="pricing-toolbar">
          <button
            type="button"
            className={`pricing-filter-toggle${filterOpen ? " is-open" : ""}${activeFilterCount > 0 ? " has-active" : ""}`}
            aria-expanded={filterOpen}
            aria-controls={filterPanelId}
            onClick={toggleFilterPanel}
          >
            <Funnel size={17} aria-hidden="true" />
            <span>{isVi ? "Bộ lọc" : "Filters"}</span>
            {activeFilterCount > 0 && (
              <span className="pricing-filter-badge" aria-label={isVi ? `${activeFilterCount} điều kiện đang áp dụng` : `${activeFilterCount} active filters`}>
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

        {filterOpen && (
          <section
            id={filterPanelId}
            aria-label={isVi ? "Bảng bộ lọc kho" : "Storage filter panel"}
            className="pricing-filter-drawer"
            onKeyDown={(e) => {
              if (e.key === "Escape" && !e.defaultPrevented) {
                e.preventDefault();
                toggleFilterPanel();
              }
            }}
          >
            <div className="pricing-filter-form">
              <div className="pricing-filter-grid">
                <div className="pricing-facility-fields">
                  <AddressFilter facilities={facilities} selected={selectedSingleFacility}
                    isVi={isVi} onSelect={facilityId => commitFilters({ facilityId })} />

                  <div className="pricing-filter-field pricing-size-filter">
                    <label htmlFor={`${fieldPrefix}-min-size`}>
                      {isVi ? "Kích thước kho (m²)" : "Storage size (m²)"}
                    </label>
                    <div className="pricing-size-control" data-active={Boolean(appliedFilters.minAreaM2)}>
                      <input
                        id={`${fieldPrefix}-min-size`}
                        type="number"
                        min="0"
                        step="any"
                        inputMode="decimal"
                        value={appliedFilters.minAreaM2 || ""}
                        placeholder={isVi ? "Tối thiểu (vd: 10)" : "Min size (e.g. 10)"}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw === "") {
                            commitFilters({ minAreaM2: "" });
                            return;
                          }
                          const numVal = Number(raw);
                          if (Number.isFinite(numVal) && numVal >= 0) {
                            commitFilters({ minAreaM2: raw });
                          }
                        }}
                      />
                      <span className="pricing-size-unit" aria-hidden="true">m²</span>
                    </div>
                  </div>
                </div>

                <div className="pricing-filter-field">
                  <label htmlFor={`${fieldPrefix}-mode`}>{isVi ? "Loại kho" : "Storage type"}</label>
                  <div className="pricing-mode-control" data-mode={storageMode}>
                    {storageMode === "frozen" && <Snowflake size={18} aria-hidden="true" />}
                    <select id={`${fieldPrefix}-mode`} value={storageMode} data-active={storageMode !== "all"}
                      onChange={event => commitFilters({ mode: event.target.value })}>
                      <option value="all">{isVi ? "Tất cả" : "All"}</option>
                      <option value="frozen">{isVi ? "Kho lạnh" : "Frozen storage"}</option>
                      <option value="standard">{isVi ? "Kho thường" : "Standard storage"}</option>
                    </select>
                  </div>
                </div>

                <div className="pricing-filter-check-wrap">
                  <label htmlFor={`${fieldPrefix}-only-free`} className="pricing-available-filter">
                    <input
                      id={`${fieldPrefix}-only-free`}
                      type="checkbox"
                      checked={appliedFilters.onlyAvailable}
                      onChange={e => commitFilters({ onlyAvailable: e.target.checked })}
                    />
                    <span>{tx("Chỉ hiện kho còn trống")}</span>
                  </label>
                </div>

                <button type="button" className="pricing-btn-secondary pricing-reset" onClick={handleClearAllAppliedFilters}>
                  {isVi ? "Đặt lại" : "Reset"}
                </button>
              </div>
            </div>
          </section>
        )}

        {roleNotice && !detailState && (
          <div role="alert" className="pricing-inline-alert">
            {roleNotice}
          </div>
        )}

        {loading && (
          <p role="status" className="pricing-status-line">
            {tx("Đang tải danh sách kho…")}
          </p>
        )}

        {!loading && error && (
          <div role="alert" className="pricing-error-box">
            <p>{tx(error)}</p>
            <button type="button" onClick={retry} className="pricing-btn-secondary">
              {tx("Thử lại")}
            </button>
          </div>
        )}

        {!loading && !error && availabilityError && (
          <div role="alert" className="pricing-error-box">
            <p>{tx(availabilityError)}</p>
            <button type="button" onClick={retryAvailability} className="pricing-btn-secondary">
              {tx("Thử lại")}
            </button>
          </div>
        )}

        {!loading && !error && !availabilityError && (
          <>
            {availabilityLoading && (
              <p role="status" className="pricing-status-line">
                {isVi ? "Đang kiểm tra tình trạng kho theo bộ lọc…" : "Checking availability for selected filters…"}
              </p>
            )}

            {cards.length > 0 ? (
              <ul className={`pricing-grid${availabilityLoading ? " is-refreshing" : ""}`}>
                {cards.map((offer) => {
                  const frozen = isFrozen(offer.type);
                  const bookable = offer.count > 0 && offer.fromRate != null;
                  const showDetails = () => {
                    setRoleNotice("");
                    setDetailState({ typeId: offer.type.id, focusLocations: false });
                  };
                  const showFromPrefix = appliedFilters.facilityId === "all";
                  return (
                    <li key={offer.key} className="pricing-card" data-type={frozen ? "cold" : "normal"}>
                      <div className="pricing-card-image">
                        <button type="button" className="pricing-photo-trigger" onClick={showDetails}
                          aria-haspopup="dialog" aria-label={`${isVi ? "Thông tin" : "About"} ${sizeHeadingName(offer.type, lang)} · ${num(offer.type.areaM2)} m²`} />
                        <span className={frozen ? "pricing-cold-label" : "pricing-standard-label"}>
                          {frozen ? <Snowflake size={15} aria-hidden="true" /> : <Package size={15} aria-hidden="true" />}
                          {frozen ? (isVi ? "Kho đông lạnh" : "Frozen storage") : (isVi ? "Kho thường" : "Standard storage")}
                        </span>
                        <span className={`pricing-stock-pill ${bookable ? "is-free" : "is-full"}`}>
                          {availabilityBadgeText(offer.count, offer.fromRate, lang)}
                        </span>
                        <PricingPhoto type={offer.type} />
                      </div>
                      <div className="pricing-card-copy">
                        <h2>
                          {sizeHeadingName(offer.type, lang)} <span>· {num(offer.type.areaM2)} m²</span>
                        </h2>

                        <CardBranches facilities={offer.facilities} isVi={isVi} />

                        <p className="pricing-rate">
                          {offer.fromRate != null ? (
                            <>
                              {showFromPrefix && <span>{tx("Từ")}</span>}
                              <strong>{localizedMoney(offer.fromRate)}</strong>
                              <span>{tx("/tháng")}</span>
                            </>
                          ) : (
                            <span>{tx("Chưa có giá")}</span>
                          )}
                        </p>

                        <div className="pricing-card-footer">
                          <button
                            type="button"
                            disabled={!bookable || availabilityLoading}
                            onClick={() => handleCardBookClick(offer)}
                            className="pricing-primary pricing-book-btn"
                          >
                            {bookable ? (isVi ? "Đặt kho ngay" : "Book now") : (isVi ? "Tạm hết chỗ" : "Unavailable")}
                            {bookable && <ArrowRight size={17} aria-hidden="true" />}
                          </button>

                          <button
                            type="button"
                            className="pricing-detail-link"
                            onClick={showDetails}
                          >
                            {isVi ? "Xem chi tiết" : "More details"}
                            <ArrowUpRight size={16} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="pricing-empty" role="status">
                <p>
                  {appliedFilters.facilityId !== "all" && !selectedSingleFacility
                    ? (isVi
                      ? "Cơ sở bạn chọn không tồn tại hoặc không còn hoạt động."
                      : "The selected facility does not exist or is no longer active.")
                    : (isVi
                      ? "Không tìm thấy ô kho phù hợp với bộ lọc hiện tại."
                      : "No storage units match your current filters.")}
                </p>
                {activeFilterCount > 0 && (
                  <button type="button" onClick={handleClearAllAppliedFilters} className="pricing-btn-secondary">
                    {isVi ? "Xóa bộ lọc" : "Clear filters"}
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </main>

      {detailState != null && detailOffers.length > 0 && (
        <StorageDetailDialog
          typeOffers={detailOffers}
          focusLocations={detailState.focusLocations}
          roleNotice={roleNotice}
          onBookFacility={startBookingSelection}
          onClose={closeDetail}
        />
      )}

      <Footer />
    </div>
  );
}
