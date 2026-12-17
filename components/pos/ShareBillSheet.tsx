"use client";

import { useEffect, useState } from "react";
import { X, MessageCircle, FileText, Loader2, Phone } from "lucide-react";
import { useTr } from "@/lib/i18n/useTr";
import { toast } from "@/stores/toastStore";
import { formatINR } from "@/lib/utils";
import type { ReceiptData } from "@/lib/printing/types";
import { billMessage, waNumber, openWhatsApp, canPickWaApp, getWaApp, setWaApp, type WaApp } from "@/lib/printing/billMessage";

const WA_GREEN = "#1DA851";

/** Fetches the public bill link code once per bill (cached for this page). */
const codeCache = new Map<string, string>();
async function getShareCode(invoiceId: string): Promise<string | null> {
  if (codeCache.has(invoiceId)) return codeCache.get(invoiceId)!;
  try {
    const r = await fetch(`/api/bills/${invoiceId}/share`, { cache: "no-store" });
    if (!r.ok) return null;
    const { code } = (await r.json()) as { code: string };
    codeCache.set(invoiceId, code);
    return code;
  } catch {
    return null;
  }
}

/**
 * "Send bill on WhatsApp" — for shops without a printer.
 * Text bill + a link to the bill page (with Download PDF), or the PDF file itself.
 */
export function ShareBillSheet({ receipt, onClose }: { receipt: ReceiptData; onClose: () => void }) {
  const tr = useTr();
  const [phone, setPhone] = useState(receipt.customerPhone ?? "");
  const [code, setCode] = useState<string | null>(null);
  const [loadingLink, setLoadingLink] = useState(!!receipt.invoiceId);
  const [pdfBusy, setPdfBusy] = useState(false);
  // Android: send with normal WhatsApp or WhatsApp Business (remembered on this phone).
  const [waApp, setWaAppState] = useState<WaApp | null>(null);
  useEffect(() => {
    const t = window.setTimeout(() => setWaAppState(canPickWaApp() ? getWaApp() : null), 0);
    return () => window.clearTimeout(t);
  }, []);
  const pickApp = (a: WaApp) => {
    setWaApp(a);
    setWaAppState(a);
  };

  useEffect(() => {
    let alive = true;
    if (!receipt.invoiceId) return;
    void getShareCode(receipt.invoiceId).then((c) => {
      if (!alive) return;
      setCode(c);
      setLoadingLink(false);
    });
    return () => {
      alive = false;
    };
  }, [receipt.invoiceId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const link = code ? `${window.location.origin}/b/${code}` : undefined;
  const phoneBad = phone.trim() !== "" && !waNumber(phone);

  function sendText() {
    if (phoneBad) return;
    openWhatsApp(billMessage(receipt, link), phone);
    onClose();
  }

  async function sharePdf() {
    if (!code) return;
    setPdfBusy(true);
    try {
      const res = await fetch(`/b/${code}/pdf`, { cache: "no-store" });
      if (!res.ok) throw new Error("pdf");
      const blob = await res.blob();
      const name = `${receipt.businessName.replace(/[^A-Za-z0-9]+/g, "-")}-${receipt.invoiceNumber}.pdf`;
      const file = new File([blob], name, { type: "application/pdf" });
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (nav.canShare?.({ files: [file] })) {
        try {
          await nav.share({ files: [file], title: `${receipt.businessName} – ${receipt.invoiceNumber}` });
          onClose();
        } catch (e) {
          if ((e as Error).name !== "AbortError") throw e;
        }
        return;
      }
      // This phone/browser can't share files — download it instead.
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      toast.info(tr("PDF downloaded. Attach it in WhatsApp, or send the bill link instead."));
    } catch {
      toast.error(navigator.onLine ? tr("Couldn't make the PDF. Please try again.") : tr("You're offline — PDF needs internet."));
    } finally {
      setPdfBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="toast-enter w-full rounded-t-3xl bg-surface shadow-lg sm:max-w-[420px] sm:rounded-2xl"
        style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
      >
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, padding: "16px 16px 8px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{ width: 44, height: 44, borderRadius: 12, background: "#E7F8EE", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <MessageCircle style={{ width: 24, height: 24, color: WA_GREEN }} />
            </div>
            <div>
              <p className="font-bold text-ink">{tr("Send bill on WhatsApp")}</p>
              <p className="text-sm text-muted tabular">
                {receipt.invoiceNumber} · {formatINR(receipt.grandTotal)}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="touch-target -mr-2 rounded-full p-2 hover:bg-paper" aria-label={tr("Close")}>
            <X className="h-5 w-5" />
          </button>
        </div>

        <div style={{ padding: "8px 16px 0" }}>
          <label className="text-sm font-semibold text-ink" htmlFor="wa-phone">
            {tr("Customer mobile number")} <span className="font-normal text-muted">({tr("optional")})</span>
          </label>
          <div
            className="mt-1.5 rounded-xl border border-border bg-surface focus-within:border-brand"
            style={{ display: "flex", alignItems: "center", gap: 8, padding: "0 12px", minHeight: 48 }}
          >
            <Phone className="h-4 w-4 text-muted" style={{ flexShrink: 0 }} />
            <span className="text-ink-soft font-semibold">+91</span>
            <input
              id="wa-phone"
              inputMode="numeric"
              autoComplete="tel"
              maxLength={14}
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/[^\d ]/g, ""))}
              onKeyDown={(e) => e.key === "Enter" && sendText()}
              placeholder="98765 43210"
              className="text-base text-ink"
              style={{ flex: 1, minWidth: 0, background: "transparent", outline: "none", border: 0, height: 46 }}
            />
          </div>
          <p className="mt-1.5 text-xs" style={{ color: phoneBad ? "#B91C1C" : undefined }}>
            <span className={phoneBad ? "" : "text-muted"}>
              {phoneBad ? tr("Enter a 10-digit mobile number") : tr("Leave empty to pick the contact in WhatsApp.")}
            </span>
          </p>
        </div>

        {waApp && (
          <div style={{ padding: "12px 16px 0" }}>
            <p className="text-sm font-semibold text-ink">{tr("Send with")}</p>
            <div className="mt-1.5" style={{ display: "flex", gap: 8 }}>
              {(["wa", "business"] as const).map((a) => {
                const on = waApp === a;
                return (
                  <button
                    key={a}
                    type="button"
                    onClick={() => pickApp(a)}
                    aria-pressed={on}
                    className="font-bold"
                    style={{ flex: 1, minHeight: 44, borderRadius: 12, fontSize: 14, border: on ? "2px solid var(--brand)" : "1.5px solid var(--border)", background: on ? "var(--brand-soft)" : "var(--surface)", color: on ? "var(--brand)" : "var(--ink)" }}
                  >
                    {a === "wa" ? "WhatsApp" : "WhatsApp Business"}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: 16 }}>
          <button
            onClick={sendText}
            disabled={phoneBad || loadingLink}
            className="font-bold text-white active:scale-[0.98] disabled:opacity-50"
            style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 52, borderRadius: 14, background: WA_GREEN, fontSize: 16 }}
          >
            {loadingLink ? <Loader2 className="h-5 w-5 animate-spin" /> : <MessageCircle className="h-5 w-5" />}
            {waApp === "business" ? tr("Send on WhatsApp Business") : tr("Send on WhatsApp")}
          </button>
          {receipt.invoiceId ? (
            <button
              onClick={sharePdf}
              disabled={!code || pdfBusy}
              className="rounded-xl border border-border bg-surface font-semibold text-ink hover:border-brand disabled:opacity-50"
              style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 48 }}
            >
              {pdfBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
              {tr("Share PDF file")}
            </button>
          ) : (
            <p className="text-xs text-muted" style={{ textAlign: "center" }}>
              {tr("Saved offline: the bill is sent as text. Link and PDF work once it syncs (send again from Bills).")}
            </p>
          )}
          <p className="text-xs text-muted" style={{ textAlign: "center" }}>
            {tr("The customer gets the bill with a link to view and download the PDF.")}
          </p>
        </div>
      </div>
    </div>
  );
}
