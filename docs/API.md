<!-- SPDX-FileCopyrightText: 2026 Junctura Contributors -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# Giao diện và API Pharmacy

## Đường dẫn giao diện

| Trang | Địa chỉ |
| --- | --- |
| Trước khi đăng nhập, người dùng thấy trang chào. Sau khi đăng nhập, người dùng có thể xác minh đơn, phát thuốc hoặc từ chối phát. | `/` |
| Hôm nay | `/hom-nay` |
| Lịch sử giao dịch và trang chi tiết để in phiếu | `/lich-su`, `/lich-su/<id>` |
| Kho | `/kho` |
| Báo cáo | `/bao-cao` |
| Lần chia sẻ dữ liệu | `/nhat-ky` |
| Nhật ký thao tác | `/nhat-ky-thao-tac` |
| Cài đặt | `/cai-dat` |

Xem [ảnh và hành vi các màn hình](SCREENS.md).

## API HTTP

Hai endpoint `/healthz` và `/api/config` mở công khai. Để gọi `/api/me`, bạn cần tài khoản nhân viên. Các API nghiệp vụ yêu cầu tài khoản dược sĩ.

| Endpoint | Tác dụng |
| --- | --- |
| `POST /api/verify` | Xác minh đơn bằng `{ qr }` hoặc `{ prescriptionCode, patient }` |
| `POST /api/dispense` | Xác minh lại đơn trước khi ghi nhận phát thuốc. Nếu phát thuốc mà người bệnh dị ứng, API yêu cầu `allergyOverride` dài 10–200 ký tự. |
| `POST /api/refuse` | Ghi nhận từ chối phát thuốc với lý do dài 3–200 ký tự |
| `GET /api/history`, `GET /api/history/<id>` | Xem lịch sử và chi tiết một giao dịch |
| `GET /api/stock`, `POST /api/stock` | Xem tồn kho và nhập lô thuốc |
| `POST /api/stock/adjust` | Xuất hủy (`dispose`) hoặc kiểm kê (`count`), kèm lý do |
| `GET /api/report`, `GET /api/report.csv` | Xem báo cáo hoặc tải CSV theo `from` và `to` |
| `GET /api/overview` | Xem tổng quan trong ngày, các lô cần chú ý và giao dịch gần đây |
| `GET /api/call-log`, `GET /api/audit` | Xem các lần chia sẻ dữ liệu và nhật ký thao tác |
| `GET /api/settings`, `PUT /api/settings` | Xem hoặc đổi ngưỡng `lowStock` và `expiringDays` |
| `GET /api/events/consents` | Luồng sự kiện thu hồi đồng thuận |
| `GET /api/me`, `GET /api/config`, `GET /healthz` | Xem thông tin nhân viên đang đăng nhập, cấu hình công khai và trạng thái máy chủ |

## Hợp đồng năng lực

Pharmacy gọi hai năng lực với mục đích `dispensing`. Theo hợp đồng, chỉ `allergy-list` hỗ trợ truy cập cấp cứu. Mỗi lời gọi trả về một trong các trạng thái `ok`, `no-consent`, `not-authorized`, `unavailable`, `failed` và `invalid-output`. Xem [Hợp đồng năng lực Junctura Health](https://github.com/vku2-open-source-2026/junctura-health/tree/main/contracts).

Pharmacy gọi song song `prescription-verify` của Hospital và `allergy-list` của Clinic, đồng thời gửi mã người bệnh trong `context.dataSubject`. DX-OS kiểm tra quyền và đồng thuận rồi ghi vào nhật ký kiểm toán. Nếu yêu cầu được phép, DX-OS cấp vé dùng một lần. Pharmacy kiểm tra kết quả theo hợp đồng trước khi hiển thị.

## Xác minh và ghi giao dịch

- Giao diện xác minh hiển thị trạng thái đơn, ngày kê, hạn dùng, thuốc, đơn đã được phát hay chưa và thông tin dị ứng. Giao diện cũng cho biết nguồn dữ liệu và thời điểm nhận dữ liệu. Kết quả hiển thị phân biệt rõ các trường hợp thiếu đồng thuận, chưa ghi nhận dị ứng và gặp lỗi khi lấy dữ liệu.
- Trước khi phát thuốc, máy chủ xác minh lại đơn. Nếu đơn không hợp lệ, đã hết hạn hoặc đã phát, yêu cầu bị chặn. Máy chủ lấy hàm lượng từ đơn và kiểm tra thuốc cùng số lượng. Sau đó, máy chủ đối chiếu hàm lượng, hạn dùng và tồn kho của các lô trước khi ghi giao dịch.

## Bảo mật và dữ liệu

- Người dùng đăng nhập Junctura qua OpenID Connect với PKCE. Máy chủ kiểm tra chữ ký RS256, bên cấp, thời hạn và client của token. API nghiệp vụ yêu cầu vai trò `pharmacist`.
- Khi gửi dữ liệu đến API, client phải đặt `Content-Type: application/json`. Phần thân yêu cầu tối đa 4 KiB. Chỉ máy chủ dùng thông tin xác thực kỹ thuật. Xem [cấu hình kết nối](CONFIGURATION.md).
- Xem cách giao diện xác minh lại đơn và giữ bản nháp trong [kịch bản thu hồi đồng thuận](DEMO.md#thu-hồi-đồng-thuận).
- Với mỗi lần chia sẻ dữ liệu, hệ thống lưu mã đơn, dược sĩ, năng lực, kết quả và thời điểm. Nhật ký thao tác ghi ai thực hiện, thực hiện lúc nào và đó là thao tác gì.
- Hệ thống lưu mã người bệnh trong bản ghi phát hoặc từ chối ở kho Core. API bỏ trường định danh này khỏi các phản hồi xác minh, phát thuốc, từ chối và lịch sử.

Báo lỗ hổng theo [SECURITY.md](../SECURITY.md).
