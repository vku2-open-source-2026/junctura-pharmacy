// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const PHARMACY_APP = "junctura-pharmacy";
const FACILITY = "Nhà thuốc";

/**
 * Loads the pharmacy staff list and drug registry from a junctura-health checkout. Patient data is
 * never read from a seed: the pharmacy receives it through Junctura.
 */
export async function loadPharmacyData({ healthDir }) {
  const seedAccounts = resolve(healthDir, "seed/data/accounts.json");
  const accountsPath = existsSync(seedAccounts) ? seedAccounts : resolve(healthDir, "seed/legacy/accounts.json");
  const accounts = JSON.parse(readFileSync(accountsPath, "utf8"));
  const drugs = JSON.parse(readFileSync(resolve(healthDir, "schemas/registry/data/drugs.json"), "utf8"));
  return buildPharmacyData({ accounts, drugs });
}

export function buildPharmacyData({ accounts, drugs = [] }) {
  // Staff are matched by username, which stays stable even if the identity provider re-issues subjects.
  const staff = new Map(accounts.users.filter(user => user.app === PHARMACY_APP).map(user => [user.username, user]));
  return { facility: FACILITY, staff, drugs };
}
