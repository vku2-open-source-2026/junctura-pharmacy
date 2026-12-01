// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
// Three-tier guard: Pharmacy keeps business data in Junctura DX-OS through
// @junctura/server-client, never in local SQLite or host files.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const FORBIDDEN = /(?:node:sqlite|DatabaseSync|better-sqlite3|writeFile|appendFile|createWriteStream)/;

function serverFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (["node_modules", "test", "tests"].includes(entry.name)) return [];
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return serverFiles(path);
    if (!entry.isFile() || /\.(?:test|spec)\.[^.]+$/.test(entry.name)) return [];
    return [path];
  });
}

const scanned = serverFiles(join(root, "server")).sort();
const violations = [];
for (const file of scanned) {
  for (const [index, line] of readFileSync(file, "utf8").split(/\r\n|\n|\r/u).entries()) {
    if (FORBIDDEN.test(line)) violations.push(`${relative(root, file)}:${index + 1}: ${line.trim()}`);
  }
}

if (violations.length) {
  console.error("Storage check failed: server/ must not persist app data locally");
  for (const violation of violations) console.error(violation);
  process.exitCode = 1;
} else {
  console.log(`Storage check passed: ${scanned.length} server files scanned`);
}
