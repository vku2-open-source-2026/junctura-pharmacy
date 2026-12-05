// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import { useCallback, useEffect, useRef } from "react";
import { ApiError, verifyPrescription, type VerificationResult } from "./api";
import type { OidcSettings } from "./auth";
import type { VerifyInput } from "./types";

export function hasMissingConsent(result: VerificationResult) {
  return result.prescription.status === "no-consent" || result.allergies.status === "no-consent";
}

export function useConsentRecheck(
  settings: OidcSettings,
  input: VerifyInput | null,
  onBlocked: (result: VerificationResult) => void,
  onExpired: () => void,
) {
  const pending = useRef<{ controller: AbortController; timer: ReturnType<typeof setTimeout> } | null>(null);
  const cancel = useCallback(() => {
    if (!pending.current) return;
    clearTimeout(pending.current.timer);
    pending.current.controller.abort();
    pending.current = null;
  }, []);

  useEffect(() => cancel, [cancel, settings, input]);

  const schedule = () => {
    if (!input) return;
    cancel();
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(async () => {
      try {
        const next = await verifyPrescription(settings, input, signal);
        if (!signal.aborted && hasMissingConsent(next)) onBlocked(next);
      } catch (error) {
        if (!signal.aborted && error instanceof ApiError && error.status === 401) onExpired();
      }
    }, 1_000);
    pending.current = { controller, timer };
  };

  return { schedule, cancel };
}
