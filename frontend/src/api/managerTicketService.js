import { collectPages } from "../domain/usecases/managerInbox";
import apiClient from "./apiClient";
import managerIncidentApi from "../services/api/managerIncidentApi";

export const managerTicketService = {
  /**
   * Lấy danh sách Ticket tại cơ sở cho Manager điều phối
   * GET /api/v1/manager/tickets?facilityId=...
   */
  async getTickets(params = {}) {
    const query = {};
    if (params.facilityId != null && params.facilityId !== "")
      query.facilityId = Number(params.facilityId);
    if (params.status) query.status = params.status;
    if (params.category) query.category = params.category;
    if (params.search) query.search = params.search.trim();

    const read = (path) =>
      collectPages(async (page) => {
        const res = await apiClient.get(path, {
          params: { ...query, ...page },
        });
        if (!res?.success)
          throw Error(res?.message || "Không tải được yêu cầu.");
        return res.data;
      });
    try {
      return await read("/v1/manager/tickets");
    } catch (error) {
      if (error.status !== 404) throw error;
      return read("/staff/tickets");
    }
  },

  /**
   * Manager giao việc cho Staff xử lý ticket
   * POST /api/v1/manager/tickets/{id}/assign-staff
   */
  async assignStaff(ticketId, { staffId, notes } = {}) {
    const numericStaffId = Number(staffId);
    if (!numericStaffId || isNaN(numericStaffId) || numericStaffId <= 0) {
      throw new Error("Mã nhân viên (Staff ID) không hợp lệ.");
    }

    const payload = {
      employeeId: numericStaffId,
      staffId: numericStaffId,
      assignedEmployeeId: numericStaffId,
      notes: notes?.trim() || "",
    };

    const res = await apiClient.post(
      `/v1/manager/tickets/${encodeURIComponent(ticketId)}/assign-staff`,
      payload,
    );

    if (res?.success === true) return res.data;
    if (res?.data) return res.data;
    throw new Error(
      res?.message || "Không thể phân công nhân viên xử lý ticket.",
    );
  },

  /**
   * Đổi kho khẩn cấp tương đương 0 VNĐ cho khách hàng
   * POST /api/v1/manager/agreements/{agreementId}/reassign-unit
   */
  async reassignUnit(agreementId, payload) {
    if (!agreementId) {
      throw new Error("Mã hợp đồng (agreementId) là bắt buộc để đổi ô kho.");
    }
    const body = {
      newUnitId: Number(payload.newUnitId ?? payload.newStorageUnitId),
      newStorageUnitId: Number(payload.newStorageUnitId ?? payload.newUnitId),
      reason:
        payload.reason ||
        "Severe_Need_Relocation - Sự cố kho nghiêm trọng cần đổi kho",
      notes: payload.notes || "Đổi kho khẩn cấp do hư hỏng nặng tại kho cũ.",
      ticketId: payload.ticketId,
    };
    return await managerIncidentApi.reassignUnit(agreementId, body);
  },

  async emergencyCancelAndRefund(agreementId, payload) {
    if (!agreementId) {
      throw new Error("Mã hợp đồng là bắt buộc để hủy hợp đồng và hoàn tiền.");
    }
    return await managerIncidentApi.emergencyCancelAndRefund(
      agreementId,
      payload,
    );
  },

  /**
   * Manager đóng Ticket sự cố sau khi đã giải quyết xong
   * POST /api/v1/manager/tickets/{ticketId}/close
   */
  async closeTicket(ticketId) {
    if (!ticketId) {
      throw new Error("Mã ticket là bắt buộc để đóng ticket.");
    }
    const res = await apiClient.post(
      `/v1/manager/tickets/${encodeURIComponent(ticketId)}/close`,
    );
    if (res?.success === true) return res.data;
    return res?.data ?? res;
  },

  /**
   * Lấy lịch sử tin nhắn / trao đổi nội bộ của ticket
   * POST /api/v1/manager/tickets/{ticketId}/messages
   */
  async sendMessage(id, { body, isInternal }) {
    const res = await apiClient.post("/v1/manager/tickets/" + encodeURIComponent(id) + "/messages", { body, isInternal });
    if (!res?.success || !res.data?.id) throw new Error(res?.message || "Message not sent.");
    return res.data;
  },

  async getTicketMessages(ticketId) {
    if (!ticketId) return [];
    const path = "/tickets/" + encodeURIComponent(ticketId) + "/messages";
    const res = await apiClient.get("/v1/manager" + path).catch((error) => {
      if (error.status !== 404) throw error;
      return apiClient.get("/staff" + path);
    });
    if (!Array.isArray(res?.data))
      throw Error(res?.message || "Không tải được trao đổi.");
    return res.data;
  },

  async getTicketChargeProposals(ticketId) {
    const res = await apiClient.get(
      "/v1/manager/tickets/" + encodeURIComponent(ticketId) + "/charge-proposals",
    );
    if (!Array.isArray(res?.data))
      throw Error(res?.message || "Không tải được phụ phí.");
    return res.data;
  },

  /**
   * Manager tạo mới Ticket sự cố tại cơ sở (vd: khách báo tại quầy)
   * POST /api/v1/manager/tickets
   */
  async createTicket(payload) {
    const res = await apiClient.post("/v1/manager/tickets", payload);
    if (res?.success === true) return res.data;
    return res?.data ?? res;
  },
};

export default managerTicketService;
