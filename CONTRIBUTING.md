<!-- SPDX-FileCopyrightText: 2026 Junctura Contributors -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# Đóng góp cho Junctura Pharmacy

## Quy trình

1. Mở Issue mới hoặc nhận một Issue có sẵn.
2. Tạo nhánh từ `main` và đặt tên theo mẫu `feat/<việc>`, `fix/<việc>`, `docs/<việc>` hoặc `chore/<việc>`.
3. Dùng tiền tố `feat:`, `fix:`, `docs:`, `chore:` hoặc `test:` cho commit theo [Conventional Commits](https://www.conventionalcommits.org/).
4. Trước khi push, chạy `npm run check`, `npm run check:reuse`, `npm run check:storage` và `npm test`.
5. Mở Pull Request vào `main`. Viết tiêu đề bằng tiếng Anh theo Conventional Commits và phần mô tả bằng tiếng Việt theo mẫu. Pull Request cần CI xanh và một người khác duyệt.

## Quy tắc bắt buộc

- Đặt header SPDX ở đầu mỗi file nguồn. Dùng cú pháp comment của file.

  <!-- REUSE-IgnoreStart -->
  ```js
  // SPDX-FileCopyrightText: 2026 Junctura Contributors
  // SPDX-License-Identifier: Apache-2.0
  ```
  <!-- REUSE-IgnoreEnd -->

  Với file không hỗ trợ comment, như JSON hoặc file dữ liệu, khai báo trong `REUSE.toml`.
- Không chép thư viện vào repo. Khai báo thư viện trong `package.json` và commit lockfile. Không được commit `node_modules/`.
- Không dùng dữ liệu người bệnh thật. Chỉ lấy dữ liệu người bệnh qua Junctura. Không đọc trực tiếp seed của ứng dụng khác.
- Không commit thông tin bí mật như `.env`, khóa hay token. Mô tả các biến môi trường trong `.env.example`.
- Hợp đồng năng lực dùng chung nằm trong `junctura-health/contracts`. Nếu cần đổi hợp đồng, hãy sửa ở đó trước.
- Ghi các thay đổi đáng chú ý vào mục `Unreleased` trong `CHANGELOG.md`.
