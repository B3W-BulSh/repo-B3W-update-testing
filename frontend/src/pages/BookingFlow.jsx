import BookingGoods from "../components/BookingGoods";
import { getGoodsError } from "../domain/usecases/bookingGoods";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import Header from "../components/Header";
import Footer from "../components/Footer";
import { useAuth } from "../hooks/useAuth";
import catalogApi from "../services/api/catalogApi";
import reservationApi from "../services/api/reservationApi";
import paymentApi from "../services/api/paymentApi";
import BUSINESS_CONFIG from "../config/businessConfig";
import { CUSTOMER_ROLES, hasAnyRole } from "../constants/roles";
import { SIZE_GROUPS, TYPE_INFO, money, num, typeDims, typeLabel, useStorageCatalog } from "../data/storageCatalog";
import AuthModal from "../components/auth/AuthModal";
import { useLanguage } from "../context/LanguageContext";

// "Đặt kho ngay": 1 facility & unit type → 2 dates & live quote → 3 sign in, confirm, pay.
// Payment itself happens on the existing /checkout page (VietQR). Sign-in is only asked at step 3;
// the selection lives in the URL and in sessionStorage so it survives the trip to /login.

const DRAFT_KEY = "gobox:booking-draft";
const TERMS = [1, 3, 6, 12];
const focusRing = "focus-visible:outline-none focus-visible:shadow-[0_0_0_0.2rem_rgba(122,134,154,0.5)]";
const card = "rounded-[6px] border border-ds-hairline bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900";
const primaryBtn = `inline-flex h-[52px] w-full items-center justify-center gap-2 rounded-[6px] bg-ds-primary px-6 text-[16px] font-medium text-white transition hover:bg-ds-primary-hover active:bg-ds-primary-active disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`;

const toISO = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const viDate = (iso) => (iso ? iso.split("-").reverse().join("/") : "—");

function Stepper({ step }) {
  const items = ["Cơ sở & loại kho", "Thời gian & báo giá", "Đăng nhập & thanh toán"];
  return (
    <ol aria-label="Các bước đặt kho" className="flex flex-wrap gap-2.5 text-[14px]">
      {items.map((label, i) => {
        const n = i + 1, done = n < step, current = n === step;
        return (
          <li key={label} aria-current={current ? "step" : undefined}
            className={`flex items-center gap-2 rounded-[6px] px-3.5 py-2 ${current ? "bg-ds-primary font-semibold" : "border border-white/35"}`}>
            <span className={`flex h-[22px] w-[22px] items-center justify-center rounded-full text-[12px] font-bold ${current ? "bg-white text-ds-primary" : done ? "bg-[#85B8FF] text-ds-navy" : "border border-white/60"}`}>
              {done ? "✓" : n}
            </span>
            {label}
          </li>
        );
      })}
    </ol>
  );
}

function Choice({ selected, disabled, onClick, children }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-pressed={selected}
      className={`block w-full rounded-[6px] p-4 text-left transition ${focusRing} ${selected
        ? "border-2 border-ds-primary bg-[#F5F9FF] dark:bg-[#1C2B41]"
        : "border border-ds-line bg-white hover:-translate-y-[3px] hover:border-ds-primary dark:border-zinc-700 dark:bg-zinc-900"} ${disabled ? "cursor-not-allowed opacity-50 hover:translate-y-0 hover:border-ds-line" : ""}`}>
      {children}
    </button>
  );
}

function Row({ label, value, strong }) {
  return (
    <div className="flex justify-between gap-4 text-[14px]">
      <dt className="text-ds-muted dark:text-zinc-400">{label}</dt>
      <dd className={`m-0 text-right ${strong ? "font-semibold" : ""}`}>{value}</dd>
    </div>
  );
}

export default function BookingFlow() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const { loading, error, facilities, types, offers, retry } = useStorageCatalog();


  const step = Math.min(3, Math.max(1, Number(params.get("step")) || 1));
  const facilityId = Number(params.get("facilityId")) || null;
  const unitTypeId = Number(params.get("unitTypeId")) || null;
  const todayISO = toISO(new Date());
  const start = params.get("start") && params.get("start") >= todayISO ? params.get("start") : todayISO;
  const months = TERMS.includes(Number(params.get("months"))) ? Number(params.get("months")) : 1;
  const promo = params.get("promo") || "";

  const patch = (changes, push = false) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([k, v]) => (v == null || v === "" ? next.delete(k) : next.set(k, String(v))));
    setParams(next, { replace: !push });
    try { sessionStorage.setItem(DRAFT_KEY, next.toString()); } catch { /* ignore */ }
  };
  const goStep = (n) => { patch({ step: n }, true); window.scrollTo({ top: 0 }); };

  const facility = facilities.find((f) => f.id === facilityId) || null;
  const offer = offers.find((o) => o.facility.id === facilityId && o.type.id === unitTypeId) || null;
  const facilityOffers = useMemo(() => offers.filter((o) => o.facility.id === facilityId), [offers, facilityId]);

  // No selection in the URL (e.g. back from /login without the query): restore the saved draft;
  // with no draft either, default to the first facility once data arrives.
  useEffect(() => {
    if (facilityId) return;
    let draft = null;
    try { draft = sessionStorage.getItem(DRAFT_KEY); } catch { /* storage unavailable */ }
    if (draft && new URLSearchParams(draft).get("facilityId")) { setParams(new URLSearchParams(draft), { replace: true }); return; }
    if (!loading && facilities[0]) patch({ facilityId: facilities[0].id });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, facilityId, facilities]);

  // Live quote from the API (steps 2–3).
  const [quote, setQuote] = useState(null);
  const [quoteState, setQuoteState] = useState({ loading: false, error: "" });
  const [promoInput, setPromoInput] = useState(promo);
  useEffect(() => {
    if (!offer || step < 2) return undefined;
    let active = true;
    setQuoteState({ loading: true, error: "" });
    catalogApi.getPricingQuote({ facilityId: offer.facility.id, unitTypeId: offer.type.id, startDate: start, durationMonths: months, promotionCode: promo || undefined })
      .then((q) => { if (active) { setQuote(q); setQuoteState({ loading: false, error: "" }); } })
      .catch((err) => { if (active) { setQuote(null); setQuoteState({ loading: false, error: err?.message || "Không tính được báo giá." }); } });
    return () => { active = false; };
  }, [offer, step, start, months, promo]);

  // Step 3: create the reservation and the checkout, then hand over to /checkout.
  const [goods, setGoods] = useState({ goodsCategories: [], goodsDescription: "" });
  const patchGoods = values => setGoods(old => ({ ...old, ...values }));
  const [agree, setAgree] = useState(false);
  const [submit, setSubmit] = useState({ busy: false, error: "" });
  const isCustomer = user && hasAnyRole(user.roles || [], CUSTOMER_ROLES);
  const pay = async () => {
    if (!offer?.count || getGoodsError(goods.goodsCategories, goods.goodsDescription, "vi", offer?.type?.storageMode ?? null)) return;
    setSubmit({ busy: true, error: "" });
    try {
      const cheapest = [...offer.units].sort((a, b) => (a.customMonthlyRate ?? a.monthlyRate) - (b.customMonthlyRate ?? b.monthlyRate))[0];
      const reservation = await reservationApi.createReservation({
        facilityId: offer.facility.id, unitTypeId: offer.type.id, storageUnitId: cheapest?.id,
        startDate: start, durationMonths: months, promotionCode: promo || undefined, ...goods,
        idempotencyKey: crypto.randomUUID ? crypto.randomUUID() : `rsv-${Date.now()}`,
      });
      const checkout = await paymentApi.createCheckout({ reservationId: reservation.reservationId, paymentMethod: "bank_transfer" });
      try { sessionStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
      navigate("/customer/checkout", { state: { checkout, reservation } });
    } catch (err) {
      setSubmit({ busy: false, error: err?.status === 409
        ? "Ô kho vừa được người khác đặt. Vui lòng chọn lại loại kho hoặc ngày bắt đầu."
        : err?.message || "Đặt kho thất bại. Vui lòng thử lại." });
    }
  };
  const { lang } = useLanguage();
  const [authMode, setAuthMode] = useState(null); // sign-in popup: null | "login" | "register" | "otp"

  const canNext1 = Boolean(offer?.count);
  const canNext2 = canNext1 && quote && !quoteState.loading;

  return (
    <div className="flex min-h-screen flex-col bg-white text-ds-ink dark:bg-zinc-950 dark:text-zinc-100">
      <Header />
      <section className="bg-ds-navy text-white">
        <div className="mx-auto max-w-[1280px] px-6 py-10 lg:py-12">
          {step > 1
            ? <button type="button" onClick={() => goStep(step - 1)} className={`rounded-[4px] text-[14px] text-[#85B8FF] hover:underline ${focusRing}`}>← Quay lại bước {step - 1}</button>
            : <p className="m-0 flex items-center gap-3 text-[12px] font-medium uppercase text-[#85B8FF]"><span className="h-px w-8 bg-[#85B8FF]" aria-hidden="true" />Đặt kho ngay</p>}
          <h1 className="mb-6 mt-4 font-display text-[34px] font-medium leading-[1.12] sm:text-[40px] lg:text-[46px]">
            {step === 1 ? "Chọn cơ sở và loại kho" : step === 2 ? "Chọn thời gian thuê" : "Xác nhận & thanh toán"}
          </h1>
          <Stepper step={step} />
        </div>
      </section>

      <main className="mx-auto flex w-full max-w-[1280px] flex-1 flex-wrap items-start gap-6 px-6 py-7">
        <div className="min-w-0 flex-[999_1_560px] space-y-6">
          {loading && <div className={card} role="status">Đang tải danh sách kho…</div>}
          {error && (
            <div className={card} role="alert">
              <p className="m-0">{error}</p>
              <button type="button" onClick={retry} className={`mt-3 rounded-[6px] border border-ds-primary px-4 py-2 font-semibold text-ds-primary-active ${focusRing}`}>Thử lại</button>
            </div>
          )}

          {!loading && !error && step === 1 && (
            <>
              <section aria-labelledby="b-fac" className={card}>
                <h2 id="b-fac" className="m-0 text-[21px] font-medium">1. Chọn cơ sở GoBox</h2>
                <p className="mb-5 mt-1.5 text-[16px] text-ds-muted dark:text-zinc-400">Số ô trống cập nhật theo thời gian thực.</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {facilities.map((f) => (
                    <Choice key={f.id} selected={f.id === facilityId} onClick={() => patch({ facilityId: f.id, unitTypeId: null })}>
                      <span className="block text-[18px] font-medium">{f.name}</span>
                      <span className="mt-1 block text-[14px] text-ds-muted dark:text-zinc-400">{[f.address, f.city].filter(Boolean).join(", ")}</span>
                      <span className="mt-3 flex flex-wrap gap-2 text-[13px]">
                        <span className="rounded-[4px] bg-ds-primary-soft px-2 py-1 font-semibold text-ds-primary-active dark:bg-[#1C2B41] dark:text-[#85B8FF]">Còn {f.availableUnitCount ?? 0} ô trống</span>
                        {f.minMonthlyRate != null && <span className="rounded-[4px] bg-ds-list px-2 py-1 dark:bg-zinc-800">Từ {money(f.minMonthlyRate)}/tháng</span>}
                        {f.openingTime && <span className="rounded-[4px] bg-ds-list px-2 py-1 dark:bg-zinc-800">{f.openingTime.slice(0, 5)} – {(f.closingTime || "").slice(0, 5)}</span>}
                      </span>
                    </Choice>
                  ))}
                </div>
              </section>

              <section aria-labelledby="b-type" className={card}>
                <h2 id="b-type" className="m-0 text-[21px] font-medium">2. Chọn loại kho</h2>
                <p className="mb-5 mt-1.5 text-[16px] text-ds-muted dark:text-zinc-400">Tại <strong className="text-ds-ink dark:text-zinc-100">{facility?.name || "—"}</strong>. Loại kho hết chỗ được làm mờ.</p>
                {SIZE_GROUPS.map(([group, area]) => {
                  const list = facilityOffers.filter((o) => o.group === group);
                  return list.length ? (
                    <div key={group} className="mb-4 last:mb-0">
                      <h3 className="mb-2 mt-0 text-[13px] font-semibold uppercase text-ds-muted dark:text-zinc-400">{area}</h3>
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {list.map((o) => (
                          <Choice key={o.key} selected={o.type.id === unitTypeId && o.count > 0} disabled={!o.count} onClick={() => patch({ unitTypeId: o.type.id })}>
                            <span className="block text-[18px] font-medium">{TYPE_INFO[o.type.code]?.vi || o.type.name}</span>
                            <span className="mt-0.5 block text-[13px] text-ds-muted dark:text-zinc-400">{typeDims(o.type)}</span>
                            <span className="mt-2 block text-[13px] leading-snug">{TYPE_INFO[o.type.code]?.fits || o.type.description}</span>
                            <span className={`mt-2.5 block text-[12px] font-semibold ${o.count ? "text-ds-primary-active dark:text-[#85B8FF]" : "text-[#626F86]"}`}>
                              {o.count ? `Còn ${o.count} ô · từ ${money(o.fromRate)}` : "Hết chỗ tại cơ sở này"}
                            </span>
                          </Choice>
                        ))}
                      </div>
                    </div>
                  ) : null;
                })}
              </section>
            </>
          )}

          {!loading && !error && step === 2 && (
            <>
              <section aria-labelledby="b-date" className={card}>
                <h2 id="b-date" className="m-0 text-[21px] font-medium">3. Ngày bắt đầu thuê</h2>
                <p className="mb-5 mt-1.5 text-[16px] text-ds-muted dark:text-zinc-400">Bạn đến cơ sở nhận kho từ ngày này{facility?.openingTime ? `, trong giờ ${facility.openingTime.slice(0, 5)} – ${(facility.closingTime || "").slice(0, 5)}` : ""}.</p>
                <label className="block max-w-[280px] text-[14px] font-semibold">Ngày bắt đầu
                  <input type="date" min={todayISO} value={start} onChange={(e) => e.target.value >= todayISO && patch({ start: e.target.value })}
                    className="mt-1.5 block h-[52px] w-full rounded-[6px] border border-ds-line bg-white px-4 text-[16px] font-normal outline-none focus:border-transparent focus:shadow-[inset_0_0_0_2px_#388BFF] dark:border-zinc-700 dark:bg-zinc-900" />
                </label>
              </section>
              <section aria-labelledby="b-term" className={card}>
                <h2 id="b-term" className="m-0 text-[21px] font-medium">4. Thời hạn thuê</h2>
                <p className="mb-5 mt-1.5 text-[16px] text-ds-muted dark:text-zinc-400">Có thể gia hạn trong tài khoản trước khi hết hạn.</p>
                <div className="flex flex-wrap gap-2.5" role="group" aria-label="Thời hạn thuê">
                  {TERMS.map((m) => (
                    <button key={m} type="button" aria-pressed={m === months} onClick={() => patch({ months: m })}
                      className={`h-[52px] rounded-[6px] px-6 text-[16px] transition ${focusRing} ${m === months ? "border-2 border-ds-primary bg-ds-primary-soft font-bold text-ds-primary-active dark:bg-[#1C2B41] dark:text-[#85B8FF]" : "border border-ds-line hover:border-ds-primary dark:border-zinc-700"}`}>
                      {m} tháng
                    </button>
                  ))}
                </div>
                <form className="mt-5 flex max-w-[420px] gap-2" onSubmit={(e) => { e.preventDefault(); patch({ promo: promoInput.trim() }); }}>
                  <label htmlFor="b-promo" className="sr-only">Mã khuyến mãi</label>
                  <input id="b-promo" value={promoInput} onChange={(e) => setPromoInput(e.target.value)} placeholder="Mã khuyến mãi (nếu có)"
                    className="h-[52px] min-w-0 flex-1 rounded-[6px] border border-ds-line bg-white px-4 text-[16px] outline-none focus:border-transparent focus:shadow-[inset_0_0_0_2px_#388BFF] dark:border-zinc-700 dark:bg-zinc-900" />
                  <button type="submit" className={`h-[52px] rounded-[6px] border border-ds-primary px-6 text-[16px] font-medium text-ds-primary-active dark:text-[#85B8FF] ${focusRing}`}>Áp dụng</button>
                </form>
              </section>
            </>
          )}

          {!loading && !error && step === 3 && (
            !user ? (
              <section aria-labelledby="b-login" className={`${card} max-w-[560px]`}>
                <h2 id="b-login" className="m-0 text-[21px] font-medium">Đăng nhập để giữ chỗ</h2>
                <p className="mb-5 mt-1.5 text-[16px] text-ds-muted dark:text-zinc-400">Lựa chọn của bạn được giữ nguyên. Sau khi đăng nhập, bạn quay lại đúng bước này.</p>
                <div className="flex flex-wrap gap-3">
                  <button type="button" onClick={() => setAuthMode("login")} className={`inline-flex h-[52px] flex-1 items-center justify-center rounded-[6px] bg-ds-primary px-6 text-[16px] font-medium text-white hover:bg-ds-primary-hover ${focusRing}`}>Đăng nhập</button>
                  <button type="button" onClick={() => setAuthMode("register")} className={`inline-flex h-[52px] flex-1 items-center justify-center rounded-[6px] border border-ds-primary px-6 text-[16px] font-medium text-ds-primary-active hover:bg-ds-primary-soft dark:text-[#85B8FF] ${focusRing}`}>Đăng ký tài khoản</button>
                </div>
                <p className="mb-0 mt-4 text-[13px] text-ds-muted dark:text-zinc-400">Đăng ký cần email (nhận mã OTP), số điện thoại và số CCCD.</p>
              </section>
            ) : !isCustomer ? (
              <section className={card} role="alert">
                <h2 className="m-0 text-[21px] font-medium">Tài khoản này không đặt kho được</h2>
                <p className="mb-0 mt-2 text-[15px] text-ds-muted dark:text-zinc-400">Bạn đang đăng nhập bằng tài khoản nội bộ ({user.email}). Hãy dùng tài khoản khách hàng để đặt kho.</p>
              </section>
            ) : (
              <section aria-labelledby="b-confirm" className={card}>
                <h2 id="b-confirm" className="m-0 text-[21px] font-medium">Kiểm tra lại đơn đặt kho</h2>
                <p className="mb-5 mt-1.5 text-[16px] text-ds-muted dark:text-zinc-400">Đặt kho với tài khoản <strong className="text-ds-ink dark:text-zinc-100">{user.fullName || user.email}</strong>.</p>
                <ul className="m-0 space-y-2 pl-5 text-[15px] leading-relaxed">
                  <li>Đơn chưa thanh toán được giữ chỗ trong {BUSINESS_CONFIG.RESERVATION.HOLD_TIMEOUT_MINUTES} phút, quá thời gian sẽ tự hủy.</li>
                  <li>Thanh toán bằng chuyển khoản VietQR ở bước tiếp theo; hệ thống tự xác nhận khi nhận được tiền.</li>
                  <li>Khi nhận kho, mang theo email xác nhận đặt kho và CCCD; nhân viên kiểm tra CCCD rồi bàn giao ô kho.</li>
                </ul>
                <BookingGoods categories={goods.goodsCategories} description={goods.goodsDescription} storageMode={offer?.type?.storageMode ?? null} onChange={patchGoods} />
                <label className="mt-5 flex cursor-pointer items-start gap-2.5 text-[15px]">
                  <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-1 h-4 w-4 accent-ds-primary" />
                  Tôi đồng ý với Điều khoản dịch vụ và quy định ra vào kho bằng mã PIN của GoBox.
                </label>
                {submit.error && <p role="alert" className="mb-0 mt-4 rounded-[6px] border-l-4 border-[#E34935] bg-ds-sunken px-3 py-2 text-[14px] text-[#AE2E24] dark:bg-zinc-800 dark:text-[#FD9891]">{submit.error}</p>}
                <div className="mt-5 max-w-[360px]">
                  <button type="button" onClick={pay} disabled={!agree || !canNext2 || submit.busy || !!getGoodsError(goods.goodsCategories, goods.goodsDescription, "vi", offer?.type?.storageMode ?? null)} className={primaryBtn}>
                    {submit.busy && <span className="material-symbols-outlined animate-spin text-[18px]" aria-hidden="true">progress_activity</span>}
                    Giữ chỗ & thanh toán
                  </button>
                </div>
              </section>
            )
          )}
        </div>

        <aside aria-label="Đơn của bạn" className={`${card} flex-[1_1_320px] shadow-[0_8px_16px_rgba(9,30,66,0.08)] lg:sticky lg:top-24`}>
          <h2 className="m-0 mb-4 text-[21px] font-medium">{step === 1 ? "Đơn của bạn" : "Báo giá"}</h2>
          <dl className="m-0 space-y-2.5">
            <Row label="Cơ sở" value={facility?.name || "—"} strong />
            <Row label="Loại kho" value={offer ? typeLabel(offer.type) : "Chưa chọn"} strong />
            {step === 1 && <Row label="Giá thuê" value={offer?.fromRate ? `từ ${money(offer.fromRate)}/tháng` : "—"} />}
            {step >= 2 && <>
              <Row label="Ngày bắt đầu" value={viDate(start)} strong />
              <Row label="Thời hạn" value={`${months} tháng`} strong />
            </>}
          </dl>
          {step >= 2 && (
            <>
              <div className="my-4 h-px bg-ds-hairline dark:bg-zinc-700" />
              {quoteState.loading && <p className="m-0 text-[14px] text-ds-muted" role="status">Đang tính giá…</p>}
              {quoteState.error && <p className="m-0 text-[14px] text-[#AE2E24] dark:text-[#FD9891]" role="alert">{quoteState.error}</p>}
              {quote && !quoteState.loading && (
                <dl className="m-0 space-y-2.5">
                  <Row label="Giá thuê" value={`${money(quote.baseMonthlyRate)}/tháng`} />
                  <Row label={`Tiền thuê (${quote.durationMonths} tháng)`} value={money(quote.rentSubtotal)} />
                  {quote.termDiscountAmount > 0 && <Row label="Ưu đãi kỳ thuê" value={`− ${money(quote.termDiscountAmount)}`} />}
                  {quote.discountAmount > 0 && <Row label={`Giảm giá${quote.appliedPromotionCode ? ` (${quote.appliedPromotionCode})` : ""}`} value={`− ${money(quote.discountAmount)}`} />}
                  {quote.bookingFee > 0 && <Row label="Phí đặt chỗ" value={money(quote.bookingFee)} />}
                  <Row label="Tiền cọc (hoàn khi trả kho)" value={money(quote.depositAmount)} />
                  {quote.totalTaxAmount > 0 && <Row label={`VAT ${num(quote.vatRatePercent)}%`} value={money(quote.totalTaxAmount)} />}
                  <div className="my-3 h-px bg-ds-hairline dark:bg-zinc-700" />
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="font-semibold">Thanh toán lần đầu</dt>
                    <dd className="m-0 font-display text-[24px] font-bold text-ds-primary-active dark:text-[#85B8FF]">{money(quote.firstPaymentAmount)}</dd>
                  </div>
                  <Row label="Tổng giá trị hợp đồng" value={money(quote.totalContractAmount)} />
                </dl>
              )}
            </>
          )}
          {step === 1 && (
            <p className="mb-0 mt-4 text-[13px] leading-relaxed text-ds-muted dark:text-zinc-400">Bạn chưa cần đăng nhập. GoBox chỉ hỏi tài khoản ở bước thanh toán và giữ nguyên lựa chọn của bạn.</p>
          )}
          {step < 3 && (
            <div className="mt-5">
              <button type="button" disabled={step === 1 ? !canNext1 : !canNext2} onClick={() => goStep(step + 1)} className={primaryBtn}>
                {step === 1 ? "Tiếp tục →" : "Giữ chỗ & thanh toán →"}
              </button>
              {step === 1 && <Link to="/customer/booking" className={`mt-4 block rounded-[4px] text-center text-[16px] font-medium text-ds-primary-active hover:underline dark:text-[#85B8FF] ${focusRing}`}>Chọn kho để thuê</Link>}
            </div>
          )}
        </aside>
      </main>
      <Footer expanded />
      {authMode && <AuthModal mode={authMode} onModeChange={setAuthMode} onClose={() => setAuthMode(null)} lang={lang} />}
    </div>
  );
}
