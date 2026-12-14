/**
 * Centralized Business Thresholds and Domain Policies.
 * Decouples mutable business policies and calculations from UI components.
 */

export const BUSINESS_CONFIG = Object.freeze({
  // Reservation & Hold Policies
  RESERVATION: Object.freeze({
    HOLD_TIMEOUT_SECONDS: 15 * 60, // 15-minute temporary reservation hold window
    HOLD_TIMEOUT_MINUTES: 15,
  }),

  // Operations & Workload
  WORKLOAD: Object.freeze({
    STANDARD_SHIFT_HOURS_PER_WEEK: 40,
  }),

  // Media & File Upload Constraints
  UPLOAD: Object.freeze({
    MAX_FILE_SIZE_BYTES: 10 * 1024 * 1024, // 10 MB
    ALLOWED_IMAGE_TYPES: ["image/jpeg", "image/png", "image/webp", "image/gif"],
  }),

  // Manager Dashboard thresholds (ngưỡng cảnh báo & mục tiêu hiển thị trên trang Tổng quan)
  MANAGER_DASHBOARD: Object.freeze({
    OCCUPANCY_TARGET_RATE: 85, // % mục tiêu lấp đầy của cơ sở
    UNIT_TYPE_ALERT_RATE: 90, // % lấp đầy của một loại kho để cảnh báo "sắp hết ô"
    EXPIRING_SOON_DAYS: 7, // hợp đồng hết hạn trong N ngày được coi là gấp
    EXPIRING_WINDOW_DAYS: 30,
    LONG_OVERDUE_DAYS: 30, // nợ quá N ngày đưa vào cảnh báo
    TOP_LIST_SIZE: 5,
  }),
});

export default BUSINESS_CONFIG;
