import { useCallback, useEffect, useState } from "react";
import adminOpsExtrasService from "../api/adminOpsExtrasService";
import { useLanguage } from "../context/LanguageContext";
import { useCustomerText } from "../hooks/useCustomerText";
import { operationsLabel } from "../locales/operations";

const EMPTY_FORM = {
  code: "",
  name: "",
  storageMode: "STD",
  sizeCode: "S",
  widthM: 1.5,
  lengthM: 2.0,
  heightM: 2.5,
  maxWeightKg: 500,
  climateControlled: false,
  isBookable: true,
  isActive: true,
  description: "",
};

export default function AdminUnitTypesPage() {
  const { lang } = useLanguage();
  const L = operationsLabel(lang);
  const { tx } = useCustomerText();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setItems(await adminOpsExtrasService.getUnitTypes());
    } catch (err) {
      setError(err.message || L("Lỗi tải danh mục loại kho.", "Unable to load unit types."));
    } finally {
      setLoading(false);
    }
  }, [L]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const payload = {
        ...form,
        widthM: Number(form.widthM),
        lengthM: Number(form.lengthM),
        heightM: Number(form.heightM),
        maxWeightKg: form.maxWeightKg ? Number(form.maxWeightKg) : null,
      };
      if (editingId) {
        await adminOpsExtrasService.updateUnitType(editingId, payload);
      } else {
        await adminOpsExtrasService.createUnitType(payload);
      }
      setEditingId(null);
      setForm(EMPTY_FORM);
      await load();
    } catch (err) {
      setError(err.message || L("Không thể lưu loại kho.", "Unable to save the unit type."));
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (item) => {
    setEditingId(item.id);
    setForm({
      code: item.code || "",
      name: item.name || "",
      storageMode: item.storageMode || "STD",
      sizeCode: item.sizeCode || "S",
      widthM: item.widthM ?? 1,
      lengthM: item.lengthM ?? 1,
      heightM: item.heightM ?? 2,
      maxWeightKg: item.maxWeightKg ?? "",
      climateControlled: Boolean(item.climateControlled),
      isBookable: Boolean(item.isBookable),
      isActive: Boolean(item.isActive),
      description: item.description || "",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{L("Quản lý danh mục loại kho", "Unit type catalog")}</h1>
        <p className="text-sm text-zinc-500">{L("Tạo và cập nhật kích thước, chế độ bảo quản và trạng thái mở đặt cho từng loại ô kho.", "Create and update the size, storage mode and booking availability of each unit type.")}</p>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid gap-4 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900 md:grid-cols-4">
        <div>
          <label className="mb-1 block text-xs font-medium">{L("Mã loại kho", "Unit type code")} *</label>
          <input required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="STD-XL" className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">{L("Tên loại kho", "Unit type name")} *</label>
          <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={L("Kho thường Cực lớn", "Extra large standard storage")} className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">{L("Chế độ", "Mode")}</label>
          <select value={form.storageMode} onChange={(e) => setForm({ ...form, storageMode: e.target.value })} className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950">
            <option value="STD">{L("Thường", "Standard")} (STD)</option>
            <option value="FRZ">{L("Đông lạnh", "Frozen")} (FRZ)</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">{L("Kích thước", "Size")}</label>
          <input value={form.sizeCode} onChange={(e) => setForm({ ...form, sizeCode: e.target.value })} placeholder="S / M / L / XL" className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">{L("Rộng", "Width")} (m) *</label>
          <input type="number" step="0.1" min="0.1" required value={form.widthM} onChange={(e) => setForm({ ...form, widthM: e.target.value })} className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">{L("Dài", "Length")} (m) *</label>
          <input type="number" step="0.1" min="0.1" required value={form.lengthM} onChange={(e) => setForm({ ...form, lengthM: e.target.value })} className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">{L("Cao", "Height")} (m) *</label>
          <input type="number" step="0.1" min="0.1" required value={form.heightM} onChange={(e) => setForm({ ...form, heightM: e.target.value })} className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">{L("Tải trọng tối đa", "Max load")} (kg)</label>
          <input type="number" min="1" value={form.maxWeightKg} onChange={(e) => setForm({ ...form, maxWeightKg: e.target.value })} className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950" />
        </div>
        <div className="md:col-span-4 flex flex-wrap items-center gap-6 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={form.climateControlled} onChange={(e) => setForm({ ...form, climateControlled: e.target.checked })} />
            {L("Kiểm soát nhiệt độ", "Climate controlled")}
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={form.isBookable} onChange={(e) => setForm({ ...form, isBookable: e.target.checked })} />
            {L("Cho phép đặt online", "Bookable online")}
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
            {L("Đang hoạt động", "Active")}
          </label>
        </div>
        <div className="md:col-span-4 flex gap-2">
          <button type="submit" disabled={saving} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
            {saving ? L("Đang lưu...", "Saving...") : editingId ? L("Cập nhật loại kho", "Update unit type") : L("Thêm loại kho", "Add unit type")}
          </button>
          {editingId && (
            <button type="button" onClick={() => { setEditingId(null); setForm(EMPTY_FORM); }} className="rounded-lg border border-zinc-300 px-4 py-2 text-sm">
              {L("Huỷ sửa", "Cancel edit")}
            </button>
          )}
        </div>
      </form>

      <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zinc-200 bg-zinc-50 text-xs uppercase dark:border-zinc-800 dark:bg-zinc-950">
            <tr>
              <th className="px-4 py-3">{L("Mã", "Code")}</th>
              <th className="px-4 py-3">{L("Tên", "Name")}</th>
              <th className="px-4 py-3">{L("Kích thước", "Dimensions")} (m)</th>
              <th className="px-4 py-3">{L("Diện tích", "Area")}</th>
              <th className="px-4 py-3">{L("Trạng thái", "Status")}</th>
              <th className="px-4 py-3 text-right">{L("Thao tác", "Actions")}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={6} className="px-4 py-6 text-center text-zinc-500">{L("Đang tải...", "Loading...")}</td></tr>
            ) : items.map((item) => (
              <tr key={item.id} className="border-b border-zinc-100 dark:border-zinc-800">
                <td className="px-4 py-3 font-mono font-semibold">{item.code}</td>
                <td className="px-4 py-3">{tx(item.name)}</td>
                <td className="px-4 py-3">{item.widthM} × {item.lengthM} × {item.heightM}</td>
                <td className="px-4 py-3">{item.areaM2} m²</td>
                <td className="px-4 py-3 space-x-2">
                  <span className={`rounded px-2 py-0.5 text-xs ${item.isActive ? "bg-emerald-100 text-emerald-700" : "bg-zinc-100 text-zinc-600"}`}>
                    {item.isActive ? L("Hoạt động", "Active") : L("Ngừng hoạt động", "Inactive")}
                  </span>
                  {item.isBookable && <span className="rounded bg-blue-100 px-2 py-0.5 text-xs text-blue-700">{L("Cho đặt", "Bookable")}</span>}
                </td>
                <td className="px-4 py-3 text-right">
                  <button type="button" onClick={() => startEdit(item)} className="rounded border border-zinc-300 px-2.5 py-1 text-xs hover:bg-zinc-100 dark:border-zinc-700">
                    {L("Sửa", "Edit")}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
