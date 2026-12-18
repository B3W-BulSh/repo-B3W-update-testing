"""English translations of the Vietnamese XML summaries in backend/SelfStorageSystem/Controllers.

Key: the summary text exactly as in the controller; value: faithful English translation.
``api_spec`` fails when a Vietnamese summary has no entry here, or when an entry no
longer matches a controller (so the table cannot drift silently).
"""

# Summaries written without diacritics are Vietnamese too; they are listed explicitly.
UNACCENTED_VI = {
    "Phan bo o kho cu the cho don dat cho.",
}

EN = {
    "Danh sách người dùng, tìm kiếm & bộ lọc nâng cao (role, status, facilityId).":
        "User list with search and advanced filters (role, status, facilityId).",
    "Chi tiết hồ sơ nhân viên / khách hàng & lịch sử đăng nhập.":
        "Employee / customer profile details and login history.",
    "Tạo tài khoản nội bộ mới cho Staff / Manager / Admin.":
        "Create a new internal account for Staff / Manager / Admin.",
    "Khóa hoặc kích hoạt tài khoản người dùng.":
        "Lock or activate a user account.",
    "Gán & cập nhật vai trò người dùng ([core].[user_roles]).":
        "Assign and update user roles ([core].[user_roles]).",
    "Gán nhân sự vào điểm kho phụ trách ([core].[staff_facility_assignments]).":
        "Assign staff to the facility they are responsible for ([core].[staff_facility_assignments]).",
    "Thu hồi điều chuyển nhân sự khỏi điểm kho.":
        "Revoke the assignment of staff to a facility.",
    "Tra cứu nhật ký kiểm toán hệ thống ([core].[audit_logs]).":
        "Look up the system audit log ([core].[audit_logs]).",
    "Xem nhật ký đăng nhập & cảnh báo các hành vi đăng nhập bất thường.":
        "View the login history and warnings about unusual login behaviour.",
    "Thống kê KPI chuỗi kho (doanh thu tổng, tỷ lệ lấp đầy toàn hệ thống).":
        "KPI statistics of the storage chain (total revenue, system-wide occupancy rate).",
    "Danh sách cơ sở (kèm số ô kho và nhân sự đang hoạt động).":
        "Facility list (with the number of units and active staff).",
    "Chi tiết cơ sở (kèm nhân sự đang gán và thống kê trạng thái ô kho).":
        "Facility details (with the assigned staff and unit status statistics).",
    "Tạo cơ sở mới.":
        "Create a new facility.",
    "Cập nhật thông tin cơ sở.":
        "Update facility information.",
    "Cập nhật nhanh trạng thái cơ sở (active / inactive / maintenance).":
        "Quick update of the facility status (active / inactive / maintenance).",
    "Tra cứu danh mục quy tắc phí hệ thống (phí vệ sinh, phạt quá hạn, phí hư hỏng).":
        "Look up the catalogue of system fee rules (cleaning fee, overdue penalty, damage fee).",
    "Thiết lập / cập nhật quy tắc tính phí toàn hệ thống hoặc theo cơ sở.":
        "Set up / update fee rules for the whole system or per facility.",
    "Khách hàng gửi thông tin tài khoản ngân hàng để nhận hoàn tiền cọc (MODULE 4).":
        "The customer submits bank account information to receive the deposit refund (MODULE 4).",
    "Danh sách khoản hoàn cọc đang chờ khách nhập STK (kể cả khi hợp đồng đã kết thúc).":
        "List of deposit refunds waiting for the customer to enter the bank account number (also when the agreement has ended).",
    "Danh sách ô kho chi tiết kỹ thuật tại cơ sở.":
        "Detailed technical list of units at the facility.",
    "Thêm mới ô kho vào hệ thống.":
        "Add a new unit to the system.",
    "Cập nhật ảnh, ghi chú, người phụ trách lượt thuê hoặc trạng thái vận hành của ô kho.":
        "Update the photo, note, person in charge of the rental or the operating status of a unit.",
    "Xóa ô kho khỏi hệ thống.":
        "Delete a unit from the system.",
    "Cập nhật tọa độ sơ đồ bản đồ kho.":
        "Update the coordinates of the unit on the storage map.",
    "Danh sách yêu cầu đổi kho của khách hàng.":
        "List of customer unit-transfer requests.",
    "Phê duyệt hoặc từ chối yêu cầu chuyển kho.":
        "Approve or reject a unit-transfer request.",
    "Danh sách nhân sự phụ trách thuộc điểm kho (Facility Staff).":
        "List of staff in charge at the facility (Facility Staff).",
    "Manager chủ động giao task/nhiệm vụ cho Staff.":
        "The Manager proactively assigns a task to a Staff member.",
    "Danh sách phụ phí hư hỏng chờ ban quản lý duyệt.":
        "List of damage surcharges waiting for management approval.",
    "Phê duyệt phụ phí hư hỏng & tự động xuất hóa đơn (invoices).":
        "Approve a damage surcharge and automatically issue an invoice.",
    "Danh sách yêu cầu hoàn cọc trả kho chờ duyệt.":
        "List of move-out deposit refund requests waiting for approval.",
    "Phê duyệt hoàn cọc theo công thức: Cọc - Hư hại - Phạt quá hạn.":
        "Approve the deposit refund by the formula: Deposit - Damage - Overdue penalty.",
    "#62: danh sách đơn đặt kho của cơ sở, mọi trạng thái (kể cả đơn đang chờ thanh toán).":
        "#62: list of the facility's reservations in every status (including reservations waiting for payment).",
    "Giám sát toàn bộ hợp đồng tại cơ sở phụ trách.":
        "Monitor all agreements at the facility in charge.",
    "Chi tiết hợp đồng, công nợ hiện tại và danh mục đồ lưu trữ.":
        "Agreement details, current receivables and the list of stored items.",
    "Chuyển đổi trực tiếp khách hàng sang ô kho khác (cùng cơ sở/tương đương) do sự cố hỏng hóc hoặc bảo trì mà không cần khách hàng tạo transfer-request.":
        "Move a customer directly to another unit (same facility / equivalent) because of a fault or maintenance, without the customer creating a transfer request.",
    "Hủy hợp đồng và hoàn tiền 100% khi kho gặp sự cố nặng và cơ sở hết sạch kho thay thế.":
        "Cancel the agreement and refund 100% when the unit has a severe fault and the facility has no replacement unit left.",
    "Danh sách kho quá hạn > 30 ngày (delinquency_cases).":
        "List of units overdue for more than 30 days (delinquency_cases).",
    "Ghi nhận niêm phong / xử lý tài sản theo quy tắc nghiệp vụ BR-REN-04.":
        "Record sealing / handling of the goods under business rule BR-REN-04.",
    "Tỷ lệ lấp đầy (Occupancy Rate), lịch check-in/out ngày, ticket sự cố và doanh thu tháng.":
        "Occupancy rate, the daily check-in/out schedule, incident tickets and the monthly revenue.",
    "Danh sách cơ sở mà Manager hiện tại được phân công quản lý (hoặc toàn bộ nếu là Admin).":
        "List of facilities the current Manager is assigned to manage (all facilities for an Admin).",
    "Biểu giá thuê ô kho tại cơ sở (áp dụng theo loại kho và thời điểm hiệu lực).":
        "Unit rental rates at the facility (applied by unit type and effective date).",
    "Đồng bộ biểu giá hàng loạt cho cơ sở theo diện tích / loại kho.":
        "Bulk synchronisation of rates for the facility by area / unit type.",
    "Tra cứu danh mục quy tắc phí chuẩn hệ thống (phí vệ sinh, quá hạn, hư hỏng).":
        "Look up the catalogue of standard system fee rules (cleaning, overdue, damage).",
    "Thiet lap / cap nhat quy tac tinh phi toan he thong hoac theo co so. Chỉ BOM được sửa biểu phí. Admin chỉ được xem.":
        "Set up / update fee rules for the whole system or per facility. Only the BOM may change the fee schedule. Admin may only view it.",
    "Danh sách chương trình khuyến mãi / voucher.":
        "List of promotion / voucher programmes.",
    "Tạo mới chiến dịch khuyến mãi / voucher cho cơ sở.":
        "Create a new promotion / voucher campaign for a facility.",
    "Kích hoạt hoặc tạm ngưng chương trình khuyến mãi.":
        "Activate or suspend a promotion programme.",
    "Danh sách nhân viên (Staff) thuộc cơ sở của Manager phụ trách.":
        "List of staff members at the facility the Manager is in charge of.",
    "Manager tạo mới tài khoản Staff tại cơ sở mình quản lý.":
        "The Manager creates a new Staff account at the facility they manage.",
    "Manager cập nhật thông tin nhân viên tại cơ sở.":
        "The Manager updates staff information at the facility.",
    "Manager bật/tắt trạng thái hoạt động (Active/Inactive) của nhân viên tại cơ sở.":
        "The Manager switches the activity status (Active/Inactive) of a staff member at the facility.",
    "Danh sách khách hàng đang có hợp đồng hoặc đặt chỗ tại cơ sở của Manager.":
        "List of customers with an agreement or reservation at the Manager's facility.",
    "Hàng đợi Ticket sự cố cơ sở gửi về cho Manager.":
        "Queue of incident tickets the facility sends to the Manager.",
    "Manager tạo ticket sự cố/hỗ trợ mới tại cơ sở và tùy chọn giao việc ngay cho Staff.":
        "The Manager creates a new incident/support ticket at the facility and may assign it to a Staff member at once.",
    "Manager phân công nhân viên xử lý Ticket sự cố.":
        "The Manager assigns a staff member to handle an incident ticket.",
    "Gửi phản hồi hoặc ghi chú nội bộ của quản lý.":
        "Send a reply or an internal management note.",
    "Lấy danh sách đề xuất phụ phí của một ticket cụ thể cho Manager duyệt.":
        "Get the list of surcharge proposals of a given ticket for the Manager to review.",
    "Manager đóng Ticket sự cố sau khi đã xử lý xong (Resolved -> Closed).":
        "The Manager closes the incident ticket after it has been handled (Resolved -> Closed).",
    "Danh sách hợp đồng sắp hết hạn hoặc có yêu cầu trả kho chờ Manager phân công nghiệm thu.":
        "List of agreements about to expire or with a move-out request waiting for the Manager to assign an inspection.",
    "Manager phân công nhân viên kiểm tra nghiệm thu trả kho.":
        "The Manager assigns a staff member to inspect the move-out.",
    "Danh sách các khoản hoàn cọc tại cơ sở (bao gồm thông tin ngân hàng của khách và trạng thái chuyển khoản).":
        "List of deposit refunds at the facility (including the customer's bank information and the transfer status).",
    "Facility Manager trực tiếp xác nhận đã chuyển khoản ngân hàng hoàn cọc cho khách ngoài đời thực.":
        "The Facility Manager confirms that the deposit refund was transferred to the customer by bank transfer in real life.",
    "Lấy thông tin cơ sở kho mà nhân viên đang được phân công làm việc.":
        "Get the information of the facility the staff member is assigned to.",
    "Lấy danh sách & sơ đồ tất cả ô kho tại cơ sở của Staff (lọc theo trạng thái, loại kho, kích thước).":
        "Get the list and map of all units at the Staff member's facility (filter by status, unit type, size).",
    "Xem chi tiết 1 ô kho cụ thể (kích thước, giá thuê, tình trạng hiện tại, thông tin hợp đồng đang thuê).":
        "View the details of one unit (size, rent, current condition, information of the agreement renting it).",
    "Cập nhật trạng thái vật lý của ô kho (available, under_maintenance, cleaning, damaged...).":
        "Update the physical status of a unit (available, under_maintenance, cleaning, damaged...).",
    "[VÔ HIỆU HÓA] Bỏ tính năng tạo đơn thuê kho trực tiếp tại quầy của Staff. Khách hàng bắt buộc đặt trực tuyến.":
        "[DISABLED] The feature of creating a rental order directly at the counter by Staff is removed. Customers must book online.",
    "Lấy danh sách các Ticket liên quan đến vận hành/logistics tại cơ sở (Dọn kho, sửa chữa, kiểm tra hư hại, hỗ trợ khách).":
        "Get the list of tickets about operations/logistics at the facility (unit cleaning, repair, damage inspection, customer support).",
    "Staff hoặc lễ tân báo sự cố kho lúc Check-in tạo Ticket khẩn cấp đẩy lên Manager điều phối.":
        "Staff or the receptionist reports a unit incident at check-in, creating an urgent ticket that is pushed up to the Manager for coordination.",
    "Staff nhận xử lý Ticket (hoặc xem Ticket đã được hệ thống/Manager gán cho mình).":
        "Staff takes a ticket (or views a ticket the system/Manager has assigned to them).",
    "Staff gửi phản hồi hoặc ghi chú nội bộ cho Ticket.":
        "Staff sends a reply or an internal note on the ticket.",
    "(Tùy chọn) Nếu lúc đi dọn kho hoặc sửa chữa phát hiện khách làm hỏng đồ/bẩn kho -> Staff chụp ảnh và đề xuất phí phạt/phí vệ sinh gửi Manager duyệt trừ cọc.":
        "(Optional) If during cleaning or repair the Staff finds that the customer damaged items or dirtied the unit, the Staff takes photos and proposes a penalty/cleaning fee for the Manager to approve and deduct from the deposit.",
    "Staff hoàn tất công việc (dọn xong / sửa xong). Lưu ý: Nếu đây là ticket \"Dọn vệ sinh/Sửa chữa ô kho\", khi Staff bấm complete, hệ thống tự động mở khóa ô kho đó từ Maintenance/Cleaning về lại Available để bán tiếp!":
        "Staff completes the work (cleaning done / repair done). Note: for a \"Unit cleaning/repair\" ticket, when Staff presses complete the system automatically moves that unit from Maintenance/Cleaning back to Available so it can be sold again.",
    "Danh sách yêu cầu trả kho (Move-out requests) theo ngày và cơ sở.":
        "List of move-out requests by date and facility.",
    "Nhân viên nghiệm thu trả kho (Move-out inspection).":
        "Staff inspects the move-out (move-out inspection).",
    "Danh sách ô kho theo cơ sở cho Staff.":
        "List of units by facility for Staff.",
    "Danh sách nhiệm vụ của nhân viên tại cơ sở.":
        "List of the staff member's tasks at the facility.",
    "Cập nhật tiến độ hoặc trạng thái nhiệm vụ.":
        "Update the progress or status of a task.",
    "Tra cứu đặt chỗ (reservation lookup).":
        "Reservation lookup.",
    "Phan bo o kho cu the cho don dat cho.":
        "Allocate a specific unit to a reservation.",
    "Tạo biên bản bàn giao kho (Handover).":
        "Create the unit handover record (Handover).",
    "Danh sách hợp đồng quá hạn tại cơ sở.":
        "List of overdue agreements at the facility.",
    "Khóa quyền truy cập cửa đối với hợp đồng quá hạn nợ.":
        "Lock door access for an agreement that is overdue with a debt.",
    "Tạo yêu cầu bảo trì / sửa chữa ô kho.":
        "Create a unit maintenance / repair request.",
    "Staff kiểm tra thực tế sự cố và gửi báo cáo (Resolved hoặc Severe_Need_Relocation).":
        "Staff checks the incident on site and submits a report (Resolved or Severe_Need_Relocation).",
    "Danh sách nhiệm vụ kiểm tra/nghiệm thu ô kho (Move-out / Check-out) của Staff tại cơ sở.":
        "List of the Staff member's unit inspection tasks (Move-out / Check-out) at the facility.",
    "Staff gửi biên bản nghiệm thu hiện trạng ô kho (0đ, hỏng trong cọc, hoặc hỏng vượt cọc).":
        "Staff submits the unit condition inspection record (0 VND, damage within the deposit, or damage exceeding the deposit).",
    "Danh sách chờ hoàn cọc tại cơ sở (bao gồm hoàn tiền mặt tại quầy hoặc thông tin bank khách đã nhập).":
        "List of deposit refunds waiting at the facility (including cash refund at the counter or the bank information the customer entered).",
    "Staff (hoặc Manager) xác nhận chi trả tiền mặt trực tiếp tại quầy cho khách hàng. Chỉ thực hiện khi khách nhận tiền mặt tại quầy (chưa chuyển sang luồng Manager chuyển khoản ngân hàng).":
        "Staff (or Manager) confirms the cash payment made directly to the customer at the counter. Only used when the customer receives cash at the counter (not yet moved to the flow where the Manager makes a bank transfer).",
    "[Legacy Fallback] Xác nhận chi trả hoàn cọc. LƯU Ý: Nếu paymentMethod là bank_transfer, hệ thống từ chối (403 Forbidden) vì luồng chuyển khoản do Facility Manager trực tiếp thực hiện ngoài đời thực.":
        "[Legacy Fallback] Confirm the deposit refund payment. NOTE: if paymentMethod is bank_transfer the system rejects it (403 Forbidden) because the bank-transfer flow is done by the Facility Manager directly in real life.",
}


def english(summary: str) -> str:
    """The English text of a controller summary; raises KeyError for an untranslated Vietnamese one."""
    if not summary:
        return ""
    if summary in EN:
        return EN[summary]
    if summary.isascii() and summary not in UNACCENTED_VI:
        return summary
    raise KeyError(f"no English translation for controller summary: {summary!r}")
