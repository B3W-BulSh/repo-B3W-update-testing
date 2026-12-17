import apiClient from "./apiClient";

const unwrap = (res, fallback) => {
  if (res?.success === true) return res.data;
  throw new Error(res?.message || res?.errors?.join(", ") || fallback);
};

export default {
  async getPricingFees(params) {
    return unwrap(await apiClient.get("/admin/pricing/fees", { params }), "Không tải được biểu phí.");
  },
  async getPricingRates(facilityId, params) {
    const res = await apiClient.get("/admin/pricing/rates", { params: { ...params, facilityId } });
    return unwrap(res, "Không tải được biểu giá.");
  },
  async getPriceRanges() {
    const res = await apiClient.get("/admin/pricing/price-ranges");
    return unwrap(res, "Không tải được biểu giá.");
  },
  async getUnitTypes() {
    const res = await apiClient.get("/admin/unit-types");
    return unwrap(res, "Không thể tải danh mục loại kho.");
  },
  async createUnitType(payload) {
    const res = await apiClient.post("/admin/unit-types", payload);
    return unwrap(res, "Không thể tạo loại kho.");
  },
  async updateUnitType(id, payload) {
    const res = await apiClient.put(`/admin/unit-types/${id}`, payload);
    return unwrap(res, "Không thể cập nhật loại kho.");
  },
  async getDelinquentCases(params = {}) {
    const res = await apiClient.get("/admin/delinquent-cases", { params });
    return unwrap(res, "Không thể tải danh sách quá hạn.");
  },
  async waiveLateFee(agreementId, reason) {
    const res = await apiClient.post(`/admin/delinquent-cases/${agreementId}/waive-late-fee`, { reason });
    return unwrap(res, "Không thể miễn phí trễ hạn.");
  },
  async getCompensationClaims(params = {}) {
    const res = await apiClient.get("/admin/compensation-claims", { params });
    return unwrap(res, "Không thể tải danh sách bồi thường.");
  },
};
