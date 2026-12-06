<!-- SPDX-FileCopyrightText: 2026 Junctura Contributors -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# Cấu hình và vận hành Pharmacy

## Kết nối DX-OS

Máy chủ đọc tệp kết nối demo do Health tạo. Với cùng một tên biến, môi trường tiến trình được ưu tiên hơn tệp. Hai biến chỉ đường dẫn Health và tệp cấu hình được đọc từ môi trường tiến trình. Xem [mẫu cấu hình](../.env.example).

| Tên | Bắt buộc | Mặc định | Ý nghĩa |
| --- | --- | --- | --- |
| `JUNCTURA_HEALTH_DIR` | Khi checkout Health ở vị trí khác | `../junctura-health` | Đường dẫn Health để đọc danh sách nhân viên và tìm tệp cấu hình demo |
| `JUNCTURA_PHARMACY_ENV` | Không | `<JUNCTURA_HEALTH_DIR>/.junctura/demo/junctura-pharmacy.env` | Đường dẫn tệp cấu hình của máy chủ |
| `JUNCTURA_ISSUER` | Có | — | URL nhà cấp định danh OIDC |
| `JUNCTURA_WEB_CLIENT_ID` | Có | — | Client công khai dùng để đăng nhập từ giao diện |
| `JUNCTURA_URL` | Cho nghiệp vụ | — | URL Gateway của DX-OS |
| `JUNCTURA_APP_CLIENT_ID` | Cho nghiệp vụ | — | ID client kỹ thuật của Pharmacy |
| `JUNCTURA_APP_CLIENT_SECRET` | Cho nghiệp vụ | — | Bí mật client kỹ thuật, chỉ dùng trên máy chủ |
| `JUNCTURA_CONSOLE_URL` | Không | — | URL Junctura Console để mở nguồn gốc bản ghi |
| `JUNCTURA_APP_ID` | Không | — | ID Pharmacy dùng cùng URL Console để mở nguồn gốc bản ghi |
| `PORT` | Không | `WEB_PORT` nếu có, nếu không là `5184` | Cổng máy chủ; `npm run dev:server` dùng cổng 5194 |
| `WEB_PORT` | Không | — | Cổng dự phòng khi thiếu `PORT` |
| `HOST` | Không | `127.0.0.1` | Địa chỉ máy chủ lắng nghe; ảnh Docker đặt `0.0.0.0` |
| `PHARMACY_STATIC_DIR` | Không | `web/dist` | Thư mục giao diện đã dựng |
| `PHARMACY_API` | Không | `http://127.0.0.1:5194` | Đích proxy `/api` của Vite khi phát triển |

Nếu thiếu một biến cấu hình nghiệp vụ, máy chủ vẫn có thể phục vụ đăng nhập khi OIDC và dữ liệu nhân viên đã sẵn sàng. Các API phụ thuộc vào Gateway hoặc kho bản ghi trả 503.

## Chạy và phát triển trên máy

Xem [Bắt đầu nhanh](../README.md#bắt-đầu-nhanh) để cài thư viện, dựng giao diện và chạy máy chủ.

| Lệnh | Tác dụng |
| --- | --- |
| `npm run dev:server` và `npm run dev` | Chạy ở hai terminal, API ở cổng 5194 và Vite ở cổng 5184 với proxy `/api` |

Script nạp kho dùng danh mục thuốc dùng chung và bỏ qua các lô mẫu đã có. Script nạp hoạt động bỏ qua khi đã có giao dịch mẫu. Xem [lệnh nạp dữ liệu](DEMO.md#nạp-kho-và-lịch-sử-mẫu) và [cách chạy bằng Docker](DEMO.md#chạy-pharmacy-bằng-docker).

## Thành phần triển khai

- Máy chủ Node.js 24 dùng `node:http` để phục vụ API và giao diện tĩnh. Thư viện `@junctura/server-client` kết nối Core, còn `@junctura/health-contracts` kiểm tra hợp đồng. Pharmacy đọc các trang của kho bản ghi DX-OS qua `nextCursor`.
- Giao diện dùng React 19, TypeScript, Vite, Tailwind CSS, `@junctura/health-ui` và `lucide-react`. Giao diện hỗ trợ điện thoại, chế độ sáng/tối và chỉnh cỡ chữ. Tìm nhanh trang, mã đơn, thuốc hoặc lô bằng `/` hay Ctrl+K. Xem [ảnh giao diện](GIAO-DIEN.md).
- Camera cần HTTPS hoặc localhost. Trình duyệt dùng `BarcodeDetector` khi có hỗ trợ và `jsqr` với canvas làm phương án dự phòng. Pharmacy tự đọc [định dạng QR của demo](DEMO.md#cấp-đồng-thuận-và-xác-minh).
- npm dùng lockfile riêng cho máy chủ và giao diện. Xem [cách đóng gói và chạy container](DEMO.md#chạy-pharmacy-bằng-docker) và [kiểm tra trên CI](TESTING.md).
