// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import { randomUUID } from "node:crypto";

/** Error every store raises when the Junctura record store cannot be reached. */
export function storeUnavailable() {
  const error = new Error("store-unavailable");
  error.status = 503;
  error.code = "store-unavailable";
  return error;
}

/** Lists every record body of one collection, following the v2 cursor past the 100-row page limit. */
export async function listRecords(client, collection) {
  const items = [];
  const seen = new Set();
  const seenIds = new Set();
  let cursor;
  while (true) {
    const query = new URLSearchParams({ limit: "100" });
    if (cursor !== undefined) query.set("cursor", cursor);
    const response = await client.request(`/v2/data/${encodeURIComponent(collection)}?${query}`);
    if (response.ok === false) throw storeUnavailable();
    const body = await response.json();
    for (const item of Array.isArray(body?.items) ? body.items : []) {
      if (!item?.data || typeof item.data !== "object" || Array.isArray(item.data)) continue;
      if (typeof item.id === "string") {
        if (seenIds.has(item.id)) continue;
        seenIds.add(item.id);
        items.push({ ...item.data, id: item.id });
      } else {
        items.push({ ...item.data });
      }
    }
    const next = typeof body?.nextCursor === "string" && body.nextCursor !== "" ? body.nextCursor : undefined;
    if (next === undefined || seen.has(next)) break;
    seen.add(next);
    cursor = next;
  }
  return items;
}

/** Appends one record with the UUID Idempotency-Key that strict-mode DX-OS 0.3 expects for creates. */
export async function appendRecord(client, collection, data) {
  const response = await client.request(`/v2/data/${encodeURIComponent(collection)}`, {
    method: "POST",
    json: { data },
    idempotencyKey: randomUUID(),
  });
  if (response.ok === false) throw storeUnavailable();
  return response.json();
}
