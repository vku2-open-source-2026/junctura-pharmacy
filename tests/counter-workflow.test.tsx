// @vitest-environment jsdom
// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { SessionProvider } from "../web/src/session";
import { Stock } from "../web/src/Stock";
import { Verify } from "../web/src/Verify";

vi.mock("../web/src/auth", async importOriginal => ({
  ...(await importOriginal<typeof import("../web/src/auth")>()),
  freshAccessToken: async () => "test-token",
}));

const session = { settings: { issuer: "https://id.test", clientId: "test" },
  facility: "Nhà thuốc", expire: () => {}, setCrumbs: () => {} };
const patient = "0a1b2c3d-4e5f-4a6b-8c7d-8e9f0a1b2c3d";
const prescriptionCode = "DT-001";
const item = { name: "Amoxicillin", strength: "500 mg", quantity: 10, instructions: "Uống theo chỉ dẫn" };
const stock = (items: object[] = []) => ({ items, counts: { low: 0, out: 0, expiring: 0, expired: 0 } });
const response = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
const button = (name: string) => screen.getByRole("button", { name });
const fill = (label: string | RegExp, value: string) => {
  const dialog = screen.queryByRole("dialog");
  fireEvent.change((dialog ? within(dialog) : screen).getByLabelText(label), { target: { value } });
};
const show = (page: ReactNode) => render(<SessionProvider value={session}>{page}</SessionProvider>);

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() { this.open = true; };
  HTMLDialogElement.prototype.close = function close() { this.open = false; this.dispatchEvent(new Event("close")); };
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("keeps manual codes and retries verification while consent is missing", async () => {
  const verify = vi.fn();
  vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
    if (path === "/api/events/consents") return new Response(null, { status: 403 });
    verify(path, JSON.parse(String(init.body)));
    return response({ prescriptionCode, prescription: { status: "no-consent" }, allergies: { status: "no-consent" },
      dispensable: false, blockers: ["prescription-unavailable"] });
  });
  show(<Verify />);
  fireEvent.click(button("Nhập tay"));
  fill("Mã đơn", prescriptionCode);
  fill("Mã bệnh viện kê", "benh-vien-2");
  fill("Mã người bệnh", patient);
  fireEvent.click(button("Xác minh"));
  fireEvent.click(await screen.findByRole("button", { name: "Xác minh lại" }));
  expect(await screen.findByRole("button", { name: "Xác minh lại" })).toBeTruthy();
  expect(verify.mock.calls).toEqual(Array(2).fill(["/api/verify", { prescriptionCode, hospitalId: "benh-vien-2", patient }]));
  expect(screen.getByDisplayValue(prescriptionCode)).toBeTruthy();
  expect(screen.getByDisplayValue(patient)).toBeTruthy();
});

it("places refusal beside dispensing, emphasizes severe allergies, and prints the saved receipt", async () => {
  const qr = JSON.stringify({ medicationRequestId: prescriptionCode, hospitalId: "benh-vien-2" });
  const lot = "LOT-DISPENSED";
  const allergyOverride = "Đã hỏi lại bác sĩ kê đơn";
  const dispense = vi.fn();
  const print = vi.spyOn(window, "print").mockImplementation(() => {});
  vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
    if (path === "/api/events/consents") return new Response(null, { status: 403 });
    if (path === "/api/stock") return response(stock());
    if (path === "/api/verify") return response({
      prescriptionCode, dispensable: true, blockers: [],
      prescription: { status: "ok", output: { valid: true, issuedAt: "2026-12-01", expiresAt: "2099-01-01",
        dispensed: false, items: [item] } },
      allergies: { status: "ok", output: { allergyState: "recorded", allergies: [
        { substance: "Penicillin", severity: "severe", reaction: "Khó thở" },
      ] } },
      allergyConflicts: [{ medicine: item.name, allergen: "Penicillin", severity: "severe" }],
    });
    dispense(path, JSON.parse(String(init.body)));
    return response({ prescriptionCode, outcome: "dispensed", pharmacist: "Dược sĩ",
      at: "2026-12-05T03:00:00Z", items: [{ ...item, quantity: 4, lot }], allergyOverride });
  });
  const view = show(<Verify />);
  fill("Mã người bệnh", patient);
  fill("Mã QR trên đơn", qr);
  fireEvent.click(button("Xác minh"));
  const confirm = await screen.findByRole("button", { name: "Xác nhận phát thuốc" });
  expect(confirm.parentElement).toBe(button("Từ chối phát").parentElement);
  fill("Số lượng Amoxicillin", "4");
  fill("Số lô Amoxicillin", lot);
  fill(/Lý do vẫn phát thuốc trùng dị ứng/, allergyOverride);
  fireEvent.click(confirm);
  const final = within(screen.getByRole("dialog")).getByRole("button", { name: "Phát thuốc" });
  expect(final.classList.contains("bg-danger")).toBe(true);
  fireEvent.click(final);
  fireEvent.click(await screen.findByRole("button", { name: "In phiếu" }));
  expect(dispense).toHaveBeenCalledWith("/api/dispense", { qr, patient, items: [{ name: item.name, quantity: 4, lot }], allergyOverride });
  expect(print).toHaveBeenCalledOnce();
  const receipt = view.container.querySelector(".print-sheet");
  expect(receipt?.textContent).toContain("Phiếu phát thuốc");
  expect(receipt?.textContent).toContain(lot);
  expect(receipt?.textContent).toContain(allergyOverride);
});

it("shows signed adjustments, confirms disposal before saving, and acknowledges the save", async () => {
  const lot = { ...item, lot: "LOT-A", expiresAt: "2099-01-01", received: 50, dispensed: 0,
    adjusted: 10, onHand: 40, status: "ok" };
  const adjust = vi.fn();
  vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
    if (path === "/api/stock") return response(stock([lot, { ...lot, lot: "LOT-B", adjusted: -5, onHand: 55 }]));
    if (path === "/api/settings") return response({ lowStock: 20, expiringDays: 60 });
    adjust(path, JSON.parse(String(init.body)));
    return response({});
  });
  show(<Stock />);
  const row = (await screen.findByText("LOT-A")).closest("tr")!;
  expect(within(row).getByText("−10")).toBeTruthy();
  expect(within(screen.getByText("LOT-B").closest("tr")!).getByText("+5")).toBeTruthy();
  fireEvent.click(within(row).getByRole("button", { name: "Xuất hủy" }));
  fill("Số lượng", "10");
  fill(/Lý do/, "Thuốc bị hỏng");
  fireEvent.click(button("Tiếp tục"));
  expect(screen.getByRole("dialog", { name: "Xác nhận xuất hủy" }).textContent).toContain("10 đơn vị Amoxicillin thuộc lô LOT-A");
  expect(adjust).not.toHaveBeenCalled();
  fireEvent.click(button("Quay lại"));
  expect(screen.getByDisplayValue("10")).toBeTruthy();
  fireEvent.click(button("Tiếp tục"));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Xuất hủy" }));
  expect(await screen.findByText("Đã xuất hủy thuốc từ lô LOT-A.")).toBeTruthy();
  expect(adjust).toHaveBeenCalledExactlyOnceWith("/api/stock/adjust", {
    kind: "dispose", name: item.name, lot: lot.lot, quantity: 10, reason: "Thuốc bị hỏng",
  });
});

it("rejects a past expiry before sending a receipt and acknowledges a valid receipt", async () => {
  const receive = vi.fn();
  vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
    if (path === "/api/settings") return response({ lowStock: 20, expiringDays: 60 });
    if (init.method === "GET") return response(stock());
    receive(path, JSON.parse(String(init.body)));
    return response({});
  });
  show(<Stock />);
  fireEvent.click(screen.getAllByRole("button", { name: "Nhập lô" })[0]);
  fill("Tên thuốc", item.name);
  fill("Hàm lượng", item.strength);
  fill("Số lô", "LOT-NEW");
  fill("Số lượng", "10");
  fill("Hạn dùng", "2000-01-01");
  fireEvent.click(button("Lưu lô"));
  expect(await screen.findByText("Hạn dùng đã qua. Chọn ngày khác.")).toBeTruthy();
  expect(receive).not.toHaveBeenCalled();
  fill("Hạn dùng", "2099-01-01");
  fireEvent.click(button("Lưu lô"));
  expect(await screen.findByText("Đã nhập lô LOT-NEW vào kho.")).toBeTruthy();
  expect(receive).toHaveBeenCalledOnce();
});
