<!-- SPDX-FileCopyrightText: 2026 Junctura Contributors -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# Đối chiếu lời gọi DX-OS với hợp đồng 0.3.0

Tài liệu này liệt kê mọi chỗ Pharmacy nói chuyện với Junctura DX-OS, đối chiếu với
`docs/UPGRADE-0.3.md`, Foundation/Capability OpenAPI và `docs/CORE_API.md` của DX-OS
0.3.0. Cột `file:dòng` trỏ tới mã sau khi nâng cấp.

## 1. Lời gọi DX-OS

| Lời gọi | file:dòng | Trạng thái | Lý do |
| --- | --- | --- | --- |
| `POST /identity/realms/junctura/protocol/openid-connect/token` (client credentials, SDK tự gọi) | `server/main.mjs:38` | Giữ | Đây là token dịch vụ của ứng dụng. Hợp đồng 0.3 vẫn cho backend gọi Core bằng token dịch vụ; token ủy quyền chỉ bắt buộc khi gọi Core thay mặt người dùng. |
| `GET /protocol/openid-connect/auth` (trình duyệt, PKCE) | `web/src/auth.ts:22` | Giữ | DX-OS 0.3 vẫn chuyển tiếp `/identity/` cho Keycloak; luồng đăng nhập của ứng dụng không đổi. |
| `GET /protocol/openid-connect/logout` (trình duyệt) | `web/src/auth.ts:33` | Giữ | Cùng lý do; không có route Core bị đổi tên. |
| `POST /protocol/openid-connect/token` (authorization code + refresh, trình duyệt) | `web/src/auth.ts:46` | Giữ | Cùng nhà cấp, cùng client công khai; token đăng nhập vẫn do Keycloak cấp. |
| `GET /protocol/openid-connect/certs` (JWKS) | `server/jwt.mjs:22` | Giữ | Máy chủ Pharmacy tự kiểm chữ ký token đăng nhập; token người dùng không được chuyển tiếp tới Core. |
| `GET /v1/capabilities` với `cursor` (discover) | `server/junctura.mjs:36` | Giữ | Route và hình dạng `{items,nextCursor}` không đổi; consumer view 0.3 vẫn có các trường app dùng (`state`, `version`, `digest`, `manifest.capabilityId`). |
| `POST /v1/capability-executions` (`target.kind=capability`, `input`, `context.purpose=dispensing`, `context.dataSubject`, `Idempotency-Key` do SDK sinh) | `server/junctura.mjs:56` | Sửa | Route và body không đổi, nhưng 0.3 thêm mã lỗi consent (`consent_missing`, `consent_revoked`, `consent_expired`), `unit_mismatch`/`not_assigned_to_app`/`delegation_not_allowed` và 429 rate/quota. `server/junctura.mjs:6-24` nay phân loại các mã này. |
| `GET /v1/capability-executions/{executionId}` (poll) | `server/junctura.mjs:91` | Sửa | Cùng lý do xử lý lỗi ở trên; các trạng thái `accepted`/`running`/`succeeded`/`failed` của 0.3 không đổi. |
| `GET /v2/data/{collection}?limit=100[&cursor=…]` | `server/records.mjs:22` | Sửa | 0.3 trả `nextCursor`; trước đây ứng dụng chỉ đọc trang đầu (tối đa 100) nên mất bản ghi khi dữ liệu tăng. Nay đi hết các trang, chống lặp cursor và trùng id. |
| `POST /v2/data/{collection}` với `{"data":…}` và `Idempotency-Key` | `server/records.mjs:45` | Sửa | Strict mode 0.3 đòi key cho create; ứng dụng gửi UUID mới cho mỗi lần ghi và không tự retry. Body và quyền owner không đổi. |
| `GET /v2/data/{collection}/{id}` | `server/dispensing.mjs:23` | Giữ | Đọc một bản ghi lịch sử; 0.3 trả thêm `ETag` nhưng ứng dụng chỉ đọc nên không cần `If-Match`. |
| `POST /v1/capability-authorizations/introspect` (`redeemTicket`) | `scripts/dev-providers/provider.mjs:92` | Giữ | Provider tạm của môi trường phát triển đổi vé một lần bằng danh tính backend; route và body không đổi. |
| `GET /v1/identity` (warm-up) | `scripts/dev-providers/provider.mjs:77` | Giữ | Chỉ dùng để lấy token dịch vụ trước khi provider tạm nhận request; route không đổi. |
| `GET /v1/me/consents`, `POST /v1/me/consents`, `POST /v1/me/consents/{id}/revoke` | `scripts/dev-consent.mjs:46`, `:58`, `:52` | Sửa | Helper phát triển cấp/thu hồi đồng thuận mẫu bằng `consumerAppId`; 0.3 vẫn chấp nhận kiểu app cũ cho ứng dụng đang hoạt động. `POST /v1/me/consents` nay gửi `Idempotency-Key` UUID vì 0.3 bắt buộc header này. Đồng thuận theo `recipientUnit` cần subject binding đã xác minh và token ủy quyền (xem mục 2, 3). |
| `connectDemoStack` (Keycloak Admin API và đăng nhập mật khẩu của helper DX-OS) | `scripts/dev-consent.mjs:39` | Giữ | Chỉ dùng cho stack demo local; không phải route Core công khai và không đổi hợp đồng 0.3. |
| Không có lời gọi BPMN (`/v1/workflows/*`) | — | Không áp dụng | Pharmacy không start, hoàn thành hay đăng quy trình; không cần publish định nghĩa tenant. |
| Không có lời gọi `/v1/emergency-accesses*` hay `/v1/exceptional-accesses*` | — | Không áp dụng | Ứng dụng không có luồng hậu kiểm truy cập ngoại lệ. |
| Không có lời gọi object, audit, queue, search hay resource consent | — | Không áp dụng | Ứng dụng chỉ dùng capabilities và `/v2/data` của chính mình. |

## 2. Token ủy quyền

Token đăng nhập của dược sĩ chỉ được máy chủ Pharmacy kiểm chữ ký, hạn và audience,
rồi ánh xạ sang danh sách nhân viên; token đó **không** được chuyển tiếp tới Core.
Mọi lời gọi Core là thao tác backend trên dữ liệu do chính ứng dụng sở hữu
(dispensations, stock-receipts, stock-adjustments, call-log, staff-actions, settings)
hoặc gọi năng lực với `dataSubject` là người bệnh. Vì vậy ứng dụng dùng token dịch vụ,
đúng nhánh "giữ token dịch vụ cho thao tác backend thuần túy" của UPGRADE-0.3 mục 1;
không cần `POST /v1/token-exchange`.

Nếu sau này dữ liệu ghi thuộc người dùng/đơn vị thay vì ứng dụng, phải thêm bước đổi
token như mục 1 của tài liệu nâng cấp, cache theo phiên và fail closed khi Core từ chối.

## 3. Cách ly theo đơn vị và đồng thuận

Pharmacy hiện không khai báo `ownerUnit`/`deploymentUnits`, nên token dịch vụ không có
`resource_unit` và các bản ghi của ứng dụng có `resource_unit = NULL`; RLS 0.3 vẫn cho
token không đơn vị thấy đúng các hàng đó. Ứng dụng không gửi `unit`, `tenant` hay
`resource_unit` trong body/header, đúng hợp đồng.

Nếu vận hành bật `deploymentUnits` cho ứng dụng, phải đặt thuộc tính `junctura_unit`
cho service account trùng đơn vị và lập bản đồ cho các hàng `NULL` cũ trước khi chuyển;
Core không tự gán đơn vị. Đây là bước vận hành, không phải thay đổi mã.

Đồng thuận năng lực vẫn theo app (`consumerAppId`) vì QR đơn thuốc mang subject đăng
nhập của người bệnh và ứng dụng không có subject binding canonical. Nếu chuyển sang
`recipientUnit`, cần đồng thời có binding đã xác minh, token ủy quyền có assignment
trong đơn vị và `context.dataSubjectKind = "canonical"`; đó là thay đổi tính năng,
không nằm trong phạm vi nâng cấp này.

## 4. Mã lỗi 0.3 đã xử lý

| Mã / HTTP | Kết quả trong Pharmacy | file:dòng |
| --- | --- | --- |
| `consent_missing`, `consent_revoked`, `consent_expired` (403) | `no-consent` | `server/junctura.mjs:9`, `server/junctura.mjs:18` |
| `consent_required`, `subject_consent_required` (403, tên 0.2) | `no-consent` | `server/junctura.mjs:9`, `server/junctura.mjs:18` |
| `unit_mismatch`, `not_assigned_to_app`, `capability_not_granted`, `delegation_not_allowed`, `verified_subject_required` (403) | `not-authorized` | `server/junctura.mjs:18` |
| `invalid_token` (401) | `not-authorized` | `server/junctura.mjs:16` |
| `rate_limited`, `quota_exceeded` (429) | `unavailable` (thử lại sau, không coi là kết quả nghiệp vụ) | `server/junctura.mjs:7`, `server/junctura.mjs:20` |
| 0, 404, 502, 503, 504 | `unavailable` | `server/junctura.mjs:7`, `server/junctura.mjs:20` |
| 409/412/413/415/422/428 và lỗi khác | `failed`, không lưu kết quả | `server/junctura.mjs:21` |

SDK `@junctura/server-client` 0.1.0 đọc `{error, requestId}` và ném `JuncturaError` với
`status`, `code`, `requestId`; Pharmacy chỉ dùng `status`/`code`, không ghi token hay
nội dung lỗi chứa dữ liệu người bệnh.

## 5. Không có thay đổi cần làm

- Route không bị xoá giữa 0.2.0 và 0.3.0; các route Pharmacy dùng giữ nguyên path.
- `operationId` đổi tên không ảnh hưởng vì ứng dụng gọi HTTP qua SDK, không sinh client
  từ OpenAPI.
- Không dùng `/v1/emergency-accesses*` nên không cần chuyển sang `/v1/exceptional-accesses*`.
- Không dùng workflow nên không cần `taskId`, `202`, policy đơn vị hay danh sách case.
- Không có OpenAPI riêng của ứng dụng cần cập nhật; Health contracts 1.1.0 giữ nguyên.
