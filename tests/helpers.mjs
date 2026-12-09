// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import { Readable, Writable } from "node:stream";
import { createSign, generateKeyPairSync, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { createApp } from "../server/app.mjs";
import { buildPharmacyData } from "../server/data.mjs";
import { createVerifier } from "../server/jwt.mjs";

export const ISSUER = "https://id.example.test/identity/realms/junctura";
export const CLIENT = "health-pharmacy-web";

export function makeSigner(kid = "k1") {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid, use: "sig", alg: "RS256" };
  const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
  const sign = (claims = {}, { header = {}, key = privateKey } = {}) => {
    const now = Math.floor(Date.now() / 1000);
    const body = { iss: ISSUER, azp: CLIENT, exp: now + 300, preferred_username: "duocsi.nhathuoc", ...claims };
    const head = encode({ alg: "RS256", typ: "JWT", kid, ...header });
    const input = `${head}.${encode(body)}`;
    return `${input}.${createSign("RSA-SHA256").update(input).sign(key).toString("base64url")}`;
  };
  return { jwk, sign, privateKey };
}

export const fixture = {
  accounts: {
    users: [
      { subject: "u-1", username: "duocsi.nhathuoc", displayName: "DS. Võ Thu Trang", role: "pharmacist", app: "junctura-pharmacy" },
      { subject: "u-2", username: "bacsi.benhvien", displayName: "BS. Phạm Minh Quang", role: "physician", app: "junctura-hospital" },
    ],
  },
};

const inProcessApps = new Map();
const realFetch = globalThis.fetch;

// Keep the route tests runnable when the sandbox forbids opening a loopback socket.
function inProcessServer(handle, signer) {
  const base = `http://${randomUUID()}.pharmacy.test`;
  inProcessApps.set(base, handle);
  globalThis.fetch = async (input, options = {}) => {
    if (typeof input !== "string") return realFetch(input, options);
    const url = new URL(input);
    const handler = inProcessApps.get(url.origin);
    if (!handler) return realFetch(input, options);
    const method = options.method ?? "GET";
    const headers = Object.fromEntries(new Headers(options.headers));
    const body = options.body == null ? [] : [Buffer.from(options.body)];
    if (body.length) headers["content-length"] = String(body[0].length);
    const req = Object.assign(Readable.from(body), { url: url.pathname + url.search, method, headers });
    return new Promise((resolve, reject) => {
      const chunks = [];
      const res = new Writable({ write(chunk, encoding, callback) { chunks.push(chunk); callback(); } });
      res.writeHead = (status, responseHeaders) => Object.assign(res, { status, responseHeaders, headersSent: true });
      res.on("error", reject);
      res.on("finish", () => resolve(new Response(method === "HEAD" || !chunks.length ? null : Buffer.concat(chunks),
        { status: res.status, headers: res.responseHeaders })));
      Promise.resolve(handler(req, res)).catch(reject);
    });
  };
  return { base, signer, async close() {
    inProcessApps.delete(base);
    if (!inProcessApps.size) globalThis.fetch = realFetch;
  } };
}

/** Starts the real app on an ephemeral port with a fake identity provider key set. */
export async function startApp({ staticDir = "/nonexistent", capabilities, dispensing, callLog, stock, staffLog, settings } = {}) {
  const signer = makeSigner();
  const config = { issuer: ISSUER, webClientId: CLIENT, staticDir };
  const verifier = createVerifier({ issuer: ISSUER, clientId: CLIENT, getJson: async () => ({ keys: [signer.jwk] }) });
  const handle = createApp({ config, data: buildPharmacyData(fixture), verifier, capabilities, dispensing, callLog, stock, staffLog, settings });
  const server = createServer(handle);
  try {
    await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  } catch (error) {
    if (error.code === "EPERM") return inProcessServer(handle, signer);
    throw error;
  }
  const base = `http://127.0.0.1:${server.address().port}`;
  return { signer, base, close: () => new Promise(resolve => server.close(resolve)) };
}
