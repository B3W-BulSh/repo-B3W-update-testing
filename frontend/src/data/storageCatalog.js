import { useEffect, useMemo, useRef, useState } from "react";
import catalogApi from "../services/api/catalogApi";
import { isValidIsoDateString, parseDurationMonths } from "../domain/usecases/pricingBookingFlow";

// Shared data for the unified Pricing page and the Booking flow:
// facilities, unit types and backend availability, grouped as offers (facility x unit type).

// Vietnamese and English labels and usage hints per unit-type code. English names follow
// self-storage wording: a rented space is a "Unit", sub-zero storage is a "Freezer" unit.
export const TYPE_INFO = {
  "STD-S": { vi: "Kho thường Nhỏ", shortVi: "Kho Nhỏ", en: "Compact Standard Unit", shortEn: "Compact Standard Unit", group: "S", fits: "Thùng đồ cá nhân, tài liệu và nội thất nhỏ" },
  "STD-M": { vi: "Kho thường Vừa", shortVi: "Kho Vừa", en: "Medium Standard Unit", shortEn: "Medium Standard Unit", group: "M", fits: "Đồ gia đình, thiết bị và hàng kinh doanh" },
  "STD-L": { vi: "Kho thường Lớn", shortVi: "Kho Lớn", en: "Large Standard Unit", shortEn: "Large Standard Unit", group: "L", fits: "Lô hàng thương mại và hàng xếp pallet" },
  "FRZ-S": { vi: "Kho đông lạnh Nhỏ", shortVi: "Kho đông lạnh Nhỏ", en: "Compact Freezer Unit", shortEn: "Compact Freezer Unit", group: "S", fits: "Hàng cần bảo quản đông lạnh" },
  "FRZ-M": { vi: "Kho đông lạnh Vừa", shortVi: "Kho đông lạnh Vừa", en: "Medium Freezer Unit", shortEn: "Medium Freezer Unit", group: "M", fits: "Lô hàng cần bảo quản đông lạnh" },
  "FRZ-L": { vi: "Kho đông lạnh Lớn", shortVi: "Kho đông lạnh Lớn", en: "Large Freezer Unit", shortEn: "Large Freezer Unit", group: "L", fits: "Lô hàng đông lạnh lớn; cần xác nhận tải trọng" },
  "MINI-DRY": { vi: "Tủ khô mini", shortVi: "Tủ mini", en: "Mini Dry Locker", shortEn: "Mini Dry Locker", group: "MINI", fits: "Vali, hồ sơ, đồ theo mùa" },
  "S-DRY": { vi: "Kho khô S", shortVi: "Kho S", en: "Compact Dry Unit", shortEn: "Compact Dry Unit", group: "S", fits: "Đồ một phòng ngủ nhỏ, xe máy, thùng đồ" },
  "S-SEAFOOD": { vi: "Kho lạnh S", shortVi: "Kho lạnh S", en: "Compact Chilled Unit", shortEn: "Compact Chilled Unit", group: "S", fits: "Hàng thủy hải sản, thực phẩm cần giữ lạnh" },
  "M-DRY": { vi: "Kho khô M", shortVi: "Kho M", en: "Medium Dry Unit", shortEn: "Medium Dry Unit", group: "M", fits: "Đồ căn hộ 1–2 phòng ngủ, hàng khô" },
  "M-WARM": { vi: "Kho ấm M", shortVi: "Kho ấm M", en: "Medium Heated Unit", shortEn: "Medium Heated Unit", group: "M", fits: "Đồ gỗ, nhạc cụ, đồ cần tránh ẩm lạnh" },
  "M-SEAFOOD": { vi: "Kho đông lạnh M", shortVi: "Kho đông lạnh M", en: "Medium Freezer Unit", shortEn: "Medium Freezer Unit", group: "M", fits: "Hải sản, thực phẩm đông lạnh" },
  "L-WARM": { vi: "Kho ấm L", shortVi: "Kho ấm L", en: "Large Heated Unit", shortEn: "Large Heated Unit", group: "L", fits: "Đồ cả căn hộ, hàng kinh doanh" },
  "XL-CLIMATE": { vi: "Kho điều hòa XL", shortVi: "Kho XL", en: "XL Climate-Controlled Unit", shortEn: "XL Climate-Controlled Unit", group: "XL", fits: "Kho doanh nghiệp, hàng cần ổn định nhiệt độ" },
};

export const SIZE_GROUPS = [["S", "Nhỏ · 4 m²"], ["M", "Vừa · 20 m²"], ["L", "Lớn · 120 m²"]];
export function isFrozen(t) { return t?.storageMode === "frozen" || t?.code?.startsWith("FRZ-"); }
export const hasAirCon = isFrozen; // Compatibility export for older callers; new UI uses preservation mode.

export const money = (v) => (v == null ? "—" : `${new Intl.NumberFormat("vi-VN").format(Math.round(v))} đ`);
export const num = (v) => new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(v);

export function typeLabel(t) {
  const info = TYPE_INFO[t?.code];
  return info ? `${info.vi} · ${num(t.areaM2)} m²` : t?.name || "Kho";
}

export function typeDims(t) {
  return t ? `${num(t.lengthM)} × ${num(t.widthM)} × ${num(t.heightM)} m` : "";
}

export function useStorageCatalog({ facilityId = "all", startDate = "", durationMonths = "" } = {}) {
  const [base, setBase] = useState({ loading: true, error: "", facilities: [], types: [], detailsByFacility: {} });
  const [avail, setAvail] = useState({ initialized: false, loading: true, error: "", unitsByFacility: {} });
  const [reload, setReload] = useState(0);
  const [availReload, setAvailReload] = useState(0);
  const baseSeqRef = useRef(0);
  const availSeqRef = useRef(0);

  const normalizedStart = isValidIsoDateString(startDate) ? startDate.trim() : "";
  const normalizedMonths = parseDurationMonths(durationMonths);
  const normalizedFacility = facilityId && facilityId !== "all" ? String(facilityId) : "all";

  useEffect(() => {
    const seq = ++baseSeqRef.current;
    let active = true;
    setBase((s) => ({ ...s, loading: true, error: "" }));
    (async () => {
      try {
        const [facilities, types] = await Promise.all([catalogApi.getFacilities(), catalogApi.getUnitTypes()]);
        const details = await Promise.all(facilities.map((f) => catalogApi.getFacilityDetail(f.id)));
        const detailsByFacility = Object.fromEntries(facilities.map((f, i) => [f.id, details[i]]));
        if (active && seq === baseSeqRef.current) {
          setBase({ loading: false, error: "", facilities, types, detailsByFacility });
        }
      } catch (err) {
        if (active && seq === baseSeqRef.current) {
          setBase((s) => ({ ...s, loading: false, error: err?.message || "Không tải được danh sách kho." }));
        }
      }
    })();
    return () => { active = false; };
  }, [reload]);

  useEffect(() => {
    if (base.loading) return undefined;
    if (base.error) {
      setAvail({ initialized: true, loading: false, error: "", unitsByFacility: {} });
      return undefined;
    }

    const targets = normalizedFacility === "all"
      ? base.facilities
      : base.facilities.filter((f) => String(f.id) === normalizedFacility);

    const seq = ++availSeqRef.current;
    let active = true;

    if (targets.length === 0) {
      setAvail({ initialized: true, loading: false, error: "", unitsByFacility: {} });
      return undefined;
    }

    setAvail((prev) => ({ ...prev, loading: true, error: "" }));

    const queryParams = {};
    if (normalizedStart) queryParams.startDate = normalizedStart;
    if (normalizedMonths) queryParams.durationMonths = Number(normalizedMonths);

    (async () => {
      try {
        const lists = await Promise.all(targets.map((f) => catalogApi.getAvailableUnits(f.id, queryParams)));
        if (!active || seq !== availSeqRef.current) return;
        const unitsByFacility = Object.fromEntries(targets.map((f, i) => [f.id, Array.isArray(lists[i]) ? lists[i] : []]));
        setAvail({ initialized: true, loading: false, error: "", unitsByFacility });
      } catch (err) {
        if (!active || seq !== availSeqRef.current) return;
        setAvail((prev) => ({
          ...prev,
          initialized: true,
          loading: false,
          error: err?.message || "Không kiểm tra được tình trạng kho cho lịch đã chọn.",
        }));
      }
    })();

    return () => { active = false; };
  }, [base.loading, base.error, base.facilities, normalizedFacility, normalizedStart, normalizedMonths, availReload]);

  // One offer per facility x unit type, including types that are full right now (count 0).
  const offers = useMemo(() => {
    const out = [];
    const targetFacilities = normalizedFacility === "all"
      ? base.facilities
      : base.facilities.filter((f) => String(f.id) === normalizedFacility);

    for (const f of targetFacilities) {
      const units = avail.unitsByFacility[f.id] || [];
      for (const t of base.types) {
        const availability = base.detailsByFacility[f.id]?.unitTypes?.find((item) => item.unitTypeId === t.id);
        if (!availability || !availability.totalUnitCount) continue;
        const free = units.filter((u) => u.unitTypeId === t.id);
        const unitRate = free.find((u) => Number(u.monthlyRate) > 0)?.monthlyRate;
        const rate = (normalizedStart && unitRate != null) ? unitRate : availability.monthlyRate;
        out.push({
          key: `${f.id}-${t.id}`,
          facility: f,
          type: t,
          group: TYPE_INFO[t.code]?.group || "M",
          count: rate != null ? free.length : 0,
          availableCount: free.length,
          totalCount: availability.totalUnitCount,
          fromRate: rate,
          status: rate == null ? "unpriced" : free.length ? "available" : "full",
          units: free,
        });
      }
    }
    return out;
  }, [base.facilities, base.types, base.detailsByFacility, avail.unitsByFacility, normalizedFacility, normalizedStart]);

  return {
    loading: base.loading || (!avail.initialized && !base.error),
    availabilityLoading: !base.loading && avail.loading,
    error: base.error,
    availabilityError: avail.error,
    facilities: base.facilities,
    types: base.types,
    unitsByFacility: avail.unitsByFacility,
    detailsByFacility: base.detailsByFacility,
    offers,
    retry: () => {
      setReload((n) => n + 1);
      setAvailReload((n) => n + 1);
    },
    retryAvailability: () => setAvailReload((n) => n + 1),
  };
}
