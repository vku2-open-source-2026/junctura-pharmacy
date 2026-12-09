// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import { allergyBundle, HOSPITAL, prescriptionBundle } from "./fhir-fixtures.mjs";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import test from "node:test";
import { createApp } from "../server/app.mjs";

const patient = "0a1b2c3d-4e5f-4a6b-8c7d-8e9f0a1b2c3d";
const item = { name: "Clopidogrel", lot: "LOT-A", quantity: 10 };

function appRequest(options) {
  const handle = createApp({
    config: { issuer: "https://id.example.test" },
    data: { staff: new Map([["duocsi.nhathuoc", { username: "duocsi.nhathuoc", role: "pharmacist" }]]) },
    verifier: async () => ({ preferred_username: "duocsi.nhathuoc" }),
    ...options,
  });
  return async (url, payload) => {
    const req = Readable.from(payload ? [Buffer.from(JSON.stringify(payload))] : []);
    Object.assign(req, {
      url,
      method: payload ? "POST" : "GET",
      headers: { authorization: "Bearer test", "content-type": "application/json" },
    });
    let status, body;
    await handle(req, {
      writeHead(code) { status = code; },
      end(raw) { body = JSON.parse(raw); },
    });
    return { status, body };
  };
}

test("the verification and dispensing routes count one prescription and keep the full call log", async () => {
  const calls = [];
  const history = [];
  const request = appRequest({
    callLog: { async add(entry) { calls.push(entry); }, async list() { return calls; } },
    dispensing: { async add(entry) { history.push(entry); return entry; }, async list() { return history; } },
    capabilities: {
      async call(slug, { medicationRequestId }, context) {
        assert.equal(context.dataSubject, patient);
        if (medicationRequestId === "DENIED") return { status: "no-consent" };
        const output = slug === "prescription-verify" ? prescriptionBundle(medicationRequestId)
          : slug === "allergy-list" ? allergyBundle(false) : { accepted: true };
        return { status: "ok", output };
      },
    },
  });
  for (const [prescriptionCode, verifyStatus, dispenseStatus] of [["RX-1", 200, 201], ["DENIED", 200, 409]]) {
    const verification = await request("/api/verify", { prescriptionCode, hospitalId: HOSPITAL, patient });
    assert.equal(verification.status, verifyStatus);
    assert.equal(Object.hasOwn(verification.body, "patient"), false);
    assert.ok(!JSON.stringify(verification.body).includes(patient));
    assert.equal((await request("/api/dispense", { prescriptionCode, hospitalId: HOSPITAL, patient, items: [item] })).status, dispenseStatus);
  }
  const { body: overview } = await request("/api/overview");
  const { body: report } = await request(`/api/report?from=${overview.date}&to=${overview.date}`);
  assert.equal(calls.length, 7);
  assert.deepEqual(overview.today, { verified: 2, dispensed: 1, refused: 0, noConsent: 1, allergyOverrides: 0 });
  assert.equal(report.totals.noConsent, overview.today.noConsent);
});

test("receiving stock rejects dates and instants already expired under the stock rules", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-05T03:30:00Z") });
  const receipts = [];
  const request = appRequest({
    stock: { async summary() { return []; }, async receive(entry) { receipts.push(entry); return entry; } },
  });
  for (const expiresAt of ["2026-12-04", "2026-12-05", "2026-12-05T06:00:00+07:00"]) {
    assert.deepEqual(await request("/api/stock", { ...item, strength: "75 mg", expiresAt }),
      { status: 400, body: { error: "invalid-request" } });
  }
  for (const expiresAt of ["2026-12-05T15:00:00+07:00", "2026-12-06"]) {
    assert.equal((await request("/api/stock", { ...item, strength: "75 mg", expiresAt })).status, 201);
  }
  assert.deepEqual(receipts.map(entry => entry.expiresAt), ["2026-12-05T15:00:00+07:00", "2026-12-06"]);
});
