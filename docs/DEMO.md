<!-- SPDX-FileCopyrightText: 2026 Junctura Contributors -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# Demo Pharmacy

Kịch bản dùng dữ liệu giả lập để thử xác minh đơn, cảnh báo dị ứng và thu hồi đồng thuận. Nếu Hospital, Clinic và MyHealth đang chạy, dùng các ứng dụng đó. Các công cụ bên dưới dành cho môi trường phát triển có DX-OS và dữ liệu Health mẫu.

## Chuẩn bị

1. Dùng phiên bản trong [manifest Suite](https://github.com/vku2-open-source-2026/junctura-health/blob/main/suite.json). Nếu dùng archive có tệp `.sha256` từ [Releases của Pharmacy](https://github.com/vku2-open-source-2026/junctura-pharmacy/releases), chạy `sha256sum -c` với tệp checksum trước khi giải nén.
2. Dựng DX-OS và thiết lập demo Health theo [hướng dẫn dựng Suite](https://github.com/vku2-open-source-2026/junctura-health/blob/main/docs/SUITE.md). Kịch bản bên dưới dùng thiết lập Health mặc định, với tệp sinh trong `.junctura/demo/` và tenant `production`.
3. Cài thư viện và chạy Pharmacy theo [Bắt đầu nhanh](../README.md#bắt-đầu-nhanh). Tài khoản dược sĩ mẫu là `duocsi.nhathuoc`. Xem cách lấy mật khẩu trong [hướng dẫn demo Health](https://github.com/vku2-open-source-2026/junctura-health/blob/main/demo/README.md).

## Khởi động provider tạm

Bật C4A trong DX-OS và chuẩn bị PKI cho Clinic và Hospital theo [mục cấu hình provider của Health](https://github.com/vku2-open-source-2026/junctura-health/blob/main/demo/README.md#cho-junctura-gọi-được-ứng-dụng-cung-cấp). Core cần cấu hình Compose provider trong DX-OS, hai mạng `junctura_edge` và `junctura_providers`, cùng hai origin được cho phép là `https://clinic.provider.internal:8443` và `https://hospital.provider.internal:8443`.

Trong checkout Pharmacy, chạy với UID sở hữu các tệp cấu hình demo.

```bash
DEV_PROVIDER_UID=$(id -u) npm run dev:providers
```

Hai provider đọc dữ liệu mẫu của Health từ volume chỉ đọc, đổi vé dùng một lần và kiểm tra dữ liệu theo hợp đồng. Hospital tạm trả lời `prescription-verify`, còn Clinic tạm trả lời `allergy-list`.

Nếu các checkout nằm ở vị trí khác, đặt `JUNCTURA_HEALTH_DIR` và `JUNCTURA_DXOS_DIR` bằng đường dẫn tuyệt đối. Nếu bỏ qua hai biến này, Compose tìm các thư mục `junctura-health` và `junctura-dxos` cạnh checkout Pharmacy.

## Cấp đồng thuận và xác minh

Trong checkout Pharmacy, cấp đồng thuận cho hai năng lực với mục đích `dispensing`.

```bash
JUNCTURA_TENANT=production npm run dev:consent -- benhnhan.an
```

Lệnh dùng tài khoản người bệnh giả lập và cấp đồng thuận 30 ngày cho quyền chưa có. Giá trị `JUNCTURA_TENANT` phải khớp tenant đã thiết lập trong Health.

1. Mở [http://localhost:5184](http://localhost:5184), đăng nhập dược sĩ và vào **Xác minh đơn**.
2. Chọn **Nhập tay**, dùng mã đơn `DT-2026-004537` và mã người bệnh mẫu `525fd3dc-fa8c-4472-9c8d-2359aa031f40`. Nếu đã có QR, quét bằng camera trên HTTPS hoặc localhost, hoặc dùng máy quét ở chế độ bàn phím.
3. Với provider tạm, kết quả mong đợi là **Đơn hợp lệ** và **Chưa phát**. Thuốc Amoxicillin có cảnh báo vì người bệnh mẫu Nguyễn Văn An có dị ứng Penicillin đã ghi nhận. Xác minh và ghi nhận phát thuốc là hai thao tác riêng.
4. Nếu thử phát thuốc trùng dị ứng, nhập lý do khi xác nhận. Máy chủ tính lại cảnh báo và lưu lý do cùng giao dịch phát. Giữ đơn ở màn hình xác minh trước khi phát nếu muốn thử thu hồi đồng thuận.

Quy ước QR tạm là `JH1|RX|<mã đơn>|<mã người bệnh>`. Mã đơn dài 1–32 ký tự và không chứa `|`. Mã người bệnh là UUID viết thường. Chuỗi mẫu cho đơn trên là `JH1|RX|DT-2026-004537|525fd3dc-fa8c-4472-9c8d-2359aa031f40`.

## Thu hồi đồng thuận

Giữ kết quả xác minh đang mở rồi chạy lệnh sau trong checkout Pharmacy.

```bash
JUNCTURA_TENANT=production npm run dev:consent -- benhnhan.an --revoke
```

Giao diện xác minh lại khi nhận sự kiện thu hồi hoặc kết nối lại luồng sự kiện. Khi kết quả xác nhận thiếu đồng thuận, màn hình báo chưa có quyền và chặn phát. Lô, số lượng và lý do đã nhập vẫn còn để tiếp tục sau khi cấp lại quyền và xác minh lại. Khi Clinic trả danh sách dị ứng rỗng, trạng thái là **chưa ghi nhận**.

## Nạp kho và lịch sử mẫu

Để có lô mẫu, chạy lệnh sau trong checkout Pharmacy với kết nối kho DX-OS đã cấu hình.

```bash
npm run seed:stock
```

Để có số liệu cho Hôm nay, Báo cáo, Lịch sử và các nhật ký, nạp hoạt động giả lập trong khoảng 30 ngày.

```bash
npm run seed:activity
```

Xem kết quả minh họa trong [ảnh giao diện](GIAO-DIEN.md).

## Chạy Pharmacy bằng Docker

[`Dockerfile`](../Dockerfile) dựng giao diện và máy chủ theo nhiều giai đoạn. Container chạy bằng người dùng `node`, đọc Health từ volume chỉ đọc và nhận cấu hình kết nối qua `--env-file`.

Ví dụ dưới đây dành cho DX-OS chạy trên cùng máy và Docker hỗ trợ mạng host cho container Linux, như trong cấu hình [Junctura Suite](https://github.com/vku2-open-source-2026/junctura-health/blob/main/docs/SUITE.md). Tệp cấu hình truyền vào cần có `JUNCTURA_URL` trỏ đến địa chỉ loopback của Gateway DX-OS. Nếu Gateway ở máy khác, dùng URL HTTPS có thể truy cập từ container.

```bash
docker build -t junctura-pharmacy:dev .
```

```bash
docker run --rm --network host \
  -e HOST=127.0.0.1 -e PORT=5184 \
  -v "$(pwd)/../junctura-health:/junctura-health:ro" \
  --env-file ../junctura-health/.junctura/demo/junctura-pharmacy.env \
  junctura-pharmacy:dev
```

Mở [http://localhost:5184](http://localhost:5184) để đăng nhập.
