// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import { fileURLToPath } from "node:url";
import webConfig from "../web/vite.config.ts";

export default {
  ...webConfig,
  server: { ...webConfig.server, fs: { allow: [fileURLToPath(new URL("..", import.meta.url))] } },
  resolve: { dedupe: ["react", "react-dom", "vitest", "@testing-library/react"] },
  test: { ...webConfig.test, dir: "../tests", include: ["**/*.test.tsx"] },
};
