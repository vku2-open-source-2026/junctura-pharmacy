// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0

const FHIR_ID = /^[A-Za-z0-9.-]{1,64}$/;
const LOWERCASE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const isLowercaseUuid = value => typeof value === "string" && LOWERCASE_UUID.test(value);
export const isFhirId = value => typeof value === "string" && FHIR_ID.test(value);

export function parsePrescriptionQr(text) {
  if (typeof text !== "string") return null;
  try {
    const value = JSON.parse(text);
    if (value && Object.keys(value).length === 2
      && isFhirId(value.medicationRequestId) && isFhirId(value.hospitalId)) {
      return { medicationRequestId: value.medicationRequestId, hospitalId: value.hospitalId };
    }
  } catch {
    return null;
  }
  return null;
}
