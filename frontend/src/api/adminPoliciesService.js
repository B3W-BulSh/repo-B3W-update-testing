import apiClient from "./apiClient";

export default {
  async getPolicies(policyType = "") {
    const query = policyType ? `?policyType=${encodeURIComponent(policyType)}` : "";
    const response = await apiClient.get(`/admin/policies${query}`);
    if (response?.success !== true) {
      throw new Error(response?.message || "Không thể tải danh sách chính sách.");
    }
    return Array.isArray(response.data) ? response.data : [];
  },

  async createPolicy(payload) {
    const response = await apiClient.post("/admin/policies", payload);
    if (response?.success !== true) {
      throw new Error(response?.message || response?.errors?.join(", ") || "Không thể tạo phiên bản chính sách.");
    }
    return response.data;
  },

  async activatePolicy(id) {
    const response = await apiClient.put(`/admin/policies/${id}/activate`, {});
    if (response?.success !== true) {
      throw new Error(response?.message || "Không thể kích hoạt phiên bản chính sách.");
    }
    return response.data;
  },
};
