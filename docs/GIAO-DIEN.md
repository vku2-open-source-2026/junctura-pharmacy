<!-- SPDX-FileCopyrightText: 2026 Junctura Contributors -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# Giao diện Pharmacy

Các ảnh chụp dùng dữ liệu giả lập. Xem [cách nạp dữ liệu mẫu](DEMO.md#nạp-kho-và-lịch-sử-mẫu).

## Xác minh đơn

Màn hình hiển thị trạng thái, nguồn dữ liệu của đơn và dị ứng đã ghi nhận. Khi không lấy được dữ liệu dị ứng, Pharmacy nhắc dược sĩ hỏi người bệnh. Khi vẫn phát thuốc có cảnh báo dị ứng, dược sĩ phải ghi lý do. Cảnh báo hỗ trợ đánh giá chuyên môn của dược sĩ.

![Xác minh đơn và cảnh báo dị ứng](screenshots/01-verify.png)

## Hôm nay

Tổng quan theo giờ Việt Nam đếm các đơn đã phát, đã từ chối, bị chặn vì chưa đồng thuận và đã phát dù trùng dị ứng. Mục **Cần xử lý** dẫn tới lô cần chú ý hoặc đơn bị chặn. Danh sách bên cạnh hiển thị các giao dịch gần đây. Nếu chỉ một phần dữ liệu không tải được, cảnh báo xuất hiện ở phần đó.

![Tổng quan và các việc cần xử lý](screenshots/02-today.png)

## Báo cáo

Chọn nhanh 7, 30 hoặc 90 ngày, hoặc đặt khoảng ngày tối đa 92 ngày. Báo cáo có số đơn phát và từ chối theo ngày, thuốc phát nhiều nhất, lý do và tỷ lệ từ chối, số lần phát dù trùng dị ứng và số đơn bị chặn vì thiếu đồng thuận. Các biểu đồ có bảng đi kèm. CSV dùng UTF-8 kèm BOM để hiển thị tiếng Việt trong Excel và chỉ chứa dữ liệu tổng hợp.

![Báo cáo phát và từ chối](screenshots/03-reports.png)

## Kho

Xem theo lô hoặc gộp theo thuốc, tìm không dấu và lọc theo trạng thái. Tồn kho được tính từ số đã nhập, số đã phát và mức điều chỉnh do xuất hủy hoặc kiểm kê. Khi phát, giao diện ưu tiên lô phù hợp còn đủ hàng và hết hạn sớm nhất. Các cảnh báo kho gồm sắp hết, hết hàng, sắp hết hạn và đã hết hạn. Cài đặt cho phép đổi ngưỡng sắp hết và sắp hết hạn.

![Tồn kho và cảnh báo theo lô](screenshots/04-stock.png)

## Lịch sử

Lọc theo kết quả, tìm theo mã đơn hoặc tên thuốc và mở giao dịch để xem chi tiết. Mã đơn dài được rút còn sáu ký tự cuối trên giao diện, còn nút sao chép giữ mã đầy đủ.

![Lịch sử phát và từ chối](screenshots/05-history.png)

## Lần chia sẻ dữ liệu

Màn hình này hiển thị năng lực đã gọi, kết quả, mã đơn và dược sĩ thực hiện. Ảnh dưới dùng tên cũ **Nhật ký Junctura**.

![Nhật ký các lần gọi Junctura](screenshots/06-junctura-log.png)

## Phiếu phát thuốc và điện thoại

Phiếu in ghi lý do nếu phát thuốc trùng dị ứng. Khi dùng điện thoại, dược sĩ có thể mở camera để quét QR.

<table>
  <tr>
    <td width="75%"><img src="screenshots/07-slip.png" alt="Phiếu phát thuốc"></td>
    <td width="25%"><img src="screenshots/08-verify-phone.png" alt="Xác minh đơn trên điện thoại"></td>
  </tr>
</table>
