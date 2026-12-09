// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import { buildAllergyIntolerance, buildBundle, buildMedicationRequest, buildPatient } from "@junctura/health-contracts/fhir";

export const HOSPITAL = "benh-vien-2";
export const prescriptionQr = (medicationRequestId, hospitalId = HOSPITAL) => JSON.stringify({ medicationRequestId, hospitalId });

export function prescriptionBundle(id, { hospitalId = HOSPITAL, expiresAt = "2099-01-01T00:00:00.000Z",
  issuedAt = "2026-10-29T03:00:00.000Z", status = "active", medication = { text: "Clopidogrel" }, instructions = "Uống 1 viên/ngày" } = {}) {
  return buildBundle([
    buildMedicationRequest({
      id, status, intent: "order", subject: { reference: "Patient/P0001" },
      requester: { reference: `Organization/${hospitalId}` },
      medicationCodeableConcept: medication,
      dosageInstruction: [{ text: instructions }],
      dispenseRequest: { validityPeriod: { start: issuedAt, end: expiresAt } },
    }),
    buildPatient({ id: "P0001", name: [{ text: "Nguyễn Văn An" }], birthDate: "1968" }, "prescription-verify"),
  ], "prescription-verify");
}

export function allergyBundle(withPenicillin = true) {
  return buildBundle([
    buildPatient({ id: "P0001" }, "allergy-list"),
    ...(withPenicillin ? [buildAllergyIntolerance({
      id: "allergy-P0001", patient: { reference: "Patient/P0001" }, code: { text: "Penicillin" },
      reaction: [{ manifestation: [{ text: "Nổi mề đay, khó thở" }], severity: "severe" }],
    })] : []),
  ], "allergy-list");
}
