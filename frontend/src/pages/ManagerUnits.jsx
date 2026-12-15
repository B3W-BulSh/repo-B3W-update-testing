import { useEffect, useState } from "react";
import ManagerUnitMap from "../components/ManagerUnitMap";
import ManagerUnitDialog from "../components/ManagerUnitDialog";
import { useLanguage } from "../context/LanguageContext";
import { useManagerFacility } from "../context/ManagerFacilityContext";
import managerService from "../api/managerCoreService";
import PAGINATION from "../constants/pagination";

const STATUS_VI_MAP = {
  available: "Khả dụng",
  occupied: "Đang thuê",
  maintenance: "Bảo trì",
  cleaning: "Vệ sinh",
  pending_inspection: "Chờ nghiệm thu",
  reserved: "Đã đặt trước",
  out_of_service: "Tạm ngưng",
};

const STATUS_EN_MAP = {
  available: "Available",
  occupied: "Occupied",
  maintenance: "Maintenance",
  cleaning: "Cleaning",
  pending_inspection: "Pending Inspection",
  reserved: "Reserved",
  out_of_service: "Out of Service",
};

export default function ManagerUnits() {
  const { facilityId, activeFacility, loading, error } = useManagerFacility();
  const { lang } = useLanguage();
  if (loading) return <p role="status">{lang === "vi" ? "Đang tải cơ sở…" : "Loading facility…"}</p>;
  if (!facilityId)
    return <p role="alert">{error || (lang === "vi" ? "Chưa có cơ sở." : "No facility assigned.")}</p>;
  return <FacilityMap key={facilityId} facilityId={facilityId} facility={activeFacility?.name} lang={lang} />;
}

function FacilityMap({ facilityId, facility, lang }) {
  const [units, setUnits] = useState(null);
  const [selectedId, select] = useState(null);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [revision, refresh] = useState(0);
  const statusNames = lang === "vi" ? STATUS_VI_MAP : STATUS_EN_MAP;
  const unit = units?.find((u) => u.id === selectedId);

  useEffect(() => {
    let active = true;
    async function load() {
      const all = [];
      for (let pageNumber = 1; ; pageNumber++) {
        const result = await managerService.getUnits(facilityId, {
          pageNumber,
          pageSize: PAGINATION.MAX_PAGE_SIZE,
        });
        if (!active) return;
        const rows = result?.items ?? [];
        if (!rows.length || all.some((u) => u.id === rows[0].id)) break;
        all.push(...rows);
        if (all.length >= (result.totalCount ?? all.length)) break;
      }
      setError("");
      setUnits(all);
      setUpdatedAt(new Date());
    }
    load().catch((err) => {
      if (active)
        setError(err.message || (lang === "vi" ? "Không tải được ô kho." : "Unable to load units."));
    }).finally(() => { if (active) setRefreshing(false); });
    return () => {
      active = false;
    };
  }, [facilityId, revision, lang]);

  if (error)
    return (
      <div role="alert">
        {error} <button onClick={() => refresh((n) => n + 1)}>{lang === "vi" ? "Thử lại" : "Retry"}</button>
      </div>
    );
  if (!units) return <p role="status">{lang === "vi" ? "Đang tải sơ đồ…" : "Loading map…"}</p>;
  return (
    <>
      <ManagerUnitMap {...{ units, facility, lang, statusNames, selectedId, select, updatedAt, refreshing }}
        refresh={() => { setRefreshing(true); refresh(n => n + 1); }} />
      {unit && (
        <ManagerUnitDialog
          key={unit.id}
          unit={unit}
          lang={lang}
          status={statusNames[unit.physicalStatus] || unit.physicalStatus}
          close={() => select(null)}
          saved={() => {
            select(null);
            refresh((n) => n + 1);
          }}
        />
      )}
    </>
  );
}
