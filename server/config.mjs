// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { isLowercaseUuid, isFhirId } from "./prescription-qr.mjs";
import { parseEnv } from "./env.mjs";

const DEFAULT_PORT = 5184;

/**
 * Configuration comes from the environment. For the local demo, the credentials file
 * that `npm run demo:setup` (junctura-health) wrote for this app is read too; real
 * environment variables win over the file. Only public settings are sent to the browser.
 */
export function loadConfig({ env = process.env, cwd = process.cwd() } = {}) {
  const healthDir = resolve(cwd, env.JUNCTURA_HEALTH_DIR ?? "../junctura-health");
  const envFile = resolve(cwd, env.JUNCTURA_PHARMACY_ENV ?? `${healthDir}/.junctura/demo/junctura-pharmacy.env`);
  const fromFile = existsSync(envFile) ? parseEnv(readFileSync(envFile, "utf8")) : {};
  const get = key => env[key] ?? fromFile[key];

  const issuer = get("JUNCTURA_ISSUER");
  const webClientId = get("JUNCTURA_WEB_CLIENT_ID");
  if (!issuer || !webClientId) {
    throw new Error("JUNCTURA_ISSUER and JUNCTURA_WEB_CLIENT_ID are required. Run `npm run demo:setup` in junctura-health, or set them in the environment.");
  }
  const consoleUrl = get("JUNCTURA_CONSOLE_URL");
  const ownerAppId = get("JUNCTURA_APP_ID");
  const provenance = consoleUrl && ownerAppId ? Object.freeze({ consoleUrl, ownerAppId }) : null;
  const port = Number(get("PORT") ?? get("WEB_PORT") ?? DEFAULT_PORT);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new RangeError("PORT must be a valid port number");
  const juncturaUrl = get("JUNCTURA_URL");
  const juncturaClientId = get("JUNCTURA_APP_CLIENT_ID");
  const juncturaClientSecret = get("JUNCTURA_APP_CLIENT_SECRET");
  const junctura = juncturaUrl && juncturaClientId && juncturaClientSecret
    ? Object.freeze({ url: juncturaUrl, clientId: juncturaClientId, clientSecret: juncturaClientSecret })
    : null;
  const hospitalApps = JSON.parse(get("JUNCTURA_HOSPITAL_APPS") ?? "{}");
  if (!hospitalApps || typeof hospitalApps !== "object" || Array.isArray(hospitalApps)
    || Object.entries(hospitalApps).some(([id, app]) => !isFhirId(id) || !isLowercaseUuid(app))) {
    throw new Error("JUNCTURA_HOSPITAL_APPS must map hospital IDs to enrolled app UUIDs");
  }
  const clinicAppId = get("JUNCTURA_CLINIC_APP_ID") || undefined;
  if (clinicAppId && !isLowercaseUuid(clinicAppId)) throw new Error("JUNCTURA_CLINIC_APP_ID must be an enrolled app UUID");
  return Object.freeze({
    hospitalApps: Object.freeze(hospitalApps),
    clinicAppId,
    issuer: issuer.replace(/\/+$/, ""),
    webClientId,
    provenance,
    port,
    host: get("HOST") ?? "127.0.0.1",
    healthDir,
    staticDir: resolve(cwd, get("PHARMACY_STATIC_DIR") ?? "web/dist"),
    junctura,
  });
}
