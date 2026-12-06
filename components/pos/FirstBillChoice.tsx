"use client";

import { useState } from "react";
import { BarChart3, Printer, Check, Loader2, CheckCircle2 } from "lucide-react";
import { useTr } from "@/lib/i18n/useTr";
import { cacheBillFormat, getCachedBillFormat, type BillFormat } from "@/lib/printing/billFormat";
import { formatINR, cn } from "@/lib/utils";

const DONE_KEY = "billo-first-bill-choice";

/** True once this phone has answered "Save only / Connect printer". */
export function firstChoiceDone(): boolean {
  try {
    return localStorage.getItem(DONE_KEY) === "1";
  } catch {
    return true; // storage blocked → never nag
  }
}

/**
 * The shop's very first bill (already saved): ask once how they want to use Billo.
 * Left = Save only (After payment → Don't print). Right = Connect printer (After payment → Print bill).
 * Either can be changed later in Settings → Bill format → After payment.
 */
export function FirstBillChoice({
  total,
  token,
  onSaveOnly,
  onConnect,
}: {
  total: number;
  token?: number | null;
  onSaveOnly: () => void;
  onConnect: () => void;
}) {
  const tr = useTr();
  const [busy, setBusy] = useState<"save" | "print" | null>(null);

  async function choose(mode: BillFormat["printMode"], which: "save" | "print") {
    setBusy(which);
    const next = { ...getCachedBillFormat(), printMode: mode };
    cacheBillFormat(next); // this phone follows the choice right away
    try {
      localStorage.setItem(DONE_KEY, "1");
    } catch {
      /* ignore */
    }
    // Save for the whole shop (owners/managers); staff phones just keep their own choice.
    await fetch("/api/printers/format", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ format: next }) }).catch(() => null);
    setBusy(null);
    if (which === "save") onSaveOnly();
    else onConnect();
  }

  const slot = "relative flex flex-col items-center rounded-2xl border-2 px-2.5 pb-3 pt-4 text-center";
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/45 sm:items-center sm:p-4">
      <div className="toast-enter w-full rounded-t-3xl bg-surface p-4 shadow-lg sm:max-w-md sm:rounded-3xl pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-border sm:hidden" />
        <span className="mx-auto mb-2 grid h-12 w-12 place-items-center rounded-full bg-success-soft text-success"><CheckCircle2 className="h-7 w-7" aria-hidden /></span>
        <p className="text-center text-lg font-extrabold text-ink">{tr("Your first bill is saved!")}</p>
        <p className="mt-1 text-center text-sm text-muted">
          {token ? tr("Token {n}", { n: token }) + " · " : ""}
          {formatINR(total)}
        </p>
        <p className="mt-2 text-center text-sm font-semibold text-ink-soft">{tr("How do you want to use Billo? You can change this anytime in Settings.")}</p>

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          {/* Left: Save only */}
          <div className={cn(slot, "border-border bg-paper")}>
            <span className="grid h-14 w-14 place-items-center rounded-2xl bg-brand-soft text-brand">
              <BarChart3 className="h-7 w-7" />
            </span>
            <p className="mt-2 text-base font-extrabold text-ink">{tr("Save only")}</p>
            <p className="mt-1 min-h-[2.6em] text-xs leading-snug text-muted">{tr("Track sales, cash & UPI. No printer needed.")}</p>
            <ul className="mt-2 w-full space-y-1 text-left text-[11.5px] font-bold text-success">
              <li className="flex gap-1"><Check className="h-3.5 w-3.5 shrink-0" />{tr("Daily sales report")}</li>
              <li className="flex gap-1"><Check className="h-3.5 w-3.5 shrink-0" />{tr("Share bill on WhatsApp")}</li>
            </ul>
            <button
              type="button"
              disabled={!!busy}
              onClick={() => void choose("never", "save")}
              className="mt-3 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border-2 border-brand bg-surface text-sm font-extrabold text-brand disabled:opacity-60"
            >
              {busy === "save" && <Loader2 className="h-4 w-4 animate-spin" />}
              {tr("Save bill")}
            </button>
          </div>

          {/* Right: Connect printer */}
          <div className={cn(slot, "border-brand bg-brand-soft/50")}>
            <span className="absolute -top-2.5 rounded-full bg-accent px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-brand-deep">{tr("RECOMMENDED")}</span>
            <span className="grid h-14 w-14 place-items-center rounded-2xl bg-brand text-white">
              <Printer className="h-7 w-7" />
            </span>
            <p className="mt-2 text-base font-extrabold text-ink">{tr("Connect printer")}</p>
            <p className="mt-1 min-h-[2.6em] text-xs leading-snug text-muted">{tr("Print bills & tokens on a Bluetooth printer.")}</p>
            <ul className="mt-2 w-full space-y-1 text-left text-[11.5px] font-bold text-success">
              <li className="flex gap-1"><Check className="h-3.5 w-3.5 shrink-0" />{tr("58 mm / 80 mm printers")}</li>
              <li className="flex gap-1"><Check className="h-3.5 w-3.5 shrink-0" />{tr("Connect once, prints every time")}</li>
            </ul>
            <button
              type="button"
              disabled={!!busy}
              onClick={() => void choose("always", "print")}
              className="mt-3 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-brand text-sm font-extrabold text-white disabled:opacity-60"
            >
              {busy === "print" && <Loader2 className="h-4 w-4 animate-spin" />}
              {tr("Connect")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
