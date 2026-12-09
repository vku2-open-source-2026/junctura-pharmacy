// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import { isLowercaseUuid } from "./prescription-qr.mjs";
import { JuncturaError } from "@junctura/server-client";
import { checkContext, getContract, validateValue } from "@junctura/health-contracts";

// 404: the capability is not published; 429: DX-OS 0.3 rate/quota limits say to back off.
const UNAVAILABLE_STATUSES = new Set([0, 404, 429, 502, 503, 504]);
// DX-OS 0.3 consent refusals: missing, revoked, expired, and the 0.2 names still accepted.
const NO_CONSENT_CODES = new Set(["consent_required", "subject_consent_required", "consent_missing", "consent_revoked", "consent_expired"]);

function failure(error) {
  if (error instanceof JuncturaError || (error && typeof error.status === "number")) {
    const status = error.status;
    const code = typeof error.code === "string" ? error.code : "";
    const reason = code || error.message || "request_failed";
    if (status === 401) return { status: "not-authorized", reason };
    if (status === 403) {
      return NO_CONSENT_CODES.has(code) || code.toLowerCase().includes("consent") ? { status: "no-consent" } : { status: "not-authorized", reason };
    }
    if (UNAVAILABLE_STATUSES.has(status)) return { status: "unavailable", reason };
    return { status: "failed", reason };
  }
  return { status: "failed", reason: error instanceof Error ? error.message : "request_failed" };
}

/**
 * Server-side caller for the capability providers of the other Junctura Health apps.
 * Every result is a value, never a thrown error, so an API route can map it directly.
 */
export function createCapabilityCaller({ client, hospitalApps = {}, clinicAppId, now = () => new Date() }) {
  const references = new Map();

  async function findReference(slug, contract, providerAppId, key) {
    let cursor;
    while (true) {
      const page = await client.discover(cursor === undefined ? {} : { cursor });
      for (const item of page?.items ?? []) {
        if (item?.state !== "published" || item.version !== contract.version) continue;
        const capabilityId = item.manifest?.capabilityId;
        if (typeof capabilityId !== "string" || !capabilityId.endsWith(`:${slug}`)) continue;
        if (providerAppId && capabilityId !== `urn:junctura:capability:${providerAppId}:${slug}`) continue;
        if (typeof item.digest !== "string") continue;
        const reference = { capabilityId, version: item.version, manifestDigest: item.digest };
        references.set(key, reference);
        return reference;
      }
      cursor = page?.nextCursor;
      if (!cursor) return null;
    }
  }

  async function executeOnce(reference, input, context) {
    return client.execute({ kind: "capability", capability: reference }, input, undefined, context);
  }

  async function call(slug, input, { purpose, dataSubject } = {}, hospitalId) {
    let contract;
    try {
      contract = getContract(slug);
    } catch {
      return { status: "unavailable", reason: "capability_not_found" };
    }
    const decision = checkContext(contract, { purpose, dataSubject });
    if (!decision.allowed) return { status: "not-authorized", reason: decision.reason };

    if (validateValue(contract.inputSchema, input).length) return { status: "failed", reason: "invalid_input" };

    const hospitalCall = slug === "prescription-verify" || slug === "prescription-dispensed";
    if (hospitalCall && !Object.hasOwn(hospitalApps, hospitalId)) return { status: "not-found" };
    const providerAppId = hospitalCall ? hospitalApps[hospitalId] : clinicAppId;
    if (hospitalCall && !isLowercaseUuid(providerAppId)) return { status: "not-found" };
    if (slug === "allergy-list" && !clinicAppId) return { status: "unavailable", reason: "clinic_not_configured" };
    const key = `${slug}:${providerAppId ?? ""}`;
    const missing = hospitalCall ? { status: "not-found" } : { status: "unavailable", reason: "capability_not_found" };
    const context = { purpose, dataSubject };
    try {
      let reference = references.get(key) ?? await findReference(slug, contract, providerAppId, key);
      if (!reference) return missing;

      let execution;
      try {
        execution = await executeOnce(reference, input, context);
      } catch (error) {
        if (error?.status !== 404) return failure(error);
        references.delete(key);
        reference = await findReference(slug, contract, providerAppId, key);
        if (!reference) return missing;
        try {
          execution = await executeOnce(reference, input, context);
        } catch (retryError) {
          return retryError?.status === 404 ? missing : failure(retryError);
        }
      }

      let result;
      try {
        result = await client.waitForExecution(execution.executionId, { timeoutMs: 10000 });
      } catch (error) {
        return failure(error);
      }
      if (slug === "prescription-verify" && result.state === "failed") return missing;
      if (result.state !== "succeeded") return { status: "failed", reason: result.state };
      if (validateValue(contract.outputSchema, result.output).length > 0) return { status: "invalid-output" };
      return { status: "ok", output: result.output, receivedAt: now().toISOString() };
    } catch (error) {
      return failure(error);
    }
  }

  return Object.freeze({ call });
}
