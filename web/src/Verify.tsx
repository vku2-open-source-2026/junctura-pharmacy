// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0
import {
  AlertBanner, AllergyStatus, Badge, Button, Card, ConfirmDialog, DataTable, Dialog, ErrorState, PageHeader,
  PermissionState, SelectField, SourceBadge, TextAreaField, TextField, formatDate, formatDateTime, type Column,
} from "@junctura/health-ui";
import { ScanLine } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError, dispense, getStock, refuse, verifyPrescription, type VerificationResult } from "./api";
import { freshAccessToken, type OidcSettings } from "./auth";
import { ShortCode } from "./code";
import { PrintReceiptButton, Receipt } from "./HistoryDetail";
import { QrScanner } from "./QrScanner";
import { useSession } from "./session";
import { hasMissingConsent, useConsentRecheck } from "./useConsentRecheck";
import type {
  AllergyConflict, Blocker, CapabilityStatus, DispenseItem, HistoryItem, PrescriptionItem, StockItem, VerifyInput,
} from "./types";

const BLOCKER_TEXT: Record<Blocker, string> = {
  "prescription-unavailable": "Không lấy được đơn thuốc từ bệnh viện",
  invalid: "Đơn thuốc không hợp lệ",
  expired: "Đơn đã hết hạn",
  "already-dispensed": "Đơn đã được phát",
  "allergies-unknown": "Chưa biết tình trạng dị ứng: hỏi người bệnh trước khi phát",
};

const SEVERITY_LABEL: Record<string, string> = { mild: "nhẹ", moderate: "trung bình", severe: "nặng" };
const MANUAL_LOT = "__manual__";
const RECONNECT_DELAYS_MS = [1_000, 2_000, 4_000, 8_000, 15_000];

/** Reads the LF-delimited frames emitted by the Pharmacy proxy. */
async function readConsentStream(body: ReadableStream<Uint8Array>, onRevoked: () => void, signal: AbortSignal) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const prefix = "event: consent.revoked\ndata: ";
  let buffer = "";
  try {
    while (!signal.aborted) {
      const { value, done } = await reader.read();
      if (done || signal.aborted) break;
      buffer += decoder.decode(value, { stream: true });
      for (let end = buffer.indexOf("\n\n"); end >= 0; end = buffer.indexOf("\n\n")) {
        const frame = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (!frame.startsWith(prefix)) continue;
        let consentId: unknown;
        try {
          consentId = JSON.parse(frame.slice(prefix.length))?.consentId;
        } catch {
          continue;
        }
        if (typeof consentId === "string" && consentId) onRevoked();
      }
    }
  } finally {
    reader.releaseLock();
  }
}

/**
 * Subscribes to `GET /api/events/consents` while the screen is open. The browser API
 * carries the bearer in a header, so this reads the stream with fetch instead of
 * EventSource; it reconnects with backoff and requests a consent check after a gap.
 */
function useConsentEvents(settings: OidcSettings, onRecheck: () => void, onExpired: () => void) {
  const handlers = useRef({ onRecheck, onExpired });
  handlers.current = { onRecheck, onExpired };

  useEffect(() => {
    const controller = new AbortController();
    let attempt = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const run = async () => {
      let openedAt: number | undefined;
      try {
        const token = await freshAccessToken(settings);
        if (controller.signal.aborted) return;
        if (!token) {
          handlers.current.onExpired();
          return;
        }
        const response = await fetch("/api/events/consents", {
          headers: { authorization: `Bearer ${token}`, accept: "text/event-stream" }, signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (!response.ok || !response.body
          || !/^text\/event-stream(?:;|$)/i.test(response.headers.get("content-type") ?? "")) {
          await response.body?.cancel();
          if (response.status === 401 && !controller.signal.aborted) {
            handlers.current.onExpired();
            return;
          }
          if (response.status === 403) return;
          throw new Error("Consent feed unavailable");
        }
        openedAt = Date.now();
        // DX-OS cannot replay events missed before this stream opened.
        if (attempt > 0) handlers.current.onRecheck();
        await readConsentStream(response.body, () => handlers.current.onRecheck(), controller.signal);
      } catch {
        if (controller.signal.aborted) return;
      }
      if (controller.signal.aborted) return;
      if (openedAt !== undefined && Date.now() - openedAt >= 15_000) attempt = 0;
      const delay = RECONNECT_DELAYS_MS[Math.min(attempt, RECONNECT_DELAYS_MS.length - 1)];
      attempt += 1;
      timer = setTimeout(() => void run(), delay);
    };

    void run();
    return () => {
      controller.abort();
      if (timer) clearTimeout(timer);
    };
  }, [settings]);
}

const normalizeStrength = (value?: string) => value?.trim().replace(/(\d)\s+(?=\p{L})/gu, "$1") ?? "";

function matchingLots(stock: StockItem[] | null, item: PrescriptionItem): StockItem[] {
  const strength = normalizeStrength(item.strength);
  return (stock ?? [])
    .filter(entry => entry.name === item.name && (!strength || normalizeStrength(entry.strength) === strength)
      && entry.status !== "expired" && entry.onHand > 0)
    .sort((left, right) => Date.parse(left.expiresAt) - Date.parse(right.expiresAt));
}

function fefoLot(stock: StockItem[] | null, item: PrescriptionItem): string {
  const lots = matchingLots(stock, item);
  return (lots.find(entry => entry.onHand >= (item.quantity ?? 1)) ?? lots[0])?.lot ?? "";
}

function lotOptionLabel(entry: StockItem, required: number): string {
  const label = `${entry.lot} · còn ${entry.onHand} · hạn ${formatDate(entry.expiresAt)}`;
  return entry.onHand < required ? `${label} (không đủ)` : label;
}

function blockerText(blocker: string): string {
  return BLOCKER_TEXT[blocker as Blocker] ?? "Không thể phát đơn này.";
}

function blockersText(blockers?: string[]): string {
  return (blockers ?? []).map(blockerText).join(" ");
}

function capabilityText(status: CapabilityStatus): string {
  switch (status) {
    case "not-authorized":
      return "Nhà thuốc chưa được phép xem đơn thuốc này. Liên hệ quản trị Junctura để được cấp quyền.";
    case "unavailable":
      return "Không lấy được đơn thuốc từ bệnh viện. Kiểm tra kết nối rồi thử lại.";
    case "failed":
    case "invalid-output":
      return "Không đọc được đơn thuốc từ bệnh viện. Thử xác minh lại hoặc liên hệ bệnh viện.";
    default:
      return "Không xem được đơn thuốc.";
  }
}

function dispenseError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === "dispense-notification-pending") return "Đã lưu phát thuốc. Bệnh viện chưa xác nhận. Chọn xác nhận lại với cùng thuốc, số lượng và lô để gửi lại.";
    if (error.code === "not-dispensable") return blockersText(error.blockers) || "Đơn không thể phát.";
    if (error.code === "allergy-conflict") return "Đơn có thuốc trùng với dị ứng đã ghi nhận. Ghi lý do vẫn phát trước khi xác nhận.";
    if (error.code === "already-dispensed") return "Đơn đã được phát. Không thể phát lại.";
    if (error.code === "items-mismatch") return "Số lượng hoặc số lô chưa khớp với đơn. Kiểm tra lại.";
    if (error.code === "lot-strength-mismatch") return "Hàm lượng của lô không khớp với đơn. Chọn lô khác.";
    if (error.code === "lot-expired") return "Lô này đã hết hạn. Không phát thuốc từ lô này; chọn lô khác.";
    if (error.code === "insufficient-stock") return "Lô này không đủ hàng trong kho. Kiểm tra lại số lô hoặc số lượng.";
    if (error.status === 400) return "Thông tin phát thuốc chưa hợp lệ. Kiểm tra lại.";
  }
  return requestError(error, "Không phát được thuốc");
}

function requestError(error: unknown, action: string): string {
  if (error instanceof ApiError) {
    if (error.code === "prescription-not-found") return "Không tìm thấy đơn thuốc tại bệnh viện.";
    if (error.status === 401) return "Phiên đăng nhập đã hết hạn. Đăng nhập lại để tiếp tục.";
    if (error.status === 403) return "Tài khoản này không phải dược sĩ nên không thực hiện được.";
    if (error.status === 503) return "Junctura hoặc kho chưa sẵn sàng. Thử lại sau.";
    if (error.status === 400) return "Thông tin gửi đi chưa hợp lệ. Kiểm tra lại rồi thử lại.";
  }
  return `${action}. Kiểm tra kết nối rồi thử lại.`;
}

const columnsFor = (conflicts: AllergyConflict[]): Column<PrescriptionItem>[] => [
  {
    key: "name",
    header: "Tên thuốc",
    render: item => {
      const allergens = conflicts.filter(conflict => conflict.medicine === item.name).map(conflict => conflict.allergen);
      return (
        <span className="flex flex-wrap items-center gap-2">
          {item.name}
          {allergens.length > 0 && <Badge className="whitespace-nowrap" tone="danger">Trùng dị ứng: {allergens.join(", ")}</Badge>}
        </span>
      );
    },
  },
  { key: "strength", header: "Hàm lượng", render: item => item.strength },
  { key: "quantity", header: "Số lượng", align: "right", render: item => item.quantity ?? "—" },
  { key: "instructions", header: "Cách dùng", render: item => item.instructions },
];

function sameVerifyInput(left: VerifyInput, right: VerifyInput) {
  return "qr" in left
    ? "qr" in right && left.qr === right.qr && left.patient === right.patient
    : "prescriptionCode" in right && left.prescriptionCode === right.prescriptionCode && left.hospitalId === right.hospitalId && left.patient === right.patient;
}

export function Verify() {
  const { settings, expire } = useSession();
  const [mode, setMode] = useState<"scan" | "manual">("scan");
  const [qr, setQr] = useState("");
  const [code, setCode] = useState("");
  const [hospitalId, setHospitalId] = useState("");
  const [patient, setPatient] = useState("");
  const [request, setRequest] = useState<VerifyInput | null>(null);
  const [result, setResult] = useState<VerificationResult | null>(null);
  const [receipt, setReceipt] = useState<Omit<HistoryItem, "id"> | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [lots, setLots] = useState<Record<string, string>>({});
  const [manualLots, setManualLots] = useState<Record<string, boolean>>({});
  const [stock, setStock] = useState<StockItem[] | null>(null);
  const [confirmation, setConfirmation] = useState<{ items: DispenseItem[]; overrideReason: string } | null>(null);
  const [refusing, setRefusing] = useState(false);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [override, setOverride] = useState("");
  const conflicts = result?.allergyConflicts ?? [];
  const consentBlocked = result !== null && hasMissingConsent(result);
  const canDispense = result?.dispensable && !consentBlocked;

  const recheck = useConsentRecheck(settings, request, next => {
    setResult(next);
    setConfirmation(null);
  }, expire);
  useConsentEvents(settings, recheck.schedule, expire);

  const fail = (error: unknown, action: string) => {
    if (error instanceof ApiError && error.status === 401) expire();
    return requestError(error, action);
  };

  const changeMode = () => {
    recheck.cancel();
    setMode(value => (value === "scan" ? "manual" : "scan"));
    setReceipt(null);
    setResult(null);
    setRequest(null);
    setMessage(null);
    setFormError(null);
  };

  const inputOf = (): VerifyInput => mode === "manual"
    ? { prescriptionCode: code.trim(), hospitalId: hospitalId.trim(), patient: patient.trim() }
    : { qr: qr.trim(), patient: patient.trim() };

  const runVerify = async (input: VerifyInput) => {
    const keepDraft = consentBlocked && request !== null && sameVerifyInput(input, request);
    recheck.cancel();
    setBusy(true);
    setReceipt(null);
    setMessage(null);
    setFormError(null);
    if (!keepDraft) setStock(null);
    setResult(null);
    setRequest(null);
    setConfirmation(null);
    try {
      const next = await verifyPrescription(settings, input);
      setResult(next);
      setRequest(input);
      const missingConsent = hasMissingConsent(next);
      if (missingConsent) {
        if ("qr" in input) {
          setQr(input.qr);
        } else {
          setCode(input.prescriptionCode);
          setHospitalId(input.hospitalId);
        }
        setPatient(input.patient);
      } else {
        setQr("");
        setCode("");
        setHospitalId("");
        setPatient("");
      }
      if (!keepDraft) {
        const items = next.prescription.status === "ok" ? next.prescription.output?.items ?? [] : [];
        setQuantities(Object.fromEntries(items.map(item => [item.name, String(item.quantity ?? "")])));
        setLots(Object.fromEntries(items.map(item => [item.name, ""])));
        setManualLots({});
        setOverride("");
      }
      if (next.dispensable && !missingConsent && (!keepDraft || stock === null)) {
        try {
          const inventory = await getStock(settings);
          setStock(inventory.items);
        } catch (stockError) {
          if (stockError instanceof ApiError && stockError.status === 401) expire();
          setStock(null);
        }
      }
    } catch (error) {
      setResult(keepDraft ? result : null);
      setRequest(keepDraft ? request : null);
      setMessage({ tone: "danger", text: fail(error, "Không xác minh được đơn") });
    } finally {
      setBusy(false);
    }
  };

  const submitVerify = async (event: FormEvent) => {
    event.preventDefault();
    const draft = inputOf();
    const blank = "qr" in draft ? !draft.qr : !draft.prescriptionCode && !draft.hospitalId && !draft.patient;
    const input = blank && consentBlocked && request ? request : draft;
    const empty = !input.patient || ("qr" in input ? !input.qr : !input.prescriptionCode || !input.hospitalId);
    if (empty) {
      setMessage({ tone: "danger", text: mode === "manual" ? "Nhập mã đơn, mã bệnh viện và mã người bệnh trước khi xác minh." : "Nhập mã người bệnh và quét hoặc nhập mã QR trước khi xác minh." });
      return;
    }

    await runVerify(input);
  };

  const scanned = (text: string) => {
    const value = text.trim();
    if (!value) return;
    setQr(value);
    if (patient.trim()) void runVerify({ qr: value, patient: patient.trim() });
  };

  const submitDispense = async (event: FormEvent) => {
    event.preventDefault();
    if (!result || !request || !canDispense) return;
    const items = result.prescription.output?.items ?? [];
    const payload: DispenseItem[] = [];

    for (const item of items) {
      const quantity = Number(quantities[item.name] ?? item.quantity);
      const stockLots = matchingLots(stock, item);
      const manual = stockLots.length === 0 || manualLots[item.name];
      const lot = manual ? (lots[item.name] ?? "").trim() : (lots[item.name] || fefoLot(stock, item)).trim();
      if (!Number.isSafeInteger(quantity) || quantity < 1 || (item.quantity !== null && quantity > item.quantity)) {
        setFormError(item.quantity === null ? `Nhập số lượng cấp cho ${item.name} theo đơn.` : `Số lượng của ${item.name} phải từ 1 đến ${item.quantity}.`);
        return;
      }
      if (!lot) {
        setFormError(`Nhập số lô cho ${item.name}.`);
        return;
      }
      payload.push({ name: item.name, quantity, lot });
    }
    const overrideReason = override.trim();
    if (conflicts.length > 0 && ([...overrideReason].length < 10 || [...overrideReason].length > 200)) {
      setFormError("Đơn có thuốc trùng với dị ứng đã ghi nhận. Ghi lý do vẫn phát (10–200 ký tự) sau khi đã hỏi lại người bệnh hoặc bác sĩ.");
      return;
    }

    setFormError(null);
    setConfirmation({ items: payload, overrideReason: conflicts.length > 0 ? overrideReason : "" });
  };

  const sendDispense = async () => {
    if (!result || !request || !confirmation || !canDispense) return;
    setBusy(true);
    try {
      const saved = await dispense(settings, {
        ...request,
        items: confirmation.items,
        ...(confirmation.overrideReason && { allergyOverride: confirmation.overrideReason }),
      });
      recheck.cancel();
      setReceipt(saved);
      setMessage({ tone: "ok", text: `Đã phát thuốc cho đơn ${result.prescriptionCode}.` });
      setConfirmation(null);
      setResult(null);
      setRequest(null);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) expire();
      setConfirmation(null);
      setFormError(dispenseError(error));
    } finally {
      setBusy(false);
    }
  };

  const submitRefuse = async () => {
    if (!result || !request) return;
    const trimmed = reason.trim();
    const length = [...trimmed].length;
    if (length < 3 || length > 200) {
      setReasonError("Lý do từ chối cần từ 3 đến 200 ký tự.");
      return;
    }

    setReasonError(null);
    setBusy(true);
    try {
      await refuse(settings, { ...request, reason: trimmed });
      recheck.cancel();
      setMessage({ tone: "ok", text: `Đã ghi nhận từ chối phát đơn ${result.prescriptionCode}.` });
      setRefusing(false);
      setReason("");
      setResult(null);
      setRequest(null);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) expire();
      setReasonError(requestError(error, "Không gửi được lý do từ chối"));
    } finally {
      setBusy(false);
    }
  };

  const prescription = result?.prescription;
  const output = prescription?.status === "ok" ? prescription.output : undefined;
  const dispenseItems = output?.items ?? [];
  const openRefusal = () => { setReason(""); setReasonError(null); setRefusing(true); };

  return (
    <div className={receipt ? "mx-auto max-w-4xl space-y-5 print:[&>:not(.print-sheet)]:hidden" : "mx-auto max-w-4xl space-y-5"}>
      <PageHeader title="Xác minh đơn" description="Quét hoặc nhập mã đơn để xem đơn thuốc và cảnh báo dị ứng trước khi phát." />

      <Card title="Nhập mã đơn">
        <form className="space-y-4" onSubmit={submitVerify}>
          {mode === "scan" ? (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
              <div className="flex-1">
                <TextField
                  label="Mã QR trên đơn"
                  hint="Quét mã QR trên đơn bằng camera hoặc máy quét, hoặc chuyển sang nhập tay."
                  value={qr}
                  autoFocus
                  autoComplete="off"
                  onChange={event => setQr(event.target.value)}
                />
              </div>
              <QrScanner onResult={scanned} />
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField label="Mã đơn" value={code} autoComplete="off" onChange={event => setCode(event.target.value)} />
              <TextField label="Mã bệnh viện kê" value={hospitalId} autoComplete="off" onChange={event => setHospitalId(event.target.value)} />
            </div>
          )}
          <TextField label="Mã người bệnh" hint="Mã dùng để kiểm tra đồng thuận." value={patient} autoComplete="off" onChange={event => setPatient(event.target.value)} />
          <div className="flex flex-wrap gap-3">
            <Button type="submit" loading={busy} icon={<ScanLine aria-hidden className="size-4" />}>
              {consentBlocked ? "Xác minh lại" : "Xác minh"}
            </Button>
            <Button type="button" variant="secondary" onClick={changeMode}>
              {mode === "scan" ? "Nhập tay" : "Quét mã"}
            </Button>
          </div>
        </form>
      </Card>

      {message && (
        <AlertBanner level={message.tone === "ok" ? "info" : "warning"} title={message.tone === "ok" ? "Thành công" : "Chưa thực hiện được"}>
          <div className="space-y-2">
            <p>{message.text}</p>
            {receipt && <PrintReceiptButton />}
          </div>
        </AlertBanner>
      )}

      {receipt && <div className="print-sheet hidden print:block"><Receipt record={receipt} /></div>}

      {result && (
        <div className="space-y-5">
          {consentBlocked && (
            <PermissionState>
              <span className="block">Người bệnh chưa đồng ý cho nhà thuốc xem thông tin này.</span>
              <span className="block">Chưa thể phát thuốc. Khi người bệnh đã đồng ý, chọn Xác minh lại để tiếp tục.</span>
            </PermissionState>
          )}

          <Card title="Đơn thuốc">
            {output ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <ShortCode value={result.prescriptionCode} full />
                  <Badge className="whitespace-nowrap" tone={output.valid && !result.blockers.some(blocker => blocker === "invalid" || blocker === "expired") ? "ok" : "danger"}>
                    {output.valid && !result.blockers.some(blocker => blocker === "invalid" || blocker === "expired") ? "Đơn hợp lệ" : "Đơn không hợp lệ"}
                  </Badge>
                  <Badge className="whitespace-nowrap" tone={output.dispensed ? "warn" : "neutral"}>{output.dispensed ? "Đã phát" : "Chưa phát"}</Badge>
                </div>
                {output.patientName && (
                  <p className="text-sm">Người bệnh <strong>{output.patientName}</strong> · Năm sinh {output.birthYear}</p>
                )}
                <dl className="grid gap-3 text-sm sm:grid-cols-3">
                  <div>
                    <dt className="text-muted">Ngày kê</dt>
                    <dd className="font-medium text-ink">{formatDate(output.issuedAt)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Hạn dùng</dt>
                    <dd className="font-medium text-ink">{formatDate(output.expiresAt)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Tình trạng phát</dt>
                    <dd className="font-medium text-ink">{output.dispensed ? "Đã phát thuốc" : "Chưa phát thuốc"}</dd>
                  </div>
                </dl>
                <DataTable caption="Thuốc trong đơn" columns={columnsFor(conflicts)} rows={output.items} rowKey={item => item.name} />
                <div className="flex flex-wrap items-center gap-3">
                  <SourceBadge source="Bệnh viện" />
                  {prescription?.receivedAt && <span className="text-sm text-muted">Nhận lúc {formatDateTime(prescription.receivedAt)}</span>}
                </div>
              </div>
            ) : prescription?.status === "no-consent" ? (
              <p className="text-sm text-ink-2">Không xem được đơn thuốc vì người bệnh chưa đồng ý.</p>
            ) : (
              <ErrorState title="Không xem được đơn thuốc">{capabilityText(prescription?.status ?? "unavailable")}</ErrorState>
            )}
          </Card>

          <Card title="Dị ứng">
            {result.allergies.status === "ok" && result.allergies.output ? (
              <div className="space-y-3">
                <AllergyStatus
                  state={result.allergies.output.allergyState}
                  items={result.allergies.output.allergies.map(allergy => `${allergy.substance} (${SEVERITY_LABEL[allergy.severity] ?? "chưa rõ mức độ"}) – ${allergy.reaction}`)}
                />
                <div className="flex flex-wrap items-center gap-3">
                  <SourceBadge source="Trạm y tế" />
                  {result.allergies.receivedAt && <span className="text-sm text-muted">Nhận lúc {formatDateTime(result.allergies.receivedAt)}</span>}
                </div>
              </div>
            ) : result.allergies.status === "no-consent" ? (
              <p className="text-sm text-ink-2">Không xem được thông tin dị ứng vì người bệnh chưa đồng ý.</p>
            ) : (
              <AllergyStatus state="unavailable" reason="Không xem được thông tin dị ứng từ Trạm y tế." />
            )}
          </Card>

          {conflicts.length > 0 && (
            <AlertBanner level="critical" title="Thuốc trong đơn trùng với dị ứng đã ghi nhận">
              <ul className="list-disc space-y-1 pl-5">
                {conflicts.map(conflict => (
                  <li key={`${conflict.medicine}-${conflict.allergen}`}>
                    {conflict.medicine}: người bệnh dị ứng {conflict.allergen} ({SEVERITY_LABEL[conflict.severity] ?? "chưa rõ mức độ"})
                  </li>
                ))}
              </ul>
              <p className="mt-2">Hỏi lại người bệnh hoặc liên hệ bác sĩ kê đơn trước khi phát. Cảnh báo dựa trên tên và nhóm thuốc phổ biến, không thay cho đánh giá chuyên môn.</p>
            </AlertBanner>
          )}

          {result.blockers.length > 0 && (
            <div className="space-y-3">
              {result.blockers.map(blocker => (
                <AlertBanner key={blocker} level="warning" title={blockerText(blocker)} />
              ))}
            </div>
          )}

          {canDispense ? (
            <Card title="Phát thuốc">
              <form className="space-y-4" onSubmit={submitDispense}>
                <ul className="space-y-4">
                  {dispenseItems.map(item => {
                    const stockLots = matchingLots(stock, item);
                    const manual = stockLots.length === 0 || manualLots[item.name];
                    return (
                      <li key={item.name} className="rounded-lg border border-line px-4 py-3">
                        <p className="font-medium text-ink">{item.name} <span className="font-normal text-ink-2">{item.strength}</span></p>
                        <p className="text-sm text-muted">{item.quantity === null ? "Đối chiếu số lượng và hàm lượng trên đơn" : `Kê ${item.quantity}`} · {item.instructions}</p>
                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                          <TextField
                            label={`Số lượng ${item.name}`}
                            type="number"
                            min={1}
                            max={item.quantity ?? undefined}
                            value={quantities[item.name] ?? String(item.quantity ?? "")}
                            onChange={event => setQuantities(current => ({ ...current, [item.name]: event.target.value }))}
                          />
                          <div>
                            {stockLots.length > 0 && (
                              <SelectField
                                label={`Lô ${item.name}`}
                                aria-required
                                value={manual ? MANUAL_LOT : (lots[item.name] || fefoLot(stock, item))}
                                options={[
                                  ...stockLots.map(entry => ({ value: entry.lot, label: lotOptionLabel(entry, Number(quantities[item.name] ?? item.quantity)) })),
                                  { value: MANUAL_LOT, label: "Lô khác (nhập tay)" },
                                ]}
                                onChange={event => {
                                  const value = event.target.value;
                                  setLots(current => ({ ...current, [item.name]: value === MANUAL_LOT ? "" : value }));
                                  setManualLots(current => ({ ...current, [item.name]: value === MANUAL_LOT }));
                                  setFormError(null);
                                }}
                              />
                            )}
                            {manual && (
                              <div className={stockLots.length > 0 ? "mt-3" : undefined}>
                                <TextField
                                  label={`Số lô ${item.name}`}
                                  aria-required
                                  maxLength={40}
                                  value={lots[item.name] ?? ""}
                                  onChange={event => {
                                    setLots(current => ({ ...current, [item.name]: event.target.value }));
                                    setManualLots(current => ({ ...current, [item.name]: true }));
                                    setFormError(null);
                                  }}
                                />
                                {stock !== null && stockLots.length === 0 && (
                                  <p className="mt-1 text-sm text-muted">Kho chưa có lô phù hợp</p>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                {conflicts.length > 0 && (
                  <TextAreaField
                    label="Lý do vẫn phát thuốc trùng dị ứng"
                    hint="10–200 ký tự. Lý do được gửi cùng giao dịch phát thuốc về bệnh viện kê."
                    required
                    maxLength={200}
                    value={override}
                    onChange={event => setOverride(event.target.value)}
                  />
                )}
                {formError && <p role="alert" className="text-sm text-danger">{formError}</p>}
                <div className="flex flex-wrap gap-3">
                  <Button type="submit" loading={busy}>Xác nhận phát thuốc</Button>
                  <Button type="button" variant="danger" disabled={busy} onClick={openRefusal}>Từ chối phát</Button>
                </div>
              </form>
            </Card>
          ) : (
            <Button type="button" variant="danger" disabled={busy} onClick={openRefusal}>Từ chối phát</Button>
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirmation !== null}
        title={result ? `Phát thuốc cho đơn ${result.prescriptionCode}?` : "Phát thuốc?"}
        cancelLabel="Quay lại"
        confirmLabel="Phát thuốc"
        danger={conflicts.some(conflict => conflict.severity === "severe")}
        loading={busy}
        onCancel={() => { if (!busy) setConfirmation(null); }}
        onConfirm={sendDispense}
        description={confirmation && (
          <div className="space-y-3">
            <ul className="list-disc space-y-1 pl-5">
              {confirmation.items.map(item => (
                <li key={item.name}>{item.name}: số lượng {item.quantity}, lô {item.lot}</li>
              ))}
            </ul>
            {confirmation.overrideReason && (
              <p>Lý do vẫn phát thuốc trùng dị ứng: {confirmation.overrideReason}</p>
            )}
            <p>Sau khi phát, đơn được ghi là đã phát tại nhà thuốc và không phát lại được.</p>
          </div>
        )}
      />

      <Dialog
        open={refusing}
        title="Từ chối phát thuốc"
        onClose={() => { if (!busy) setRefusing(false); }}
        footer={(
          <>
            <Button type="button" variant="secondary" disabled={busy} onClick={() => setRefusing(false)}>Huỷ</Button>
            <Button type="button" variant="danger" loading={busy} onClick={submitRefuse}>Từ chối phát</Button>
          </>
        )}
      >
        <div className="space-y-3">
          <p>Lý do được lưu vào lịch sử để người bệnh và nhà thuốc xem lại.</p>
          <TextAreaField
            label="Lý do từ chối"
            hint="Từ 3 đến 200 ký tự."
            aria-required
            maxLength={200}
            rows={3}
            value={reason}
            error={reasonError ?? undefined}
            onChange={event => { setReason(event.target.value); setReasonError(null); }}
          />
        </div>
      </Dialog>
    </div>
  );
}
