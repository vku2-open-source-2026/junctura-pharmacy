// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import { isLowercaseUuid } from "./prescription-qr.mjs";

const MAX_CONNECTIONS = 50;
const MAX_FRAME_CHARS = 64 * 1024;
const MAX_TOKEN_RESPONSE_BYTES = 64 * 1024;
const HEARTBEAT_MS = 15_000;
const OPEN_TIMEOUT_MS = 15_000;
const IDLE_TIMEOUT_MS = 35_000;

function parseFrame(frame) {
  let event = null;
  const data = [];
  for (const line of frame.split("\n")) {
    if (!line || line.startsWith(":")) continue;
    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    const value = colon === -1 ? "" : line.slice(colon + 1).replace(/^ /, "");
    if (field === "event") event = value;
    else if (field === "data") data.push(value);
  }
  return { event, data: data.join("\n") };
}

/**
 * The consumer application bearer the SSE feed needs. A client-credentials token of the
 * enrolled Pharmacy backend resolves (through `resource_subject`) to the Pharmacy app id,
 * which is the `consumer_app_id` of the consents this app's callers granted it.
 */
function createGateway({ junctura, fetchImpl }) {
  const base = new URL(junctura.url);
  if (base.username || base.password || base.search || base.hash || base.pathname !== "/" ||
    (base.protocol !== "https:" && !(base.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(base.hostname)))) {
    throw new TypeError("Use an HTTPS Gateway origin, or HTTP loopback for local development");
  }
  let cached = null;
  let pending = null;

  async function token() {
    if (cached && cached.until > Date.now()) return cached.value;
    if (pending) return pending;
    pending = (async () => {
      const response = await fetchImpl(new URL("/identity/realms/junctura/protocol/openid-connect/token", base), {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(OPEN_TIMEOUT_MS),
        body: new URLSearchParams({
          grant_type: "client_credentials", client_id: junctura.clientId, client_secret: junctura.clientSecret,
        }),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error("authentication_failed");
      }
      const chunks = [];
      let size = 0;
      for await (const chunk of response.body ?? []) {
        size += chunk.byteLength;
        if (size > MAX_TOKEN_RESPONSE_BYTES) throw new Error("token_response_too_large");
        chunks.push(chunk);
      }
      const issued = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if (typeof issued?.access_token !== "string" || !issued.access_token
        || typeof issued.token_type !== "string" || issued.token_type.toLowerCase() !== "bearer"
        || !Number.isFinite(issued.expires_in) || issued.expires_in <= 0) throw new Error("invalid_token_response");
      cached = { value: issued.access_token, until: Date.now() + Math.max(0, issued.expires_in - 10) * 1000 };
      return issued.access_token;
    })();
    try {
      return await pending;
    } finally {
      pending = null;
    }
  }

  return async function request(path, { signal }) {
    const value = await token();
    signal.throwIfAborted();
    const response = await fetchImpl(new URL(path, base), {
      headers: { authorization: `Bearer ${value}`, accept: "text/event-stream" },
      redirect: "error", signal,
    });
    if (response.status === 401 && cached?.value === value) cached = null;
    return response;
  };
}

/**
 * Proxies DX-OS `GET /v1/events` for the Pharmacy screen. Only `consent.revoked`
 * references leave this process; every other event stays where it belongs.
 */
export function createConsentEvents({ junctura, request, fetchImpl = fetch, maxConnections = MAX_CONNECTIONS, heartbeatMs = HEARTBEAT_MS } = {}) {
  const openEvents = request ?? (junctura ? createGateway({ junctura, fetchImpl }) : null);
  let connections = 0;

  function fail(res, status, error) {
    if (res.headersSent || res.destroyed) return;
    res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
    res.end(JSON.stringify({ error }));
  }

  async function stream(res, expiresAt) {
    if (!openEvents) return fail(res, 503, "junctura-not-configured");
    if (connections >= maxConnections) return fail(res, 429, "too-many-connections");
    if (res.destroyed) return;

    const controller = new AbortController();
    const stop = () => controller.abort();
    const disconnect = () => { stop(); res.destroy(); };
    const expires = setTimeout(disconnect, Math.min(expiresAt - Date.now(), 2 ** 31 - 1)).unref();
    const idle = setTimeout(stop, IDLE_TIMEOUT_MS).unref();
    const deadline = setTimeout(stop, OPEN_TIMEOUT_MS).unref();
    connections += 1;
    res.once("close", stop);

    let heartbeat;
    try {
      const upstream = await openEvents("/v1/events", { signal: controller.signal });
      clearTimeout(deadline);
      controller.signal.throwIfAborted();
      if (!upstream?.ok || !upstream.body
        || !/^text\/event-stream(?:;|$)/i.test(upstream.headers.get("content-type") ?? "")) {
        await upstream?.body?.cancel();
        // A policy refusal does not clear by retrying. Say so, so the screen stops reconnecting.
        if (upstream?.status === 403) return fail(res, 403, "events-forbidden");
        throw new Error("events_unavailable");
      }

      const write = frame => {
        if (Date.now() >= expiresAt || !res.write(frame)) disconnect();
      };
      res.writeHead(200, {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-store, no-transform",
        "x-accel-buffering": "no",
        "x-content-type-options": "nosniff",
      });
      write(": connected\n\n");
      heartbeat = setInterval(() => {
        if (!controller.signal.aborted) write(": heartbeat\n\n");
      }, heartbeatMs).unref();

      const decoder = new TextDecoder();
      let buffer = "";
      let trailingCr = false;
      for await (const chunk of upstream.body) {
        if (controller.signal.aborted) break;
        idle.refresh();
        const text = decoder.decode(chunk, { stream: true });
        if (!text) continue;
        buffer += (trailingCr && text.startsWith("\n") ? text.slice(1) : text).replace(/\r\n|\r/g, "\n");
        trailingCr = text.endsWith("\r");
        for (let end = buffer.indexOf("\n\n"); end >= 0; end = buffer.indexOf("\n\n")) {
          if (end > MAX_FRAME_CHARS || controller.signal.aborted) return;
          const frame = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          const { event, data } = parseFrame(frame);
          if (event !== "consent.revoked") continue;
          let value;
          try {
            value = JSON.parse(data);
          } catch {
            continue;
          }
          const consentId = value?.consentId;
          if (!isLowercaseUuid(consentId)) continue;
          write(`event: consent.revoked\ndata: ${JSON.stringify({ consentId })}\n\n`);
        }
        if (buffer.length > MAX_FRAME_CHARS) return;
      }
    } catch {
      fail(res, 503, "events-unavailable");
    } finally {
      clearTimeout(deadline);
      clearTimeout(expires);
      clearTimeout(idle);
      clearInterval(heartbeat);
      stop();
      res.off("close", stop);
      connections -= 1;
      if (res.headersSent && !res.writableEnded && !res.destroyed) res.end();
    }
  }

  return Object.freeze({ stream });
}
