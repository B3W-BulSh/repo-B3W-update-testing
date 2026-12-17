# GoBox Home Core — chuẩn giao diện chính thức

Cập nhật bảng màu ngày 16/12/2026. Quyết định của chủ sản phẩm: lấy Home hiện tại làm core mới của toàn bộ web.

## Thẩm quyền và phạm vi

Tài liệu này thay thế định hướng hình ảnh Genesis/Trello và các bản thử typography trước đây. Không lấy UI cũ làm mẫu cho màn hình mới. Các tên file/class có chữ `trial`, `g5`, `trello` còn tồn tại vì tương thích, không có nghĩa thiết kế Home vẫn là phương án thử.

| Khu vực | Trạng thái triển khai |
| --- | --- |
| Home, Pricing, Locations, đăng nhập công khai | Mẫu chuẩn được duyệt, giữ phong cách hiện tại |
| Customer | Áp dụng màu, typography, logo, điều hướng, CTA, form và bề mặt theo Home Core |
| Staff | Áp dụng Home Core; giữ cấu trúc thao tác và màu trạng thái nghiệp vụ |
| Manager, Admin | Dùng bảng màu chung, giữ cấu trúc quản trị |
| Business Operations | Dùng bảng màu chung trong giao diện vận hành |

Đây là thay đổi trình bày, không thay quyền truy cập, API, schema, giá, số lượng kho, bước thuê, thanh toán, check-in/out, PIN hay xử lý hợp đồng. Không reset/seed dữ liệu để demo.

## Nhận diện

- Logo duy nhất: `frontend/src/assets/brand/gobox-wordmark.png` — GoBox / Hiring • Storage.
- Không dùng lại biểu tượng G hình học, cube GoBox xanh hoặc chữ Self Storage ghép làm logo.
- Dùng `BrandLogo` cho portal; nền sáng hiển thị đen, nền tối hiển thị trắng qua `inverted`.
- Giữ tỉ lệ 3:1, `object-fit: contain`; không kéo giãn, không cắt tagline, không tự gõ lại logo bằng font.
- Logo Home giữa navbar; logo ảnh giới thiệu nằm riêng góc phải, phần nội dung bên trái.

## Typography và màu

Font chung cho cả tiếng Việt và tiếng Anh là font giao diện của hệ điều hành (`--gobox-system-font`: `system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, …`): SF Pro trên thiết bị Apple, Segoe UI trên Windows, Roboto trên Android. Repo không chứa file font thương mại: SF Pro, Brown LL, Kessler Display không được nhúng hay phân phối lại trên web app public. Muốn dùng font riêng thì chọn font có giấy phép mở (OFL) hỗ trợ tiếng Việt và kèm file giấy phép. Giữ icon font Material Symbols cho các icon cũ chưa chuyển đổi.

### Quy tắc màu 60–30–10

Áp dụng cho trang công khai, Customer, Staff, Manager, Business Operations và Admin. Tỷ lệ nói về diện tích và độ nổi bật của các nhóm màu trên màn hình. Không cần đếm từng pixel. Ảnh, bản đồ, mã QR và chứng từ giữ màu gốc.

| Tỷ lệ | Màu gốc | Biến CSS | Vai trò |
| --- | --- | --- | --- |
| 60% | Warm Cream `#F5EFE3` | `--gb-cream` | Nền chính. Thẻ, hộp thoại dùng biến thể sáng `--gb-paper`. |
| Trong nhóm nền 60% | White `#FFFFFF` | `--gb-white` | Nền bên trong bảng và sơ đồ ở Kho của tôi. Thanh điều hướng khách hàng dùng nền kem và chuyển sang trắng khi rê chuột. |
| 30% | Deep Teal `#295F56` | `--gb-teal` | Điều hướng phụ, hành động phụ, trạng thái ổn định. Bảng, vùng hỗ trợ dùng `--gb-support` pha xanh với kem. |
| 10% | Brick Red `#A33229` | `--gb-brick` | Nút quan trọng nhất, giá hoặc lựa chọn cần chú ý. Dùng `--gb-selection` cho nền chọn nhẹ. |

Ưu tiên một nút đỏ nổi bật trong mỗi nhóm thao tác. Ví dụ ở Kho của tôi, Quản lý kho dùng nền đỏ gạch và chữ trắng, Xem mã PIN dùng nền đỏ nhạt, Vào kho dùng chữ xanh. Khi rê chuột hoặc nhấn, dùng `--gb-action-hover` và `--gb-action-pressed`. Chữ trên nền đậm dùng `--gb-on-solid`. Chữ thường dùng `--gb-ink` và `--gb-muted`.

Khai báo màu tại `frontend/src/styles/core-colors.css`. Các biến thể dùng các màu gốc trong bảng và có thể pha đen để tăng độ đậm. Không thêm màu nhấn riêng cho từng vai trò. Nút cần có trạng thái focus rõ ràng. Phân biệt cảnh báo bằng biểu tượng và nội dung.

Tiêu đề banner 36–68px, weight 700. Tiêu đề ứng dụng 24–44px tùy mức; không bê hero cỡ lớn vào bảng thao tác. Body 14–18px, line-height khoảng 1.5–1.65. Weight 400 cho văn bản, 500–600 cho điều hướng/label, 700 cho tiêu đề và số liệu. Không in đậm mọi đoạn mô tả. Chữ nghiêng chỉ dùng cho thông điệp thương hiệu.

### Ngoại lệ màu nghiệp vụ

- Kho lạnh giữ màu xanh băng hiện có. Bộ lọc dùng `--gb-frozen` (#1769AA) cho biểu tượng, viền và focus, nền `--gb-frozen-surface` (#E7F4FC), chữ #12578E. Viền chuyển động của thẻ lạnh vẫn là #4682B4. Không dùng xanh băng cho hành động chung.
- Giữ nguyên màu chữ, nền và viền của từng badge đang có, gồm loại kho, trạng thái, số lượng và nhãn vận hành. Không tự đổi theo bảng màu 60–30–10. Ví dụ nhãn kho lạnh trong bảng Kho của tôi dùng #215981 trên #E0F0FA, còn trong hộp thoại bảng giá dùng #12629F trên #E7F4FC.

Màu lỗi đỏ, cảnh báo vàng, thành công xanh lá và màu trạng thái kho vẫn giữ ý nghĩa nghiệp vụ. Không đổi toàn bộ status thành nâu hoặc dùng màu làm tín hiệu duy nhất. QR thanh toán, mã vạch và ảnh chứng từ không áp filter màu.

## Đồ họa và bố cục

| Vị trí | Chọn ảnh và đặt nội dung |
| --- | --- |
| Hero | Dùng ảnh ngang trong `assets/home-banners`. Cho ảnh phủ hết khung bằng `cover`. Giữ cửa kho hoặc hàng hóa trong vùng nhìn thấy khi cắt ảnh dọc. Dùng lớp phủ tối phía sau chữ trắng. |
| Giới thiệu | Dùng ảnh kho ánh sáng ấm trong `assets/about`. Đặt logo bằng một lớp riêng để đổi kích thước theo màn hình. Chừa khoảng trống quanh logo và nút hành động. |
| Bảng giá | Chọn ảnh theo cả loại và kích thước trong `assets/pricing`. Giữ cùng tỉ lệ khung khi đặt các thẻ cạnh nhau. Đồ vật trong ảnh giúp khách hình dung quy mô, diện tích và sức chứa hiển thị lấy từ dữ liệu kho. |
| Đánh giá | Ghép lời khách hàng với ảnh lưu trữ trong `assets/reviews`. Giữ tên người nói và công ty trong cùng khối với lời trích. |
| Trang nghiệp vụ | Dành diện tích cho số liệu, bảng và hành động. Dùng biểu tượng kèm nhãn cho trạng thái cần phân biệt. Giữ màu gốc của ảnh kiểm tra, chứng từ và mã QR. |

Ưu tiên WebP cho ảnh kho hiển thị trên web. Khi thay ảnh, cập nhật ghi chú nguồn cạnh bộ ảnh. Ảnh mang thông tin cần mô tả được nội dung bằng ngôn ngữ đang hiển thị. Ảnh nền trang trí và icon đặt cạnh nhãn có thể để trình đọc màn hình bỏ qua.

## Điều hướng chân trang

| Ngữ cảnh | Nhấn logo | Liên kết theo vai trò |
| --- | --- | --- |
| Trang công khai | Home công khai | Địa điểm, bảng giá và trợ giúp |
| Customer | `/customer/dashboard` | Thuê ô kho, kho của tôi, hóa đơn, gửi yêu cầu |
| Staff | `/staff/dashboard` | Tổng quan, lịch trực và kiểm tra kho |
| Trợ giúp khi đã đăng nhập | Dashboard theo quyền tài khoản | Giữ các liên kết của vai trò hiện tại |
| Manager, Operations, Admin | Dashboard quản trị dùng bố cục riêng | Trang trợ giúp dùng chung trả về dashboard theo quyền |

Trong portal, số điện thoại dùng `tel:` và liên hệ qua email dùng `mailto:`. Khi kiểm tra một thay đổi điều hướng, mở Trợ giúp từ dashboard rồi nhấn logo để kiểm tra cả chiều quay về.

## Thành phần và chuyển động

- Nút chính nền than, chữ trắng; mũi tên đi cùng CTA khi phù hợp. Hover đổi nâu than, nhấn dịch nhẹ; thời gian 160–220ms.
- Nút phụ nền kem/ấm, viền mảnh, chữ than. Không dùng nhiều nút chính cạnh nhau cho cùng một quyết định.
- Card vuông hoặc bo nhẹ 4–6px, viền mảnh; tránh shadow dày và pill cho khối dữ liệu.
- Input có label rõ, focus rust, disabled vẫn dễ nhận ra. Không ẩn lỗi validation để giữ bố cục đẹp.
- Icon mới dùng Lucide nét 1.7–2px; Home/House, Pricing/Coins, Locations/MapPin. Customer thêm Package, CalendarPlus, KeyRound, Headset. Biểu tượng trang trí `aria-hidden`.
- Bộ chọn ngôn ngữ dạng cờ giống Home, giữ tên ngôn ngữ và điều khiển bàn phím. Customer/Staff giữ account menu để xem hồ sơ và đăng xuất.
- Navbar công khai: desktop 21px/700, icon 21px; tablet 16px/700 để tránh đè logo, mobile 19px/700 trong hàng menu cuộn ngang.
- Dialog có backdrop, Escape, click ngoài, focus trap và trả focus về nút mở. Đóng mờ/dịch 180ms; reduced-motion tắt chuyển động.
- Snowflake trang trí chỉ dành cho loại kho đông lạnh; không dùng tuyết làm dấu hiệu thành công hoặc kho còn trống.

## Home là mẫu gốc

1. Hero tràn ngang và chiếm viewport đầu, navbar overlay ở đầu trang desktop. Ba ảnh kho tông ấm; tiêu đề trắng, đậm, không dấu chấm cuối nhưng giữ dấu chấm giữa câu. “What we can store” nằm sau khi cuộn.
2. Điều hướng công khai: Home, Pricing, Locations kèm icon; logo giữa; cờ và CTA “Đặt kho ngay” bên phải. Không có Case Study hoặc icon account công khai.
3. Nội dung lưu trữ chia nhóm rõ, khoảng cách thoáng; ảnh phải đúng ngữ cảnh container/kho, không ảnh phòng khách đơn thuần.
4. Giới thiệu dùng ảnh kho tràn ngang; chiều cao tính viewport trừ navbar. Logo góc phải, copy trắng và CTA bên trái. Keyword đổi mỗi 4 giây, không đổi cả đoạn và không phụ thuộc hover.
5. Testimonial tách riêng một review, full-bleed, heading đậm. Nội dung khách cung cấp; cụm “Rẻ, tiện, chất lượng” màu ấm nổi bật. Không tạo lời chứng thực hoặc số liệu khách hàng giả.
6. Thông điệp nghiêng có ngoặc kép: “Keep what matters. Make room for what’s next.” / “Giữ điều trân quý. Thêm chỗ cho điều mới.” nằm giữa nền ấm dưới review; có CTA đặt kho.
7. Form góp ý trong khung kem trên nền ấm, hiện rõ gửi qua email; không hiển thị “đã gửi” như thể backend đã nhận.
8. Footer chữ đủ lớn, Home dùng nền than. Nút về đầu trang góc dưới phải xuất hiện khi đã cuộn.

## Pricing và Locations

- Pricing tách Kho thường/Kho đông lạnh, tab lớn. Lạnh đang chọn có chữ/gạch chân xanh và tuyết nhẹ, icon tuyết cố định; reduced-motion giữ icon tĩnh.
- Card có ảnh phù hợp 4/20/120m², nội dung công năng, giá lớn đậm màu ấm, `/tháng` nhỏ. Không lặp số cơ sở hoặc nút đặt kho dưới từng card.
- “Xem chi tiết / More details” là nút có hover/pressed. Modal có badge loại kho, kích thước, chiều cao, thể tích, tổng ô trống và từng cơ sở. Số lượng từ API, không hardcode; tổng là tổng các cơ sở trong bộ lọc, số từng cơ sở là riêng cơ sở đó.
- Giá cơ sở không ghép chung label số lượng. “Xem cơ sở” mở Locations với `facilityId`, không âm thầm chuyển sang checkout.
- CTA đặt kho trên navbar: chưa đăng nhập mở auth rồi tiếp tục Customer booking; đã đăng nhập vào luồng Customer có bảo vệ quyền.
- Locations giữ bản đồ và danh sách cơ sở nhỏ gọn. Chọn cơ sở đổi bản đồ. Không lặp “Xem bản đồ” hoặc section tiện ích dư thừa.

## Áp dụng cho các vai trò

Các biến màu gốc nằm trên :root để mọi trang và hộp thoại đều kế thừa. PortalVisualTheme quản lý phạm vi Customer, Staff và Manager. Admin và Business Operations dùng các biến chung trong management shell.

- Customer: dashboard, thuê kho, kho của tôi, hợp đồng/chi tiết đặt chỗ, billing/checkout/QR, PIN/pass, support và profile. Giữ stepper và bottom action của booking; thay màu và độ bo, không đổi validation hoặc thứ tự bước.
- Customer không có mục Pricing hoặc luồng chuyển sang bảng giá công khai. Navbar, footer và empty-state dẫn tới `/customer/booking`; `/storage` vẫn là trang Pricing công khai trên landing, không bị xóa.
- Staff: dashboard, ca làm, tra cứu/nhận kho, bảng ô kho, ticket, access events, move-out/inspection và dialog liên quan. Giữ mật độ bảng, thao tác xác nhận và màu trạng thái.
- Không đưa animation tuyết hay slideshow vào các bảng vận hành. Không ẩn trường nghiệp vụ để giống landing.
- Manager, Admin và Business Operations giữ nguyên bố cục, điều hướng và quyền thao tác.

## Bản đồ source

| Khu vực | Source |
| --- | --- |
| Hero, About, cơ sở | `frontend/src/components/HomeSections.jsx` |
| Review và góp ý | `HomeFeedback.jsx`, `HomeSuggestions.jsx` |
| Header, logo, ngôn ngữ | `Header.jsx`, `BrandLogo.jsx`, `FlagLanguageSwitcher.jsx` |
| Pricing và popup | `frontend/src/pages/StorageCatalog.jsx`, `styles/public-pricing.css` |
| Locations | `pages/Locations.jsx`, `styles/public-locations.css` |
| Font chung | `styles/system-font.css` |
| Theme portal | `components/PortalVisualTheme.jsx`, `styles/home-core-portals.css` |
| Hình thức public | `styles/public-editorial.css`, `public-about.css`, `public-auth.css` |
| Luồng đặt kho | `components/StartBookingLink.jsx`; không gộp logic booking vào theme |

CSS Genesis và Trello duy trì khả năng tương thích. Các biến màu cũ cần tham chiếu bảng màu chung.

## Checklist review trước khi push

- Build + lint; unit tests nghiệp vụ hiện có không đổi kết quả.
- Kiểm tra Customer/Staff desktop/mobile, auth có đúng role và dữ liệu API vẫn hiển thị.
- Kiểm tra chọn ngôn ngữ, icon navigation, modal/focus, tab trạng thái và nút disabled.
- Kiểm tra màu nền, nút chính và điều hướng trên Home cùng năm dashboard, kể cả khi chuyển vai trò.
- Không tạo đơn, thanh toán, check-in/out hoặc reset DB chỉ để chụp hình UI.
- Review diff toàn bộ asset/font/docs đang chưa commit, không chỉ source text. Không đưa `.local`, token, `.env` hoặc appsettings thật lên GitHub.
- Bằng chứng từng đợt nằm trong `docs/design/HOME_CORE_VALIDATION.md`; không coi build là bằng chứng đã test toàn bộ nghiệp vụ.
