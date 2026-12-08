"use client";

import { useState } from "react";
import { BarChart3, Printer, Check, Loader2, CheckCircle2 } from "lucide-react";
import { useTr } from "@/lib/i18n/useTr";
import { cacheBillFormat, getCachedBillFormat, type BillFormat } from "@/lib/printing/billFormat";
import { formatINR } from "@/lib/utils";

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

  // Layout uses inline styles so it looks the same on every build (no dependence on generated utility classes).
  const iconBox = (bg: string, fg: string): React.CSSProperties => ({ width: 56, height: 56, borderRadius: 16, background: bg, color: fg, display: "flex", alignItems: "center", justifyContent: "center", flex: "none" });
  const slot = (on: boolean): React.CSSProperties => ({
    position: "relative",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    textAlign: "center",
    borderRadius: 18,
    border: `2px solid ${on ? "var(--color-brand)" : "var(--color-border)"}`,
    background: on ? "color-mix(in srgb, var(--color-brand) 7%, white)" : "var(--color-paper)",
    padding: "22px 10px 12px",
  });
  const list: React.CSSProperties = { listStyle: "none", width: "100%", marginTop: 10, display: "flex", flexDirection: "column", gap: 5, textAlign: "left", fontSize: 12, fontWeight: 700, color: "var(--color-success)" };
  const li: React.CSSProperties = { display: "flex", gap: 5, alignItems: "flex-start", lineHeight: 1.3 };
  const tick = <Check style={{ width: 14, height: 14, flex: "none", marginTop: 1 }} aria-hidden />;
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/45 sm:items-center sm:p-4">
      <div className="toast-enter w-full rounded-t-3xl bg-surface p-4 shadow-lg sm:max-w-md sm:rounded-3xl" style={{ paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))" }}>
        <div style={{ display: "flex", justifyContent: "center" }}>
          <span style={{ width: 48, height: 48, borderRadius: 999, background: "var(--color-success-soft)", color: "var(--color-success)", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <CheckCircle2 style={{ width: 28, height: 28 }} aria-hidden />
          </span>
        </div>
        <p className="mt-2 text-center text-lg font-extrabold text-ink">{tr("Your first bill is saved!")}</p>
        <p className="mt-0.5 text-center text-sm text-muted">
          {token ? tr("Token {n}", { n: token }) + " · " : ""}
          {formatINR(total)}
        </p>
        <p className="mt-2 text-center text-sm font-semibold text-ink-soft">{tr("How do you want to use Billo? You can change this anytime in Settings.")}</p>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 18 }}>
          {/* Left: Save only */}
          <div style={slot(false)}>
            <span style={iconBox("var(--color-brand-soft)", "var(--color-brand)")}>
              <BarChart3 style={{ width: 28, height: 28 }} aria-hidden />
            </span>
            <p className="mt-2 text-base font-extrabold text-ink">{tr("Save only")}</p>
            <p className="mt-1 text-xs text-muted" style={{ lineHeight: 1.35, minHeight: "2.7em" }}>{tr("Track sales, cash & UPI. No printer needed.")}</p>
            <ul style={list}>
              <li style={li}>{tick}{tr("Daily sales report")}</li>
              <li style={li}>{tick}{tr("Share bill on WhatsApp")}</li>
            </ul>
            <div style={{ flex: 1 }} />
            <button
              type="button"
              disabled={!!busy}
              onClick={() => void choose("never", "save")}
              className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl text-sm font-extrabold disabled:opacity-60"
              style={{ minHeight: 44, border: "2px solid var(--color-brand)", color: "var(--color-brand)", background: "var(--color-surface)" }}
            >
              {busy === "save" && <Loader2 className="h-4 w-4 animate-spin" />}
              {tr("Save bill")}
            </button>
          </div>

          {/* Right: Connect printer */}
          <div style={slot(true)}>
            <span
              style={{ position: "absolute", top: -11, left: "50%", transform: "translateX(-50%)", whiteSpace: "nowrap", borderRadius: 999, background: "var(--color-accent)", color: "var(--color-brand-deep)", padding: "3px 9px", fontSize: 10, fontWeight: 800, letterSpacing: ".04em" }}
            >
              {tr("RECOMMENDED")}
            </span>
            <span style={iconBox("var(--color-brand)", "#fff")}>
              <Printer style={{ width: 28, height: 28 }} aria-hidden />
            </span>
            <p className="mt-2 text-base font-extrabold text-ink">{tr("Connect printer")}</p>
            <p className="mt-1 text-xs text-muted" style={{ lineHeight: 1.35, minHeight: "2.7em" }}>{tr("Print bills & tokens on a Bluetooth printer.")}</p>
            <ul style={list}>
              <li style={li}>{tick}{tr("58 mm / 80 mm printers")}</li>
              <li style={li}>{tick}{tr("Connect once, prints every time")}</li>
            </ul>
            <div style={{ flex: 1 }} />
            <button
              type="button"
              disabled={!!busy}
              onClick={() => void choose("always", "print")}
              className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl text-sm font-extrabold text-white disabled:opacity-60"
              style={{ minHeight: 44, background: "var(--color-brand)" }}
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