<!-- SPDX-FileCopyrightText: 2026 Junctura Contributors -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# Demo Pharmacy

Dùng dữ liệu giả lập để thử xác minh đơn, xem cảnh báo dị ứng và thu hồi đồng thuận. Nếu Hospital, Clinic và MyHealth đang chạy, dùng ngay các ứng dụng đó. Các công cụ bên dưới dành cho môi trường phát triển có DX-OS và dữ liệu mẫu của Health.

## Chuẩn bị

1. Dùng phiên bản ghi trong [manifest Suite](https://github.com/vku2-open-source-2026/junctura-health/blob/main/suite.json). Nếu tải file nén kèm file `.sha256` từ [Releases của Pharmacy](https://github.com/vku2-open-source-2026/junctura-pharmacy/releases), chạy `sha256sum -c` với file checksum trước khi giải nén.
2. Dựng DX-OS và thiết lập demo Health theo [hướng dẫn dựng Suite](https://github.com/vku2-open-source-2026/junctura-health/blob/main/docs/SUITE.md). Demo dùng cấu hình Health mặc định. Health tạo các file trong `.junctura/demo/` và dùng tenant `production`.
3. Cài thư viện và chạy Pharmacy theo mục [Bắt đầu nhanh](../README.md#bắt-đầu-nhanh). Dùng tài khoản dược sĩ mẫu `duocsi.nhathuoc`. Xem cách lấy mật khẩu trong [hướng dẫn demo Health](https://github.com/vku2-open-source-2026/junctura-health/blob/main/demo/README.md).

## Khởi động provider tạm

Bật C4A trong DX-OS và chuẩn bị PKI cho Clinic và Hospital theo [mục cấu hình provider của Health](https://github.com/vku2-open-source-2026/junctura-health/blob/main/demo/README.md#cho-junctura-gọi-được-ứng-dụng-cung-cấp). Core cần cấu hình Compose provider trong DX-OS và hai mạng `junctura_edge` và `junctura_providers`. Hai origin Core cần cho phép là `https://clinic.provider.internal:8443` và `https://hospital.provider.internal:8443`.

Chạy lệnh sau trong checkout Pharmacy với UID của người dùng sở hữu các file cấu hình demo.

```bash
DEV_PROVIDER_UID=$(id -u) npm run dev:providers
```

Hai provider đọc dữ liệu mẫu của Health từ volume chỉ đọc, đổi vé dùng một lần và kiểm tra dữ liệu theo hợp đồng. Provider tạm của Hospital xử lý `prescription-verify`, còn provider tạm của Clinic xử lý `allergy-list`.

Nếu bạn checkout Health và DX-OS ở chỗ khác, đặt `JUNCTURA_HEALTH_DIR` và `JUNCTURA_DXOS_DIR` thành đường dẫn tuyệt đối tương ứng. Mặc định, Compose tìm hai thư mục `junctura-health` và `junctura-dxos` cạnh checkout Pharmacy.

## Cấp đồng thuận và xác minh

Chạy lệnh sau trong checkout Pharmacy để cấp đồng thuận cho hai năng lực với mục đích `dispensing`.

```bash
JUNCTURA_TENANT=production npm run dev:consent -- benhnhan.an
```

Lệnh dùng tài khoản người bệnh giả lập và cấp đồng thuận trong 30 ngày cho các quyền còn thiếu. Đặt `JUNCTURA_TENANT` trùng với tenant bạn đã thiết lập trong Health.

1. Mở [http://localhost:5184](http://localhost:5184), đăng nhập bằng tài khoản dược sĩ rồi vào **Xác minh đơn**.
2. Chọn **Nhập tay** rồi nhập mã đơn `DT-2026-004537` và mã người bệnh mẫu `525fd3dc-fa8c-4472-9c8d-2359aa031f40`. Nếu đã có mã QR, bạn có thể dùng máy quét ở chế độ bàn phím. Camera quét được khi bạn mở ứng dụng qua HTTPS hoặc trên localhost.
3. Với provider tạm, bạn sẽ thấy **Đơn hợp lệ** và **Chưa phát**. Pharmacy cảnh báo với Amoxicillin vì hồ sơ của người bệnh mẫu Nguyễn Văn An đã ghi nhận dị ứng Penicillin. Xác minh đơn và ghi nhận phát thuốc là hai thao tác riêng.
4. Nếu thử phát thuốc đã bị cảnh báo dị ứng, nhập lý do khi xác nhận. Máy chủ tính lại cảnh báo và lưu lý do cùng giao dịch phát thuốc. Nếu muốn thử thu hồi đồng thuận, giữ đơn mở ở màn hình xác minh trước khi phát.

Mã QR tạm có dạng `JH1|RX|<mã đơn>|<mã người bệnh>`. Mã đơn dài 1–32 ký tự và không chứa `|`. Mã người bệnh là UUID viết thường. Với đơn ở trên, chuỗi QR là `JH1|RX|DT-2026-004537|525fd3dc-fa8c-4472-9c8d-2359aa031f40`.

## Thu hồi đồng thuận

Để màn hình kết quả xác minh mở rồi chạy lệnh sau trong checkout Pharmacy.

```bash
JUNCTURA_TENANT=production npm run dev:consent -- benhnhan.an --revoke
```

Giao diện xác minh lại đơn khi nhận sự kiện thu hồi hoặc khi kết nối lại với luồng sự kiện. Nếu kết quả cho thấy thiếu đồng thuận, giao diện báo chưa có quyền và chặn phát thuốc. Các thông tin bạn đã nhập (lô, số lượng và lý do) vẫn còn. Bạn có thể tiếp tục sau khi cấp lại quyền và xác minh lại đơn. Nếu Clinic trả về danh sách dị ứng rỗng, giao diện hiển thị **chưa ghi nhận**.

## Nạp kho và lịch sử mẫu

Sau khi cấu hình kết nối đến kho DX-OS, chạy lệnh sau trong checkout Pharmacy để nạp lô mẫu.

```bash
npm run seed:stock
```

Chạy lệnh sau để nạp khoảng 30 ngày hoạt động giả lập. Dữ liệu này dùng cho Hôm nay, Báo cáo, Lịch sử và các nhật ký.

```bash
npm run seed:activity
```

Xem kết quả minh họa trong [ảnh giao diện](SCREENS.md).

## Chạy Pharmacy bằng Docker

[`Dockerfile`](../Dockerfile) build giao diện và máy chủ qua nhiều giai đoạn. Container chạy với tài khoản `node`, đọc dữ liệu Health từ volume chỉ đọc và nhận cấu hình kết nối qua `--env-file`.

Dùng ví dụ dưới đây khi DX-OS chạy cùng máy và Docker hỗ trợ mạng host cho container Linux, như trong cấu hình [Junctura Suite](https://github.com/vku2-open-source-2026/junctura-health/blob/main/docs/SUITE.md). Trong file cấu hình truyền vào, đặt `JUNCTURA_URL` trỏ đến địa chỉ loopback của Gateway DX-OS. Nếu Gateway chạy ở máy khác, dùng URL HTTPS mà container truy cập được.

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
