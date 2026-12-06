<!-- SPDX-FileCopyrightText: 2026 Junctura Contributors -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# Giao diện và API Pharmacy

## Đường dẫn giao diện

| Trang | Địa chỉ |
| --- | --- |
| Trang chào khi chưa đăng nhập; xác minh đơn, phát hoặc từ chối sau khi đăng nhập | `/` |
| Hôm nay | `/hom-nay` |
| Lịch sử và chi tiết để in phiếu | `/lich-su`, `/lich-su/<id>` |
| Kho | `/kho` |
| Báo cáo | `/bao-cao` |
| Lần chia sẻ dữ liệu | `/nhat-ky` |
| Nhật ký thao tác | `/nhat-ky-thao-tac` |
| Cài đặt | `/cai-dat` |

Xem [ảnh và hành vi các màn hình](GIAO-DIEN.md).

## API HTTP

Hai điểm công khai là `/healthz` và `/api/config`. `/api/me` yêu cầu tài khoản nhân viên. Các API nghiệp vụ yêu cầu tài khoản dược sĩ.

| Endpoint | Tác dụng |
| --- | --- |
| `POST /api/verify` | Xác minh từ `{ qr }` hoặc `{ prescriptionCode, patient }` |
| `POST /api/dispense` | Ghi lần phát sau khi xác minh lại; yêu cầu `allergyOverride` dài 10–200 ký tự nếu phát thuốc trùng dị ứng |
| `POST /api/refuse` | Ghi lần từ chối với lý do 3–200 ký tự |
| `GET /api/history`, `GET /api/history/<id>` | Xem lịch sử và chi tiết một giao dịch |
| `GET /api/stock`, `POST /api/stock` | Xem tồn kho và nhập lô |
| `POST /api/stock/adjust` | Xuất hủy (`dispose`) hoặc kiểm kê (`count`), kèm lý do |
| `GET /api/report`, `GET /api/report.csv` | Báo cáo hoặc tải CSV theo `from` và `to` |
| `GET /api/overview` | Tổng quan trong ngày, lô cần chú ý và giao dịch gần đây |
| `GET /api/call-log`, `GET /api/audit` | Xem lần chia sẻ dữ liệu và nhật ký thao tác |
| `GET /api/settings`, `PUT /api/settings` | Đọc hoặc đổi ngưỡng `lowStock` và `expiringDays` |
| `GET /api/events/consents` | Luồng sự kiện thu hồi đồng thuận |
| `GET /api/me`, `GET /api/config`, `GET /healthz` | Nhân viên hiện tại, cấu hình công khai và trạng thái máy chủ |

## Hợp đồng năng lực

Pharmacy là bên gọi hai năng lực với mục đích `dispensing`. Trong hợp đồng, chỉ `allergy-list` hỗ trợ truy cập cấp cứu. Kết quả lời gọi có các trạng thái `ok`, `no-consent`, `not-authorized`, `unavailable`, `failed` và `invalid-output`. [Hợp đồng năng lực Junctura Health](https://github.com/vku2-open-source-2026/junctura-health/tree/main/contracts)

Pharmacy gọi song song `prescription-verify` của Hospital và `allergy-list` của Clinic. Mã người bệnh được truyền trong `context.dataSubject`. DX-OS kiểm tra quyền và đồng thuận, ghi kiểm toán và cấp vé dùng một lần khi được phép. Pharmacy kiểm tra đầu ra theo hợp đồng trước khi hiển thị.

## Xác minh và ghi giao dịch

- Kết quả xác minh hiển thị trạng thái đơn, ngày kê, hạn dùng, thuốc, tình trạng đã phát, dị ứng, nguồn và thời điểm nhận dữ liệu. Giao diện phân biệt thiếu đồng thuận, chưa ghi nhận dị ứng và lỗi lấy dữ liệu.
- Khi phát, máy chủ xác minh lại và chặn đơn không hợp lệ, hết hạn hoặc đã phát. Máy chủ lấy hàm lượng từ đơn, kiểm tra thuốc và số lượng, rồi đối chiếu hàm lượng, hạn dùng và tồn kho của các lô trước khi ghi giao dịch.

## Bảo mật và dữ liệu

- Đăng nhập Junctura qua OpenID Connect với PKCE. Máy chủ kiểm tra chữ ký RS256, nhà cấp, thời hạn và client của token. API nghiệp vụ yêu cầu vai trò `pharmacist`.
- API nhận dữ liệu yêu cầu `Content-Type: application/json` và giới hạn thân yêu cầu ở 4 KiB. Thông tin xác thực kỹ thuật chỉ dùng trên máy chủ. Xem [cấu hình kết nối](CONFIGURATION.md).
- Xem cách giao diện xác minh lại đơn và giữ bản nháp trong [kịch bản thu hồi đồng thuận](DEMO.md#thu-hồi-đồng-thuận).
- Lần chia sẻ dữ liệu ghi mã đơn, dược sĩ, năng lực, kết quả và thời điểm. Nhật ký thao tác ghi người thực hiện, thời điểm và loại thao tác.
- Bản ghi phát hoặc từ chối có mã người bệnh trong kho Core. Các phản hồi xác minh, phát, từ chối và lịch sử bỏ trường định danh này.

Báo lỗ hổng theo [SECURITY.md](../SECURITY.md).
