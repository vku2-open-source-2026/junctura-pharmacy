<!-- SPDX-FileCopyrightText: 2026 Junctura Contributors -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# Nhật ký thay đổi

Tài liệu này ghi lại mọi thay đổi đáng chú ý của Junctura Pharmacy. Cách trình bày
tuân theo [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Số phiên bản tuân theo
[Semantic Versioning](https://semver.org/).

## Unreleased

- Use health-contracts 3.0.0 for text-only FHIR prescriptions, registry-based allergy checks, and MedicationDispense reporting to the issuing hospital.

## 0.6.0

- Phát hành thành phần này theo phiên bản chung của Junctura Suite.
- Đưa đầy đủ thông báo giấy phép của các thư viện dùng trên trình duyệt và của phông chữ vào bản dựng ứng dụng. Kiểm tra các thông báo này trong image chạy ứng dụng.

## 0.3.1

- Bổ sung tài liệu về xác minh đơn thuốc. Đóng gói giấy phép phông chữ cùng các tài nguyên dành cho trình duyệt.

- Kiểm tra lại trạng thái đồng ý trong nền khi người bệnh rút lại sự đồng ý hoặc khi kết nối lại. Giữ các bản nháp phát thuốc.
- Chọn lô phát thuốc theo hàm lượng. Ghi dữ liệu tồn kho và phát thuốc theo tuần tự. Yêu cầu nhập số lượng kiểm đếm thực tế.
- In phiếu sau khi phát thuốc. Giữ dữ liệu đã nhập để xác minh khi chưa có sự đồng ý.
- Chỉ tính mỗi đơn thuốc một lần mỗi ngày. Đồng bộ tổng số đơn chưa có sự đồng ý giữa các màn hình.
- Hiển thị dấu cộng hoặc trừ cho các điều chỉnh tồn kho. Yêu cầu xác nhận khi xuất hủy. Từ chối ngày hết hạn đã qua. Thông báo khi lưu thành công.
- Đặt nút từ chối cạnh nút phát thuốc. Làm nổi bật phần xác nhận dị ứng nghiêm trọng.
- Bỏ mã định danh người bệnh khỏi phản hồi xác minh.

## [0.3.0] - 2026-12-04

- Hiển thị liên kết truy xuất nguồn gốc trong phần chi tiết phát thuốc và từ chối khi có cấu hình.
- Hiển thị ngay thông báo “Người bệnh vừa rút lại sự đồng ý” trên màn hình xác minh. Sự kiện được truyền từ `GET /v1/events` của DX-OS qua proxy mới `GET /api/events/consents`.

## [0.2.1] - 2026-12-01

- Làm rõ mô hình Tầng 1/2/3 trong README. Thêm bước kiểm tra `check:storage` để ngăn lưu dữ liệu ứng dụng cục bộ.

## [0.2.0] - 2026-12-01

### Thêm mới

- Tạo khung ứng dụng cho phép nhân viên nhà thuốc đăng nhập qua Junctura.
- Gọi năng lực `prescription-verify` và `allergy-list` qua Junctura.
- API xác minh đơn thuốc bằng QR hoặc mã đơn nhập tay, kèm kiểm tra dị ứng.
- API phát thuốc theo lô, từ chối có lý do và lịch sử lưu ở kho bản ghi của Junctura.
- Giao diện xác minh, hiển thị dị ứng, phát hoặc từ chối đơn và xem lịch sử.
- Dockerfile, `.dockerignore` và hướng dẫn chạy bằng Docker.
- Kho thuốc theo lô (sổ nhập, cảnh báo sắp hết và sắp hết hạn, nhập lô, `npm run seed:stock`).
- Nhật ký các lần gọi Junctura, không lưu thông tin người bệnh.

- Cảnh báo khi thuốc khớp với thông tin dị ứng theo tên hoặc nhóm dị ứng. Yêu cầu ghi lý do nếu vẫn phát thuốc.
- Thêm trang Hôm nay và trang giới thiệu hoàn chỉnh. Cho phép quét QR bằng camera (thêm `jsqr`). Hiển thị hướng dẫn khi chưa có dữ liệu.
- Cho phép chọn lô từ kho. Hiển thị hộp thoại xác nhận trước khi phát thuốc. Thêm nhật ký thao tác và phiếu phát thuốc có thể in.
- Cho phép xuất hủy, kiểm kê, xem tồn kho theo thuốc, tìm kiếm và lọc. Hỗ trợ báo cáo theo khoảng ngày, xuất CSV và cài đặt ngưỡng tồn kho.
- Tìm nhanh trong toàn ứng dụng. Hiển thị mã đơn bằng IdChip.
- SECURITY.md, CODE_OF_CONDUCT.md, THIRD-PARTY.md.

### Thay đổi

- Yêu cầu Junctura DX-OS 0.3.0. Hai phiên bản gói 0.0.0 và 0.1.0 chưa từng được phát hành hay gắn thẻ.
- Nâng cấp lên Junctura DX-OS 0.3.0. Danh sách bản ghi dùng con trỏ phân trang v2. Thao tác nối thêm bản ghi gửi khóa chống ghi trùng. Khi gọi năng lực thất bại, hệ thống nhận diện các mã về sự đồng ý và giới hạn tần suất của bản 0.3.

### Sửa lỗi

- Không cho phát thuốc từ lô đã hết hạn.
