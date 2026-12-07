<!-- SPDX-FileCopyrightText: 2026 Junctura Contributors -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# Giao diện Pharmacy

Ảnh chụp màn hình dùng dữ liệu giả lập. Xem [cách nạp dữ liệu mẫu](DEMO.md#nạp-kho-và-lịch-sử-mẫu).

## Xác minh đơn

Màn hình cho biết trạng thái và nguồn dữ liệu của đơn, cùng các dị ứng đã ghi nhận. Nếu không lấy được dữ liệu dị ứng, Pharmacy nhắc dược sĩ hỏi người bệnh. Cảnh báo giúp dược sĩ đánh giá đơn. Nếu vẫn phát thuốc có cảnh báo dị ứng, dược sĩ phải ghi lý do.

![Xác minh đơn và cảnh báo dị ứng](screenshots/01-verify.png)

## Hôm nay

Màn hình tổng hợp theo giờ Việt Nam. Dược sĩ xem được số đơn đã phát, đã từ chối, bị chặn vì chưa đồng thuận và đã phát dù trùng dị ứng. Từ mục **Cần xử lý**, dược sĩ có thể mở lô cần chú ý hoặc đơn bị chặn. Danh sách bên cạnh hiển thị các giao dịch gần đây. Nếu chỉ một phần dữ liệu không tải được, màn hình hiện cảnh báo ngay ở phần đó.

![Tổng quan và các việc cần xử lý](screenshots/02-today.png)

## Báo cáo

Bạn có thể chọn nhanh 7, 30 hoặc 90 ngày. Nếu tự chọn khoảng ngày, giới hạn là 92 ngày. Báo cáo cho biết số đơn đã phát và đã từ chối theo ngày, thuốc được phát nhiều nhất, lý do và tỷ lệ từ chối. Báo cáo cũng đếm số lần phát thuốc dù trùng dị ứng và số đơn bị chặn vì chưa đồng thuận. Các biểu đồ có bảng đi kèm. Tệp CSV chỉ chứa dữ liệu tổng hợp và dùng UTF-8 kèm BOM để Excel hiển thị được tiếng Việt.

![Báo cáo phát và từ chối](screenshots/03-reports.png)

## Kho

Bạn có thể xem tồn kho theo lô hoặc gộp theo thuốc, tìm bằng từ khóa không dấu và lọc theo trạng thái. Pharmacy tính tồn kho dựa trên số lượng đã nhập, số lượng đã phát và các điều chỉnh do xuất hủy hoặc kiểm kê. Khi phát thuốc, giao diện ưu tiên lô hết hạn sớm nhất trong số các lô phù hợp và còn đủ hàng. Màn hình cảnh báo khi thuốc sắp hết, hết hàng, sắp hết hạn hoặc đã hết hạn. Bạn có thể đổi ngưỡng cảnh báo sắp hết hàng và sắp hết hạn trong phần cài đặt.

![Tồn kho và cảnh báo theo lô](screenshots/04-stock.png)

## Lịch sử

Bạn có thể lọc lịch sử theo kết quả, tìm bằng mã đơn hoặc tên thuốc rồi mở từng giao dịch để xem chi tiết. Với mã đơn dài, màn hình chỉ hiện sáu ký tự cuối. Nút sao chép vẫn lấy mã đầy đủ.

![Lịch sử phát và từ chối](screenshots/05-history.png)

## Lần chia sẻ dữ liệu

Với mỗi lần chia sẻ, màn hình cho biết năng lực đã gọi, kết quả, mã đơn và dược sĩ thực hiện. Ảnh dưới dùng tên cũ **Nhật ký Junctura**.

![Nhật ký các lần gọi Junctura](screenshots/06-junctura-log.png)

## Phiếu phát thuốc và điện thoại

Nếu dược sĩ phát thuốc trùng dị ứng, phiếu in ghi lý do. Trên điện thoại, dược sĩ có thể mở camera để quét mã QR.

<table>
  <tr>
    <td width="75%"><img src="screenshots/07-slip.png" alt="Phiếu phát thuốc"></td>
    <td width="25%"><img src="screenshots/08-verify-phone.png" alt="Xác minh đơn trên điện thoại"></td>
  </tr>
</table>
