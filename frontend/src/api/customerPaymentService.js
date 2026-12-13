import paymentApi from "../services/api/paymentApi";

export const customerPaymentService = {
  createCheckout: (data) => paymentApi.createCheckout(data),
  getPaymentStatus: (paymentId) => paymentApi.getPaymentStatus(paymentId),
  getOverview: () => paymentApi.getOverview(),
  getPaymentHistory: (params) => paymentApi.getPaymentHistory(params),
  getUnpaidInvoices: () => paymentApi.getUnpaidInvoices(),
};

export default customerPaymentService;
