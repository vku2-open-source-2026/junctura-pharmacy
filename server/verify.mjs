// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import { readBundle } from "@junctura/health-contracts/fhir";
import { allergySeverity, conceptName, findAllergyConflicts } from "./allergy-check.mjs";

function readResources(result, capability) {
  if (result.status !== "ok") return [];
  try {
    return readBundle(result.output, capability).entry.map(({ resource }) => resource);
  } catch {
    result.status = "invalid-output";
    delete result.output;
    return [];
  }
}

export async function runVerification({ capabilities, prescriptionCode, hospitalId, patient, drugs = [], now = new Date() }) {
  const checkedAt = new Date(typeof now === "function" ? now() : now);
  const context = { purpose: "dispensing", dataSubject: patient };
  const prescription = { ...await capabilities.call(
    "prescription-verify", { medicationRequestId: prescriptionCode, hospitalId }, context, hospitalId,
  ) };
  const resources = readResources(prescription, "prescription-verify");
  const request = resources.find(resource => resource.resourceType === "MedicationRequest" && resource.id === prescriptionCode);
  const person = resources.find(resource => resource.resourceType === "Patient");
  if (request?.requester?.reference && request.requester.reference !== `Organization/${hospitalId}`) {
    return { prescriptionCode, prescription: { status: "not-found" }, notFound: true };
  }
  if (prescription.status === "not-found") return { prescriptionCode, prescription, notFound: true };

  let medicationRequest;
  let allergies = { status: "unavailable" };
  let allergyConflicts = [];
  if (request && person && request.subject.reference === `Patient/${person.id}`) {
    medicationRequest = request;
    const period = request.dispenseRequest?.validityPeriod;
    const medicine = request.medicationCodeableConcept.text;
    prescription.output = {
      valid: ["active", "completed"].includes(request.status) && request.intent === "order"
        && (!period?.start || Date.parse(period.start) <= checkedAt.getTime()),
      dispensed: request.status === "completed",
      issuedAt: period?.start ?? "",
      expiresAt: period?.end ?? "",
      patientName: person.name[0].text,
      birthYear: person.birthDate,
      items: [{
        name: medicine,
        strength: "",
        quantity: null,
        instructions: (request.dosageInstruction ?? []).map(dose => dose.text).filter(Boolean).join(" · "),
      }],
    };

    allergies = { ...await capabilities.call("allergy-list", {}, context) };
    const allergyResources = readResources(allergies, "allergy-list");
    const allergyPatient = allergyResources.find(resource => resource.resourceType === "Patient");
    if (allergies.status === "ok" && allergyPatient?.id !== person.id) {
      allergies = { status: "invalid-output" };
    }
    if (allergies.status === "ok") {
      const reactions = allergyResources.filter(resource => resource.resourceType === "AllergyIntolerance");
      if (reactions.some(allergy => allergy.patient?.reference !== request.subject.reference)) {
        allergies = { status: "invalid-output" };
      } else {
        allergyConflicts = findAllergyConflicts(medicine, reactions, drugs);
        allergies.output = {
          allergies: reactions.map(allergy => ({
            substance: allergy.code?.text ?? "",
            severity: allergySeverity(allergy),
            reaction: (allergy.reaction ?? []).flatMap(reaction => (reaction.manifestation ?? []).map(conceptName)).filter(Boolean).join(", "),
          })),
          allergyState: reactions.length ? "recorded" : "not-recorded",
        };
      }
    }
  } else if (prescription.status === "ok") {
    return { prescriptionCode, prescription: { status: "not-found" }, notFound: true };
  }

  const { dispensable, blockers } = computeDispensable(prescription, allergies, checkedAt);
  return { prescriptionCode, checkedAt: checkedAt.toISOString(), prescription, allergies, dispensable, blockers, allergyConflicts, medicationRequest };
}

export function computeDispensable(prescription, allergies = {}, now = new Date()) {
  const blockers = [];
  if (prescription?.status !== "ok") {
    blockers.push("prescription-unavailable");
  } else {
    const output = prescription.output;
    if (output?.valid !== true) blockers.push("invalid");
    const expiresAt = Date.parse(output?.expiresAt);
    if (!Number.isFinite(expiresAt) || expiresAt <= new Date(now).getTime()) blockers.push("expired");
    if (output?.dispensed !== false) blockers.push("already-dispensed");
  }
  const dispensable = blockers.length === 0 && allergies?.status !== "no-consent";
  if (allergies?.status !== "ok") blockers.push("allergies-unknown");
  return { dispensable, blockers };
}
