"use client";

import { useEffect, useRef, useState } from "react";
import { X, Download, Upload, FileSpreadsheet, CheckCircle2, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useTr } from "@/lib/i18n/useTr";
import { toast } from "@/stores/toastStore";
import { parseCsv } from "@/lib/products/importRows";
import { parseCustomerRows, CUSTOMER_IMPORT_MAX, type CustomerRow, type CustomerIssue } from "@/lib/customers/importRows";

type Step = { kind: "pick" } | { kind: "check"; file: string; ready: CustomerRow[]; issues: CustomerIssue[] } | { kind: "done"; added: number };

const SAMPLE = "/samples/billo-customers-sample.xlsx";
const line = "1px solid var(--color-border, #e5e7eb)";

/** Customers → Upload from Excel (Name *, Mobile number optional, Address optional). */
export function CustomerImportSheet({
  onClose,
  onDone,
  existing,
}: {
  onClose: () => void;
  onDone: () => void;
  existing: { name: string; phone: string | null }[];
}) {
  const tr = useTr();
  const input = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>({ kind: "pick" });
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [all, setAll] = useState(false);

  useEffect(() => {
    void import("read-excel-file/browser").catch(() => {});
  }, []);

  async function readFile(f: File) {
    setReading(true);
    try {
      const lower = f.name.toLowerCase();
      let rows: unknown[][];
      if (lower.endsWith(".csv")) rows = parseCsv(await f.text());
      else if (lower.endsWith(".xlsx")) {
        const { readSheet } = await import("read-excel-file/browser");
        rows = (await readSheet(f, { worker: false })) as unknown[][];
      } else {
        toast.error(tr("Please save the file as .xlsx or .csv and try again"));
        return;
      }
      const res = parseCustomerRows(rows, existing);
      if ("error" in res) {
        toast.error(
          res.error === "no-header"
            ? tr("Could not find the Name column. Please use the sample file.")
            : res.error === "too-many"
              ? tr("Up to {n} customers in one file", { n: CUSTOMER_IMPORT_MAX })
              : tr("The file has no customers")
        );
        return;
      }
      setAll(false);
      setStep({ kind: "check", file: f.name, ready: res.ready, issues: res.issues });
    } catch {
      toast.error(tr("Could not read this file. Please use the sample file."));
    } finally {
      setReading(false);
      if (input.current) input.current.value = "";
    }
  }

  async function save(rows: CustomerRow[]) {
    setSaving(true);
    try {
      const res = await fetch("/api/customers/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(body.error ?? tr("Unable to add the customers."));
        return;
      }
      setStep({ kind: "done", added: body.added ?? 0 });
      onDone();
    } catch {
      toast.error(tr("No internet. Please try again."));
    } finally {
      setSaving(false);
    }
  }

  const title = step.kind === "pick" ? tr("Upload customers from Excel") : step.kind === "check" ? tr("Check your customers") : tr("Customers added");

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center sm:justify-center bg-black/40 backdrop-blur-[2px]">
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-border bg-surface shadow-lg flex flex-col" style={{ maxHeight: "90vh" }}>
        <div className="flex items-center justify-between border-b border-border p-4">
          <h2 className="text-lg font-bold text-ink">{title}</h2>
          <button onClick={onClose} aria-label={tr("Close")} className="touch-target rounded-full p-2 hover:bg-paper">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {step.kind === "pick" && (
            <>
              <Num n={1} title={tr("Download the sample file")} text={tr("It has the right columns and a few examples.")}>
                <a href={SAMPLE} download="billo-customers-sample.xlsx" className="inline-flex items-center gap-2 rounded-xl border border-border bg-paper px-3 py-2 text-sm font-semibold text-ink hover:border-brand">
                  <Download className="h-4 w-4" /> {tr("Download sample (.xlsx)")}
                </a>
              </Num>
              <Num n={2} title={tr("Fill your customers")} text={tr("One customer per row. Keep these columns:")}>
                <div className="rounded-xl border border-border overflow-hidden">
                  {[
                    { c: tr("Name"), must: true, h: "Ravi Kumar" },
                    { c: tr("Mobile number"), must: false, h: tr("optional") },
                    { c: tr("Address"), must: false, h: tr("optional") },
                  ].map((x, i) => (
                    <div key={i} className="text-sm" style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "7px 10px", borderTop: i ? line : undefined }}>
                      <span className="font-semibold text-ink">
                        {x.c}
                        {x.must && <span className="text-brand"> *</span>}
                      </span>
                      <span className="text-muted">{x.h}</span>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-muted" style={{ marginTop: 8 }}>
                  {tr("Mobile number is optional. Add 10 digits to send bills on WhatsApp.")}
                </p>
              </Num>
              <Num n={3} title={tr("Upload the file")} text={tr(".xlsx or .csv, up to {n} customers", { n: CUSTOMER_IMPORT_MAX })}>
                <input ref={input} type="file" accept=".xlsx,.csv" className="hidden" onChange={(e) => e.target.files?.[0] && readFile(e.target.files[0])} />
                <Button className="w-full" loading={reading} onClick={() => input.current?.click()}>
                  <span className="inline-flex items-center gap-2">
                    <Upload className="h-4 w-4" /> {tr("Choose Excel file")}
                  </span>
                </Button>
              </Num>
            </>
          )}

          {step.kind === "check" && (
            <>
              <div className="text-sm text-muted" style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <FileSpreadsheet className="h-4 w-4 shrink-0" />
                <span className="truncate">{step.file}</span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <Tile good n={step.ready.length} label={tr("ready")} />
                <Tile n={step.issues.length} label={tr("need fixing")} />
              </div>
              {step.issues.length > 0 && (
                <div className="rounded-xl border border-border">
                  {(all ? step.issues : step.issues.slice(0, 5)).map((it, i) => (
                    <div key={i} className="text-sm" style={{ display: "flex", gap: 10, padding: "9px 12px", borderTop: i ? line : undefined }}>
                      <AlertTriangle className="h-4 w-4 shrink-0" style={{ color: "#B45309", marginTop: 2 }} />
                      <div style={{ minWidth: 0 }}>
                        <div className="font-semibold text-ink truncate">
                          {tr("Row {n}", { n: it.row })}
                          {it.name ? ` · ${it.name}` : ""}
                        </div>
                        <div className="text-muted">{tr(it.error, { v: it.v ?? "" })}</div>
                      </div>
                    </div>
                  ))}
                  {step.issues.length > 5 && !all && (
                    <button onClick={() => setAll(true)} className="w-full text-sm font-semibold text-brand" style={{ padding: 10, borderTop: line }}>
                      {tr("Show all {n}", { n: step.issues.length })}
                    </button>
                  )}
                </div>
              )}
              {step.ready.length > 0 && (
                <div className="rounded-xl border border-border">
                  {step.ready.slice(0, 6).map((c, i) => (
                    <div key={i} className="text-sm" style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "8px 12px", borderTop: i ? line : undefined }}>
                      <span className="font-semibold text-ink truncate">{c.name}</span>
                      <span className="text-muted" style={{ whiteSpace: "nowrap" }}>{c.phone ?? tr("No mobile")}</span>
                    </div>
                  ))}
                  {step.ready.length > 6 && (
                    <div className="text-xs text-muted" style={{ padding: "8px 12px", borderTop: line }}>
                      {tr("+ {n} more", { n: step.ready.length - 6 })}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {step.kind === "done" && (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 10, padding: "12px 0" }}>
              <div style={{ width: 64, height: 64, borderRadius: 999, background: "#DCFCE7", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <CheckCircle2 className="h-9 w-9" style={{ color: "#16A34A" }} />
              </div>
              <div className="text-xl font-extrabold text-ink">{tr("{n} customers added", { n: step.added })}</div>
              <p className="text-sm text-muted">{tr("Pick them while billing with Add customer.")}</p>
            </div>
          )}
        </div>

        <div className="border-t border-border p-4" style={{ display: "flex", gap: 10 }}>
          {step.kind === "pick" && <Button variant="ghost" className="flex-1" onClick={onClose}>{tr("Cancel")}</Button>}
          {step.kind === "check" && (
            <>
              <Button variant="secondary" onClick={() => setStep({ kind: "pick" })}>{tr("Back")}</Button>
              <Button className="flex-1" loading={saving} disabled={step.ready.length === 0} onClick={() => save(step.ready)}>
                {tr("Add {n} customers", { n: step.ready.length })}
              </Button>
            </>
          )}
          {step.kind === "done" && <Button className="flex-1" onClick={onClose}>{tr("Done")}</Button>}
        </div>
      </div>
    </div>
  );
}

function Num({ n, title, text, children }: { n: number; title: string; text: string; children: React.ReactNode }) {
  return (
    <div style={{ display: "flex", gap: 12 }}>
      <div className="bg-brand text-white text-sm font-bold" style={{ width: 28, height: 28, borderRadius: 999, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{n}</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="font-bold text-ink">{title}</div>
        <div className="text-sm text-muted" style={{ marginBottom: 8 }}>{text}</div>
        {children}
      </div>
    </div>
  );
}

function Tile({ good, n, label }: { good?: boolean; n: number; label: string }) {
  const c = good ? { bg: "#F0FDF4", fg: "#15803D", bd: "#BBF7D0" } : { bg: "#FFFBEB", fg: "#B45309", bd: "#FDE68A" };
  return (
    <div style={{ background: c.bg, border: `1px solid ${c.bd}`, borderRadius: 14, padding: "12px 14px" }}>
      <div style={{ color: c.fg, fontSize: 26, fontWeight: 800, lineHeight: 1 }}>{n}</div>
      <div style={{ color: c.fg, fontSize: 13, fontWeight: 600, marginTop: 4 }}>{label}</div>
    </div>
  );
}
