<!-- SPDX-FileCopyrightText: 2026 Junctura Contributors -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# Junctura Pharmacy

**Pharmacy giúp dược sĩ kiểm tra hiệu lực đơn và cảnh báo thuốc trùng với dị ứng đã ghi nhận trước khi phát thuốc theo lô.**

[Bắt đầu nhanh](#bắt-đầu-nhanh) · [Tài liệu](#tài-liệu) · [Tổ chức Junctura](https://github.com/vku2-open-source-2026)

## Tổng quan

Khi người bệnh mang đơn đến nhà thuốc, dược sĩ cần biết đơn còn hiệu lực, đã phát chưa và thuốc có trùng với dị ứng đã ghi nhận không. Pharmacy lấy kết quả xác minh đơn và danh sách dị ứng qua Junctura theo mục đích phát thuốc và quyền người bệnh đã cấp.

Pharmacy lưu giao dịch và dữ liệu kho của nhà thuốc, đồng thời truy vấn phần dữ liệu cần cho từng lần xác minh. Giao dịch phát được ghi ở Pharmacy. Trạng thái phát của đơn tại Hospital chưa được cập nhật từ giao dịch này.

| Ai dùng | Làm được gì |
| --- | --- |
| Dược sĩ nhà thuốc | Xác minh đơn, phát theo lô hoặc từ chối có lý do, quản lý kho và tra lịch sử. |
| Người bệnh | Cấp hoặc thu hồi quyền chia sẻ dữ liệu qua MyHealth. |
| Bệnh viện | Cung cấp kết quả xác minh đơn qua Hospital. |
| Trạm y tế | Cung cấp dị ứng đã ghi nhận qua Clinic. |

### Vị trí trong Junctura

Pharmacy là một trong năm ứng dụng Tầng 3 của Junctura Health, cùng Clinic, Hospital, MyHealth và Insurance. Workspace (Tầng 2) phục vụ công việc dùng chung trong Suite.

| Tầng | Gọi tới | Được gọi bởi |
| --- | --- | --- |
| Tầng 3, Junctura Health | DX-OS (Core, Tầng 1) cho định danh, đồng thuận và kho bản ghi. Hospital và Clinic cung cấp dữ liệu qua Core. | Trình duyệt của dược sĩ. |

## Xem nhanh

Ảnh chụp từ bản demo, dữ liệu là dữ liệu giả lập.

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/01-verify.png" alt="Xác minh đơn"><br><sub><b>Xác minh đơn</b></sub></td>
    <td width="50%"><img src="docs/screenshots/02-today.png" alt="Việc trong ngày"><br><sub><b>Việc trong ngày</b></sub></td>
  </tr>
</table>

## Điểm nổi bật

- Nhận mã đơn bằng camera, máy quét hoạt động như bàn phím hoặc nhập tay.
- Phân biệt thiếu đồng thuận, chưa ghi nhận dị ứng và lỗi lấy dữ liệu. Khi chưa rõ tình trạng dị ứng, giao diện nhắc hỏi người bệnh.
- Cảnh báo từng thuốc trùng tên hoặc nhóm dị ứng và yêu cầu lý do nếu dược sĩ vẫn quyết định phát.
- Xác minh lại trước khi ghi giao dịch phát, rồi kiểm tra số lượng, hàm lượng, hạn dùng và tồn kho theo lô.
- Theo dõi việc cần xử lý theo giờ Việt Nam, tra lịch sử và in phiếu phát, xem báo cáo hoặc tải CSV tổng hợp.

## Kiến trúc

```mermaid
flowchart LR
  UI["Trình duyệt dược sĩ"] --> API["Pharmacy API"]
  UI -->|"Đăng nhập OIDC"| DX["DX-OS · Tầng 1"]
  API -->|"Đồng thuận, gọi năng lực, kho bản ghi"| DX
  DX -->|"Vé gọi dùng một lần"| H["Hospital · prescription-verify"]
  DX -->|"Vé gọi dùng một lần"| C["Clinic · allergy-list"]
  M["MyHealth"] -->|"Quản lý đồng thuận"| DX
```

Sau khi dược sĩ nhập hoặc quét mã, Pharmacy gọi song song hai năng lực qua Core và kiểm tra kết quả theo hợp đồng. Dược sĩ xem kết quả, chọn lô và xác nhận phát, hoặc ghi lý do từ chối. Máy chủ lưu giao dịch vào kho bản ghi Core.

- Dược sĩ đăng nhập bằng OpenID Connect với PKCE. API nghiệp vụ kiểm tra token và vai trò `pharmacist`.
- DX-OS kiểm tra đồng thuận theo mục đích phát thuốc và ghi kiểm toán lần gọi.
- Pharmacy xác minh lại đơn đang mở khi nhận sự kiện thu hồi đồng thuận hoặc khi kết nối lại luồng sự kiện. Nếu xác nhận thiếu quyền, giao diện chặn phát.
- Phản hồi nghiệp vụ bỏ mã người bệnh. Xem [bảo mật và dữ liệu](docs/API.md#bảo-mật-và-dữ-liệu).

Công nghệ chính gồm Node.js 24, React 19, TypeScript, Vite và kho bản ghi DX-OS.

## Bắt đầu nhanh

**Yêu cầu** gồm Git, [Node.js 24](.node-version), npm và DX-OS đã thiết lập demo Health theo [manifest Suite](https://github.com/vku2-open-source-2026/junctura-health/blob/main/suite.json) và [hướng dẫn dựng Suite](https://github.com/vku2-open-source-2026/junctura-health/blob/main/docs/SUITE.md).

Đặt checkout `junctura-health` cạnh Pharmacy hoặc đặt `JUNCTURA_HEALTH_DIR` theo [hướng dẫn cấu hình](docs/CONFIGURATION.md).

1. Lấy mã nguồn. Thư mục `junctura-pharmacy` chứa `package.json`.

   ```bash
   git clone https://github.com/vku2-open-source-2026/junctura-pharmacy.git
   cd junctura-pharmacy
   ```

2. Cài thư viện và dựng giao diện. Giao diện và thông báo giấy phép trình duyệt nằm trong `web/dist/`.

   ```bash
   npm ci
   npm run web:install
   npm run build
   ```

3. Chạy máy chủ. Mở [http://localhost:5184](http://localhost:5184) để thấy trang đăng nhập. Dùng tài khoản demo `duocsi.nhathuoc` và lấy mật khẩu theo [hướng dẫn demo](docs/DEMO.md#chuẩn-bị).

   ```bash
   npm start
   ```

4. Mở terminal khác trong checkout Pharmacy và chạy bộ kiểm thử máy chủ. npm in kết quả từng ca kiểm thử.

   ```bash
   npm test
   ```

Xem [kịch bản xác minh bằng dữ liệu giả lập](docs/DEMO.md) nếu chưa chạy Hospital và Clinic. Xem thêm [lệnh phát triển](docs/CONFIGURATION.md#chạy-và-phát-triển-trên-máy) và [điều kiện chạy kiểm thử](docs/TESTING.md).

## Cấu trúc thư mục

```text
.
├── server/              API, xác minh, kho và nhật ký
├── web/                 Gói giao diện và cấu hình Vite
│   ├── src/             Màn hình, thành phần và kiểm thử giao diện
│   └── scripts/         Đóng gói thông báo giấy phép trình duyệt
├── tests/               Kiểm thử máy chủ và luồng nghiệp vụ
├── scripts/             Kiểm tra repo, nạp dữ liệu và cấp đồng thuận mẫu
│   └── dev-providers/   Provider Hospital và Clinic tạm cho demo
├── docs/                Hướng dẫn vận hành, API, kiểm thử và ảnh giao diện
└── Dockerfile           Đóng gói ứng dụng để chạy trong container
```

## Tài liệu

| Tài liệu | Nội dung |
| --- | --- |
| [Cấu hình và vận hành](docs/CONFIGURATION.md) | Biến môi trường, lệnh phát triển và thành phần triển khai. |
| [Giao diện và API](docs/API.md) · [Hợp đồng năng lực](https://github.com/vku2-open-source-2026/junctura-health/tree/main/contracts) | Đường dẫn, quyền, dữ liệu và hợp đồng Hospital, Clinic. |
| [Kiểm thử](docs/TESTING.md) | Bộ kiểm thử máy chủ, giao diện và các bước CI. |
| [Demo](docs/DEMO.md) · [Ảnh giao diện](docs/GIAO-DIEN.md) | Dữ liệu mẫu, đồng thuận, QR, Docker và các màn hình. |
| [Kiểm tra nâng cấp 0.3](docs/UPGRADE-0.3-CHECK.md) | Đối chiếu tích hợp DX-OS với hợp đồng 0.3. |
| [Lịch sử thay đổi](CHANGELOG.md) · [Manifest Pharmacy](package.json) | Thay đổi theo phiên bản và phiên bản hiện tại. |
| [Dựng Suite](https://github.com/vku2-open-source-2026/junctura-health/blob/main/docs/SUITE.md) · [Phạm vi ứng dụng](https://github.com/vku2-open-source-2026/junctura-health/blob/main/docs/APPS.md) | Vận hành các ứng dụng Health và Workspace cùng Core. |
| [Dựng ứng dụng Tầng 3](https://github.com/vku2-open-source-2026/junctura-health/blob/main/docs/new-app.md) · [DX-OS](https://github.com/vku2-open-source-2026/junctura-dxos) | Tích hợp ứng dụng với Core. |
| [Giấy phép thư viện](THIRD-PARTY.md) · [Khai báo REUSE](REUSE.toml) | Giấy phép bên thứ ba và siêu dữ liệu SPDX. |

## Đóng góp

Báo lỗi hoặc đề xuất tại [Issues](https://github.com/vku2-open-source-2026/junctura-pharmacy/issues).
Gửi thay đổi theo [CONTRIBUTING.md](CONTRIBUTING.md) và [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
Báo lỗ hổng theo [SECURITY.md](SECURITY.md).

## Giấy phép

Apache-2.0 · [LICENSE](LICENSE) · [NOTICE](NOTICE)
