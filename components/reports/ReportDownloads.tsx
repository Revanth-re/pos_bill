"use client";

import { useState } from "react";
import Link from "next/link";
import { Download, FileSpreadsheet, FileText, Lock, DatabaseBackup, Loader2 } from "lucide-react";
import { downloadFile } from "./download";
import { useStalls } from "@/lib/stalls/client";

const istToday = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

/** Excel downloads (Pro+) and full data backup (Starter+). */
export function ReportDownloads({ canExport, canBackup, canPdf, isOwner }: { canExport: boolean; canBackup: boolean; canPdf: boolean; isOwner: boolean }) {
  const today = istToday();
  const [from, setFrom] = useState(today.slice(0, 8) + "01");
  const [to, setTo] = useState(today);
  const [busy, setBusy] = useState<string | null>(null);
  // Stalls: one stall's report, or all stalls together (with a section per stall)
  const stallsCfg = useStalls();
  const stallsOn = stallsCfg.enabled && stallsCfg.stalls.length > 0;
  const [stall, setStall] = useState("");
  const sp = stallsOn && stall ? `&stall=${encodeURIComponent(stall)}` : "";

  async function get(type: string) {
    setBusy(type);
    await downloadFile(`/api/export?type=${type}&from=${from}&to=${to}${sp}`, `billo-${type}.csv`);
    setBusy(null);
  }
  async function pdf() {
    setBusy("pdf");
    await downloadFile(`/api/export/report-pdf?from=${from}&to=${to}${sp}`, "billo-sales-report.pdf");
    setBusy(null);
  }
  async function backup() {
    setBusy("backup");
    await downloadFile("/api/export/backup", "billo-backup.json");
    setBusy(null);
  }

  const reports = [
    { type: "bills", label: "All bills", hint: "Every bill with GST, payment and cashier" },
    { type: "items", label: "Item-wise sales", hint: "Quantity and sales of each item" },
    { type: "daily", label: "Day-wise summary", hint: "Sales, cash/UPI and expenses per day" },
    { type: "expenses", label: "Expenses", hint: "Every expense with category" },
    ...(stallsOn && !stall ? [{ type: "stalls", label: "Stall-wise summary", hint: "Sales, cash/UPI and expenses of each stall" }] : []),
  ];

  return (
    <section className="card space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-ink"><FileSpreadsheet className="h-5 w-5 text-brand" /> Download reports</h2>
          <p className="text-sm text-muted">Pick the dates (e.g. the whole month) — for yourself, your accountant or GST filing.</p>
        </div>
        {!canExport && <Link href="/subscription?plan=pro" className="flex items-center gap-1 rounded-full bg-accent px-3 py-1 text-xs font-extrabold text-brand-deep"><Lock className="h-3.5 w-3.5" /> Excel: Pro plan</Link>}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:max-w-sm">
        <label className="text-xs font-semibold text-muted">From<input type="date" className="field mt-1" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="text-xs font-semibold text-muted">To<input type="date" className="field mt-1" value={to} min={from} max={today} onChange={(e) => setTo(e.target.value)} /></label>
      </div>
      {stallsOn && (
        <div>
          <p className="mb-1.5 text-xs font-semibold text-muted">Stall</p>
          <div className="flex flex-wrap gap-2">
            {[{ id: "", name: "All stalls together", color: "" }, ...stallsCfg.stalls].map((st) => (
              <button
                key={st.id || "all"}
                type="button"
                onClick={() => setStall(st.id)}
                className={`flex min-h-10 items-center gap-1.5 rounded-xl border-2 px-3 text-sm font-bold ${stall === st.id ? "border-brand bg-brand-soft text-brand-dark" : "border-border text-ink-soft"}`}
              >
                {st.color && <span className="h-2.5 w-2.5 rounded-full" style={{ background: st.color }} />}
                {st.name}
              </button>
            ))}
          </div>
          <p className="mt-1 text-xs text-muted">{stall ? "Only this stall’s items, its share of each bill, and its expenses." : "The PDF has a “Sales by stall” table; Excel files get a Stall column."}</p>
        </div>
      )}
      {/* The one most owners want: a full sales report for the month as a PDF. */}
      <button type="button" disabled={busy !== null} onClick={pdf}
        className="flex w-full items-center gap-3 rounded-2xl bg-brand p-4 text-left text-white disabled:opacity-60">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15">
          {busy === "pdf" ? <Loader2 className="h-5 w-5 animate-spin" /> : canPdf ? <FileText className="h-6 w-6" /> : <Lock className="h-5 w-5" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-base font-extrabold">Sales report (PDF)</span>
          <span className="block text-xs text-white/80">Totals, GST, cash/UPI, day-wise sales, items, expenses and cashiers — ready to print or share</span>
        </span>
        {!canPdf && <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-extrabold text-brand-deep">Starter</span>}
      </button>
      <p className="text-xs font-bold uppercase tracking-wide text-muted">Excel files</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {reports.map((r) => (
          <button key={r.type} type="button" disabled={busy !== null} onClick={() => get(r.type)}
            className="flex items-center gap-3 rounded-xl border border-border bg-surface p-3 text-left hover:bg-paper disabled:opacity-60">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft">
              {busy === r.type ? <Loader2 className="h-5 w-5 animate-spin text-brand" /> : canExport ? <Download className="h-5 w-5 text-brand" /> : <Lock className="h-5 w-5 text-brand" />}
            </span>
            <span><span className="block font-bold text-ink">{r.label}</span><span className="block text-xs text-muted">{r.hint}</span></span>
          </button>
        ))}
      </div>
      {isOwner && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-paper p-3">
          <DatabaseBackup className="h-6 w-6 shrink-0 text-brand" />
          <div className="min-w-0 flex-1">
            <p className="font-bold text-ink">Full data backup</p>
            <p className="text-xs text-muted">Your own copy of products, customers, bills and expenses. Your data is always saved on Billo&apos;s servers too.</p>
          </div>
          <button type="button" disabled={busy !== null} onClick={backup} className="flex min-h-10 items-center gap-2 rounded-xl border-2 border-brand px-3 text-sm font-bold text-brand disabled:opacity-60">
            {busy === "backup" ? <Loader2 className="h-4 w-4 animate-spin" /> : canBackup ? <Download className="h-4 w-4" /> : <Lock className="h-4 w-4" />} Download backup
          </button>
        </div>
      )}
    </section>
  );
}
