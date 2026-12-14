import { LayoutDashboard, Warehouse, Package, KeyRound, Receipt, BookOpen, UserRound } from "lucide-react";
export const customerNavigation = [
  { to: "/customer/dashboard", label: "Trang chủ", icon: LayoutDashboard },
  { to: "/customer/booking", label: "Thuê ô kho", icon: Warehouse, description: "Chọn dịch vụ, địa điểm và kích thước kho phù hợp." },
  { to: "/customer/my-units", label: "Kho của tôi", icon: Package, description: "Xem hợp đồng, gia hạn, đổi ô kho và yêu cầu trả kho." },
  { to: "/customer/access-control", label: "Mã PIN mở kho", icon: KeyRound, description: "Quản lý mã PIN, quyền truy cập và lịch sử ra vào." },
  { to: "/customer/billing", label: "Thanh toán & trả kho", icon: Receipt, description: "Xem khoản cần thanh toán và lịch sử giao dịch." },
  { to: "/help", label: "Trung tâm trợ giúp", icon: BookOpen, description: "Tra cứu hướng dẫn sử dụng và câu hỏi thường gặp." },
  { to: "/account/profile", label: "Tài khoản", icon: UserRound, description: "Quản lý thông tin cá nhân và bảo mật tài khoản." },
];
