import { useLanguage } from "../context/LanguageContext";

export default function MaintenanceDetails({ task }) {
  const { t } = useLanguage();
  if ((task?.taskType ?? task?.type) !== "maintenance") return null;
  const { maintenanceUnitId, maintenanceLocation, maintenanceCategory, maintenanceDescription } = task;
  return <div className="my-2 space-y-1 text-sm [overflow-wrap:anywhere]">
    {maintenanceLocation && <p><b>{t("maintenance.location")}</b> · {t(maintenanceUnitId ? "maintenance.unit" : "maintenance.area")} — {maintenanceLocation}</p>}
    {maintenanceCategory && <p><b>{t("maintenance.category")}</b> · {t("maintenance."+maintenanceCategory)}</p>}
    {maintenanceDescription && <p className="whitespace-pre-wrap"><b>{t("maintenance.description")}</b> · {maintenanceDescription}</p>}
    {(!maintenanceLocation || !maintenanceCategory || !maintenanceDescription) && <p>{t("maintenance.legacy")}</p>}
  </div>;
}
