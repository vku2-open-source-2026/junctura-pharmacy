// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0

import { matchesDrugAllergy } from "@junctura/health-contracts/fhir";

export const conceptName = concept =>
  concept?.text ?? concept?.coding?.[0]?.display ?? concept?.coding?.[0]?.code ?? "";

export const allergySeverity = allergy =>
  ["severe", "moderate", "mild"].find(severity => allergy.reaction?.some(reaction => reaction.severity === severity))
  ?? ({ high: "severe", low: "mild" }[allergy.criticality] ?? "");

export function findAllergyConflicts(medicine, allergies, drugs) {
  return allergies
    .filter(allergy => matchesDrugAllergy(medicine, allergy.code?.text ?? "", drugs))
    .map(allergy => ({
      medicine,
      allergen: allergy.code.text,
      severity: allergySeverity(allergy),
    }));
}
