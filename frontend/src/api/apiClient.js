import axios from "axios";
import appConfig from "../config/appConfig";
import STORAGE_KEYS from "../constants/storageKeys";
import { demoApi, isManagerDemoOn } from "../data/DataDemo";

export const apiClient = axios.create({
  baseURL: appConfig.api.baseUrl,
  headers: {
    "Content-Type": "application/json",
  },
  timeout: appConfig.api.timeoutMs,
  withCredentials: true,
});

// Request Interceptor: Tự động trích xuất Access Token (ưu tiên sessionStorage theo từng tab để hỗ trợ mở song song Customer & Staff)
apiClient.interceptors.request.use(
  (config) => {
    const token =
      sessionStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN) ||
      localStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);
    if (token) {
      if (!sessionStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN)) {
        sessionStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, token);
      }
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Dữ liệu mẫu (nút "Dữ liệu mẫu" ở cổng Manager): trả lời các API /manager/... bằng data/DataDemo.js
// thay vì gọi backend. Tắt "Dữ liệu mẫu" thì mọi request đi backend như bình thường.
const demoResponse = (config, data) => ({
  data: { success: true, message: "Dữ liệu mẫu", data },
  status: 200,
  statusText: "OK",
  headers: {},
  config,
  request: {},
});

apiClient.interceptors.request.use((config) => {
  if (!isManagerDemoOn()) return config;
  const url = config.url || "";
  let body = config.data;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      body = {};
    }
  }
  let data;
  try {
    data = demoApi(config.method || "get", url, config.params || {}, body || {});
  } catch {
    data = undefined;
  }
  if (data !== undefined) {
    config.adapter = () => Promise.resolve(demoResponse(config, data));
  } else if (/\/manager\/my-facilities/.test(url)) {
    // Cơ sở được phân công: ưu tiên backend thật; backend tắt thì dùng cơ sở mẫu để các trang vẫn xem được
    const realAdapter = axios.getAdapter(axios.defaults.adapter);
    config.adapter = async (cfg) => {
      try {
        return await realAdapter(cfg);
      } catch {
        return demoResponse(cfg, [{ id: 1, code: "HCM-TD", name: "Thu Duc Self Storage", city: "Ho Chi Minh City", status: "active" }]);
      }
    };
  }
  return config;
});

// Response Interceptor: Xử lý phản hồi và chuẩn hoá lỗi
apiClient.interceptors.response.use(
  (response) => {
    // Trả về data (thường là ApiResponse schema: { success, message, data, errors })
    return response.data;
  },
  (error) => {
    const { response } = error;

    if (response) {
      const status = response.status;
      const apiResponse = response.data;
      let errorMessage = apiResponse?.message;

      if (!errorMessage && apiResponse?.errors) {
        if (Array.isArray(apiResponse.errors)) {
          errorMessage = apiResponse.errors.join(", ");
        } else if (typeof apiResponse.errors === "object") {
          errorMessage = Object.values(apiResponse.errors).flat().join(", ");
        }
      }

      if (!errorMessage) {
        errorMessage = apiResponse?.title || error.message || "An unexpected error occurred.";
      }

      // A 401 from login/register/OTP means "wrong credentials", not "session expired":
      // let the caller show the message instead of clearing the session and redirecting.
      const isAuthEndpoint = /\/v1\/auth\/(login|register|verify-otp|resend-otp|google-login)/.test(error.config?.url || "");

      if (status === 401 && !isAuthEndpoint) {
        // Hết phiên hoặc token không hợp lệ
        sessionStorage.removeItem(STORAGE_KEYS.ACCESS_TOKEN);
        sessionStorage.removeItem(STORAGE_KEYS.CURRENT_USER);
        localStorage.removeItem(STORAGE_KEYS.ACCESS_TOKEN);
        localStorage.removeItem(STORAGE_KEYS.CURRENT_USER);
        const isAuthModalOpen = ["login", "register"].includes(
          new URLSearchParams(window.location.search).get("auth") || ""
        );
        if (
          !window.location.pathname.includes("/login") &&
          !window.location.pathname.includes("/register") &&
          !isAuthModalOpen
        ) {
          const currentPath = `${window.location.pathname}${window.location.search}`;
          const nextParam = currentPath && currentPath.startsWith("/") && !currentPath.startsWith("//")
            ? `&next=${encodeURIComponent(currentPath)}`
            : "";
          window.location.href = `/login?sessionExpired=true${nextParam}`;
        }
      } else if (status === 403) {
        console.warn("Bạn không có quyền thực hiện thao tác này (403 Forbidden).");
      } else if (status === 429) {
        console.warn("Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau giây lát (429 Rate Limit).");
      }

      return Promise.reject({
        status,
        message: errorMessage,
        raw: response.data,
      });
    }

    return Promise.reject({
      status: 0,
      message: "Không thể kết nối đến máy chủ Backend. Vui lòng kiểm tra lại dịch vụ Backend đang chạy.",
      raw: error,
    });
  }
);

export default apiClient;
