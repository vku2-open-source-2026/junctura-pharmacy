// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import { HOSPITAL, prescriptionBundle } from "./fhir-fixtures.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { JuncturaError } from "@junctura/server-client";
import { getContract } from "@junctura/health-contracts";
import { createCapabilityCaller } from "../server/junctura.mjs";

const PROVIDER = "00000000-0000-0000-0000-000000000001";
const context = { purpose: "dispensing", dataSubject: "patient-1" };
const input = { medicationRequestId: "RX-100", hospitalId: HOSPITAL };
const output = prescriptionBundle(input.medicationRequestId);
const hospitalApps = { [HOSPITAL]: PROVIDER };

function reference(slug) {
  return {
    state: "published",
    version: getContract(slug).version,
    digest: `sha256:${slug}`,
    manifest: { capabilityId: `urn:junctura:capability:${PROVIDER}:${slug}` },
  };
}

function fakeClient({ pages = () => ({ items: [reference("prescription-verify"), reference("allergy-list")], nextCursor: null }), execute, wait } = {}) {
  const calls = { discover: [], execute: [], wait: [] };
  return {
    calls,
    async discover(query = {}) {
      calls.discover.push(query);
      return pages(query);
    },
    async execute(target, value, idempotencyKey, executionContext) {
      calls.execute.push({ target, value, idempotencyKey, context: executionContext });
      return execute ? execute(calls.execute.length) : { executionId: "exec-1", state: "accepted" };
    },
    async waitForExecution(executionId, options) {
      calls.wait.push({ executionId, options });
      return wait ? wait(calls.wait.length) : { executionId, state: "succeeded", output };
    },
  };
}

test("a successful call returns the validated output and its receipt time", async () => {
  const client = fakeClient();
  const caller = createCapabilityCaller({ hospitalApps, clinicAppId: PROVIDER, client, now: () => new Date("2026-03-04T05:06:07.000Z") });
  const result = await caller.call("prescription-verify", input, context, HOSPITAL);

  assert.deepEqual(result, { status: "ok", output, receivedAt: "2026-03-04T05:06:07.000Z" });
  assert.deepEqual(client.calls.execute[0].target, {
    kind: "capability",
    capability: {
      capabilityId: `urn:junctura:capability:${PROVIDER}:prescription-verify`,
      version: getContract("prescription-verify").version,
      manifestDigest: "sha256:prescription-verify",
    },
  });
  assert.deepEqual(client.calls.execute[0].context, context);
  assert.deepEqual(client.calls.wait[0].options, { timeoutMs: 10000 });
});

test("output that does not match the contract schema is rejected", async () => {
  const client = fakeClient({ wait: () => ({ executionId: "exec-1", state: "succeeded", output: { valid: true } }) });
  const result = await createCapabilityCaller({ hospitalApps, clinicAppId: PROVIDER, client }).call("prescription-verify", input, context, HOSPITAL);
  assert.deepEqual(result, { status: "invalid-output" });
});

test("a consent refusal from Junctura is reported as no-consent, including the DX-OS 0.3 codes", async () => {
  for (const code of ["consent_required", "subject_consent_required", "consent_missing", "consent_revoked", "consent_expired"]) {
    const client = fakeClient({ execute: () => { throw new JuncturaError(403, code); } });
    const result = await createCapabilityCaller({ hospitalApps, clinicAppId: PROVIDER, client }).call("allergy-list", {}, context);
    assert.deepEqual(result, { status: "no-consent" }, code);
  }
});

test("other 403 refusals are reported as not-authorized with the Junctura code", async () => {
  for (const code of ["grant_missing", "unit_mismatch", "not_assigned_to_app", "capability_not_granted", "delegation_not_allowed"]) {
    const client = fakeClient({ execute: () => { throw new JuncturaError(403, code); } });
    const result = await createCapabilityCaller({ hospitalApps, clinicAppId: PROVIDER, client }).call("allergy-list", {}, context);
    assert.deepEqual(result, { status: "not-authorized", reason: code }, code);
  }
});

test("rate limits are unavailable and invalid tokens are not authorization", async () => {
  const limited = fakeClient({ execute: () => { throw new JuncturaError(429, "rate_limited"); } });
  assert.deepEqual(await createCapabilityCaller({ hospitalApps, clinicAppId: PROVIDER, client: limited }).call("allergy-list", {}, context), { status: "unavailable", reason: "rate_limited" });
  const expired = fakeClient({ execute: () => { throw new JuncturaError(401, "invalid_token"); } });
  assert.deepEqual(await createCapabilityCaller({ hospitalApps, clinicAppId: PROVIDER, client: expired }).call("allergy-list", {}, context), { status: "not-authorized", reason: "invalid_token" });
});

test("a disconnected gateway is reported as unavailable", async () => {
  const client = fakeClient({ execute: () => { throw new JuncturaError(0, "gateway_unavailable"); } });
  const result = await createCapabilityCaller({ hospitalApps, clinicAppId: PROVIDER, client }).call("allergy-list", {}, context);
  assert.deepEqual(result, { status: "unavailable", reason: "gateway_unavailable" });
});

test("a published capability that is absent from discover is not found without executing", async () => {
  const client = fakeClient({
    pages: () => ({
      items: [
        { ...reference("prescription-verify"), state: "draft" },
        { ...reference("prescription-verify"), version: "9.9.9" },
        { ...reference("allergy-list"), manifest: { capabilityId: `urn:junctura:capability:${PROVIDER}:not-prescription-verify` } },
      ],
      nextCursor: null,
    }),
  });
  const result = await createCapabilityCaller({ hospitalApps, clinicAppId: PROVIDER, client }).call("prescription-verify", input, context, HOSPITAL);
  assert.deepEqual(result, { status: "not-found" });
  assert.equal(client.calls.execute.length, 0);
});

test("discover follows nextCursor and caches the published reference", async () => {
  const client = fakeClient({
    pages: query => query.cursor === "page-2"
      ? { items: [reference("prescription-verify")], nextCursor: null }
      : { items: [reference("allergy-list")], nextCursor: "page-2" },
  });
  const caller = createCapabilityCaller({ hospitalApps, clinicAppId: PROVIDER, client });

  assert.equal((await caller.call("prescription-verify", input, context, HOSPITAL)).status, "ok");
  assert.deepEqual(client.calls.discover, [{}, { cursor: "page-2" }]);

  assert.equal((await caller.call("prescription-verify", input, context, HOSPITAL)).status, "ok");
  assert.equal(client.calls.discover.length, 2, "the discovered reference is reused from memory");
  assert.equal(client.calls.execute.length, 2);
});

test("a 404 on execute clears the cache and retries exactly once", async () => {
  const client = fakeClient({
    execute: attempt => {
      if (attempt === 1) throw new JuncturaError(404, "capability_not_found");
      return { executionId: "exec-2", state: "accepted" };
    },
  });
  const result = await createCapabilityCaller({ hospitalApps, clinicAppId: PROVIDER, client }).call("prescription-verify", input, context, HOSPITAL);

  assert.equal(result.status, "ok");
  assert.equal(client.calls.execute.length, 2);
  assert.equal(client.calls.discover.length, 2, "the stale cached reference is rediscovered once");
});

test("a second 404 after the retry is not found and is not retried again", async () => {
  const client = fakeClient({ execute: () => { throw new JuncturaError(404, "capability_not_found"); } });
  const result = await createCapabilityCaller({ hospitalApps, clinicAppId: PROVIDER, client }).call("prescription-verify", input, context, HOSPITAL);

  assert.deepEqual(result, { status: "not-found" });
  assert.equal(client.calls.execute.length, 2);
  assert.equal(client.calls.discover.length, 2);
});

test("a missing dataSubject is refused before any network call", async () => {
  const client = fakeClient();
  const caller = createCapabilityCaller({ hospitalApps, clinicAppId: PROVIDER, client });
  const result = await caller.call("allergy-list", {}, { purpose: "dispensing" });

  assert.deepEqual(result, { status: "not-authorized", reason: "data_subject_required" });
  assert.equal(client.calls.discover.length + client.calls.execute.length + client.calls.wait.length, 0);
});

test("an unsupported purpose is refused before any network call", async () => {
  const client = fakeClient();
  const result = await createCapabilityCaller({ hospitalApps, clinicAppId: PROVIDER, client }).call("prescription-verify", input, { purpose: "treatment", dataSubject: "patient-1" });
  assert.deepEqual(result, { status: "not-authorized", reason: "purpose_not_allowed" });
  assert.equal(client.calls.discover.length, 0);
});
