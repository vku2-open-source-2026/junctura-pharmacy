<!-- SPDX-FileCopyrightText: 2026 Junctura Contributors -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# Junctura Pharmacy

**Ứng dụng Tầng 3 cho dược sĩ:** xác minh đơn, xem cảnh báo dị ứng và ghi nhận phát thuốc theo lô mà không cần lấy toàn bộ hồ sơ người bệnh.

[Demo trực tuyến](https://pharmacy.junctura.studio/) · [Bản phát hành v0.3.0](https://github.com/vku2-open-source-2026/junctura-pharmacy/releases/tag/v0.3.0) · [Dựng cả bộ Y tế](https://github.com/vku2-open-source-2026/junctura-health/blob/main/docs/SUITE.md) · [Apache-2.0](LICENSE)

> Demo dùng dữ liệu giả lập. Không nhập dữ liệu người thật, không công khai thông tin đăng nhập hoặc khóa ứng dụng.

## Làm được gì

- **Xác minh:** quét mã QR hoặc nhập mã đơn và mã người bệnh. Màn hình phân biệt đơn không hợp lệ, chưa có đồng thuận và không lấy được thông tin. Danh sách dị ứng trống là *chưa ghi nhận*, không có nghĩa là *không dị ứng*.
- **Phát thuốc:** chọn lô và số lượng, hoặc từ chối có lý do. Máy chủ xác minh lại trước khi ghi; dược sĩ có thể xem lịch sử và in phiếu phát.
- **Quản lý:** theo dõi tồn kho theo lô, hạn dùng, báo cáo CSV và nhật ký các lần gọi Junctura.

![Màn hình xác minh đơn và cảnh báo dị ứng với dữ liệu giả lập](docs/screenshots/01-verify.png)

**Giới hạn:** công cụ cảnh báo không thay đánh giá chuyên môn. Camera cần HTTPS hoặc localhost. Ghi nhận phát thuốc thuộc Pharmacy; không dùng trạng thái này như bằng chứng chống phát trùng giữa các nhà thuốc độc lập.

## Vị trí trong Junctura

**Tầng 1:** [DX-OS](https://github.com/vku2-open-source-2026/junctura-dxos) là lõi headless dùng chung. **Tầng 2:** [Workspace](https://github.com/vku2-open-source-2026/junctura-workspace) xử lý hồ sơ liên thông theo gói ngành. **Tầng 3:** Junctura Pharmacy là ứng dụng chuyên môn trong [Junctura Health](https://github.com/vku2-open-source-2026/junctura-health), dùng API lõi; Workspace không nằm trên đường gọi API của ứng dụng này.

| Năng lực qua DX-OS | Bên cung cấp | Dữ liệu cần cho dược sĩ |
| --- | --- | --- |
| `prescription-verify` | Hospital | Tình trạng và nội dung cần thiết để xác minh đơn |
| `allergy-list` | Clinic | Tình trạng ghi nhận và danh sách dị ứng |

Pharmacy là bên gọi, với mục đích `dispensing`; không gọi thẳng Hospital hoặc Clinic. DX-OS xác thực, kiểm tra quyền và đồng thuận, chuyển yêu cầu và ghi nhật ký. Pharmacy lưu lịch sử phát thuốc, kho và nhật ký của mình trên DX-OS; không giữ kho hồ sơ người bệnh hoặc cơ sở dữ liệu riêng.

[Hợp đồng dữ liệu liên ứng dụng](https://github.com/vku2-open-source-2026/junctura-health/tree/main/contracts) · [Đối chiếu tương thích API DX-OS 0.3](docs/UPGRADE-0.3-CHECK.md)

## Dựng từ mã nguồn

Cần **Git và Node.js 24**. Các lệnh dưới đây dựng riêng bản phát hành ứng dụng **v0.3.0**, không tự dựng DX-OS. Để đăng nhập và thử nghiệp vụ, cần DX-OS đang chạy, checkout `junctura-health` đã cấu hình môi trường demo, tài khoản dược sĩ (`pharmacist`) và dữ liệu giả lập tương ứng.

**Dựng cả hệ thống:** theo [hướng dẫn Suite](https://github.com/vku2-open-source-2026/junctura-health/blob/main/docs/SUITE.md) và ghim phiên bản theo [manifest của checkout đang dùng](https://github.com/vku2-open-source-2026/junctura-health/blob/main/suite.json), không tự thay phiên bản app trong bộ bằng tag mới nhất. Cấu hình đủ provider và quyền mới thử được giao dịch liên ứng dụng.

```sh
git clone --branch v0.3.0 --depth 1 https://github.com/vku2-open-source-2026/junctura-pharmacy.git
cd junctura-pharmacy
npm ci
npm run web:install
npm run build
npm start
```

Sau khi cấu hình, mở <http://localhost:5184>. Máy chủ mặc định đọc file cấu hình do `demo:setup` của Health sinh; đặt `JUNCTURA_HEALTH_DIR` nếu checkout Health không nằm ở `../junctura-health`. Xem [mẫu biến môi trường](.env.example). Không commit file `.env` hoặc giá trị bí mật. Có thể dùng [Dockerfile](Dockerfile) để dựng image; cấu hình lúc chạy, không đóng bí mật vào image.

Dữ liệu kho giả lập tùy chọn: `npm run seed:stock`. Chỉ chạy các lệnh seed trong môi trường demo cục bộ.

## Kiểm chứng

1. Đăng nhập bằng tài khoản demo đúng vai và mở `Xác minh đơn` → `Nhập tay`.
2. Dùng dữ liệu mẫu trong [kịch bản của Junctura Health](https://github.com/vku2-open-source-2026/junctura-health/blob/main/docs/APPS.md). Kiểm tra cả trường hợp đã có đồng thuận và chưa có đồng thuận; mở nhật ký để đối chiếu kết quả.
3. Trên môi trường chỉ đọc, dừng trước khi ghi quyết định hoặc thay đổi dữ liệu. Xem [báo cáo nghiệm thu Suite](https://github.com/vku2-open-source-2026/junctura-health/blob/main/docs/SUITE-ACCEPTANCE.md) để phân biệt bước đã đạt và bước bị bỏ qua; dựng thành công không đồng nghĩa luồng nghiệp vụ đã thông.

```sh
npm run check
npm run check:storage
npm test
npm run web:test
# Tuỳ chọn: kiểm tra giấy phép theo REUSE.
python -m pip install -r requirements-reuse.txt
npm run check:reuse
```

Để phát triển, chạy `npm run dev:server` (API cổng 5194) và `npm run dev` (giao diện cổng 5184) ở hai terminal. Mã máy chủ ở `server/`, giao diện ở `web/`, kiểm thử ở `tests/`.

## Đóng góp và giấy phép

- [Mở lỗi hoặc đề xuất](https://github.com/vku2-open-source-2026/junctura-pharmacy/issues) · [Đóng góp](CONTRIBUTING.md) · [Lịch sử thay đổi](CHANGELOG.md) · [Báo lỗ hổng](SECURITY.md)
- Giấy phép nguồn mở [Apache-2.0](LICENSE) · [Thông báo bản quyền](NOTICE) · [Thư viện và giấy phép bên thứ ba](THIRD-PARTY.md)
