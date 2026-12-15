"use client";

import { useEffect, useState } from "react";
import { Printer, X } from "lucide-react";
import { useTr } from "@/lib/i18n/useTr";
import { toast } from "@/stores/toastStore";
import { getCachedBillFormat, loadBillFormat } from "@/lib/printing/billFormat";
import { choosePrinter, getSavedPrinter, isBluetoothSupported } from "@/lib/printing/bluetoothPairing";

/**
 * For shops on "Save only" (no printer): reminders to connect one.
 * Once a printer connects, choosePrinter() switches the shop back to printing every bill
 * (resumePrintingAfterConnect) and fires "billo:printing-on", which hides these prompts.
 */

const SNOOZE_KEY = "billo-printer-card-snooze";
const SNOOZE_DAYS = 7;
const BILLING_NUDGE_MS = 2 * 60 * 1000; // icon next to Hold shows for 2 minutes each time Billing opens

function needsPrinter() {
  return getCachedBillFormat().printMode === "never" && !getSavedPrinter();
}

/** True while this shop is on "Save only" with no printer. Re-checks the shop's saved setting once. */
function useNeedsPrinter() {
  const [need, setNeed] = useState(false);
  useEffect(() => {
    let alive = true;
    const t = window.setTimeout(() => alive && setNeed(needsPrinter()), 0);
    void loadBillFormat().then(() => alive && setNeed(needsPrinter()));
    const off = () => setNeed(false);
    window.addEventListener("billo:printing-on", off);
    return () => {
      alive = false;
      window.clearTimeout(t);
      window.removeEventListener("billo:printing-on", off);
    };
  }, []);
  return need;
}

/** Opens the printer picker (must run from a tap). */
function useConnect() {
  const tr = useTr();
  const [busy, setBusy] = useState(false);
  async function connect() {
    if (!isBluetoothSupported()) {
      toast.error(tr("Open Billo in Google Chrome on Android to connect a Bluetooth printer."));
      return;
    }
    setBusy(true);
    try {
      await choosePrinter();
      // Success message comes from the "billo:printing-on" listener on the Billing page; show one here too.
      toast.success(tr("Printer connected. Bills will print automatically now."));
    } catch (e) {
      const err = e as { name?: string; message?: string };
      if (err.name !== "NotFoundError") {
        toast.error(
          err.name === "NetworkError"
            ? tr("Couldn't connect. Make sure the printer is on and not connected to another phone.")
            : tr(err.message || "Couldn't connect to the printer.")
        );
      }
    } finally {
      setBusy(false);
    }
  }
  return { connect, busy };
}

/** Dashboard card (below the quick insight lines). "Not now" hides it for 7 days. */
export function ConnectPrinterCard() {
  const tr = useTr();
  const need = useNeedsPrinter();
  const { connect, busy } = useConnect();
  const [snoozed, setSnoozed] = useState(true);
  useEffect(() => {
    const t = window.setTimeout(() => {
      try {
        setSnoozed(Number(localStorage.getItem(SNOOZE_KEY) || 0) > Date.now());
      } catch {
        setSnoozed(false);
      }
    }, 0);
    return () => window.clearTimeout(t);
  }, []);
  if (!need || snoozed) return null;

  function notNow() {
    try {
      localStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_DAYS * 86_400_000));
    } catch {
      /* ignore */
    }
    setSnoozed(true);
  }

  return (
    <div className="rounded-2xl border border-border bg-surface shadow-sm" style={{ display: "flex", alignItems: "center", gap: 14, padding: "14px 14px 14px 16px", position: "relative" }}>
      <div className="bg-brand-soft text-brand" style={{ width: 48, height: 48, borderRadius: 14, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
        <Printer style={{ width: 24, height: 24 }} />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p className="font-extrabold text-ink">{tr("Got a printer? Connect it")}</p>
        <p className="text-sm text-muted">{tr("Bills are being saved without printing. Connect a Bluetooth printer and every bill prints automatically.")}</p>
        <div style={{ display: "flex", gap: 10, marginTop: 10, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={connect}
            disabled={busy}
            className="bg-brand font-bold text-white disabled:opacity-60"
            style={{ display: "inline-flex", alignItems: "center", gap: 6, minHeight: 40, padding: "0 14px", borderRadius: 10 }}
          >
            <Printer style={{ width: 16, height: 16 }} /> {busy ? tr("Connecting…") : tr("Connect printer")}
          </button>
          <button type="button" onClick={notNow} className="text-sm font-semibold text-muted hover:text-ink" style={{ minHeight: 40, padding: "0 6px" }}>
            {tr("Not now")}
          </button>
        </div>
      </div>
      <button type="button" onClick={notNow} aria-label={tr("Close")} className="text-muted hover:text-ink" style={{ position: "absolute", top: 8, right: 8, padding: 6 }}>
        <X style={{ width: 16, height: 16 }} />
      </button>
    </div>
  );
}

/** Billing header: printer icon left of Hold, for 2 minutes each time Billing opens (only for "Save only" shops). */
export function PrinterNudgeButton() {
  const tr = useTr();
  const need = useNeedsPrinter();
  const { connect, busy } = useConnect();
  const [show, setShow] = useState(true);
  useEffect(() => {
    const t = window.setTimeout(() => setShow(false), BILLING_NUDGE_MS);
    return () => window.clearTimeout(t);
  }, []);
  if (!need || !show) return null;
  return (
    <button
      type="button"
      onClick={connect}
      disabled={busy}
      aria-label={tr("Connect printer")}
      title={tr("Connect printer")}
      className="no-select touch-target border border-brand bg-brand-soft text-brand active:scale-95"
      style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 44, flexShrink: 0, borderRadius: 12 }}
    >
      <Printer style={{ width: 20, height: 20 }} />
    </button>
  );
}

/** Shows its children only to shops that save bills without a printer (hidden once a printer is connected). */
export function OnlyWithoutPrinter({ children }: { children: React.ReactNode }) {
  const need = useNeedsPrinter();
  return need ? <>{children}</> : null;
}
