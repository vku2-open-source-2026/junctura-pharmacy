// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import test from "node:test";
import { appendRecord, listRecords } from "../server/records.mjs";

function memoryClient({ pageSize = 100 } = {}) {
  const records = [];
  const requests = [];
  const append = (collection, data) => {
    const record = { id: `r-${records.length + 1}`, collection, data: { ...data } };
    records.push(record);
    return record;
  };
  return {
    records,
    requests,
    async request(path, options = {}) {
      const url = new URL(path, "http://memory.test");
      const collection = url.pathname.split("/").at(-1);
      requests.push({ path: url.pathname, search: url.search, method: options.method ?? "GET", idempotencyKey: options.idempotencyKey, json: options.json });
      if (options.method === "POST") return { json: async () => append(collection, options.json.data) };
      const limit = Math.min(Number(url.searchParams.get("limit") ?? pageSize), pageSize);
      const start = Number(url.searchParams.get("cursor") ?? 0);
      const mine = records.filter(record => record.collection === collection);
      const items = mine.slice(start, start + limit).map(record => ({ id: record.id, data: record.data }));
      const next = start + limit < mine.length ? String(start + limit) : null;
      return { json: async () => ({ items, ...(next === null ? {} : { nextCursor: next }) }) };
    },
  };
}

test("record lists follow the v2 cursor until the last page", async () => {
  const client = memoryClient({ pageSize: 2 });
  for (const prescriptionCode of ["DT-1", "DT-2", "DT-3", "DT-4", "DT-5"]) {
    await appendRecord(client, "dispensations", { prescriptionCode });
  }
  const records = await listRecords(client, "dispensations");
  assert.deepEqual(records.map(record => record.prescriptionCode), ["DT-1", "DT-2", "DT-3", "DT-4", "DT-5"]);
  assert.equal(records[0].id, "r-1");
  assert.equal(client.requests.filter(request => request.method === "GET").length, 3);
});

test("a repeated cursor stops the list instead of looping forever", async () => {
  const calls = [];
  const client = {
    async request(path) {
      calls.push(path);
      return { ok: true, json: async () => ({ items: [{ id: "r-1", data: { prescriptionCode: "DT-1" } }], nextCursor: "same" }) };
    },
  };
  assert.deepEqual((await listRecords(client, "dispensations")).map(record => record.prescriptionCode), ["DT-1"]);
  assert.equal(calls.length, 2);
});

test("appends carry an idempotency key and the record body DX-OS 0.3 expects", async () => {
  const client = memoryClient();
  const record = await appendRecord(client, "dispensations", { prescriptionCode: "DT-1", outcome: "dispensed" });
  assert.deepEqual(record.data, { prescriptionCode: "DT-1", outcome: "dispensed" });
  assert.match(client.requests[0].idempotencyKey, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.deepEqual(client.requests[0].json, { data: { prescriptionCode: "DT-1", outcome: "dispensed" } });
});
