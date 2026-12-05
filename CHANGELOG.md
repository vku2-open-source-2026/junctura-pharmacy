<!-- SPDX-FileCopyrightText: 2026 Junctura Contributors -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# Changelog

All notable changes to Junctura Pharmacy are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow
[Semantic Versioning](https://semver.org/).

## Unreleased

## 0.6.0

- Use the shared Junctura Suite version for the component release.
- Include full browser dependency and font license notices in the built application and verify them in the runtime image.

## 0.3.1

- Document prescription verification and bundle the font licenses with the browser assets.

- Recheck consent in the background after revocations or reconnects and preserve dispensing drafts.
- Match dispensing lots by strength, serialize stock and dispensing writes, and require an explicit physical count.
- Print the receipt after dispensing and keep verification inputs when consent is missing.
- Count each prescription once per day and align missing-consent totals across views.
- Show signed stock adjustments, confirm disposals, reject past expiries, and acknowledge saves.
- Place refusal beside dispensing and highlight severe allergy confirmations.
- Remove the patient identifier from verification responses.

## [0.3.0] - 2026-12-04

- Add a provenance link to dispensing and refusal details when configured.
- Show a live "patient just revoked consent" banner on the verify screen, streamed from DX-OS `GET /v1/events` through a new `GET /api/events/consents` proxy.

## [0.2.1] - 2026-12-01

- Clarify the three-tier model in the README and add a `check:storage` guard against local app data.

## [0.2.0] - 2026-12-01

### Added

- Khung ứng dụng: đăng nhập Junctura cho nhân viên nhà thuốc.
- Gọi năng lực `prescription-verify` và `allergy-list` qua Junctura.
- API xác minh đơn thuốc bằng QR hoặc mã đơn nhập tay, kèm kiểm tra dị ứng.
- API phát thuốc theo lô, từ chối có lý do và lịch sử lưu ở kho bản ghi của Junctura.
- Giao diện xác minh, hiển thị dị ứng, phát hoặc từ chối đơn và xem lịch sử.
- Dockerfile, `.dockerignore` và hướng dẫn chạy bằng Docker.
- Kho thuốc theo lô (sổ nhập, cảnh báo sắp hết và sắp hết hạn, nhập lô, `npm run seed:stock`).
- Nhật ký các lần gọi Junctura, không lưu thông tin người bệnh.

- Cảnh báo thuốc trùng dị ứng theo tên và nhóm dị ứng; phát thuốc trùng dị ứng phải ghi lý do.
- Trang Hôm nay; Landing đầy đủ; quét QR bằng camera (thêm `jsqr`); trạng thái rỗng có hướng dẫn.
- Chọn lô từ kho khi phát, hộp xác nhận trước khi phát; nhật ký thao tác; phiếu phát thuốc in được.
- Xuất hủy và kiểm kê kho, xem kho theo thuốc, tìm và lọc; báo cáo theo khoảng ngày và CSV; cài đặt ngưỡng kho.
- Tìm nhanh toàn cục; mã đơn hiển thị bằng IdChip.
- SECURITY.md, CODE_OF_CONDUCT.md, THIRD-PARTY.md.

### Changed

- Requires Junctura DX-OS 0.3.0; package versions 0.0.0 and 0.1.0 were never released or tagged.
- Upgrade to Junctura DX-OS 0.3.0: record lists follow the v2 cursor, appends send an idempotency key, and capability failures recognise the 0.3 consent codes and rate limits.

### Fixed

- Không cho phát thuốc từ lô đã hết hạn.
