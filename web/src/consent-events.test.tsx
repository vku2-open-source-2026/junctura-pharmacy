// @vitest-environment jsdom
// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { verifyPrescription } from "./api";
import { SessionProvider } from "./session";
import type { VerificationResult } from "./types";
import { Verify } from "./Verify";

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

const QR = "JH1|RX|DT-2026-004521|0a1b2c3d-4e5f-4a6b-8c7d-8e9f0a1b2c3d";
const PATIENT = "0a1b2c3d-4e5f-4a6b-8c7d-8e9f0a1b2c3d";

const okResult = (): VerificationResult => ({
  prescriptionCode: "DT-2026-004521",
  patient: PATIENT,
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
    output: { allergies: [], allergyState: "none-known", updatedAt: "2026-10-28T09:15:00.000Z" },
    receivedAt: "2026-11-01T08:00:00.000Z",
  },
  dispensable: true,
  blockers: [],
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
  fireEvent.change(screen.getByLabelText("Mã QR trên đơn"), { target: { value: QR } });
  fireEvent.click(screen.getByRole("button", { name: "Xác minh" }));
}

const revoked = `event: consent.revoked\ndata: {"consentId":"${PATIENT}"}\n\n`;

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() { this.open = true; };
  HTMLDialogElement.prototype.close = function close() { this.open = false; this.dispatchEvent(new Event("close")); };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("consent revocation on the verify screen", () => {
  it("marks the shown result for re-verification when consent is revoked", async () => {
    const stream = consentStream();
    const fetchMock = vi.fn(async () => stream.response);
    vi.stubGlobal("fetch", fetchMock);
    verify.mockResolvedValue(okResult());
    render(<SessionProvider value={session}><Verify /></SessionProvider>);
    enterQr();
    fireEvent.change(await screen.findByLabelText("Số lô Clopidogrel"), { target: { value: "LOT-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Xác nhận phát thuốc" }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(screen.queryByText("Người bệnh vừa thu hồi đồng thuận")).toBeNull();

    await act(async () => {
      stream.push(": heartbeat\n\nevent: record.status.changed\ndata: {\"recordRef\":{\"id\":\"x\"}}\n\n");
      stream.push(revoked.slice(0, 12));
    });
    expect(screen.queryByText("Người bệnh vừa thu hồi đồng thuận")).toBeNull();
    await act(async () => stream.push(revoked.slice(12)));
    expect(await screen.findByText("Người bệnh vừa thu hồi đồng thuận")).toBeTruthy();
    expect(screen.getByText("Cần xác minh lại")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: "Xác nhận phát thuốc" })).toBeNull();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/events/consents", expect.objectContaining({
      headers: { authorization: "Bearer test-token", accept: "text/event-stream" },
    })));

    verify.mockResolvedValueOnce({
      ...okResult(), prescription: { status: "no-consent" }, dispensable: false, blockers: ["prescription-unavailable"],
    });
    enterQr();
    expect(await screen.findByText("Người bệnh chưa đồng ý cho nhà thuốc xem thông tin này.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Xác nhận phát thuốc" })).toBeNull();
    stream.close();
  });

  it("clears the warning and previous verification after reconnecting", async () => {
    const first = consentStream();
    const second = consentStream();
    const fetchMock = vi.fn().mockResolvedValueOnce(first.response).mockResolvedValueOnce(second.response);
    vi.stubGlobal("fetch", fetchMock);
    verify.mockResolvedValue(okResult());
    render(<SessionProvider value={session}><Verify /></SessionProvider>);
    enterQr();
    expect(await screen.findByRole("button", { name: "Xác nhận phát thuốc" })).toBeTruthy();
    await act(async () => first.push(revoked));
    expect(screen.getByText("Cần xác minh lại")).toBeTruthy();
    await act(async () => first.close());
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(screen.queryByText("Người bệnh vừa thu hồi đồng thuận")).toBeNull();
      expect(screen.queryAllByText("Clopidogrel")).toHaveLength(0);
      expect(screen.queryByRole("button", { name: "Xác nhận phát thuốc" })).toBeNull();
    }, { timeout: 2_500 });
    second.close();
  });
});
