<!-- SPDX-FileCopyrightText: 2026 Junctura Contributors -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# Kiểm thử Pharmacy

Cài thư viện theo [Bắt đầu nhanh](../README.md#bắt-đầu-nhanh) rồi chạy lệnh phù hợp từ thư mục gốc Pharmacy.

| Lệnh | Phạm vi và điều kiện |
| --- | --- |
| `npm test` | Đăng nhập, xác minh, phát thuốc, kho, nhật ký và báo cáo. Ca đọc nhân viên mẫu cần checkout Health. |
| `npm run web:test` | Luồng giao diện, xác minh, sự kiện đồng thuận, lịch sử, kho và báo cáo. Cần cài thư viện giao diện trước. |
| `npm run check` | Tiêu đề SPDX, giấy phép và khai báo thư viện. Chạy trong checkout Git. |
| `npm run check:reuse` | Siêu dữ liệu REUSE 3.3. Cài công cụ Python bằng `python -m pip install -r requirements-reuse.txt`. |
| `npm run check:storage` | Dò cơ chế lưu cục bộ trong mã máy chủ |

GitHub Actions chạy các lệnh trên khi có pull request, dựng giao diện và kiểm tra thông báo giấy phép trong ảnh chạy. [Cấu hình CI](../.github/workflows/ci.yml)

Để thử luồng liên ứng dụng với dữ liệu giả lập, xem [demo Pharmacy](DEMO.md). Xem [kiểm tra nâng cấp 0.3](UPGRADE-0.3-CHECK.md) khi cần đối chiếu tích hợp Core với hợp đồng 0.3.
