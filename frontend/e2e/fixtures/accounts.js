// Fake accounts from database/Local_Test_Accounts.sql (local seed only, password "1").
export const TEST_PASSWORD = process.env.E2E_PASSWORD || "1";

export const ROLE_ACCOUNTS = [
  { role: "Customer", email: "customer.one@example.test", dashboard: "/customer/dashboard", heading: /^Chào khách quý/ },
  { role: "Facility Staff", email: "staff.hcm@example.test", dashboard: "/staff/dashboard", heading: "Check-in & Bàn giao" },
  { role: "Facility Manager", email: "manager.hcm@example.test", dashboard: "/manager/dashboard", heading: /^Chào mừng trở lại/ },
  { role: "Business Operations Manager", email: "operations@example.test", dashboard: "/ops/dashboard", heading: "Tổng quan hệ thống" },
  { role: "System Administrator", email: "administrator@example.test", dashboard: "/admin/dashboard", heading: "Tổng quan hệ thống" },
];

export const CUSTOMER = ROLE_ACCOUNTS[0];
