// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { setImmediate } from "node:timers/promises";
import test from "node:test";
import { createApp } from "../server/app.mjs";
import { createDispensingStore } from "../server/dispensing.mjs";
import { createStock } from "../server/stock.mjs";

const code = "DT-2026-004521";
const patient = "0a1b2c3d-4e5f-4a6b-8c7d-8e9f0a1b2c3d";
const lot = { name: "Amoxicillin", lot: "LOT-A" };
const receipt = { ...lot, strength: "500 mg", quantity: 10, expiresAt: "2099-01-01" };

function setup(prescribedStrength) {
  const records = [];
  const client = {
    async request(path, options = {}) {
      const collection = new URL(path, "http://memory.test").pathname.split("/").pop();
      if (options.method === "POST") {
        // Let competing requests finish reading before an unprotected write becomes visible.
        await setImmediate();
        const record = { id: `r${records.length + 1}`, collection, data: options.json.data };
        records.push(record);
        return { json: async () => record };
      }
      return { json: async () => ({ items: records.filter(record => record.collection === collection) }) };
    },
  };
  const dispensing = createDispensingStore({ client });
  const stock = createStock({ client, dispensing });
  const capabilities = {
    async call(slug) {
      const output = slug === "prescription-verify"
        ? { valid: true, dispensed: false, expiresAt: "2099-01-01", items: [{ name: lot.name, strength: prescribedStrength, quantity: 10 }] }
        : { allergies: [], allergyState: "recorded" };
      return { status: "ok", output };
    },
  };
  const staff = new Map([["tester", { username: "tester", role: "pharmacist" }]]);
  const handle = createApp({
    config: { issuer: "https://id.example.test" }, data: { staff },
    verifier: async () => ({ preferred_username: "tester" }), capabilities, dispensing, stock,
  });

  // Run the real JSON routes without opening a loopback port.
  async function post(path, body) {
    const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), {
      url: path, method: "POST", headers: { authorization: "Bearer test", "content-type": "application/json" },
    });
    const response = {};
    await handle(req, {
      writeHead(status) { response.status = status; },
      end(json) { response.body = JSON.parse(json); },
    });
    return response;
  }

  return {
    stock, dispensing, post,
    dispense: item => post("/api/dispense", { prescriptionCode: code, patient, items: [{ ...lot, ...item }] }),
    adjust: input => post("/api/stock/adjust", { ...lot, reason: "Kiểm tra tồn kho", ...input }),
  };
}

test("dispensing requires a known lot to match strength and debits the matching lot", async () => {
  const { stock, dispense, dispensing } = setup("500mg");
  await stock.receive(receipt);
  await stock.receive({ ...receipt, strength: "250 mg", lot: "LOT-B" });

  assert.deepEqual(await dispense({ lot: "LOT-B", quantity: 3 }), {
    status: 409, body: { error: "lot-strength-mismatch" },
  });
  assert.equal((await dispensing.list()).length, 0);
  assert.equal((await dispense({ quantity: 3 })).status, 201);
  assert.deepEqual((await stock.summary()).map(item => [item.lot, item.onHand]), [["LOT-A", 7], ["LOT-B", 10]]);
});

test("stock ignores historical deductions with a conflicting strength and retains deductions without a strength", async () => {
  const { stock, dispense, dispensing } = setup();
  await stock.receive(receipt);
  await dispensing.add({ outcome: "dispensed", items: [{ ...lot, strength: "250 mg", quantity: 6 }] });

  assert.equal((await dispense({ quantity: 5 })).status, 201);
  assert.equal((await stock.summary())[0].onHand, 5);
});

test("receiving a second strength under the same medicine and lot number returns 409", async () => {
  const { stock, post } = setup();
  await stock.receive(receipt);
  assert.deepEqual(await post("/api/stock", { ...receipt, strength: "250mg" }), {
    status: 409, body: { error: "lot-strength-mismatch" },
  });
  assert.equal((await stock.summary())[0].onHand, 10);
});

test("concurrent dispensing of one prescription creates only one record even with different lots", async () => {
  const { dispense, dispensing } = setup("500 mg");
  const results = await Promise.all([dispense({ quantity: 3 }), dispense({ lot: "LOT-B", quantity: 3 })]);

  assert.deepEqual(results.map(result => result.status).sort(), [201, 409]);
  assert.deepEqual(results.find(result => result.status === 409).body, { error: "already-dispensed" });
  assert.equal((await dispensing.list()).length, 1);
});

test("concurrent dispensing and disposal of the same lot cannot overdraw it", async () => {
  const { stock, dispense, adjust } = setup("500 mg");
  await stock.receive(receipt);
  const results = await Promise.all([dispense({ quantity: 7 }), adjust({ kind: "dispose", quantity: 7 })]);

  assert.deepEqual(results.map(result => result.status).sort(), [201, 409]);
  assert.equal((await stock.summary())[0].onHand, 3);
});

test("counts reject omitted, null or blank values and allow an explicit zero", async () => {
  const { stock, adjust } = setup();
  await stock.receive(receipt);

  for (const counted of [undefined, null, "", " "]) {
    assert.deepEqual(await adjust({ kind: "count", counted }), { status: 400, body: { error: "invalid-request" } });
  }
  assert.equal((await stock.summary())[0].onHand, 10);

  const results = await Promise.all([adjust({ kind: "count", counted: 0 }), adjust({ kind: "count", counted: 0 })]);
  assert.deepEqual(results.map(result => result.status), [201, 201]);
  assert.deepEqual(results.map(result => result.body.removed).sort((a, b) => a - b), [0, 10]);
  assert.equal((await stock.summary())[0].onHand, 0);
});
