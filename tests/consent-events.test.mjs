// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { getContract } from "@junctura/health-contracts";
import { Readable } from "node:stream";
import test from "node:test";
import { createApp } from "../server/app.mjs";
import { createConsentEvents } from "../server/consent-events.mjs";
import { buildPharmacyData } from "../server/data.mjs";
import { createCapabilityCaller } from "../server/junctura.mjs";
import { createVerifier } from "../server/jwt.mjs";
import { CLIENT, fixture, ISSUER, makeSigner } from "./helpers.mjs";

class FakeResponse extends EventEmitter {
  destroyed = false;
  writableEnded = false;
  headersSent = false;
  chunks = [];

  writeHead(status, headers) {
    this.statusCode = status;
    this.headers = headers;
    this.headersSent = true;
    return this;
  }

  write(chunk) {
    this.chunks.push(String(chunk));
    return true;
  }

  end(chunk) {
    if (chunk) this.chunks.push(String(chunk));
    this.writableEnded = true;
    this.emit("finish");
  }

  destroy() {
    this.destroyed = true;
    this.emit("close");
  }

  get text() {
    return this.chunks.join("");
  }
}

const asEvents = body => new Response(body, { headers: { "content-type": "text/event-stream; charset=utf-8" } });
const upstream = frames => asEvents(new ReadableStream({
    start(controller) {
      for (const frame of frames) controller.enqueue(new TextEncoder().encode(frame));
      controller.close();
    },
}));
const consentId = "0a1b2c3d-4e5f-4a6b-8c7d-8e9f0a1b2c3d";
const revoked = `event: consent.revoked\ndata: ${JSON.stringify({ consentId })}\n\n`;
const expiresAt = () => Date.now() + 60_000;

const connectedEvents = frames => createConsentEvents({ request: async () => upstream(frames), heartbeatMs: 60_000 });

test("forwards only well-formed consent.revoked events", async () => {
  const events = connectedEvents([
    "event: record.status.changed\ndata: {\"recordRef\":{\"id\":\"x\"}}\n\n",
    "event: consent.revoked\r",
    `\ndata: ${JSON.stringify({ consentId, patient: "private-field" })}\r\n\r`,
    "\n",
    "event: workflow.task.created\ndata: {\"taskId\":\"t\"}\n\n",
    "event: consent.revoked\ndata: {\"consentId\":\"bad id!\"}\n\n",
    "event: consent.revoked\ndata: not-json\n\n",
    "event: consent.revoked\ndata: {\"consentId\":\"second\"}\n\n",
  ]);
  const res = new FakeResponse();
  await events.stream(res, expiresAt());
  assert.equal(res.statusCode, 200);
  assert.match(res.headers["content-type"], /text\/event-stream/);
  assert.equal(res.writableEnded, true);
  assert.equal(res.text, `: connected\n\n${revoked}`);
});

test("terminates an oversized frame before forwarding more events", async () => {
  const events = connectedEvents([": ".padEnd(64 * 1024 + 1, "x"), `\n\n${revoked}`]);
  const res = new FakeResponse();
  await events.stream(res, expiresAt());
  assert.equal(res.writableEnded, true);
  assert.equal(res.text, ": connected\n\n");
});

test("answers 503 when upstream is not an event stream", async () => {
  const events = createConsentEvents({
    request: async () => ({ ok: true, headers: { get: () => "application/json" }, body: null }),
  });
  const res = new FakeResponse();
  await events.stream(res, expiresAt());
  assert.equal(res.statusCode, 503);
  assert.deepEqual(JSON.parse(res.text), { error: "events-unavailable" });
});

test("answers 403 when DX-OS refuses the feed, so the screen stops reconnecting", async () => {
  const events = createConsentEvents({
    request: async () => ({ ok: false, status: 403, headers: { get: () => "application/json" }, body: null }),
  });
  const res = new FakeResponse();
  await events.stream(res, expiresAt());
  assert.equal(res.statusCode, 403);
  assert.deepEqual(JSON.parse(res.text), { error: "events-forbidden" });
});

test("answers 503 when the upstream connection fails", async () => {
  const events = createConsentEvents({ request: async () => { throw new Error("gateway_unavailable"); } });
  const res = new FakeResponse();
  await events.stream(res, expiresAt());
  assert.equal(res.statusCode, 503);
});

test("enforces the connection limit and releases the slot when the browser disconnects", async () => {
  let opens = 0;
  const events = createConsentEvents({
    maxConnections: 1,
    request: async (path, { signal }) => {
      opens += 1;
      assert.equal(path, "/v1/events");
      if (opens > 1) return upstream([]);
      return asEvents(new ReadableStream({
        start(controller) {
          signal.addEventListener("abort", () => controller.error(signal.reason), { once: true });
        },
      }));
    },
  });
  const first = new FakeResponse();
  const active = events.stream(first, expiresAt());
  const res = new FakeResponse();
  await events.stream(res, expiresAt());
  assert.equal(res.statusCode, 429);
  first.destroy();
  await active;
  const next = new FakeResponse();
  await events.stream(next, expiresAt());
  assert.equal(next.statusCode, 200);
  assert.equal(opens, 2);
});

test("heartbeats an open stream and aborts upstream when the staff bearer expires", async t => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: 0 });
  let upstreamSignal;
  const events = createConsentEvents({
    heartbeatMs: 5,
    request: async (_path, { signal }) => {
      upstreamSignal = signal;
      return asEvents(new ReadableStream({
        start(controller) {
          signal.addEventListener("abort", () => controller.error(signal.reason), { once: true });
        },
      }));
    },
  });
  const res = new FakeResponse();
  const active = events.stream(res, Date.now() + 100);
  await Promise.resolve();
  assert.equal(res.statusCode, 200);
  t.mock.timers.tick(5);
  assert.match(res.text, /: heartbeat\n\n/);
  t.mock.timers.tick(95);
  assert.equal(res.destroyed, true);
  assert.equal(upstreamSignal.aborted, true);
  await active;
});

test("opens the Gateway feed with a client-credentials bearer", async () => {
  const calls = [];
  const events = createConsentEvents({
    junctura: { url: "https://gateway.test", clientId: "pharmacy-app", clientSecret: "fixture-secret" },
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      if (options.method === "POST") {
        return Response.json({ access_token: "fixture-app-bearer", token_type: "Bearer", expires_in: 300 });
      }
      return upstream([revoked]);
    },
  });
  const res = new FakeResponse();
  await events.stream(res, expiresAt());
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url.pathname, "/identity/realms/junctura/protocol/openid-connect/token");
  assert.equal(calls[0].options.body.get("client_id"), "pharmacy-app");
  assert.equal(calls[0].options.body.get("grant_type"), "client_credentials");
  assert.equal(calls[1].url.href, "https://gateway.test/v1/events");
  assert.equal(calls[1].options.headers.authorization, "Bearer fixture-app-bearer");
  assert.equal(calls[1].options.redirect, "error");
  assert.equal(res.text, `: connected\n\n${revoked}`);
});

test("the route authorizes the staff bearer before forwarding a revocation and verification reports no consent", async () => {
  const signer = makeSigner();
  let opened = 0;
  const app = createApp({
    config: { issuer: ISSUER, webClientId: CLIENT },
    data: buildPharmacyData(fixture),
    verifier: createVerifier({ issuer: ISSUER, clientId: CLIENT, getJson: async () => ({ keys: [signer.jwk] }) }),
    capabilities: createCapabilityCaller({ hospitalApps: { "benh-vien-2": "00000000-0000-0000-0000-000000000001" }, client: {
      async discover() {
        return { items: ["prescription-verify", "allergy-list"].map(slug => ({
          state: "published", version: getContract(slug).version, digest: "fixture-digest",
          manifest: { capabilityId: `urn:junctura:capability:00000000-0000-0000-0000-000000000001:${slug}` },
        })) };
      },
      async execute() { throw Object.assign(new Error("consent revoked"), { status: 403, code: "consent_revoked" }); },
    } }),
    consentEvents: createConsentEvents({ request: async () => {
      opened += 1;
      return upstream([revoked]);
    } }),
  });
  async function request({ token, method = "GET", url = "/api/events/consents", body } = {}) {
    const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []);
    Object.assign(req, { method, url, headers: {
      ...(token && { authorization: `Bearer ${token}` }),
      ...(body && { "content-type": "application/json" }),
    } });
    const res = new FakeResponse();
    await app(req, res);
    return res;
  }

  assert.equal((await request()).statusCode, 401);
  assert.equal((await request({ token: signer.sign({ preferred_username: "bacsi.benhvien" }) })).statusCode, 403);
  assert.equal((await request({ token: signer.sign({ exp: Math.floor(Date.now() / 1000) - 1 }) })).statusCode, 401);
  assert.equal((await request({ method: "HEAD", token: signer.sign() })).statusCode, 405);
  assert.equal(opened, 0);
  const token = signer.sign();
  const feed = await request({ token });
  assert.equal(feed.statusCode, 200);
  assert.equal(feed.text, `: connected\n\n${revoked}`);
  assert.equal(feed.writableEnded, true);
  assert.equal(opened, 1);
  const verification = await request({
    token, method: "POST", url: "/api/verify", body: { prescriptionCode: "DT-2026-004521", hospitalId: "benh-vien-2", patient: consentId },
  });
  assert.equal(verification.statusCode, 200);
  const result = JSON.parse(verification.text);
  assert.equal(result.prescription.status, "no-consent");
  assert.equal(result.dispensable, false);
});
