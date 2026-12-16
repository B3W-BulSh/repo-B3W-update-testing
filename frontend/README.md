# G5 _StorageFlexible — FE core

Bản nền frontend ngày 02/12/2026 để nhóm tiếp tục phát triển trong `main/fe`.
React 19, Vite và Tailwind CSS. Theme lấy cảm hứng từ Genesis; giữ carousel,
bộ lọc, thông tin kho và các luồng customer/staff/manager/admin của ứng dụng cũ.
Ảnh kho tạm hiển thị `Unknown` cho đến khi có ảnh thật.

## Phạm vi bản nền

- Chỉ chứa frontend: màn hình, component, route, hook, API client, styles và assets.
- Kế thừa source ứng dụng đang chạy từ bản demo `swp391-self-storage` (baseline `f05d0b1`),
  bổ sung theme G5. Đây là tích hợp source có sẵn, không phải viết mới toàn bộ chức năng.
- Giữ nguyên các file data/domain đã có trên repo B tại `4ac13a0`.
- Bao gồm App/main/routes và các module phụ thuộc để clone mới có thể build FE;
  không phụ thuộc vào các file bị Git ignore chỉ có trên máy tác giả.
- Không chứa source BE, database, token, `.env.local`, `node_modules` hoặc `dist`.

## Chạy đầy đủ cần cả FE và BE

FE build được độc lập, nhưng **đăng nhập, dữ liệu kho, đơn thuê, thanh toán,
quản trị và realtime cần BE hoạt động cùng database được cấu hình đúng**.
FE không tự khởi động hoặc thay thế BE. Chạy BE riêng theo hướng dẫn backend
của nhóm; commit FE này không chỉnh sửa BE.

Yêu cầu Node.js 22.12+ và npm. Từ thư mục `fe`:

```powershell
Copy-Item .env.example .env.local
npm ci
npm run dev -- --host localhost --port 5173 --strictPort
```

Mở `http://localhost:5173/home`. Trong `.env.local` đặt:

```dotenv
VITE_API_URL=http://localhost:51283/api
VITE_APP_NAME=G5 _StorageFlexible
```

Đổi địa chỉ API theo BE thực tế. BE phải cho phép origin FE qua CORS
(mặc định `http://localhost:5173`). Vite dừng nếu cổng bị chiếm, không tự nhảy cổng.
Nếu cần cổng khác, dùng `--port <cổng>` và cập nhật CORS/Google origin tương ứng.
Các biến `VITE_*` được gửi tới trình duyệt: không đặt bí mật backend trong đó.
Google sign-in cần client ID hợp lệ và origin được đăng ký.

## Kiểm tra trước khi nộp thay đổi

```powershell
npm test
npm run lint
npm run build
```

Test hiện có kiểm tra tính tiền còn lại, trạng thái thanh toán và dữ liệu QR.
Build/test không thay thế kiểm thử đầy đủ các role với BE.
Bản nền còn cảnh báo lint từ code cũ; các thay đổi mới cần được rà soát riêng.

Nếu dev server báo `504 Outdated Optimize Dep`, dừng server rồi chạy lại với
`npm run dev -- --host localhost --port 5173 --strictPort --force`.
Không chạy một Vite server kiểm thử thứ hai dùng chung cache với dev server.

Làm như vậy nếu một trang hiện trắng và console báo `Invalid hook call` hoặc
`Cannot read properties of null (reading 'useMemo')`. Trình duyệt đang tải hai bản
React, do Vite đóng gói lại dependency khi đang chạy (#260). Để tránh lỗi này, mọi
package mà ứng dụng đang dùng import đều nằm trong `optimizeDeps.include` của
`vite.config.js`. Khi import một package hoặc subpath mới, thêm nó vào danh sách đó.
Danh sách không có `gsap` và `html5-qrcode`: chỉ ba component chưa trang nào dùng
import hai package này (xem comment trong `vite.config.js`). Khi đưa một trong ba
component đó vào trang, thêm package của nó vào danh sách.

## Làm việc tiếp từ bản nền

FE1 tiếp tục UI, components/layouts/context, theme và màn hình customer/auth/profile.
FE2 tiếp tục routing, hooks/API/services và màn hình staff/manager/admin theo phân công nhóm.
Các file phụ thuộc của FE2 trong bản nền là source tích hợp có sẵn, không tính là
chức năng mới do FE1 thực hiện. Thống nhất trước khi sửa file chung.
Mỗi commit tiếp theo chỉ stage các file FE thuộc phạm vi công việc thực tế;
không dùng commit FE để đưa file BE lên repository.
