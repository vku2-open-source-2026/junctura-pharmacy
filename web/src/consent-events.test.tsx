// @vitest-environment jsdom
// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import { act, cleanup, fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, getStock, verifyPrescription, type VerificationResult } from "./api";
import { SessionProvider } from "./session";
import { Verify } from "./Verify";
import { useConsentRecheck } from "./useConsentRecheck";

vi.mock("./api", async importOriginal => ({
  ...(await importOriginal<typeof import("./api")>()),
  verifyPrescription: vi.fn(),
  dispense: vi.fn(),
  refuse: vi.fn(),
  getStock: vi.fn(),
}));

vi.mock("./auth", async importOriginal => ({
  ...(await importOriginal<typeof import("./auth")>()),
  freshAccessToken: vi.fn(async () => "test-token"),
}));

const verify = vi.mocked(verifyPrescription);

const QR = JSON.stringify({ medicationRequestId: "DT-2026-004521", hospitalId: "benh-vien-2" });
const PATIENT = "0a1b2c3d-4e5f-4a6b-8c7d-8e9f0a1b2c3d";
const CURRENT_CONSENT = "fa1b2c3d-4e5f-4a6b-8c7d-8e9f0a1b2c3d";
const OTHER_CONSENT = "ea1b2c3d-4e5f-4a6b-8c7d-8e9f0a1b2c3d";
const missingConsentText = "Người bệnh chưa đồng ý cho nhà thuốc xem thông tin này.";
const overrideReason = "Đã hỏi lại bác sĩ kê đơn";

const okResult = (): VerificationResult => ({
  prescriptionCode: "DT-2026-004521",
  checkedAt: "2026-11-01T08:00:00.000Z",
  prescription: {
    status: "ok",
    output: {
      valid: true, issuedAt: "2026-10-29T03:00:00.000Z", expiresAt: "2099-01-01T00:00:00.000Z",
      items: [{ name: "Clopidogrel", strength: "75 mg", quantity: 30, instructions: "Uống 1 viên/ngày" }], dispensed: false,
    },
    receivedAt: "2026-11-01T08:00:00.000Z",
  },
  allergies: {
    status: "ok",
    output: { allergies: [], allergyState: "none-known" },
    receivedAt: "2026-11-01T08:00:00.000Z",
  },
  dispensable: true,
  blockers: [],
  allergyConflicts: [{ medicine: "Clopidogrel", allergen: "Clopidogrel", severity: "severe" }],
});

const noConsent = (scope: "prescription" | "allergies"): VerificationResult => ({
  ...okResult(),
  [scope]: { status: "no-consent" },
  dispensable: scope === "allergies",
  blockers: scope === "allergies" ? ["allergies-unknown"] : ["prescription-unavailable"],
  allergyConflicts: [],
});

const session = { settings: { issuer: "https://id.test", clientId: "c" }, facility: "Nhà thuốc test", expire: () => {}, setCrumbs: () => {} };

function consentStream() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({
    start(value) { controller = value; },
  });
  return {
    response: new Response(body, { headers: { "content-type": "text/event-stream" } }),
    push: (chunk: string) => controller.enqueue(new TextEncoder().encode(chunk)),
    close: () => controller.close(),
  };
}

function enterQr() {
  fireEvent.change(screen.getByLabelText("Mã người bệnh"), { target: { value: PATIENT } });
  fireEvent.change(screen.getByLabelText("Mã QR trên đơn"), { target: { value: QR } });
  fireEvent.click(screen.getByRole("button", { name: "Xác minh" }));
}

const revoked = (consentId: string) => `event: consent.revoked\ndata: ${JSON.stringify({ consentId })}\n\n`;
const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const button = (name: string) => screen.getByRole("button", { name });

function deferredResult() {
  let resolve!: (value: VerificationResult) => void;
  const promise = new Promise<VerificationResult>(done => { resolve = done; });
  return { promise, resolve };
}

function fillDraft() {
  fireEvent.change(screen.getByLabelText("Số lô Clopidogrel"), { target: { value: "LOT-1" } });
  fireEvent.change(screen.getByLabelText("Số lượng Clopidogrel"), { target: { value: "12" } });
  fireEvent.change(screen.getByLabelText(/Lý do vẫn phát thuốc trùng dị ứng/), { target: { value: overrideReason } });
}

function expectDraft() {
  expect(screen.getByDisplayValue("LOT-1")).toBeTruthy();
  expect(screen.getByDisplayValue("12")).toBeTruthy();
  expect(screen.getByDisplayValue(overrideReason)).toBeTruthy();
}

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() { this.open = true; };
  HTMLDialogElement.prototype.close = function close() { this.open = false; this.dispatchEvent(new Event("close")); };
});

beforeEach(() => {
  vi.useFakeTimers();
  verify.mockReset().mockResolvedValue(okResult());
  vi.mocked(getStock).mockResolvedValue({ items: [], counts: { low: 0, out: 0, expiring: 0, expired: 0 } });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("consent revocation on the verify screen", () => {
  it("debounces revocations for another patient and keeps the current draft and confirmation", async () => {
    const stream = consentStream();
    const fetchMock = vi.fn(async () => stream.response);
    vi.stubGlobal("fetch", fetchMock);
    render(<SessionProvider value={session}><Verify /></SessionProvider>);
    await act(async () => enterQr());
    fillDraft();
    fireEvent.click(button("Xác nhận phát thuốc"));
    const dialog = screen.getByRole("dialog");

    const frame = revoked(OTHER_CONSENT);
    await act(async () => {
      stream.push(": heartbeat\n\nevent: record.status.changed\ndata: {\"recordRef\":{\"id\":\"x\"}}\n\n");
      stream.push(frame.slice(0, 12));
    });
    await advance(1_000);
    expect(verify).toHaveBeenCalledTimes(1);
    await act(async () => stream.push(frame.slice(12)));
    await advance(600);
    await act(async () => stream.push(frame + frame));
    await advance(999);
    expect(verify).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("dialog")).toBe(dialog);

    await advance(1);
    expect(verify).toHaveBeenCalledTimes(2);
    expect(verify).toHaveBeenLastCalledWith(session.settings, { qr: QR, patient: PATIENT }, expect.any(AbortSignal));
    expect(screen.queryByText(missingConsentText)).toBeNull();
    expect(screen.getByRole("dialog")).toBe(dialog);
    fireEvent.click(within(dialog).getByRole("button", { name: "Quay lại" }));
    expectDraft();
    expect(fetchMock).toHaveBeenCalledWith("/api/events/consents", expect.objectContaining({
      headers: { authorization: "Bearer test-token", accept: "text/event-stream" },
    }));
    stream.close();
  });

  it.each(["prescription", "allergies"] as const)("blocks only after %s consent is confirmed missing and restores the draft on retry", async scope => {
    const stream = consentStream();
    vi.stubGlobal("fetch", vi.fn(async () => stream.response));
    vi.mocked(getStock).mockRejectedValueOnce(new Error("stock unavailable")).mockResolvedValueOnce({
      items: [{ name: "Clopidogrel", strength: "75 mg", lot: "LOT-STOCK", expiresAt: "2099-01-01",
        received: 40, dispensed: 0, adjusted: 0, onHand: 40, status: "ok" }],
      counts: { low: 0, out: 0, expiring: 0, expired: 0 },
    });
    render(<SessionProvider value={session}><Verify /></SessionProvider>);
    await act(async () => enterQr());
    fillDraft();
    fireEvent.click(button("Xác nhận phát thuốc"));
    const dialog = screen.getByRole("dialog");
    const response = deferredResult();
    verify.mockReturnValueOnce(response.promise);

    await act(async () => stream.push(revoked(CURRENT_CONSENT)));
    await advance(1_000);
    expect(screen.getByRole("dialog")).toBe(dialog);
    expect(screen.queryByText(missingConsentText)).toBeNull();
    await act(async () => response.resolve(noConsent(scope)));

    expect(screen.getByText(missingConsentText)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: "Xác nhận phát thuốc" })).toBeNull();
    verify.mockRejectedValueOnce(new Error("network unavailable"));
    await act(async () => fireEvent.click(button("Xác minh lại")));
    expect(screen.getByText(missingConsentText)).toBeTruthy();
    await act(async () => fireEvent.click(button("Xác minh lại")));
    expect(verify).toHaveBeenLastCalledWith(session.settings, { qr: QR, patient: PATIENT });
    expect(screen.queryByText(missingConsentText)).toBeNull();
    expect(button("Xác nhận phát thuốc")).toBeTruthy();
    expectDraft();
    expect(screen.getByRole("combobox", { name: "Lô Clopidogrel" })).toHaveProperty("value", "__manual__");
    stream.close();
  });

  it("uses prescribed quantities when consent was missing on the very first check", async () => {
    const stream = consentStream();
    vi.stubGlobal("fetch", vi.fn(async () => stream.response));
    verify.mockResolvedValueOnce(noConsent("prescription")).mockResolvedValueOnce({ ...okResult(), allergyConflicts: [] });
    render(<SessionProvider value={session}><Verify /></SessionProvider>);
    await act(async () => enterQr());
    await act(async () => fireEvent.click(button("Xác minh lại")));
    fireEvent.change(screen.getByLabelText("Số lô Clopidogrel"), { target: { value: "LOT-1" } });
    fireEvent.click(button("Xác nhận phát thuốc"));
    expect(within(screen.getByRole("dialog")).getByText("Clopidogrel: số lượng 30, lô LOT-1")).toBeTruthy();
    stream.close();
  });

  it.each(["closed stream", "failed connection"])("rechecks once after a %s and keeps the refusal draft", async gap => {
    const first = consentStream();
    const second = consentStream();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(gap === "closed stream" ? first.response : new Response(null, { status: 503 }))
      .mockResolvedValueOnce(second.response);
    vi.stubGlobal("fetch", fetchMock);
    render(<SessionProvider value={session}><Verify /></SessionProvider>);
    await act(async () => enterQr());
    fillDraft();
    fireEvent.click(button("Từ chối phát"));
    const dialog = screen.getByRole("dialog");
    const reason = "Người bệnh muốn hỏi lại bác sĩ";
    fireEvent.change(within(dialog).getByLabelText(/Lý do từ chối/), { target: { value: reason } });
    await act(async () => first.close());
    await advance(1_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(verify).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("dialog")).toBe(dialog);

    await advance(1_000);
    expect(verify).toHaveBeenCalledTimes(2);
    expect(verify).toHaveBeenLastCalledWith(session.settings, { qr: QR, patient: PATIENT }, expect.any(AbortSignal));
    expect(screen.getByRole("dialog")).toBe(dialog);
    expect(within(dialog).getByDisplayValue(reason)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Huỷ" }));
    expectDraft();
    second.close();
  });
});

describe("useConsentRecheck", () => {
  const firstInput = { qr: QR, patient: PATIENT };
  const secondInput = { prescriptionCode: "DT-2026-004522", hospitalId: "benh-vien-2", patient: "another-patient" };

  it("ignores a late denial for the previous order and checks the current manual input", async () => {
    const onBlocked = vi.fn();
    const onExpired = vi.fn();
    const stale = deferredResult();
    verify.mockReturnValueOnce(stale.promise);
    const { result, rerender } = renderHook(({ input }) => useConsentRecheck(session.settings, input, onBlocked, onExpired), {
      initialProps: { input: firstInput as typeof firstInput | typeof secondInput },
    });
    result.current.schedule();
    await advance(1_000);
    const oldSignal = verify.mock.calls[0][2];
    rerender({ input: secondInput });
    expect(oldSignal?.aborted).toBe(true);
    await act(async () => stale.resolve(noConsent("prescription")));
    expect(onBlocked).not.toHaveBeenCalled();

    const denied = noConsent("allergies");
    verify.mockResolvedValueOnce(denied);
    result.current.schedule();
    await advance(1_000);
    expect(verify).toHaveBeenLastCalledWith(session.settings, secondInput, expect.any(AbortSignal));
    expect(onBlocked).toHaveBeenCalledExactlyOnceWith(denied);
  });

  it("skips an empty screen and cancels queued work when leaving it", async () => {
    const onBlocked = vi.fn();
    const onExpired = vi.fn();
    const { result, rerender, unmount } = renderHook(({ input }) => useConsentRecheck(session.settings, input, onBlocked, onExpired), {
      initialProps: { input: null as typeof firstInput | null },
    });
    result.current.schedule();
    await advance(1_000);
    expect(verify).not.toHaveBeenCalled();
    rerender({ input: firstInput });
    result.current.schedule();
    unmount();
    await advance(1_000);
    expect(verify).not.toHaveBeenCalled();
  });

  it("keeps a failed background check silent and expires an unauthorized session", async () => {
    const onBlocked = vi.fn();
    const onExpired = vi.fn();
    const { result } = renderHook(() => useConsentRecheck(session.settings, firstInput, onBlocked, onExpired));
    verify.mockRejectedValueOnce(new Error("network unavailable")).mockRejectedValueOnce(new ApiError(401, "unauthenticated"));
    result.current.schedule();
    await advance(1_000);
    expect(onBlocked).not.toHaveBeenCalled();
    expect(onExpired).not.toHaveBeenCalled();
    result.current.schedule();
    await advance(1_000);
    expect(onBlocked).not.toHaveBeenCalled();
    expect(onExpired).toHaveBeenCalledOnce();
  });
});
