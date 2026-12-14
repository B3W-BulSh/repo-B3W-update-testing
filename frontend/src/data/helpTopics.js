// Help-centre content (Vietnamese). Answers describe features that exist in the GoBox app;
// anything that depends on a business rule not fixed yet (fees, refund amounts) is left general.
// Each answer is a list of paragraphs. Ids are used in URLs: /help/:topicId#:faqId

export const SUPPORT_CONTACT = {
  phone: "0945419867",
  phoneDisplay: "0945 419 867",
  email: "hotrogobox@gmail.com",
  zalo: "https://zalo.me/0945419867",
  hours: "07:00 – 21:00 mỗi ngày",
};

export const HELP_TOPICS = [
  {
    id: "tai-khoan",
    icon: "person",
    title: "Tài khoản",
    summary: "Đăng ký, đăng nhập, mã OTP và thông tin cá nhân",
    faqs: [
      {
        id: "dang-ky",
        q: "Đăng ký tài khoản GoBox như thế nào?",
        a: [
          "Chọn “Đăng nhập” ở đầu trang này, sau đó chọn “Đăng ký ngay”.",
          "Điền họ tên, email, số điện thoại, số CCCD và mật khẩu, đồng ý điều khoản rồi nhấn “Đăng ký”. GoBox gửi mã OTP 6 số tới email của bạn — nhập mã này để kích hoạt tài khoản.",
          "Nếu thấy nút Google, bạn cũng có thể dùng tài khoản Google để đăng ký.",
        ],
      },
      {
        id: "khong-nhan-otp",
        q: "Tôi không nhận được mã OTP thì phải làm sao?",
        a: [
          "Kiểm tra hộp thư Spam/Quảng cáo và chắc chắn email đã nhập đúng.",
          "Chờ hết thời gian đếm ngược rồi nhấn “Gửi lại mã”. Nếu vẫn không nhận được, hãy gọi hotline hoặc gửi email cho GoBox để được hỗ trợ.",
        ],
      },
      {
        id: "khong-dang-nhap",
        q: "Tại sao tôi không đăng nhập được?",
        a: [
          "Kiểm tra lại email, mật khẩu và phím Caps Lock. Nếu hệ thống báo tài khoản chưa kích hoạt, hãy chọn “Nhập mã OTP” để hoàn tất kích hoạt.",
          "Nếu bạn quên mật khẩu, hiện tại vui lòng liên hệ hotline hoặc email GoBox để được hỗ trợ khôi phục.",
        ],
      },
      {
        id: "google-bo-sung",
        q: "Đăng nhập bằng Google có cần bổ sung thông tin không?",
        a: [
          "Có. Để đặt kho và làm thủ tục nhận kho, tài khoản cần có số điện thoại và số CCCD. Nếu tài khoản Google của bạn chưa có, hệ thống sẽ nhắc bạn cập nhật trong “Hồ sơ cá nhân”.",
        ],
      },
      {
        id: "doi-thong-tin",
        q: "Tôi muốn thay đổi thông tin cá nhân?",
        a: ["Đăng nhập, mở menu tài khoản ở góc phải và chọn “Hồ sơ cá nhân” để cập nhật thông tin hoặc đổi mật khẩu."],
      },
    ],
  },
  {
    id: "dat-kho",
    icon: "warehouse",
    title: "Đặt thuê kho",
    summary: "Chọn kích thước, đặt chỗ, giữ chỗ và hủy đơn",
    faqs: [
      {
        id: "chon-kich-thuoc",
        q: "Tôi nên chọn kho kích thước nào?",
        a: [
          "Vào “Bảng giá”, chọn địa chỉ và loại kho thường hoặc kho lạnh. So sánh diện tích, kích thước và giá thuê theo tháng của các kho còn trống.",
          "Đo món đồ lớn nhất và chừa một lối đi nếu bạn thường xuyên lấy hàng. Nếu cần kho lớn hơn, hãy liên hệ GoBox để được tư vấn.",
        ],
      },
      {
        id: "cach-dat",
        q: "Đặt thuê kho như thế nào?",
        a: [
          "Vào “Thuê ô kho”, chọn cơ sở và loại kho. Khi đặt chỗ, chọn ngày bắt đầu, thời hạn thuê và khai báo hàng dự kiến gửi.",
          "Ở bước “Kiểm tra & thanh toán”, kiểm tra thông tin kho, phí và số tiền cần trả trước khi quét mã QR. Khi thanh toán được xác nhận, mở “Kho của tôi” để xem hợp đồng.",
        ],
      },
      {
        id: "giu-cho",
        q: "Đơn đặt chưa thanh toán được giữ chỗ bao lâu?",
        a: [
          "Xem thời gian còn lại ở mục “Hạn thanh toán” trên trang QR. Nếu hết hạn, kiểm tra trạng thái đơn trước khi chuyển tiền hoặc đặt lại.",
        ],
      },
      {
        id: "huy-dat",
        q: "Tôi có thể hủy đơn đặt kho không?",
        a: [
          "Nếu chưa chuyển tiền, chọn “Hủy giữ chỗ” trên trang thanh toán QR. Nếu đã thanh toán, mở “Kho của tôi” và chọn “Hủy trước ngày nhận kho” nếu có. Kiểm tra khoản hoàn dự kiến trước khi xác nhận.",
        ],
      },
    ],
  },
  {
    id: "thanh-toan",
    icon: "payments",
    title: "Thanh toán & hóa đơn",
    summary: "VietQR, tiền cọc, hóa đơn và lịch sử thanh toán",
    faqs: [
      {
        id: "phuong-thuc",
        q: "GoBox hỗ trợ hình thức thanh toán nào?",
        a: [
          "Quét mã VietQR trên phiếu thanh toán bằng ứng dụng ngân hàng. Giữ nguyên số tiền và nội dung chuyển khoản để GoBox đối soát tự động.",
        ],
      },
      {
        id: "chua-cap-nhat",
        q: "Tôi đã chuyển khoản nhưng đơn chưa được cập nhật?",
        a: [
          "Trang thanh toán tự cập nhật khi hệ thống nhận được tiền, thường trong vài phút. Nếu tài khoản đã bị trừ tiền, đừng chuyển lần nữa. Gửi yêu cầu hỗ trợ kèm mã đặt chỗ và biên lai giao dịch nếu đơn vẫn chưa cập nhật.",
        ],
      },
      {
        id: "tien-coc",
        q: "Tiền đặt cọc được xử lý như thế nào?",
        a: [
          "Khi thuê kho, bạn đóng một khoản đặt cọc. Khi trả kho, tiền cọc được hoàn lại sau khi trừ các khoản phát sinh (nếu có) theo kết quả kiểm tra kho.",
        ],
      },
      {
        id: "xem-hoa-don",
        q: "Xem hóa đơn và lịch sử thanh toán ở đâu?",
        a: ["Mở “Hóa đơn & thanh toán” trong menu tài khoản để xem hóa đơn chưa thanh toán và lịch sử các lần thanh toán."],
      },
    ],
  },
  {
    id: "nhan-kho",
    icon: "key",
    title: "Nhận kho & bàn giao",
    summary: "Thủ tục nhận kho, giấy tờ và biên bản bàn giao",
    faqs: [
      {
        id: "thu-tuc",
        q: "Thủ tục nhận kho gồm những gì?",
        a: [
          "Đến cơ sở GoBox theo ngày đã chọn, mang theo email xác nhận đặt kho và CCCD.",
          "Nhân viên kiểm tra giấy tờ và bàn giao kho. Mã PIN 6 số chỉ được kích hoạt sau khi hoàn tất bàn giao.",
        ],
      },
      {
        id: "bien-ban",
        q: "Xem biên bản bàn giao ở đâu?",
        a: ["Biên bản bàn giao được lưu trong chi tiết hợp đồng thuê tại “Kho của tôi”."],
      },
      {
        id: "gio-hoat-dong",
        q: "Giờ hoạt động của cơ sở GoBox?",
        a: ["Xem địa chỉ ở mục “Địa điểm kho”. Để xác nhận giờ nhận hoặc trả kho tại cơ sở, gọi GoBox trong khung giờ hỗ trợ từ 07:00 đến 21:00 mỗi ngày."],
      },
    ],
  },
  {
    id: "ma-pin",
    icon: "pin",
    title: "Mã PIN & ra vào kho",
    summary: "Mã PIN, đổi mã, người được ủy quyền, lịch sử ra vào",
    faqs: [
      {
        id: "xem-pin",
        q: "Xem và đổi mã PIN mở kho ở đâu?",
        a: ["Trong “Kho của tôi”, chọn kho rồi mở “PIN & chia sẻ”. Nhấn biểu tượng mắt để xem mã PIN hiện tại. Để đổi mã, chọn “Tạo mã PIN mới”, nhập mã hiện tại và mã mới gồm 6 số."],
      },
      {
        id: "nguoi-uy-quyen",
        q: "Người thân có thể ra vào kho của tôi không?",
        a: ["Mở “Kho của tôi”, chọn kho rồi vào “PIN & chia sẻ” để quản lý người được cấp quyền. Không gửi mã PIN cá nhân cho người khác."],
      },
      {
        id: "pin-bi-khoa",
        q: "Tại sao mã PIN của tôi bị tạm khóa?",
        a: [
          "Kiểm tra xem bạn đã nhận bàn giao kho chưa và hợp đồng có quá hạn không. Nếu quyền ra vào bị tạm khóa, liên hệ cơ sở để kiểm tra.",
          "Nếu đang ở cơ sở và không thể mở kho, hãy gọi GoBox hoặc gửi yêu cầu khẩn cấp kèm mã kho. Không ghi mã PIN trong yêu cầu.",
        ],
      },
      {
        id: "lich-su",
        q: "Tôi có xem được lịch sử ra vào kho không?",
        a: ["Để kiểm tra một lượt ra vào, hãy gửi yêu cầu cho GoBox, ghi rõ mã kho và khoảng thời gian cần kiểm tra."],
      },
    ],
  },
  {
    id: "gia-han",
    icon: "event_repeat",
    title: "Gia hạn & trả kho",
    summary: "Gia hạn hợp đồng, quá hạn, trả kho và hoàn cọc",
    faqs: [
      {
        id: "gia-han",
        q: "Gia hạn hợp đồng thuê kho như thế nào?",
        a: ["Vào “Kho của tôi”, chọn hợp đồng sắp hết hạn và chọn gia hạn. Thanh toán hóa đơn gia hạn để hoàn tất."],
      },
      {
        id: "qua-han",
        q: "Điều gì xảy ra nếu tôi quá hạn thanh toán?",
        a: [
          "Hệ thống hiển thị cảnh báo quá hạn và tạm khóa mã PIN mở kho. Hợp đồng quá hạn kéo dài sẽ được xử lý theo quy định của GoBox — hãy thanh toán hoặc liên hệ sớm để tránh phát sinh.",
        ],
      },
      {
        id: "tra-kho",
        q: "Tôi muốn trả kho?",
        a: [
          "Vào “Kho của tôi”, chọn kho rồi nhấn “Trả kho”. Làm theo hướng dẫn để gửi yêu cầu. Sau khi kiểm tra kho, nhân viên sẽ xác định các khoản phát sinh nếu có.",
        ],
      },
      {
        id: "hoan-coc",
        q: "Tôi nhận lại tiền cọc bằng cách nào?",
        a: ["Mở “Hoàn cọc và trả kho”. Khi được yêu cầu, chọn ngân hàng, nhập số tài khoản và tên chủ tài khoản, rồi nhấn “Gửi STK nhận hoàn cọc”. Theo dõi trạng thái chuyển khoản ngay tại đây."],
      },
    ],
  },
  {
    id: "chuyen-kho",
    icon: "swap_horiz",
    title: "Đổi / chuyển kho",
    summary: "Đổi sang kho khác kích thước hoặc cơ sở khác",
    faqs: [
      {
        id: "yeu-cau-chuyen",
        q: "Tôi muốn đổi sang kho khác?",
        a: [
          "Trong “Kho của tôi”, chọn kho đang thuê rồi nhấn “Chuyển kho”. Kiểm tra các lựa chọn và chi phí hiển thị trước khi gửi yêu cầu.",
          "Nếu cần thay đổi yêu cầu đã gửi, liên hệ GoBox và cung cấp mã hợp đồng.",
        ],
      },
    ],
  },
  {
    id: "su-co",
    icon: "support_agent",
    title: "Sự cố & yêu cầu hỗ trợ",
    summary: "Gửi yêu cầu, mức khẩn cấp và theo dõi xử lý",
    faqs: [
      {
        id: "gui-yeu-cau",
        q: "Gửi yêu cầu hỗ trợ như thế nào?",
        a: [
          "Đăng nhập và chọn “Gửi yêu cầu” ở góc phải trang hỗ trợ. Chọn ô kho, phân loại vấn đề, mức ưu tiên, mô tả chi tiết và đính kèm hình ảnh nếu có.",
        ],
      },
      {
        id: "khan-cap",
        q: "Khi nào nên chọn mức “Khẩn cấp”?",
        a: [
          "Chọn “Khẩn cấp” khi bạn không thể ra vào kho, nghi ngờ kho bị xâm nhập hoặc đồ đạc có nguy cơ hư hỏng. Với trường hợp gấp, hãy gọi thêm hotline để được xử lý nhanh nhất.",
        ],
      },
      {
        id: "theo-doi",
        q: "Theo dõi yêu cầu đã gửi ở đâu?",
        a: [
          "Chọn “Gửi yêu cầu” để mở trang hỗ trợ trong tài khoản. Lọc danh sách theo trạng thái và mở từng yêu cầu để xem cập nhật.",
        ],
      },
      {
        id: "do-hu-hong",
        q: "Đồ đạc của tôi bị hư hỏng thì làm gì?",
        a: [
          "Gửi yêu cầu hỗ trợ kèm hình ảnh hiện trạng càng sớm càng tốt. GoBox sẽ kiểm tra và phản hồi theo quy định hiện hành.",
        ],
      },
    ],
  },
];

// Questions shown on the help-centre front page.
export const POPULAR = [
  ["tai-khoan", "dang-ky"],
  ["dat-kho", "cach-dat"],
  ["thanh-toan", "phuong-thuc"],
  ["nhan-kho", "thu-tuc"],
  ["ma-pin", "pin-bi-khoa"],
  ["gia-han", "tra-kho"],
];

export function findFaq(topicId, faqId) {
  const topic = HELP_TOPICS.find((t) => t.id === topicId);
  return { topic, faq: topic?.faqs.find((f) => f.id === faqId) };
}

const fold = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();

// Accent-insensitive search over questions and answers.
export function searchHelp(query, translate = (text) => text) {
  const tokenize = (text) => fold(text).match(/[a-z0-9]+/g) ?? [];
  const words = tokenize(query).filter((w) => w.length > 1);
  if (!words.length) return [];
  const results = [];
  for (const topic of HELP_TOPICS) {
    for (const faq of topic.faqs) {
      const q = tokenize(translate(faq.q));
      const a = tokenize(faq.a.map(translate).join(" "));
      const phrase = words.join(" ");
      let score = q.join(" ").includes(phrase) ? 8 : a.join(" ").includes(phrase) ? 4 : 0;
      for (const w of words) {
        if (q.includes(w)) score += 3;
        else if (a.includes(w)) score += 1;
        else if (w === words.at(-1) && [...q, ...a].some(token => token.startsWith(w))) score += 0.5;
        else { score = -1; break; }
      }
      if (score > 0) results.push({ topic, faq, score });
    }
  }
  return results.sort((x, y) => y.score - x.score).slice(0, 8);
}
