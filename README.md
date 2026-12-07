<!-- SPDX-FileCopyrightText: 2026 Junctura Contributors -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

<div align="center">

<img src="docs/assets/logo.svg" alt="Junctura" width="88" height="88">

# Junctura Pharmacy

**Phần mềm nguồn mở cho nhà thuốc. Dược sĩ có thể xác minh đơn và kiểm tra dị ứng trước khi phát thuốc. Nhà thuốc chỉ nhận dữ liệu cần thiết khi người bệnh đồng ý.**

[![Checks](https://github.com/vku2-open-source-2026/junctura-pharmacy/actions/workflows/ci.yml/badge.svg)](https://github.com/vku2-open-source-2026/junctura-pharmacy/actions/workflows/ci.yml)
[![Version 0.6.0](https://img.shields.io/badge/version-0.6.0-blue.svg)](CHANGELOG.md)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
[![REUSE compliant](https://img.shields.io/badge/REUSE-compliant-18877A.svg)](REUSE.toml)
![Node.js 24](https://img.shields.io/badge/Node.js-24-5FA04E.svg)

[Giới thiệu](#giới-thiệu) · [Giao diện](#giao-diện) · [Kiến trúc](#kiến-trúc) · [Bắt đầu nhanh](#bắt-đầu-nhanh) · [Cấu hình](#cấu-hình) · [Tài liệu](#tài-liệu)

</div>

---

## Giới thiệu

Khi người bệnh mang đơn từ bệnh viện ra nhà thuốc, dược sĩ khó biết đơn còn hiệu lực không và đã được phát ở nơi khác chưa. Thông tin dị ứng với thuốc trong đơn cũng khó kiểm tra. Hỏi lại mất thời gian, còn xin cả hồ sơ thì lấy nhiều dữ liệu hơn mức cần thiết.

Junctura Pharmacy là ứng dụng nhà thuốc trong gói Y tế [Junctura Health](https://github.com/vku2-open-source-2026/junctura-health) ở Tầng 3 của Junctura. Ứng dụng chạy trên lõi [Junctura DX-OS](https://github.com/vku2-open-source-2026/junctura-dxos) (Tầng 1) và Junctura Workspace (Tầng 2).

- Dược sĩ quét mã trên đơn và xem kết quả xác minh trên cùng một màn hình. Ứng dụng hỗ trợ phát thuốc theo lô, từ chối có ghi lý do, quản lý kho và xem lại lịch sử.
- Pharmacy không giữ hồ sơ người bệnh. Ứng dụng chỉ lấy đơn thuốc từ bệnh viện và danh sách dị ứng từ trạm y tế qua Junctura khi người bệnh đã đồng ý chia sẻ cho mục đích phát thuốc. Mỗi lần hỏi dữ liệu đều có nhật ký.

> Ứng dụng dùng **dữ liệu giả lập**, không có thông tin người thật.

### Ai dùng và dùng để làm gì

| Vai trò | Việc chính |
| --- | --- |
| **Dược sĩ** (`pharmacist`) | Xác minh đơn, xem dị ứng, phát thuốc theo lô, từ chối có lý do, nhập kho, xem lịch sử và nhật ký |
| **Người bệnh** | Mang đơn có mã QR và dùng MyHealth để quyết định có cho nhà thuốc xem dữ liệu hay không |
| **Bệnh viện, trạm y tế** | Trả lời yêu cầu của nhà thuốc qua Junctura mà không cần đăng nhập vào Pharmacy |

## Tính năng nổi bật

**Xác minh đơn**

- Dược sĩ có thể quét mã QR trên đơn bằng camera laptop hoặc điện thoại (cần HTTPS hoặc localhost), hoặc dùng máy quét hoạt động như bàn phím. Dược sĩ cũng có thể nhập tay mã đơn và mã người bệnh.
- Màn hình xác minh hiển thị đơn có hợp lệ không, ngày kê, hạn dùng, danh sách thuốc và trạng thái phát. Thông tin dị ứng cũng nằm trên màn hình này. Kết quả hiển thị kèm nguồn và thời điểm nhận dữ liệu.
- Với danh sách dị ứng rỗng, màn hình luôn hiện "chưa ghi nhận". Dược sĩ chưa thể kết luận người bệnh "không dị ứng" từ danh sách này. Nếu không lấy được thông tin dị ứng, ứng dụng nhắc dược sĩ hỏi người bệnh trước khi phát thuốc.
- Khi chưa có đồng thuận, màn hình báo riêng trạng thái "người bệnh chưa đồng ý".
- Màn hình tự xác minh lại đơn đang xem khi nhận sự kiện thu hồi đồng thuận hoặc khi kết nối lại với luồng sự kiện. Nếu lần xác minh này xác nhận chưa có đồng thuận, màn hình mới chặn phát thuốc và hiện thông báo. Ứng dụng giữ lại lô, số lượng và lý do đã nhập để dược sĩ tiếp tục sau khi xác minh lại.
- Ứng dụng cảnh báo trên từng dòng thuốc theo tên và nhóm dị ứng phổ biến. Ví dụ, nếu người bệnh dị ứng Penicillin, dòng Amoxicillin sẽ có cảnh báo. Dược sĩ phải ghi lý do nếu vẫn phát thuốc trùng dị ứng. Máy chủ tự tính lại cảnh báo và lưu lý do. Dược sĩ vẫn cần tự đánh giá chuyên môn.

**Hôm nay**

- Trang Hôm nay tổng hợp số liệu trong ngày theo giờ Việt Nam. Các số liệu gồm số đơn đã phát, đã từ chối, bị chặn vì chưa đồng thuận và đã phát dù trùng dị ứng. Mỗi số có dòng giải thích.
- Mục "Cần xử lý" liệt kê lô đã hết hạn, hết hàng, sắp hết hạn hoặc sắp hết hàng, cùng các đơn bị chặn vì chưa đồng thuận. Bấm vào một mục để mở trang tương ứng. Bên cạnh là các đơn đã phát hoặc đã từ chối gần nhất. Nếu phần nào gặp lỗi, trang chỉ báo lỗi ở phần đó.

**Phát thuốc và kho**

- Khi phát từng dòng thuốc, dược sĩ điền số lượng và chọn lô từ kho hoặc nhập tay. Ứng dụng gợi ý lô hết hạn sớm nhất mà vẫn đủ hàng và yêu cầu xác nhận trước khi ghi. Máy chủ bỏ qua kết quả cũ từ trình duyệt và tự xác minh lại đơn trước khi ghi.
- Ứng dụng chặn phát nếu đơn hết hạn, đơn đã phát, thuốc hoặc số lượng không khớp đơn, hoặc lô đã hết hạn hay không đủ hàng.
- Khi từ chối phát, dược sĩ phải ghi lý do.
- Kho tính tồn theo lô bằng cách lấy số đã nhập trừ số đã phát và số đã điều chỉnh. Ứng dụng cảnh báo khi lô sắp hết, hết hàng, sắp hết hạn hoặc đã hết hạn. Dược sĩ ghi lý do khi nhập lô, xuất hủy hoặc kiểm kê. Có thể xem kho theo lô hoặc gộp theo thuốc, tìm không dấu và lọc theo trạng thái. Dược sĩ chỉnh ngưỡng "sắp hết" và "sắp hết hạn" trong Cài đặt.

**Lịch sử và nhật ký**

- Lịch sử hiển thị các đơn đã phát và đã từ chối, ẩn mã người bệnh. Dược sĩ có thể lọc theo kết quả, tìm theo mã đơn hoặc tên thuốc, rồi mở từng lần để xem và in phiếu phát thuốc.
- Mục "Lần chia sẻ dữ liệu" có một dòng cho mỗi lần xác minh. Dòng này ghi đơn nào được xác minh, dược sĩ nào thực hiện, dữ liệu được hỏi (đơn thuốc, dị ứng) và kết quả từng phần. Nhật ký này không lưu thông tin người bệnh, thuốc hay dị ứng.
- Mục "Nhật ký thao tác" ghi ai đã xác minh, phát, từ chối, nhập kho, điều chỉnh kho hoặc đổi cài đặt, cùng thời điểm thực hiện.

**Báo cáo và tiện ích**

- Dược sĩ có thể xem báo cáo theo khoảng ngày (chọn nhanh 7/30/90 ngày, tối đa 92 ngày). Báo cáo có biểu đồ cột cho số đơn phát và từ chối theo từng ngày. Các mục khác cho biết thuốc phát nhiều nhất, lý do và tỷ lệ từ chối, số đơn phát dù trùng dị ứng và số đơn bị chặn vì chưa đồng thuận. Mỗi biểu đồ có bảng đi kèm. File CSV tải về hiển thị đúng tiếng Việt trong Excel. Báo cáo chỉ có số đếm và không chứa thông tin người bệnh.
- Từ màn hình nào cũng có thể nhấn `/` hoặc Ctrl+K để tìm trang, mã đơn, thuốc hoặc số lô. Màn hình chỉ hiện 6 số cuối của mã đơn. Nút sao chép lấy mã đầy đủ.
- Giao diện dùng [`@junctura/health-ui`](https://www.npmjs.com/package/@junctura/health-ui), có chế độ sáng/tối, cho phép chỉnh cỡ chữ và dùng được trên điện thoại.

## Giao diện

Ảnh chụp giao diện dùng dữ liệu giả lập từ `npm run seed:activity`.

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/01-verify.png" alt="Xác minh đơn"><br><sub><b>Xác minh đơn</b>: đơn, dị ứng và cảnh báo thuốc trùng dị ứng trong một màn hình, kèm nguồn dữ liệu</sub></td>
    <td width="50%"><img src="docs/screenshots/02-today.png" alt="Hôm nay"><br><sub><b>Hôm nay</b>: số liệu trong ngày, việc cần xử lý, đơn gần đây</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/03-reports.png" alt="Báo cáo"><br><sub><b>Báo cáo</b>: biểu đồ theo ngày, thuốc phát nhiều nhất, lý do từ chối, tải CSV</sub></td>
    <td width="50%"><img src="docs/screenshots/04-stock.png" alt="Kho"><br><sub><b>Kho</b>: tồn theo lô, cảnh báo sắp hết và sắp hết hạn, xuất hủy, kiểm kê</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/05-history.png" alt="Lịch sử"><br><sub><b>Lịch sử</b>: lọc theo kết quả, tìm theo mã đơn hoặc tên thuốc</sub></td>
    <td width="50%"><img src="docs/screenshots/06-junctura-log.png" alt="Lần chia sẻ dữ liệu"><br><sub><b>Lần chia sẻ dữ liệu</b>: mỗi lần xác minh đã hỏi dữ liệu gì và kết quả. Ảnh dùng tên màn hình cũ.</sub></td>
  </tr>
</table>

Dược sĩ có thể in phiếu cho mỗi lần phát thuốc. Nếu phát dù trùng dị ứng, phiếu ghi rõ lý do. Dược sĩ cũng có thể dùng camera điện thoại để quét mã QR trên đơn.

<table>
  <tr>
    <td width="75%"><img src="docs/screenshots/07-slip.png" alt="Phiếu phát thuốc"></td>
    <td width="25%"><img src="docs/screenshots/08-verify-phone.png" alt="Xác minh đơn trên điện thoại"></td>
  </tr>
</table>

## Kiến trúc

```mermaid
flowchart TB
  subgraph BROWSER["Trình duyệt"]
    SPA["Giao diện dược sĩ<br/>React 19 · health-ui"]
  end

  subgraph PHARMACY["Junctura Pharmacy · Node.js 24"]
    API["API dược sĩ<br/>OIDC · chỉ vai trò pharmacist"]
    CALL["Lớp gọi năng lực<br/>@junctura/server-client"]
  end

  J["Junctura DX-OS · Tầng 1<br/>định danh · đồng thuận · vé gọi · nhật ký chuỗi băm · kho bản ghi"]
  H["Hospital<br/>prescription-verify"]
  C["Clinic<br/>allergy-list"]

  SPA --> API --> CALL
  API -. đăng nhập .-> J
  CALL -- gọi năng lực --> J
  API -- lịch sử · kho · nhật ký --> J
  J -- vé dùng một lần --> H
  J -- vé dùng một lần --> C
```

Junctura có ba tầng. Tầng 1 là lõi [Junctura DX-OS](https://github.com/vku2-open-source-2026/junctura-dxos). Tầng 2 là Junctura Workspace, gồm các ứng dụng dùng chung cho nhiều ngành. Tầng 3 gồm các gói và ứng dụng theo ngành. Pharmacy thuộc gói Y tế [Junctura Health](https://github.com/vku2-open-source-2026/junctura-health) ở tầng này.

Pharmacy trao đổi với các ứng dụng khác qua Junctura. Ứng dụng không gọi trực tiếp hay đọc cơ sở dữ liệu của các ứng dụng đó. Lịch sử phát thuốc, dữ liệu kho và nhật ký nằm trong kho bản ghi của Tầng 1, nên Pharmacy không cần cơ sở dữ liệu riêng.

### Một lần xác minh đơn diễn ra thế nào

```mermaid
sequenceDiagram
  participant D as Dược sĩ
  participant P as Pharmacy
  participant J as Junctura
  participant H as Hospital
  participant C as Clinic
  D->>P: Quét mã QR trên đơn
  par Đơn thuốc
    P->>J: prescription-verify (dispensing, người bệnh)
    J->>J: Kiểm tra đồng thuận, ghi nhật ký chuỗi băm
    J->>H: Gọi kèm vé dùng một lần
    H-->>J: Đơn hợp lệ, thuốc, đã phát chưa
  and Dị ứng
    P->>J: allergy-list (dispensing, người bệnh)
    J->>C: Gọi kèm vé dùng một lần
    C-->>J: Dị ứng và allergyState
  end
  J-->>P: Hai kết quả
  P->>P: Tính có phát được không, ghi nhật ký (không có nội dung)
  P-->>D: Kết quả nhìn một lần
```

### Hai năng lực Pharmacy gọi

Pharmacy gọi hai năng lực theo [hợp đồng dùng chung](https://github.com/vku2-open-source-2026/junctura-health/tree/main/contracts) (`@junctura/health-contracts` 1.1.0). Ứng dụng chỉ gọi năng lực do các bên khác cung cấp.

| Năng lực | Bên cung cấp | Mục đích | Cấp cứu |
| --- | --- | --- | --- |
| `prescription-verify` | Hospital | `dispensing` | Không |
| `allergy-list` | Clinic | `dispensing` | Có |

Mỗi lần gọi trả về một trong các kết quả sau: `ok`, `no-consent`, `not-authorized`, `unavailable`, `failed`, `invalid-output`.

### Mã QR trên đơn

Mọi lần gọi năng lực đều cần mã người bệnh trong `context.dataSubject`. Vì vậy, mã QR chứa cả mã đơn và mã người bệnh theo quy ước tạm `JH1|RX|<mã đơn>|<mã người bệnh>`. Ví dụ một mã QR là `JH1|RX|DT-2026-004521|3f8a2c1e-9b4d-4c7a-8e2f-1a2b3c4d5e6f`. Mã đơn dài 1–32 ký tự và không chứa `|`. Mã người bệnh là UUID chữ thường. Pharmacy sẽ chuyển sang bộ đọc dùng chung khi `@junctura/health-contracts` cung cấp bộ đọc đó.

### Mô hình bảo mật

| Lớp | Cơ chế |
| --- | --- |
| Xác thực | Người dùng đăng nhập qua Junctura (OpenID Connect, PKCE). Máy chủ kiểm tra chữ ký RS256, bên cấp token và hạn của token. Chỉ tài khoản dược sĩ của ứng dụng này được truy cập. Tài khoản khác nhận 403 |
| Lấy dữ liệu | Pharmacy chỉ lấy dữ liệu qua Junctura với mục đích `dispensing` và truyền mã người bệnh trong `context.dataSubject`. Máy chủ kiểm tra kết quả theo schema của hợp đồng |
| Ghi dữ liệu | Máy chủ xác minh lại đơn trước khi phát. Thuốc và số lượng phải khớp đơn. Máy chủ chỉ lấy hàm lượng từ đơn |
| Riêng tư | Phản hồi API, lịch sử và nhật ký không chứa mã người bệnh. Nhật ký không chứa thông tin thuốc hay dị ứng. Máy chủ chỉ ghi mã lỗi vào log |
| Đầu vào | Máy chủ yêu cầu JSON tối đa 4 KiB và đúng `content-type`. Nếu đầu vào sai, máy chủ trả 400, 413 hoặc 415 |
| Bí mật | Thông tin kết nối Junctura nằm trong biến môi trường hoặc file `.env` (đã loại khỏi git). Ứng dụng không gửi thông tin này tới trình duyệt hay đóng vào image Docker |

### Giới hạn đã biết

- Giao diện chặn phát thuốc nếu Hospital hoặc Clinic trả `no-consent`. Nếu chỉ Clinic trả `no-consent` và đơn đủ điều kiện phát, API vẫn có thể chấp nhận yêu cầu ghi nhận phát thuốc. Bộ đếm thiếu đồng thuận trên trang Hôm nay và Báo cáo chỉ tính kết quả từ Hospital (`prescription-verify`).
- Màn hình xác minh lấy trạng thái phát từ Hospital. Nếu Hospital chưa cập nhật sau khi Pharmacy ghi nhận phát thuốc, màn hình có thể vẫn hiện «Chưa phát». Khi nhận yêu cầu ghi nhận phát thuốc, API kiểm tra lịch sử của Pharmacy và từ chối ghi trùng.

## Bắt đầu theo vai

Dược sĩ mở **Xác minh đơn** rồi quét QR hoặc chọn **Nhập tay** để điền mã đơn và mã người bệnh. Hospital cung cấp `prescription-verify`. Clinic cung cấp `allergy-list` khi được phép.

Với đơn mẫu còn hạn và chưa phát, màn hình sẽ hiện **Đơn hợp lệ · Chưa phát**. Dược sĩ xác minh đơn và ghi nhận phát thuốc ở hai thao tác riêng.

Dùng Junctura Suite **0.6.0** theo [manifest Suite](https://github.com/vku2-open-source-2026/junctura-health/blob/v0.6.0/suite.json). Tải file nén mã nguồn và file `.sha256` từ [bản phát hành Pharmacy v0.6.0](https://github.com/vku2-open-source-2026/junctura-pharmacy/releases/tag/v0.6.0). Chạy `sha256sum -c` để kiểm tra trước khi giải nén. Trong thư mục vừa giải nén, chạy các lệnh cài và build bên dưới. Sau đó làm theo [hướng dẫn Suite 0.6.0](https://github.com/vku2-open-source-2026/junctura-health/blob/v0.6.0/docs/SUITE.md) để chuẩn bị Core và dữ liệu giả lập.

## Bắt đầu nhanh

Pharmacy 0.6.0 thuộc Junctura Suite 0.6.0. Bạn cần Git và Node.js 24 (xem `.node-version`).

Để chạy cả hệ thống, bạn cần Docker và hai repo đặt cạnh thư mục Pharmacy. Khởi động [junctura-dxos v0.6.0](https://github.com/vku2-open-source-2026/junctura-dxos/tree/v0.6.0) bằng `npm run local:up` và chạy `npm run demo:setup` trong [junctura-health v0.6.0](https://github.com/vku2-open-source-2026/junctura-health/tree/v0.6.0). Nếu Health nằm ở thư mục khác, đặt `JUNCTURA_HEALTH_DIR` trỏ đến thư mục đó.

```sh
git clone --branch v0.6.0 https://github.com/vku2-open-source-2026/junctura-pharmacy.git
cd junctura-pharmacy
npm ci                # cài thư viện máy chủ từ lockfile
npm run web:install   # cài thư viện giao diện từ lockfile
npm run build         # build giao diện vào web/dist
npm run seed:stock    # (tùy chọn) nạp kho thuốc mẫu
npm run seed:activity # (tùy chọn) nạp 30 ngày hoạt động giả lập
npm start             # chạy máy chủ
```

Mở <http://localhost:5184> và đăng nhập bằng tài khoản `duocsi.nhathuoc`. Lấy mật khẩu trong file `.junctura/demo/accounts.env` của junctura-health.

**Chạy bằng Docker.** Image dùng bản build nhiều giai đoạn từ [`Dockerfile`](Dockerfile). Tiến trình trong container chạy dưới tài khoản không có quyền root. Truyền thông tin kết nối qua `--env-file` và gắn junctura-health ở chế độ chỉ đọc.

```sh
docker build -t junctura-pharmacy:dev .
docker run --rm -p 5184:5184 \
  -v "$(pwd)/../junctura-health:/junctura-health:ro" \
  --env-file ../junctura-health/.junctura/demo/junctura-pharmacy.env \
  junctura-pharmacy:dev
```

Nếu `JUNCTURA_URL` trỏ tới Junctura chạy trên máy chủ Docker, thêm `--add-host=host.docker.internal:host-gateway` và cập nhật `JUNCTURA_URL` trong env-file cho phù hợp.

**Phát triển giao diện.** Chạy `npm run dev:server` để mở API ở cổng 5194 và `npm run dev` để mở giao diện ở cổng 5184. Giao diện tự chuyển yêu cầu tới `/api` sang cổng 5194.

**Thử trọn luồng khi Hospital, Clinic, MyHealth chưa chạy (chỉ khi phát triển).** Bạn có thể dùng hai công cụ trong `scripts/` để thay tạm các ứng dụng này. Chúng nằm ngoài Pharmacy và sẽ được bỏ đi khi có ứng dụng thật.

```sh
# Provider tạm đóng vai Hospital (prescription-verify) và Clinic (allergy-list) từ dữ liệu mẫu
# của junctura-health (chỉ đọc), qua đúng cơ chế đổi vé của Junctura.
# Cần junctura-dxos đã bật C4A, có mạng providers và chứng chỉ (npm run provider:pki -- clinic hospital).
DEV_PROVIDER_UID=$(id -u) npm run dev:providers

# Đồng thuận mẫu của một người bệnh cho Nhà thuốc (như MyHealth sẽ làm); --revoke để thu hồi.
npm run dev:consent -- benhnhan.an
```

Provider tạm thêm đơn mẫu `DT-2026-004537` để thử cảnh báo dị ứng. Đơn kê Amoxicillin cho Nguyễn Văn An, người bị dị ứng Penicillin.

### Lệnh thường dùng

| Lệnh | Tác dụng |
| --- | --- |
| `npm start` | Chạy máy chủ và giao diện đã build |
| `npm run build` | Build giao diện vào `web/dist` |
| `npm run dev:server` · `npm run dev` | Chạy API và giao diện ở chế độ phát triển |
| `npm run seed:stock` | Nạp kho mẫu từ danh mục thuốc dùng chung. Chạy lại không tạo dữ liệu trùng |
| `npm run seed:activity` | Nạp khoảng 30 ngày hoạt động giả lập (phát, từ chối, gọi Junctura, nhật ký) để các trang Hôm nay, Báo cáo, Lịch sử và Nhật ký có số liệu. Chỉ nạp một lần |
| `npm run dev:providers` · `npm run dev:consent` | Provider tạm và đồng thuận mẫu để thử trọn luồng khi phát triển |
| `npm run check` | Kiểm tra header SPDX, giấy phép và thư viện |
| `npm run check:reuse` | Kiểm tra tuân thủ REUSE 3.3 (cần `pip install -r requirements-reuse.txt`, hoặc `docker run --rm -v "$PWD":/data fsfe/reuse:6.2.0 lint`) |
| `npm run check:storage` | Kiểm tra máy chủ không lưu dữ liệu cục bộ (SQLite, ghi tệp) |
| `npm test` · `npm run web:test` | Kiểm thử máy chủ và kiểm thử giao diện |

## Cấu hình

Máy chủ đọc thông tin kết nối từ file `.junctura/demo/junctura-pharmacy.env` do `demo:setup` tạo. Xem mẫu trong [`.env.example`](.env.example). Nếu thiếu biến bắt buộc, máy chủ báo tên biến đó. Khi cả môi trường và file đều có cùng một biến, máy chủ dùng giá trị từ môi trường.

| Biến | Ý nghĩa | Mặc định |
| --- | --- | --- |
| `JUNCTURA_HEALTH_DIR` | Vị trí repo junctura-health (danh sách nhân viên, file kết nối) | `../junctura-health` |
| `JUNCTURA_PHARMACY_ENV` | Dùng file kết nối khác | `<JUNCTURA_HEALTH_DIR>/.junctura/demo/junctura-pharmacy.env` |
| `JUNCTURA_ISSUER`, `JUNCTURA_WEB_CLIENT_ID` | Nhà cấp định danh và client đăng nhập của giao diện (bắt buộc) | không có |
| `JUNCTURA_CONSOLE_URL` | URL công khai của Junctura Console để mở nguồn gốc bản ghi | không có |
| `JUNCTURA_APP_ID` | UUID công khai của ứng dụng Pharmacy trong Junctura để mở nguồn gốc bản ghi | không có |
| `JUNCTURA_URL`, `JUNCTURA_APP_CLIENT_ID`, `JUNCTURA_APP_CLIENT_SECRET` | Gateway của Junctura và tài khoản kỹ thuật của máy chủ. Nếu thiếu, người dùng vẫn đăng nhập được, còn các yêu cầu xác minh, phát thuốc, kho và nhật ký trả 503 | không có |
| `PORT` (hoặc `WEB_PORT`), `HOST` | Địa chỉ lắng nghe của giao diện và API | `5184`, `127.0.0.1` |
| `PHARMACY_STATIC_DIR` | Thư mục giao diện đã build | `web/dist` |

## Công nghệ

| Thành phần | Công nghệ |
| --- | --- |
| Máy chủ | Node.js 24 (không dùng framework), [`@junctura/server-client`](https://www.npmjs.com/package/@junctura/server-client), [`@junctura/health-contracts`](https://www.npmjs.com/package/@junctura/health-contracts) |
| Lưu trữ | Lịch sử, kho và nhật ký nằm trong kho bản ghi của Junctura. Pharmacy không có cơ sở dữ liệu riêng |
| Giao diện | React 19, Vite, TypeScript, Tailwind CSS, [`@junctura/health-ui`](https://www.npmjs.com/package/@junctura/health-ui), `lucide-react` |
| Quét mã QR | Giao diện dùng `BarcodeDetector` khi trình duyệt hỗ trợ, dùng [`jsqr`](https://www.npmjs.com/package/jsqr) làm phương án dự phòng và vẽ khung hình lên canvas |
| Đóng gói, CI | npm, Docker, GitHub Actions |

Dự án khai báo thư viện bên thứ ba trong `package.json` và `package-lock.json` ở thư mục gốc và `web/`. Khi cài, npm tải các thư viện từ registry. Repo không chứa bản sao mã nguồn của các thư viện này.

## Tài liệu

Xem chi tiết trong tài liệu [API](docs/API.md), [Cấu hình](docs/CONFIGURATION.md) và [Kiểm thử](docs/TESTING.md).

| | |
| --- | --- |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Quy trình đóng góp, quy tắc bắt buộc |
| [CHANGELOG.md](CHANGELOG.md) | Lịch sử thay đổi |
| [SECURITY.md](SECURITY.md) | Cách báo lỗ hổng bảo mật |
| [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) | Quy tắc ứng xử |
| [THIRD-PARTY.md](THIRD-PARTY.md) | Thư viện bên thứ ba, phiên bản và giấy phép |
| [`.env.example`](.env.example) | Mẫu biến môi trường |
| [Tính năng từng ứng dụng](https://github.com/vku2-open-source-2026/junctura-health/blob/main/docs/APPS.md) | Phạm vi Pharmacy trong Junctura Health |
| [Hợp đồng năng lực](https://github.com/vku2-open-source-2026/junctura-health/tree/main/contracts) | Dữ liệu vào, ra, mục đích được phép |
| [Dựng ứng dụng Tầng 3 mới](https://github.com/vku2-open-source-2026/junctura-health/blob/main/docs/new-app.md) | Cách Pharmacy được dựng trên Junctura |
| [Junctura DX-OS v0.6.0](https://github.com/vku2-open-source-2026/junctura-dxos/tree/v0.6.0) | Tầng 1 cung cấp định danh, đồng thuận, vé gọi và nhật ký |

## Cấu trúc thư mục

```text
server/         API, đăng nhập, gọi năng lực, xác minh, phát thuốc, kho, nhật ký
web/            giao diện React (web/src)
tests/          kiểm thử máy chủ
scripts/        kiểm tra SPDX và REUSE, nạp kho mẫu
docs/assets/    logo
docs/screenshots/ ảnh chụp giao diện cho README
Dockerfile      ảnh container (build nhiều giai đoạn)
```

## Kiểm thử

```sh
npm run check          # header SPDX, giấy phép, thư viện
npm run check:reuse    # REUSE 3.3
npm run check:storage  # máy chủ không lưu dữ liệu cục bộ
npm test               # máy chủ: đăng nhập, gọi năng lực, xác minh, phát thuốc, kho, nhật ký
npm run web:test       # giao diện: xác minh, phát thuốc, lịch sử, kho, nhật ký
```

Với mỗi Pull Request, GitHub Actions chạy cả năm lệnh trên và build giao diện.

## Đóng góp

Dự án chào đón mọi đóng góp. Bạn có thể báo lỗi và gửi đề xuất qua [Issues](https://github.com/vku2-open-source-2026/junctura-pharmacy/issues). Với lỗ hổng bảo mật, hãy làm theo [SECURITY.md](SECURITY.md).

Trước khi gửi Pull Request, đọc [CONTRIBUTING.md](CONTRIBUTING.md) và [Quy tắc ứng xử](CODE_OF_CONDUCT.md). Viết commit theo chuẩn Conventional Commits. Không commit file `.env` hay khóa bí mật. Xem lịch sử thay đổi trong [CHANGELOG.md](CHANGELOG.md).

## Giấy phép

Junctura Pharmacy là phần mềm tự do, phát hành theo [Apache License 2.0](LICENSE), giấy phép nguồn mở được OSI phê chuẩn. Copyright 2026 Junctura Contributors.

Bạn được dùng, sửa đổi và phân phối lại phần mềm, kể cả cho mục đích thương mại. Bạn cần giữ lại thông báo bản quyền và giấy phép, đồng thời ghi rõ các thay đổi. Giấy phép cấp quyền sử dụng bằng sáng chế liên quan và không kèm bảo hành.

<!-- REUSE-IgnoreStart -->
- Mỗi file mã nguồn ghi giấy phép bằng header [SPDX](https://spdx.dev/) (`SPDX-License-Identifier: Apache-2.0`). Dự án khai báo các file không hỗ trợ chú thích (JSON, dữ liệu) trong [REUSE.toml](REUSE.toml), tuân thủ chuẩn [REUSE 3.3](https://reuse.software/) và kiểm tra bằng `reuse lint`.
<!-- REUSE-IgnoreEnd -->
- Xem toàn văn giấy phép trong [LICENSE](LICENSE) và thông báo bản quyền trong [NOTICE](NOTICE).
- Các thành phần bên thứ ba giữ giấy phép nguồn mở riêng. Dự án khai báo chúng trong `package.json` và cài từ registry. Dự án không chép hay sửa mã nguồn của chúng. Xem danh sách, phiên bản và giấy phép trong [THIRD-PARTY.md](THIRD-PARTY.md).
