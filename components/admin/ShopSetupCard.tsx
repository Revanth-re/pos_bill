"use client";

import { useState } from "react";
import { ReceiptPreview, SAMPLE_RECEIPT } from "@/components/pos/ReceiptPreview";
import { TEMPLATES, type BillFormat } from "@/lib/printing/billFormat";
import type { ReceiptData } from "@/lib/printing/types";

const YES: Record<string, string> = {
  showAddress: "Address & phone", showGstin: "GSTIN", showCashier: "Cashier name", showCustomer: "Customer name", showOrderType: "Dine-in / Parcel",
  showItemRate: "Item rate", showTaxBreakup: "Tax breakup", showPayment: "Payment method", kitchenCopy: "Kitchen slip", showLogo: "Logo",
};

/** Admin support: the shop's printer, bill format, language — and their bill exactly as it prints. */
export function ShopSetupCard(props: {
  printerType: string | null;
  bluetoothName: string | null;
  format: BillFormat;
  appLanguage: string;
  billLanguageLabel: string;
  appLanguageLabel: string;
  kitchenEnabled: boolean;
  planName: string;
  lastReceipt: ReceiptData | null;
  installs: { platform: string; at: string }[];
  printIssues: { at: string; ok: boolean; ms: number; error: string | null; device: string | null; by: string; bytes?: number | null; fast?: boolean }[];
}) {
  const [useReal, setUseReal] = useState(Boolean(props.lastReceipt));
  const f = props.format;
  const tpl = TEMPLATES.find((t) => t.id === f.template)?.name ?? f.template;
  const on = Object.entries(YES).filter(([k]) => (f as unknown as Record<string, unknown>)[k] === true).map(([, v]) => v);
  const off = Object.entries(YES).filter(([k]) => (f as unknown as Record<string, unknown>)[k] !== true).map(([, v]) => v);
  const fmt = (iso: string) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
  const printerLabel =
    props.bluetoothName || props.printerType === "THERMAL_58MM" || props.printerType === "THERMAL_80MM"
      ? props.bluetoothName
        ? "Bluetooth thermal printer"
        : "Thermal (not paired)"
      : props.printerType === "A4"
        ? "A4 / normal printer"
        : "Browser print (no Bluetooth printer)";

  const row = (k: string, v: React.ReactNode) => (
    <div className="flex justify-between gap-3 border-b border-border py-2 text-sm last:border-0">
      <span className="text-muted">{k}</span>
      <span className="text-right font-semibold text-ink">{v}</span>
    </div>
  );

  return (
    <section className="card p-4">
      <h2 className="text-lg font-bold text-ink">Setup & support</h2>
      <p className="text-sm text-muted">What this shop has set up — use it to solve their issue on the phone.</p>
      <div className="mt-3 grid gap-5 lg:grid-cols-[1fr_auto]">
        <div className="space-y-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-muted">Printer</p>
            {row("Printer type", printerLabel)}
            {row("Printer model (Bluetooth name)", props.bluetoothName ?? "—")}
            {row("Paper", `${f.paper} mm${f.charsPerLine ? ` · ${f.charsPerLine} letters per line (custom)` : " · standard width"}`)}
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-muted">Bill format</p>
            {row("Template", tpl)}
            {row("Token size", f.tokenSize === "off" ? "No token" : f.tokenSize === "large" ? "Large" : "Normal")}
            {row("Bill language", props.billLanguageLabel)}
            {row("Shown on bill", on.join(", ") || "—")}
            {row("Hidden", off.join(", ") || "—")}
            {(f.headerNote || f.footerNote) && row("Notes", [f.headerNote, f.footerNote].filter(Boolean).join(" · "))}
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-muted">App</p>
            {row("App language", props.appLanguageLabel)}
            {row("Plan", props.planName)}
            {row("Kitchen screen", props.kitchenEnabled ? "On" : "Off")}
            {row("Installed app", props.installs.length ? props.installs.map((i) => `${i.platform || "device"} (${fmt(i.at)})`).join(", ") : "Not installed (uses browser)")}
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-muted">Printing problems (last 15)</p>
            {props.printIssues.length === 0 ? (
              <p className="py-2 text-sm text-success">No failed or slow prints reported.</p>
            ) : (
              <ul className="divide-y divide-border text-sm">
                {props.printIssues.map((p, i) => (
                  <li key={i} className="py-2">
                    <span className={`font-bold ${p.ok ? "text-amber-700" : "text-danger"}`}>{p.ok ? `Slow (${(p.ms / 1000).toFixed(1)}s)` : "Failed"}</span>
                    <span className="text-muted"> · {fmt(p.at)} · {p.by}{p.device ? ` · ${p.device}` : ""}</span>
                    {/* Bill size + speed mode: big sizes (Tamil/Telugu bills are pictures) explain slow prints. */}
                    {(p.bytes || p.fast) && (
                      <span className="text-muted">{p.bytes ? ` · ${(p.bytes / 1024).toFixed(0)} KB` : ""}{` · ${p.fast ? "Fast printing" : "Normal speed"}`}</span>
                    )}
                    {p.error && <span className="block text-xs text-ink-soft">{p.error}</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <div className="w-full lg:w-[320px]">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wide text-muted">Their bill</p>
            {props.lastReceipt && (
              <div className="flex rounded-lg border border-border text-xs font-bold">
                <button type="button" onClick={() => setUseReal(true)} className={`rounded-lg px-2 py-1 ${useReal ? "bg-brand text-white" : "text-ink-soft"}`}>Last real bill</button>
                <button type="button" onClick={() => setUseReal(false)} className={`rounded-lg px-2 py-1 ${!useReal ? "bg-brand text-white" : "text-ink-soft"}`}>Sample</button>
              </div>
            )}
          </div>
          <div className="rounded-xl bg-paper p-3">
            <ReceiptPreview data={useReal && props.lastReceipt ? props.lastReceipt : { ...SAMPLE_RECEIPT, businessName: props.lastReceipt?.businessName ?? SAMPLE_RECEIPT.businessName }} format={f} />
          </div>
          <p className="mt-1 text-xs text-muted">Exactly as it prints on {f.paper} mm paper with their settings.</p>
        </div>
      </div>
    </section>
  );
}
