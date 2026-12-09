// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0

const ATC = "http://www.whocc.no/atc";
const atcCodes = concept => (concept?.coding ?? [])
  .filter(coding => coding.system === ATC && coding.code)
  .map(coding => coding.code);

export const conceptName = concept =>
  concept?.text ?? concept?.coding?.[0]?.display ?? concept?.coding?.[0]?.code ?? "";

export const allergySeverity = allergy =>
  ["severe", "moderate", "mild"].find(severity => allergy.reaction?.some(reaction => reaction.severity === severity))
  ?? ({ high: "severe", low: "mild" }[allergy.criticality] ?? "");

export function findAllergyConflicts(medication, allergies) {
  const codes = atcCodes(medication);
  return allergies
    .filter(allergy => atcCodes(allergy.code).some(group => codes.some(code => code.startsWith(group))))
    .map(allergy => ({
      medicine: conceptName(medication),
      allergen: conceptName(allergy.code),
      severity: allergySeverity(allergy),
    }));
}
