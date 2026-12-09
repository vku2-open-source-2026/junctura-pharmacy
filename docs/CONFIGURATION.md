<!-- SPDX-FileCopyrightText: 2026 Junctura Contributors -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# Cấu hình và vận hành Pharmacy

## Kết nối DX-OS

Máy chủ đọc tệp kết nối demo do Health tạo. Nếu cùng một biến xuất hiện trong cả tệp và môi trường tiến trình, giá trị từ môi trường được ưu tiên. Riêng hai biến chỉ đường dẫn đến Health và tệp cấu hình, máy chủ đọc từ môi trường tiến trình. Xem [mẫu cấu hình](../.env.example).

| Tên | Bắt buộc | Mặc định | Ý nghĩa |
| --- | --- | --- | --- |
| `JUNCTURA_HEALTH_DIR` | Khi checkout Health ở vị trí khác | `../junctura-health` | Đường dẫn đến Health để máy chủ đọc danh sách nhân viên, danh mục thuốc `schemas/registry/data/drugs.json` và tìm tệp cấu hình demo |
| `JUNCTURA_PHARMACY_ENV` | Không | `<JUNCTURA_HEALTH_DIR>/.junctura/demo/junctura-pharmacy.env` | Đường dẫn tệp cấu hình của máy chủ |
| `JUNCTURA_ISSUER` | Có | — | URL của nhà cung cấp định danh OIDC |
| `JUNCTURA_WEB_CLIENT_ID` | Có | — | Client công khai để đăng nhập từ giao diện |
| `JUNCTURA_URL` | Cho nghiệp vụ | — | URL Gateway của DX-OS |
| `JUNCTURA_APP_CLIENT_ID` | Cho nghiệp vụ | — | ID client kỹ thuật của Pharmacy |
| `JUNCTURA_APP_CLIENT_SECRET` | Cho nghiệp vụ | — | Client secret của client kỹ thuật, chỉ dùng trên máy chủ |
| `JUNCTURA_HOSPITAL_APPS` | Cho xác minh và báo phát thuốc | `{}` | Ánh xạ JSON từ mã bệnh viện trong QR sang UUID ứng dụng đã đăng ký với DX-OS |
| `JUNCTURA_CLINIC_APP_ID` | Cho kiểm tra dị ứng | — | UUID ứng dụng Clinic cung cấp `allergy-list` |
| `JUNCTURA_CONSOLE_URL` | Không | — | URL Junctura Console để xem nguồn gốc bản ghi |
| `JUNCTURA_APP_ID` | Không | — | ID Pharmacy dùng cùng URL Console để xem nguồn gốc bản ghi |
| `PORT` | Không | `WEB_PORT` nếu có, nếu không là `5184` | Cổng máy chủ. `npm run dev:server` dùng cổng 5194 |
| `WEB_PORT` | Không | — | Cổng dùng khi thiếu `PORT` |
| `HOST` | Không | `127.0.0.1` | Địa chỉ máy chủ lắng nghe. Image Docker đặt giá trị này là `0.0.0.0` |
| `PHARMACY_STATIC_DIR` | Không | `web/dist` | Thư mục chứa giao diện đã build |
| `PHARMACY_API` | Không | `http://127.0.0.1:5194` | Địa chỉ Vite chuyển tiếp các yêu cầu `/api` khi phát triển |

Nếu thiếu một biến cấu hình nghiệp vụ, người dùng vẫn có thể đăng nhập khi OIDC và dữ liệu nhân viên đã sẵn sàng. Các API cần Gateway hoặc kho bản ghi trả về mã 503.

## Chạy và phát triển trên máy

Xem [Bắt đầu nhanh](../README.md#bắt-đầu-nhanh) để cài thư viện, build giao diện và chạy máy chủ.

| Lệnh | Tác dụng |
| --- | --- |
| `npm run dev:server` và `npm run dev` | Chạy mỗi lệnh trong một terminal. API dùng cổng 5194. Vite dùng cổng 5184 và chuyển tiếp các yêu cầu `/api` |

Script nạp kho dùng danh mục thuốc dùng chung và bỏ qua các lô mẫu đã có. Nếu đã có giao dịch mẫu, script nạp hoạt động sẽ bỏ qua bước nạp. Xem [lệnh nạp dữ liệu](DEMO.md#nạp-kho-và-lịch-sử-mẫu) và [cách chạy bằng Docker](DEMO.md#chạy-pharmacy-bằng-docker).

## Thành phần triển khai

- Máy chủ Node.js 24 dùng `node:http` để phục vụ API và giao diện tĩnh. Thư viện `@junctura/server-client` kết nối Core, còn `@junctura/health-contracts` kiểm tra hợp đồng. Pharmacy dùng `nextCursor` để đọc từng trang trong kho bản ghi DX-OS.
- Giao diện dùng React 19, TypeScript, Vite, Tailwind CSS, `@junctura/health-ui` và `lucide-react`. Bạn có thể dùng giao diện trên điện thoại. Giao diện có chế độ sáng và tối, cho phép chỉnh cỡ chữ. Bấm `/` hoặc Ctrl+K để tìm nhanh trang, mã đơn, thuốc hoặc lô. Xem [ảnh giao diện](SCREENS.md).
- Để dùng camera, hãy mở giao diện qua HTTPS hoặc localhost. Trình duyệt dùng `BarcodeDetector` nếu có hỗ trợ. Nếu không, trình duyệt dùng `jsqr` với canvas. Pharmacy tự đọc [định dạng QR của demo](DEMO.md#cấp-đồng-thuận-và-xác-minh).
- Máy chủ và giao diện dùng lockfile npm riêng. Xem [cách đóng gói và chạy container](DEMO.md#chạy-pharmacy-bằng-docker) và [kiểm tra trên CI](TESTING.md).
