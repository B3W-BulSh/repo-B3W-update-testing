import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Package, Search, ChevronDown, X } from "lucide-react";
import { useCustomerText } from "../hooks/useCustomerText";
import { GOODS_CATEGORIES, filterGoodsCategories, getGoodsError, isCategoryAllowedForStorage } from "../domain/usecases/bookingGoods";
import "../styles/booking-goods.css";

export function GoodsSummary({ categories = [], description, onEdit, embedded = false }) {
  const { lang } = useCustomerText();
  const en = lang === "en";
  return <section className={`goods-summary${embedded ? " goods-summary-embedded" : ""}`} aria-label={en ? "Declared goods" : "Hàng dự kiến gửi"}>
    <div className="goods-summary-heading"><strong>{embedded && <span className="goods-summary-icon"><Package size={19} aria-hidden="true" /></span>}{en ? "Declared goods" : "Hàng dự kiến gửi"}</strong>
      {onEdit && <button type="button" onClick={onEdit}>{en ? "Edit" : "Chỉnh sửa"}</button>}</div>
    {categories?.length ? <div className="goods-tags">{categories.map(id => {
      const item = GOODS_CATEGORIES.find(c => c.id === id);
      return <span key={id}>{item ? item[en ? "en" : "vi"] : id}</span>;
    })}</div> : <p>{en ? "No goods declaration recorded." : "Chưa có thông tin khai loại hàng."}</p>}
    {description && <p className="goods-description">{description}</p>}
  </section>;
}

const DROPDOWN_CHROME_PX = 104; // search input + Done button + vertical padding
const PREFERRED_DROPDOWN_PX = 268;
const MIN_LIST_PX = 96;
const MAX_LIST_PX = 216;

export default function BookingGoods({ categories = [], description = "", storageMode, onChange }) {
  const { lang } = useCustomerText();
  const en = lang === "en";
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState({ direction: "down", maxListHeight: 168 });
  const popupId = useId();
  const trigger = useRef(null);
  const picker = useRef(null);
  const dropdown = useRef(null);

  const computePlacement = useCallback(() => {
    const trig = trigger.current;
    if (!trig) return;
    const rect = trig.getBoundingClientRect();
    const headerEl = document.querySelector("header.g5-header");
    const stepperEl = document.querySelector(".booking-stepper-sticky");
    const bottomEl = document.querySelector(".booking-bottom");

    const topBound = Math.max(
      headerEl ? headerEl.getBoundingClientRect().bottom : 0,
      stepperEl ? stepperEl.getBoundingClientRect().bottom : 0,
      8
    );
    const bottomBound = bottomEl
      ? Math.min(window.innerHeight, bottomEl.getBoundingClientRect().top)
      : window.innerHeight - 8;

    const spaceAbove = Math.max(0, rect.top - topBound - 10);
    const spaceBelow = Math.max(0, bottomBound - rect.bottom - 10);

    // Open downward whenever there is sufficient room below, or below has at least as much space as above;
    // otherwise flip upward cleanly while constraining option list height so search & Done never clip.
    const direction =
      spaceBelow >= PREFERRED_DROPDOWN_PX || spaceBelow >= spaceAbove ? "down" : "up";
    const available = direction === "down" ? spaceBelow : spaceAbove;
    const maxListHeight = Math.max(
      MIN_LIST_PX,
      Math.min(MAX_LIST_PX, Math.floor(available - DROPDOWN_CHROME_PX))
    );

    setPlacement((prev) =>
      prev.direction === direction && prev.maxListHeight === maxListHeight
        ? prev
        : { direction, maxListHeight }
    );
  }, []);

  useLayoutEffect(() => {
    if (!open) return undefined;
    computePlacement();
    window.addEventListener("scroll", computePlacement, { passive: true, capture: true });
    window.addEventListener("resize", computePlacement, { passive: true });
    return () => {
      window.removeEventListener("scroll", computePlacement, { capture: true });
      window.removeEventListener("resize", computePlacement);
    };
  }, [open, computePlacement]);

  useEffect(() => {
    if (!open) return undefined;
    const closeOutside = (event) => {
      if (!picker.current?.contains(event.target)) { setOpen(false); setQuery(""); }
    };
    const popup = dropdown.current;
    // Keep wheel scrolling inside the popup, including over search and at list boundaries.
    const scrollGoods = (event) => {
      if (event.ctrlKey) return;
      const list = popup?.querySelector(".goods-options");
      if (!list) return;
      event.preventDefault();
      event.stopPropagation();
      const unit = event.deltaMode === 1 ? 20 : event.deltaMode === 2 ? list.clientHeight : 1;
      list.scrollTop += event.deltaY * unit;
    };
    popup?.addEventListener("wheel", scrollGoods, { passive: false });
    document.addEventListener("pointerdown", closeOutside);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      popup?.removeEventListener("wheel", scrollGoods);
    };
  }, [open]);

  const visible = filterGoodsCategories(query);
  const error = getGoodsError(categories, description, lang, storageMode);
  const toggle = (id) => {
    const target = GOODS_CATEGORIES.find(c => c.id === id);
    if (!categories.includes(id) && storageMode !== undefined && !isCategoryAllowedForStorage(target, storageMode)) {
      return;
    }
    const next = categories.includes(id) ? categories.filter(c => c !== id) : [...categories, id];
    onChange({ goodsCategories: next, goodsDescription: next.includes("other") ? description : "" });
  };

  return <section className="booking-panel booking-goods">
    <h2><Package size={23} />{en ? "Goods declaration" : "Khai báo hàng hóa"}</h2>
    <p id={`${popupId}-help`} className="booking-hint">{en ? "Select one or more categories so our staff can prepare for your arrival." : "Chọn ít nhất một loại hàng để nhân viên chuẩn bị đón bạn."}</p>
    <div ref={picker} className="goods-picker" onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) { setOpen(false); setQuery(""); } }}
      onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); setOpen(false); setQuery(""); trigger.current?.focus(); } }}>
      <button ref={trigger} type="button" className="goods-trigger" aria-expanded={open} aria-controls={popupId}
        onClick={() => { setOpen(!open); setQuery(""); }}>
        <span>{categories.length ? (en ? `${categories.length} categories selected` : `Đã chọn ${categories.length} loại hàng`) : (en ? "Choose goods categories" : "Chọn loại hàng muốn gửi")}</span>
        <ChevronDown size={18} aria-hidden="true" /></button>
      {open && (
        <div
          ref={dropdown}
          id={popupId}
          data-placement={placement.direction}
          className={`goods-dropdown goods-dropdown-${placement.direction}`}
          data-lenis-prevent
        >
          <label className="goods-search"><Search size={18} aria-hidden="true" /><span className="sr-only">{en ? "Search goods categories" : "Tìm loại hàng"}</span>
            <input autoFocus type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={en ? "Search goods…" : "Tìm loại hàng…"} /></label>
          <fieldset
            aria-describedby={`${popupId}-help ${popupId}-validation`}
            className="goods-options"
            style={{ maxHeight: `${placement.maxListHeight}px` }}
          >
            <legend className="sr-only">{en ? "Goods categories (required)" : "Loại hàng (bắt buộc)"}</legend>
            {visible.map(c => {
              const allowed = storageMode === undefined || isCategoryAllowedForStorage(c, storageMode);
              const selected = categories.includes(c.id);
              const disabled = !allowed && !selected;
              return <label key={c.id} className={[selected ? "is-selected" : "", disabled ? "opacity-55 cursor-not-allowed" : ""].filter(Boolean).join(" ")}>
                <input type="checkbox" name="goodsCategory" value={c.id} checked={selected} disabled={disabled} onChange={() => toggle(c.id)} />
                <span>{c[en ? "en" : "vi"]}</span>
                {!allowed && <small className="ml-auto text-[11px] font-semibold text-sky-700 dark:text-sky-300">{en ? "Frozen unit only" : "Chỉ kho đông lạnh"}</small>}
              </label>;
            })}
            {!visible.length && <p role="status">{en ? "No matching category." : "Không tìm thấy loại hàng."}</p>}
          </fieldset>
          <button type="button" className="goods-done" onClick={() => { setOpen(false); setQuery(""); trigger.current?.focus(); }}>{en ? "Done" : "Xong"}</button>
        </div>
      )}
    </div>
    {categories.length > 0 && <div className="goods-tags goods-selected">{categories.map(id => {
      const item = GOODS_CATEGORIES.find(c => c.id === id);
      const name = item ? item[en ? "en" : "vi"] : id;
      return <span key={id}>{name}<button type="button" onClick={() => toggle(id)} aria-label={`${en ? "Remove" : "Bỏ chọn"} ${name}`}><X size={13} aria-hidden="true" /></button></span>;
    })}</div>}
    {categories.includes("other") && <label className="goods-other">{en ? "Describe other goods *" : "Mô tả hàng khác *"}
      <textarea required aria-invalid={!!error} aria-describedby={`${popupId}-validation`} maxLength={1000} rows={4} value={description} onChange={e => onChange({ goodsDescription: e.target.value })} placeholder={en ? "List the specific items you will store (no weapons, drugs, explosives or illegal items)..." : "Liệt kê chi tiết các món đồ bạn muốn gửi (không bao gồm vũ khí, ma túy, chất cháy nổ hoặc hàng cấm)..."} />
      <small>{description.length}/1000</small></label>}
    <p id={`${popupId}-validation`} aria-live="polite" className={error ? "quote-error" : "goods-prohibited-notice"}>
      {error || (en
        ? "Prohibited items notice: Do NOT store narcotics/drugs, firearms/weapons, explosives, flammable or toxic chemicals, contraband, or any illegal goods."
        : "Lưu ý hàng cấm: Tuyệt đối KHÔNG gửi ma túy, súng/vũ khí, chất cháy nổ, hóa chất độc hại, hàng lậu hoặc bất kỳ mặt hàng bất hợp pháp nào.")}
    </p>
  </section>;
}
