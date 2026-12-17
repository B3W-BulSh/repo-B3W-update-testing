import apiClient from "./apiClient";

export default {
  async getOverview(filters = {}) {
    const params = {};
    if (filters.facilityId) params.facilityId = Number(filters.facilityId);
    if (filters.unitTypeId) params.unitTypeId = Number(filters.unitTypeId);
    if (filters.from) params.from = filters.from;
    if (filters.to) params.to = filters.to;
    const response = await apiClient.get("/admin/dashboard/overview", { params });
    if (response?.success !== true) {
      throw new Error(response?.message || response?.errors?.join(", ") || "Không thể tải dashboard.");
    }
    const data = response.data;
    if (!data?.revenueKpi || !data?.occupancyKpi || !data?.userKpi || !Array.isArray(data?.facilityBreakdown)) {
      throw new Error("Dữ liệu dashboard trả về không hợp lệ.");
    }
    return data;
  },
  async getFilterOptions() {
    const [facRes, utRes] = await Promise.allSettled([
      apiClient.get("/admin/facilities", { params: { pageNumber: 1, pageSize: 100 } }),
      apiClient.get("/v1/unit-types"),
    ]);
    const facilities = facRes.status === "fulfilled" ? (facRes.value?.data?.items || []) : [];
    const unitTypes = utRes.status === "fulfilled" ? (utRes.value?.data || []) : [];
    return { facilities, unitTypes };
  },
};
