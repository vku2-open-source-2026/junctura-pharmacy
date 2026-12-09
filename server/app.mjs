// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import { randomUUID } from "node:crypto";
import { buildMedicationDispense } from "@junctura/health-contracts/fhir";
import { createReadStream, existsSync, statSync } from "node:fs";
import { extname, join, normalize, sep } from "node:path";
import { AuthError } from "./jwt.mjs";
import { buildOverview } from "./overview.mjs";
import { buildReport, reportCsv, reportRange } from "./report.mjs";
import { validSettings } from "./settings.mjs";
import { isLowercaseUuid, isFhirId, parsePrescriptionQr } from "./prescription-qr.mjs";
import { createConsentEvents } from "./consent-events.mjs";
import { runVerification } from "./verify.mjs";
import { createLock } from "./lock.mjs";
import { lotKey, normalizeStrength } from "./stock.mjs";

const MAX_BODY_BYTES = 4 * 1024;

const API_METHODS = new Map([
  ["/api/verify", "POST"],
  ["/api/dispense", "POST"],
  ["/api/refuse", "POST"],
  ["/api/history", "GET, HEAD"],
  ["/api/call-log", "GET, HEAD"],
  ["/api/stock", "GET, HEAD, POST"],
  ["/api/stock/adjust", "POST"],
  ["/api/overview", "GET, HEAD"],
  ["/api/audit", "GET, HEAD"],
  ["/api/report", "GET, HEAD"],
  ["/api/report.csv", "GET, HEAD"],
  ["/api/settings", "GET, HEAD, PUT"],
  ["/api/events/consents", "GET"],
]);

const HISTORY_ITEM = /^\/api\/history\/([A-Za-z0-9_-]{1,80})$/;

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".json": "application/json; charset=utf-8", ".ico": "image/x-icon", ".png": "image/png", ".txt": "text/plain; charset=utf-8",
};

const securityHeaders = config => ({
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-frame-options": "DENY",
  "content-security-policy": [
    "default-src 'self'", "base-uri 'none'", "frame-ancestors 'none'", "form-action 'self'",
    `connect-src 'self' ${new URL(config.issuer).origin}`, "img-src 'self' data:", "style-src 'self' 'unsafe-inline'",
  ].join("; "),
});

const isJsonRequest = req => {
  const value = req.headers["content-type"];
  return typeof value === "string" && value.split(";", 1)[0].trim().toLowerCase() === "application/json";
};

function readJsonBody(req) {
  return new Promise(resolve => {
    let settled = false;
    const settle = result => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const declared = Number(req.headers["content-length"]);
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
      req.resume();
      settle({ status: 413 });
      return;
    }

    let size = 0;
    const chunks = [];
    req.on("data", chunk => {
      if (settled) return;
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        settle({ status: 413 });
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (settled) return;
      try {
        settle({ body: JSON.parse(Buffer.concat(chunks).toString("utf8")) });
      } catch {
        settle({ status: 400 });
      }
    });
    req.on("error", () => settle({ status: 400 }));
  });
}

function verificationRequest(body, extras = []) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const keys = Object.keys(body).filter(key => !extras.includes(key));

  const { patient, hospitalId, prescriptionCode } = body;
  if (!isLowercaseUuid(patient)) return null;
  if (keys.length === 2 && keys.includes("qr")) {
    const qr = parsePrescriptionQr(body.qr);
    return qr && { prescriptionCode: qr.medicationRequestId, hospitalId: qr.hospitalId, patient };
  }
  if (keys.length === 3 && isFhirId(prescriptionCode) && isFhirId(hospitalId)) {
    return { prescriptionCode, hospitalId, patient };
  }
  return null;
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

function isIsoDate(value) {
  if (typeof value !== "string" || value.length > 40) return false;
  if (!DATE_ONLY.test(value) && !/^\d{4}-\d{2}-\d{2}T/.test(value)) return false;
  const day = value.slice(0, 10);
  const parsedDay = new Date(`${day}T00:00:00.000Z`);
  if (!Number.isFinite(parsedDay.getTime()) || parsedDay.toISOString().slice(0, 10) !== day) return false;
  return Number.isFinite(Date.parse(value));
}

/**
 * Request handler of the Pharmacy server: a small JSON API behind Junctura sign-in plus the
 * built web UI. Staff are the demo accounts of this application; every other signed-in
 * person is refused.
 */
export function createApp({ config, data, verifier, capabilities, dispensing, callLog, stock, staffLog, settings, consentEvents }) {
  const base = securityHeaders(config);
  const withLocks = createLock();
  const events = consentEvents ?? createConsentEvents({ junctura: config.junctura });

  const send = (res, status, body, headers = {}) => {
    const json = body === undefined ? "" : JSON.stringify(body);
    res.writeHead(status, { ...base, "cache-control": "no-store", ...(json && { "content-type": "application/json; charset=utf-8" }), ...headers });
    res.end(json);
  };

  async function authenticate(req) {
    const match = /^Bearer (\S+)$/.exec(req.headers.authorization ?? "");
    if (!match) throw new AuthError("sign in required");
    const claims = await verifier(match[1]);
    const user = data.staff.get(claims.preferred_username);
    return {
      user: user ? { username: user.username, displayName: user.displayName, role: user.role } : null,
      expiresAt: claims.exp * 1000,
    };
  }

  async function recordCalls(result, user) {
    if (!callLog) return;
    const at = new Date().toISOString();
    const entries = [
      ["prescription-verify", result.prescription?.status],
      ["allergy-list", result.allergies?.status === "unavailable" && result.prescription?.status !== "ok" ? undefined : result.allergies?.status],
      ["prescription-dispensed", result.notification?.status],
    ];
    await Promise.all(entries.filter(([, outcome]) => outcome).map(([capability, outcome]) => callLog.add({
      capability,
      purpose: "dispensing",
      outcome,
      prescriptionCode: result.prescriptionCode,
      pharmacist: user.username,
      pharmacistName: user.displayName,
      at,
    }).catch(error => console.error(error?.code ?? "call-log-unavailable"))));
  }

  // Staff actions are logged best effort: a failure never changes the answer.
  async function logAction(user, action, prescriptionCode, detail) {
    if (!staffLog) return;
    await staffLog.add({ action, by: user.username, displayName: user.displayName, prescriptionCode, detail, at: new Date().toISOString() })
      .catch(error => console.error(error?.code ?? "staff-log-unavailable"));
  }

  async function verify(req, res, user) {
    if (!capabilities) return send(res, 503, { error: "junctura-not-configured" });
    if (!isJsonRequest(req)) return send(res, 415, { error: "unsupported-media-type" });

    const parsed = await readJsonBody(req);
    if (parsed.status === 413) return send(res, 413, { error: "payload-too-large" });
    if (parsed.status === 400) return send(res, 400, { error: "invalid-request" });

    const request = verificationRequest(parsed.body);
    if (!request) return send(res, 400, { error: "invalid-request" });

    const result = await runVerification({ capabilities, drugs: data.drugs, ...request });
    await recordCalls(result, user);
    if (result.notFound) return send(res, 404, { error: "prescription-not-found" });
    await logAction(user, "verify", result.prescriptionCode, result.dispensable ? "Đơn phát được" : "Đơn chưa phát được");
    const { medicationRequest, ...visible } = result;
    return send(res, 200, visible);
  }

  // Store and capability failures only log an error code, never patient data.
  function storeFailure(res, error) {
    if (error?.status === 503) {
      console.error(error.code ?? "store-unavailable");
      return send(res, 503, { error: "store-unavailable" });
    }
    console.error(error?.code ?? "internal-error");
    return send(res, 500, { error: "internal-error" });
  }

  async function dispense(req, res, user) {
    if (!dispensing || !capabilities) return send(res, 503, { error: "junctura-not-configured" });
    if (!isJsonRequest(req)) return send(res, 415, { error: "unsupported-media-type" });

    const parsed = await readJsonBody(req);
    if (parsed.status === 413) return send(res, 413, { error: "payload-too-large" });
    if (parsed.status === 400) return send(res, 400, { error: "invalid-request" });

    const request = verificationRequest(parsed.body, ["items", "allergyOverride"]);
    if (!request || !Array.isArray(parsed.body.items)) return send(res, 400, { error: "invalid-request" });

    try {
      return await withLocks([`prescription:${request.hospitalId}:${request.prescriptionCode}`], async () => {
        const history = await dispensing.list();
        const previous = history.find(entry => entry.prescriptionCode === request.prescriptionCode
          && (!entry.hospitalId || entry.hospitalId === request.hospitalId) && entry.outcome === "dispensed");
        if (previous) {
          const sameItems = parsed.body.items.length === previous.items?.length && previous.items.every(item =>
            parsed.body.items.some(candidate => item.name === candidate?.name && item.quantity === candidate.quantity
              && item.lot === (typeof candidate.lot === "string" ? candidate.lot.trim() : candidate.lot)));
          if (previous.medicationDispense && previous.patient === request.patient && sameItems) {
            return notifyHospital(res, previous, user);
          }
        }

        const result = await runVerification({ capabilities, drugs: data.drugs, ...request });
        await recordCalls(result, user);
        if (result.notFound) return send(res, 404, { error: "prescription-not-found" });
        if (previous && result.prescription.status === "ok") return send(res, 409, { error: "already-dispensed" });
        if (!result.dispensable) return send(res, 409, { error: "not-dispensable", blockers: result.blockers });

        const prescribed = new Map((result.prescription?.output?.items ?? []).map(item => [item.name, item]));
        const seen = new Set();
        const items = [];
        for (const item of parsed.body.items) {
          if (!item || typeof item !== "object" || Array.isArray(item)) return send(res, 400, { error: "items-mismatch" });
          const { name, quantity } = item;
          const lot = typeof item.lot === "string" ? item.lot.trim() : item.lot;
          const prescribedItem = prescribed.get(name);
          if (typeof name !== "string" || !prescribedItem || seen.has(name)
            || !Number.isSafeInteger(quantity) || quantity < 1
            || (prescribedItem.quantity !== null && quantity > prescribedItem.quantity)
            || typeof lot !== "string" || lot.length < 1 || lot.length > 40) {
            return send(res, 400, { error: "items-mismatch" });
          }
          seen.add(name);
          items.push({ name, strength: prescribedItem.strength, quantity, lot });
        }
        if (items.length === 0) return send(res, 400, { error: "items-mismatch" });

        // A medicine that matches a recorded allergy is only dispensed with a written reason,
        // recomputed here from Junctura's answers rather than trusted from the browser.
        const dispensedNames = new Set(items.map(item => item.name));
        const conflicts = result.allergyConflicts.filter(conflict => dispensedNames.has(conflict.medicine));
        const override = typeof parsed.body.allergyOverride === "string" ? parsed.body.allergyOverride.trim() : "";
        if (parsed.body.allergyOverride !== undefined && ([...override].length < 10 || [...override].length > 200)) {
          return send(res, 400, { error: "invalid-request" });
        }
        if (conflicts.length && !override) return send(res, 409, { error: "allergy-conflict", conflicts });

        const saved = await withLocks(stock ? items.map(item => lotKey(item.name, item.lot)) : [], async () => {
          // Stock is optional: a lot the pharmacy never received is still dispensed,
          // but a known lot must match the prescribed strength and be usable.
          if (stock) {
            const lots = await stock.summary();
            const byLot = new Map(lots.map(lot => [lotKey(lot.name, lot.lot), lot]));
            for (const item of items) {
              const known = byLot.get(lotKey(item.name, item.lot));
              const strength = normalizeStrength(item.strength);
              if (known && strength && normalizeStrength(known.strength) !== strength) {
                return send(res, 409, { error: "lot-strength-mismatch" });
              }
              if (known?.status === "expired") return send(res, 409, { error: "lot-expired" });
              if (known && known.onHand < item.quantity) return send(res, 409, { error: "insufficient-stock" });
              if (known && !strength) item.strength = known.strength;
            }
          }

          const at = new Date().toISOString();
          const order = result.medicationRequest;
          const medicationDispense = buildMedicationDispense({
            id: randomUUID(),
            status: "completed",
            medicationCodeableConcept: order.medicationCodeableConcept,
            subject: order.subject,
            authorizingPrescription: [{ reference: `MedicationRequest/${order.id}` }],
            performer: [{ actor: { reference: "Organization/nha-thuoc-x" } }],
            quantity: { value: items[0].quantity },
            whenHandedOver: at,
            ...(conflicts.length && { note: [{ text: override }] }),
          });
          const entry = {
            ...request,
            medicationDispense,
            outcome: "dispensed",
            items,
            ...(conflicts.length && { allergyOverride: override }),
            pharmacist: user.username,
            pharmacistName: user.displayName,
            at,
          };
          return dispensing.add(entry);
        });
        if (!saved) return;
        await logAction(user, "dispense", request.prescriptionCode,
          `${items.length} thuốc${conflicts.length ? " · có ghi lý do vì trùng dị ứng" : ""}`);
        return notifyHospital(res, saved, user);
      });
    } catch (error) {
      return storeFailure(res, error);
    }
  }

  async function notifyHospital(res, saved, user) {
    const { patient, medicationDispense, ...visible } = saved;
    const notification = await capabilities.call("prescription-dispensed", medicationDispense,
      { purpose: "dispensing", dataSubject: patient }, saved.hospitalId);
    const accepted = notification.status === "ok" && notification.output?.accepted === true;
    await recordCalls({ prescriptionCode: saved.prescriptionCode, notification: {
      status: notification.status === "ok" && !accepted ? "failed" : notification.status,
    } }, user);
    if (!accepted) {
      return send(res, 502, { error: "dispense-notification-pending" });
    }
    return send(res, 201, visible);
  }

  async function refuse(req, res, user) {
    if (!dispensing) return send(res, 503, { error: "junctura-not-configured" });
    if (!isJsonRequest(req)) return send(res, 415, { error: "unsupported-media-type" });

    const parsed = await readJsonBody(req);
    if (parsed.status === 413) return send(res, 413, { error: "payload-too-large" });
    if (parsed.status === 400) return send(res, 400, { error: "invalid-request" });

    const request = verificationRequest(parsed.body, ["reason"]);
    if (!request) return send(res, 400, { error: "invalid-request" });

    const reason = typeof parsed.body.reason === "string" ? parsed.body.reason.trim() : "";
    if ([...reason].length < 3 || [...reason].length > 200) return send(res, 400, { error: "invalid-request" });

    try {
      const entry = {
        ...request,
        outcome: "refused",
        reason,
        pharmacist: user.username,
        pharmacistName: user.displayName,
        at: new Date().toISOString(),
      };
      const saved = await dispensing.add(entry);
      await logAction(user, "refuse", entry.prescriptionCode, "Từ chối phát");
      const { patient: omitted, ...visible } = saved;
      return send(res, 201, visible);
    } catch (error) {
      return storeFailure(res, error);
    }
  }

  // Older records only kept the username; fill in the staff display name.
  const named = entry => entry.pharmacistName || !entry.pharmacist
    ? entry
    : { ...entry, pharmacistName: data.staff.get(entry.pharmacist)?.displayName ?? entry.pharmacist };

  async function history(req, res) {
    if (!dispensing) return send(res, 503, { error: "junctura-not-configured" });
    try {
      const items = (await dispensing.list()).map(({ patient, medicationDispense, ...entry }) => named(entry));
      return send(res, 200, { items });
    } catch (error) {
      return storeFailure(res, error);
    }
  }

  async function historyItem(req, res, id) {
    if (!dispensing) return send(res, 503, { error: "junctura-not-configured" });
    try {
      const entry = await dispensing.get(id);
      if (!entry) return send(res, 404, { error: "not-found" });
      const { patient, medicationDispense, ...visible } = entry;
      return send(res, 200, named(visible));
    } catch (error) {
      return storeFailure(res, error);
    }
  }

  async function settingsRoute(req, res, user) {
    if (!settings) return send(res, 503, { error: "junctura-not-configured" });
    try {
      if (req.method !== "PUT") return send(res, 200, await settings.current());
      if (!isJsonRequest(req)) return send(res, 415, { error: "unsupported-media-type" });
      const parsed = await readJsonBody(req);
      if (parsed.status === 413) return send(res, 413, { error: "payload-too-large" });
      const values = parsed.status ? null : validSettings(parsed.body);
      if (!values) return send(res, 400, { error: "invalid-request" });
      const saved = await settings.save(values, user.username);
      await logAction(user, "settings-update", undefined, `Sắp hết khi còn ≤ ${values.lowStock} · sắp hết hạn trong ${values.expiringDays} ngày`);
      return send(res, 200, saved);
    } catch (error) {
      return storeFailure(res, error);
    }
  }

  async function reportRoute(req, res, url) {
    if (!dispensing) return send(res, 503, { error: "junctura-not-configured" });
    const range = reportRange({ from: url.searchParams.get("from") ?? undefined, to: url.searchParams.get("to") ?? undefined });
    if (!range) return send(res, 400, { error: "invalid-range" });
    try {
      const [history, calls] = await Promise.all([
        dispensing.list(),
        callLog ? callLog.list().catch(() => []) : [],
      ]);
      const report = buildReport({ range, history, calls });
      if (url.pathname.endsWith(".csv")) {
        res.writeHead(200, { ...base, "cache-control": "no-store", "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="bao-cao-nha-thuoc-${range.from}-${range.to}.csv"` });
        return res.end(reportCsv(report));
      }
      return send(res, 200, report);
    } catch (error) {
      return storeFailure(res, error);
    }
  }

  async function auditRoute(req, res) {
    if (!staffLog) return send(res, 503, { error: "junctura-not-configured" });
    try {
      return send(res, 200, { items: await staffLog.list() });
    } catch (error) {
      return storeFailure(res, error);
    }
  }

  async function callLogRoute(req, res) {
    if (!callLog) return send(res, 503, { error: "junctura-not-configured" });
    try {
      return send(res, 200, { items: (await callLog.list()).map(named) });
    } catch (error) {
      return storeFailure(res, error);
    }
  }

  async function receiveStock(req, res, user) {
    if (!isJsonRequest(req)) return send(res, 415, { error: "unsupported-media-type" });

    const parsed = await readJsonBody(req);
    if (parsed.status === 413) return send(res, 413, { error: "payload-too-large" });
    if (parsed.status === 400) return send(res, 400, { error: "invalid-request" });

    const body = parsed.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) return send(res, 400, { error: "invalid-request" });
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const strength = typeof body.strength === "string" ? body.strength.trim() : "";
    const lot = typeof body.lot === "string" ? body.lot.trim() : "";
    const { quantity, expiresAt } = body;
    if (name.length < 1 || name.length > 160 || strength.length < 1 || strength.length > 80
      || lot.length < 1 || lot.length > 40 || !Number.isInteger(quantity)
      || quantity < 1 || quantity > 100000 || !isIsoDate(expiresAt) || Date.parse(expiresAt) <= Date.now()) {
      return send(res, 400, { error: "invalid-request" });
    }

    try {
      const entry = await withLocks([lotKey(name, lot)], async () => {
        const existing = (await stock.summary()).find(item => item.name === name && item.lot === lot);
        if (existing && normalizeStrength(existing.strength) !== normalizeStrength(strength)) {
          return send(res, 409, { error: "lot-strength-mismatch" });
        }
        return stock.receive({ name, strength, lot, quantity, expiresAt, receivedBy: user.username });
      });
      if (!entry) return;
      await logAction(user, "stock-receive", undefined, `Nhập ${quantity} ${name} ${strength} · lô ${lot}`);
      return send(res, 201, entry);
    } catch (error) {
      return storeFailure(res, error);
    }
  }

  // Dispose of part of a lot (damaged, expired) or record a physical count. A reason is required.
  async function adjustStock(req, res, user) {
    if (!stock) return send(res, 503, { error: "junctura-not-configured" });
    if (!isJsonRequest(req)) return send(res, 415, { error: "unsupported-media-type" });
    const parsed = await readJsonBody(req);
    if (parsed.status === 413) return send(res, 413, { error: "payload-too-large" });
    if (parsed.status === 400) return send(res, 400, { error: "invalid-request" });
    const body = parsed.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) return send(res, 400, { error: "invalid-request" });
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";
    const valid = typeof body.name === "string" && typeof body.lot === "string"
      && [...reason].length >= 3 && [...reason].length <= 200
      && ((body.kind === "dispose" && Number.isInteger(body.quantity) && body.quantity >= 1)
        || (body.kind === "count" && Number.isInteger(body.counted) && body.counted >= 0 && body.counted <= 100000));
    if (!valid) return send(res, 400, { error: "invalid-request" });
    try {
      const entry = await withLocks([lotKey(body.name, body.lot)], async () => {
        const lot = (await stock.summary()).find(item => item.name === body.name && item.lot === body.lot);
        if (!lot) return send(res, 404, { error: "unknown-lot" });
        if (body.kind === "dispose" && body.quantity > lot.onHand) return send(res, 409, { error: "exceeds-on-hand" });
        const removed = body.kind === "dispose" ? body.quantity : lot.onHand - body.counted;
        return stock.adjust({ name: lot.name, lot: lot.lot, kind: body.kind, removed, reason, by: user.username, at: new Date().toISOString() });
      });
      if (!entry) return;
      const { name, lot, removed } = entry;
      await logAction(user, "stock-adjust", undefined, body.kind === "dispose"
        ? `Xuất hủy ${removed} ${name} · lô ${lot}`
        : `Kiểm kê ${name} · lô ${lot}: còn ${body.counted} (chênh ${-removed})`);
      return send(res, 201, entry);
    } catch (error) {
      return storeFailure(res, error);
    }
  }

  async function stockRoute(req, res, user) {
    if (!stock) return send(res, 503, { error: "junctura-not-configured" });
    if (req.method === "POST") return receiveStock(req, res, user);
    try {
      const items = await stock.summary();
      const counts = { low: 0, out: 0, expiring: 0, expired: 0 };
      for (const item of items) if (item.status !== "ok") counts[item.status]++;
      return send(res, 200, { items, counts });
    } catch (error) {
      return storeFailure(res, error);
    }
  }

  async function overviewRoute(req, res) {
    if (!dispensing && !callLog && !stock) return send(res, 503, { error: "junctura-not-configured" });
    const now = new Date();
    const optional = load => Promise.resolve().then(load).catch(error => {
      console.error(error?.code ?? "store-unavailable");
      return null;
    });
    const [calls, history, lots] = await Promise.all([
      callLog ? optional(() => callLog.list()) : null,
      dispensing ? optional(() => dispensing.list()) : null,
      stock ? optional(() => stock.summary(now)) : null,
    ]);
    return send(res, 200, buildOverview({ now, calls, history, stock: lots }));
  }

  async function api(req, res, url) {
    if (url.pathname === "/api/config") {
      return send(res, 200, {
        issuer: config.issuer,
        clientId: config.webClientId,
        facility: data.facility,
        provenance: config.provenance ?? null,
      });
    }
    let user, expiresAt;
    try {
      ({ user, expiresAt } = await authenticate(req));
    } catch (error) {
      if (!(error instanceof AuthError)) console.error(`token check failed: ${error.message}`);
      return send(res, 401, { error: "unauthenticated" }, { "www-authenticate": "Bearer" });
    }
    const historyMatch = HISTORY_ITEM.exec(url.pathname);
    if (API_METHODS.has(url.pathname) || historyMatch) {
      if (!user || user.role !== "pharmacist") return send(res, 403, { error: "not-pharmacist" });
      if (historyMatch) return historyItem(req, res, historyMatch[1]);
      if (url.pathname === "/api/audit") return auditRoute(req, res);
      if (url.pathname === "/api/settings") return settingsRoute(req, res, user);
      if (url.pathname === "/api/report" || url.pathname === "/api/report.csv") return reportRoute(req, res, url);
      if (url.pathname === "/api/verify") return verify(req, res, user);
      if (url.pathname === "/api/dispense") return dispense(req, res, user);
      if (url.pathname === "/api/refuse") return refuse(req, res, user);
      if (url.pathname === "/api/call-log") return callLogRoute(req, res);
      if (url.pathname === "/api/stock") return stockRoute(req, res, user);
      if (url.pathname === "/api/stock/adjust") return adjustStock(req, res, user);
      if (url.pathname === "/api/overview") return overviewRoute(req, res);
      if (url.pathname === "/api/events/consents") {
        if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
          return send(res, 401, { error: "unauthenticated" }, { "www-authenticate": "Bearer" });
        }
        return events.stream(res, expiresAt);
      }
      return history(req, res);
    }
    if (!user) return send(res, 403, { error: "not-pharmacy-staff" });

    if (url.pathname === "/api/me") return send(res, 200, user);
    return send(res, 404, { error: "not-found" });
  }

  function serveStatic(res, pathname) {
    const target = normalize(join(config.staticDir, pathname === "/" ? "index.html" : pathname));
    const root = config.staticDir + sep;
    let file = target.startsWith(root) && existsSync(target) && statSync(target).isFile() ? target : null;
    // Unknown paths without an extension belong to the single-page app.
    if (!file && !extname(pathname)) file = join(config.staticDir, "index.html");
    if (!file || !existsSync(file)) return send(res, 404, { error: "not-found" });
    const immutable = pathname.startsWith("/assets/");
    res.writeHead(200, { ...base, "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": immutable ? "public, max-age=31536000, immutable" : "no-cache" });
    createReadStream(file).pipe(res);
  }

  return async function handle(req, res) {
    try {
      const url = new URL(req.url, "http://localhost");
      if (url.pathname === "/healthz") return send(res, 200, { status: "ok" });
      const allowed = API_METHODS.get(url.pathname) ?? "GET, HEAD";
      if (!allowed.split(", ").includes(req.method)) {
        return send(res, 405, { error: "method-not-allowed" }, { allow: allowed });
      }
      if (url.pathname.startsWith("/api/")) return await api(req, res, url);
      return serveStatic(res, decodeURIComponent(url.pathname));
    } catch (error) {
      console.error(error);
      if (!res.headersSent) send(res, 500, { error: "internal-error" });
      else res.end();
    }
  };
}
