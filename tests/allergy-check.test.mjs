// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import test from "node:test";
import { getContract } from "@junctura/health-contracts";
import { readMedicationDispense } from "@junctura/health-contracts/fhir";
import { createApp } from "../server/app.mjs";
import { createCapabilityCaller } from "../server/junctura.mjs";
import { allergyBundle, HOSPITAL, prescriptionBundle, prescriptionQr } from "./fhir-fixtures.mjs";

const PATIENT = "0a1b2c3d-4e5f-4a6b-8c7d-8e9f0a1b2c3d";
const CODE = "DT-AMOXICILLIN-AN";
const WRONG = "benh-vien-1";
const FIRST_APP = "00000000-0000-0000-0000-000000000001";
const ISSUER_APP = "00000000-0000-0000-0000-000000000002";
const CLINIC_APP = "00000000-0000-0000-0000-000000000003";
const capabilityId = (app, slug) => `urn:junctura:capability:${app}:${slug}`;

function setup({ medicine = "Amoxicillin", failFirstNotification = false } = {}) {
  const records = [];
  const calls = [];
  const publications = [
    [FIRST_APP, "prescription-verify"], [FIRST_APP, "prescription-dispensed"],
    [FIRST_APP, "allergy-list"], [CLINIC_APP, "allergy-list"],
    [ISSUER_APP, "prescription-verify"], [ISSUER_APP, "prescription-dispensed"],
  ];
  const capabilities = createCapabilityCaller({
    hospitalApps: { [WRONG]: FIRST_APP, [HOSPITAL]: ISSUER_APP },
    clinicAppId: CLINIC_APP,
    client: {
      async discover() {
        return { items: publications.map(([app, slug]) => ({
          state: "published", version: getContract(slug).version, digest: "sha256:fixture",
          manifest: { capabilityId: capabilityId(app, slug) },
        })) };
      },
      async execute(target, input, _idempotencyKey, context) {
        const id = target.capability.capabilityId;
        calls.push({ id, input, context });
        return { executionId: calls.length - 1 };
      },
      async waitForExecution(index) {
        const { id, input } = calls[index];
        if (id.endsWith(":prescription-verify") && input.medicationRequestId === CODE) {
          const output = prescriptionBundle(CODE, { medication: { text: medicine } });
          output.entry.unshift(prescriptionBundle("another-order").entry[0]);
          return { state: "succeeded", output };
        }
        if (id === capabilityId(CLINIC_APP, "allergy-list")) return { state: "succeeded", output: allergyBundle() };
        if (id === capabilityId(ISSUER_APP, "prescription-dispensed")) {
          const attempts = calls.filter(call => call.id === id).length;
          return { state: "succeeded", output: { accepted: !failFirstNotification || attempts > 1 } };
        }
        return { state: "failed" };
      },
    },
  });
  const staff = new Map([["test", { username: "test", role: "pharmacist" }]]);
  const drugs = [{ name: "Amoxicillin", group: "penicillin" }, { name: "Aspirin", group: "salicylate" }];
  const app = createApp({
    config: { issuer: "https://id.example.test" }, data: { staff, drugs },
    verifier: async () => ({ preferred_username: "test" }),
    capabilities,
    dispensing: { async add(entry) { records.push(entry); return entry; }, async list() { return records; } },
  });
  async function post(url, body = {}) {
    const req = Object.assign(Readable.from([Buffer.from(JSON.stringify({
      qr: prescriptionQr(CODE), patient: PATIENT, ...body,
    }))]), { url, method: "POST", headers: { authorization: "Bearer test", "content-type": "application/json" } });
    const reply = {};
    await app(req, {
      writeHead(status) { reply.status = status; },
      end(json) { reply.body = JSON.parse(json); },
    });
    return reply;
  }
  return { post, records, calls };
}

test("An's Amoxicillin matches the penicillin registry group and requires a reason on the FHIR dispense", async () => {
  const { post, records, calls } = setup();
  const verified = await post("/api/verify");
  assert.equal(verified.status, 200);
  assert.equal(verified.body.prescription.output.patientName, "Nguyễn Văn An");
  assert.equal(verified.body.prescription.output.birthYear, "1968");
  assert.deepEqual(verified.body.allergyConflicts, [{ medicine: "Amoxicillin", allergen: "Penicillin", severity: "severe" }]);

  const items = [{ name: "Amoxicillin", quantity: 21, lot: "LOT-06-A" }];
  const blocked = await post("/api/dispense", { items });
  assert.equal(blocked.status, 409);
  assert.equal(blocked.body.error, "allergy-conflict");
  assert.equal(records.length, 0);
  assert.equal(calls.some(call => call.id.endsWith(":prescription-dispensed")), false);

  const reason = "Bác sĩ kê đơn đã xác nhận lý do vẫn cấp thuốc";
  const dispensed = await post("/api/dispense", { items, allergyOverride: `  ${reason}  ` });
  assert.equal(dispensed.status, 201);
  assert.equal(dispensed.body.allergyOverride, reason);
  const resource = readMedicationDispense(records[0].medicationDispense);
  assert.deepEqual(resource.medicationCodeableConcept, { text: "Amoxicillin" });
  assert.deepEqual(resource.note, [{ text: reason }]);
  assert.deepEqual(resource.authorizingPrescription, [{ reference: `MedicationRequest/${CODE}` }]);
  assert.deepEqual(resource.performer, [{ actor: { reference: "Organization/nha-thuoc-x" } }]);
  assert.deepEqual(resource.quantity, { value: 21 });
  assert.equal(resource.whenHandedOver, records[0].at);
  assert.deepEqual(calls.at(-1), {
    id: capabilityId(ISSUER_APP, "prescription-dispensed"), input: resource,
    context: { purpose: "dispensing", dataSubject: PATIENT },
  });
});

test("the wrong hospital gives the same 404 for existing and nonexistent prescription IDs", async () => {
  const { post, calls } = setup();
  const notFound = { status: 404, body: { error: "prescription-not-found" } };
  assert.deepEqual(await post("/api/verify", { qr: prescriptionQr(CODE, WRONG) }), notFound);
  assert.deepEqual(await post("/api/verify", { qr: prescriptionQr("missing", WRONG) }), notFound);
  assert.deepEqual(await post("/api/dispense", { qr: prescriptionQr(CODE, WRONG), items: [] }), notFound);
  assert.ok(calls.length > 0);
  assert.ok(calls.every(call => call.id === capabilityId(FIRST_APP, "prescription-verify")));
});

test("Aspirin does not match the penicillin group and can be dispensed without a note", async () => {
  const { post, records } = setup({ medicine: "Aspirin" });
  assert.deepEqual((await post("/api/verify")).body.allergyConflicts, []);
  const response = await post("/api/dispense", { items: [{ name: "Aspirin", quantity: 10, lot: "LOT-A" }] });
  assert.equal(response.status, 201);
  assert.equal(readMedicationDispense(records[0].medicationDispense).note, undefined);
});

test("retry after an unacknowledged notification reuses the dispense ID and stock record", async () => {
  const { post, records, calls } = setup({ medicine: "Aspirin", failFirstNotification: true });
  const body = { items: [{ name: "Aspirin", quantity: 10, lot: "LOT-A" }] };
  assert.deepEqual(await post("/api/dispense", body), { status: 502, body: { error: "dispense-notification-pending" } });
  assert.equal((await post("/api/dispense", body)).status, 201);
  assert.equal(records.length, 1);
  const notifications = calls.filter(call => call.id === capabilityId(ISSUER_APP, "prescription-dispensed"));
  assert.equal(notifications.length, 2);
  assert.deepEqual(notifications[0], notifications[1]);
});
