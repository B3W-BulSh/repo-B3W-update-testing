import { useCustomerText } from "../hooks/useCustomerText";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import Header from "../components/Header";
import Footer from "../components/Footer";
import { useAuth } from "../hooks/useAuth";
import { CUSTOMER_ROLES, hasAnyRole } from "../constants/roles";
import { appUrl, portals, crossOriginUrl } from "../config/portals";
import { buildBookingSelectionPath } from "../domain/usecases/pricingBookingFlow";
import { TYPE_INFO, num, useStorageCatalog } from "../data/storageCatalog";
import { UnitTypeVisual } from "./StorageCatalog";
import { useStorageNames } from "../hooks/useStorageNames";

// tx("Xem kho") detail: one unit type, its dimensions, where it is free and a booking box that
// starts at service selection, carrying the chosen facility, type and term.

const focusRing = "focus-visible:outline-none focus-visible:shadow-[0_0_0_0.2rem_rgba(122,134,154,0.5)]";
const card = "rounded-[6px] border border-ds-hairline bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900";
const TERMS = [1, 3, 6, 12];

export default function StorageTypeDetail() {
  const names = useStorageNames();
  const { tx, lang, money: localizedMoney } = useCustomerText();
  const { user } = useAuth();
  const { unitTypeId } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { loading, error, types, offers, retry } = useStorageCatalog();
  const type = types.find((t) => String(t.id) === String(unitTypeId));
  const typeOffers = useMemo(() => offers.filter((o) => String(o.type.id) === String(unitTypeId)), [offers, unitTypeId]);
  const [facId, setFacId] = useState(Number(params.get("facilityId")) || null);
  const [months, setMonths] = useState(3);

  useEffect(() => {
    if (!typeOffers.length) return;
    if (!typeOffers.some((o) => o.facility.id === facId && o.count > 0)) {
      const firstFree = typeOffers.find((o) => o.count > 0) || typeOffers[0];
      setFacId(firstFree.facility.id);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typeOffers]);

  const offer = typeOffers.find((o) => o.facility.id === facId);
  const info = TYPE_INFO[type?.code];
  const title = type ? `${tx(info?.vi || type.name)} · ${num(type.areaM2)} m²` : tx("Chi tiết kho");

  useEffect(() => {
    document.title = `${title} · GoBox`;
    return () => { document.title = "GoBox - Self Storage"; };
  }, [title]);

  return (
    <div className="flex min-h-screen flex-col bg-white text-ds-ink dark:bg-zinc-950 dark:text-zinc-100">
      <Header />
      <main className="mx-auto w-full max-w-[1280px] flex-1 px-6 pb-16 pt-8">
        <nav aria-label={tx("Đường dẫn")} className="mb-5 text-[15px] text-ds-muted dark:text-zinc-400">
          <Link to="/storage" className={`rounded-[4px] text-ds-primary-active hover:underline dark:text-[#85B8FF] ${focusRing}`}>{tx("Xem kho")}</Link> › <span className="font-semibold text-ds-ink dark:text-zinc-100">{title}</span>
        </nav>

        {loading && <p role="status">{tx("Đang tải…")}</p>}
        {error && <div className={card} role="alert">{tx(error)} <button type="button" onClick={retry} className="ml-2 font-semibold underline">{tx("Thử lại")}</button></div>}
        {!loading && !error && !type && (
          <div className={card}>{tx("Không tìm thấy loại kho này.")} <Link to="/storage" className="font-semibold text-ds-primary-active underline">{tx("Xem tất cả kho")}</Link></div>
        )}

        {!loading && !error && type && (
          <div className="flex flex-wrap items-start gap-6">
            <div className="min-w-0 flex-[999_1_560px] space-y-5">
              <section className={card}>
                <div className="flex flex-wrap items-center gap-6">
                  <UnitTypeVisual area={type.areaM2} className="h-[240px] min-w-[240px] flex-1" />
                  <div className="min-w-[260px] flex-1">
                    <p className="m-0 text-[12px] font-medium uppercase text-ds-primary-active dark:text-[#85B8FF]">{type.climateControlled ? tx("Kho kiểm soát nhiệt độ") : tx("Kho tiêu chuẩn")}</p>
                    <h1 className="mb-3 mt-2 font-display text-[34px] font-medium leading-[1.12] lg:text-[40px]">{title}</h1>
                    <p className="mb-5 mt-0 text-[18px] leading-[1.6] text-[#44546F] dark:text-zinc-300">{tx(info?.fits || type.description)}{tx(". Ra vào bằng mã PIN cá nhân.")}</p>
                    <dl className="m-0 grid grid-cols-3 gap-2.5">
                      {[[tx("Dài × Rộng"), `${num(type.lengthM)} × ${num(type.widthM)} m`], [tx("Chiều cao"), `${num(type.heightM)} m`], [tx("Thể tích"), `${num(type.volumeM3)} m³`]].map(([k, v]) => (
                        <div key={k} className="rounded-[6px] bg-ds-sunken p-2.5 dark:bg-zinc-800">
                          <dt className="text-[12px] text-ds-muted dark:text-zinc-400">{k}</dt>
                          <dd className="m-0 mt-0.5 font-bold">{v}</dd>
                        </div>
                      ))}
                    </dl>
                    {type.maxWeightKg > 0 && <p className="mb-0 mt-3 text-[13px] text-ds-muted dark:text-zinc-400">{tx("Tải trọng tối đa:")} {num(type.maxWeightKg)} kg</p>}
                  </div>
                </div>
              </section>

              <section aria-labelledby="d-where" className={card}>
                <h2 id="d-where" className="m-0 mb-4 text-[21px] font-medium">{tx("Còn trống ở đâu?")}</h2>
                <ul className="m-0 list-none space-y-2.5 p-0">
                  {typeOffers.map((o) => (
                    <li key={o.key} className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-ds-hairline px-4 py-3 dark:border-zinc-800">
                      <span>
                        <span className="block font-semibold">{names.facility(o.facility.name)}</span>
                        <span className="text-[13px] text-ds-muted dark:text-zinc-400">{names.address(o.facility.address, o.facility.city)}{o.facility.openingTime ? ` · ${o.facility.openingTime.slice(0, 5)} – ${(o.facility.closingTime || "").slice(0, 5)}` : ""}</span>
                      </span>
                      <span className={`text-[14px] font-semibold ${o.count ? "text-ds-primary-active dark:text-[#85B8FF]" : "text-[#626F86]"}`}>
                        {o.count ? (lang === "en" ? `${o.count} available · from ${localizedMoney(o.fromRate)}/month` : `Còn ${o.count} ô · từ ${localizedMoney(o.fromRate)}/tháng`) : tx("Hết chỗ")}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            </div>

            <aside aria-label={tx("Đặt kho này")} className={`${card} flex-[1_1_320px] shadow-[0_8px_16px_rgba(9,30,66,0.08)] lg:sticky lg:top-24`}>
              <h2 className="m-0 mb-4 text-[21px] font-medium">{tx("Chọn cơ sở")}</h2>
              <div className="space-y-2.5">
                {typeOffers.map((o) => (
                  <button key={o.key} type="button" disabled={!o.count} aria-pressed={o.facility.id === facId} onClick={() => setFacId(o.facility.id)}
                    className={`block w-full rounded-[6px] px-3.5 py-3 text-left ${focusRing} ${o.facility.id === facId ? "border-2 border-ds-primary bg-ds-primary-soft dark:bg-[#1C2B41]" : "border border-ds-line dark:border-zinc-700"} ${o.count ? "" : "cursor-not-allowed opacity-50"}`}>
                    <span className="block font-semibold">{names.facility(o.facility.name)}</span>
                    <span className="mt-1 flex justify-between text-[13px]">
                      <span className="font-semibold text-ds-primary-active dark:text-[#85B8FF]">{o.count ? (lang === "en" ? `${o.count} available` : `Còn ${o.count} ô`) : tx("Hết chỗ")}</span>
                      <span>{o.fromRate ? `${localizedMoney(o.fromRate)}${tx("/tháng")}` : ""}</span>
                    </span>
                  </button>
                ))}
              </div>
              <h2 className="mb-3 mt-6 text-[21px] font-medium">{tx("Thời hạn")}</h2>
              <div className="flex flex-wrap gap-2" role="group" aria-label={tx("Thời hạn thuê")}>
                {TERMS.map((m) => (
                  <button key={m} type="button" aria-pressed={m === months} onClick={() => setMonths(m)}
                    className={`h-10 rounded-[6px] px-3.5 text-[14px] ${focusRing} ${m === months ? "border border-ds-primary bg-ds-primary-soft font-bold text-ds-primary-active dark:bg-[#1C2B41] dark:text-[#85B8FF]" : "border border-ds-line dark:border-zinc-700"}`}>
                    {m} {tx("tháng")}
                  </button>
                ))}
              </div>
              <div className="my-4 h-px bg-ds-hairline dark:bg-zinc-700" />
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-semibold">{tx("Tiền thuê tạm tính")}</span>
                <span className="font-display text-[22px] font-bold text-ds-primary-active dark:text-[#85B8FF]">{offer?.fromRate ? localizedMoney(offer.fromRate * months) : "—"}</span>
              </div>
              <p className="mb-4 mt-1.5 text-[12px] text-ds-muted dark:text-zinc-400">{tx("Chưa gồm tiền cọc và phí đặt chỗ — báo giá đầy đủ ở bước tiếp theo.")}</p>
              <button type="button" disabled={!offer?.count}
                onClick={() => {
                  const target = buildBookingSelectionPath({ facilityId: offer.facility.id, unitTypeId: type.id, durationMonths: months });
                  if (!target) return;
                  if (user && hasAnyRole(user.roles || [], CUSTOMER_ROLES)) {
                    navigate(target);
                  } else if (!user) {
                    if (window.location.origin === portals.app) {
                      navigate(target);
                    } else {
                      window.location.assign(crossOriginUrl(appUrl(target)));
                    }
                  }
                }}
                className={`flex h-[52px] w-full items-center justify-center rounded-[6px] bg-ds-primary px-6 text-[16px] font-medium text-white hover:bg-ds-primary-hover disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`}>
                {tx("Đặt kho này →")}
              </button>
              <p className="mb-0 mt-2.5 text-center text-[12px] text-ds-muted dark:text-zinc-400">{lang === "en" ? "Continue to Booking details with your selected unit." : "Chuyển thẳng tới Thông tin đặt kho với lựa chọn này."}</p>
            </aside>
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
}
