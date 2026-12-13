"use client";

import { useEffect, useRef, useState } from "react";
import { X, Download, Upload, FileSpreadsheet, CheckCircle2, AlertTriangle, ImagePlus, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useTr } from "@/lib/i18n/useTr";
import { toast } from "@/stores/toastStore";
import { useCatalogStore } from "@/stores/catalogStore";
import { parseRows, parseCsv, IMPORT_MAX_ROWS, productFullName, type ImportRow, type RowIssue } from "@/lib/products/importRows";

type Step =
  | { kind: "pick" }
  | { kind: "check"; file: string; ready: ImportRow[]; issues: RowIssue[] }
  | { kind: "done"; added: number; updated: number; newCategories: number };

const SAMPLE = "/samples/billo-products-sample.xlsx";
const COLUMNS: { name: string; must?: boolean; hint: string }[] = [
  { name: "Item name", must: true, hint: "Masala Dosa" },
  { name: "Price (₹)", must: true, hint: "60" },
  { name: "Category", hint: "Tiffins, Beverages, or any custom name" },
  { name: "Size", hint: "Half / Full" },
  { name: "GST %", hint: "0, 5, 12, 18, 28" },
  { name: "Unit", hint: "Plate, Cup, Kg" },
];

const box: React.CSSProperties = { display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, borderRadius: 12 };

export function ExcelImportSheet({
  onClose,
  existingNames,
  existingCategories = [],
}: {
  onClose: () => void;
  existingNames: string[];
  existingCategories?: string[];
}) {
  const tr = useTr();
  const input = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>({ kind: "pick" });
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showAllIssues, setShowAllIssues] = useState(false);

  // Load the Excel reader while the shop is reading the steps, so the file opens instantly.
  useEffect(() => {
    void import("read-excel-file/browser").catch(() => {});
  }, []);

  async function readFile(f: File) {
    setReading(true);
    try {
      const lower = f.name.toLowerCase();
      let rows: unknown[][];
      if (lower.endsWith(".csv")) {
        rows = parseCsv(await f.text());
      } else if (lower.endsWith(".xlsx")) {
        const { readSheet } = await import("read-excel-file/browser");
        rows = (await readSheet(f, { worker: false })) as unknown[][];
      } else {
        toast.error(tr("Please save the file as .xlsx or .csv and try again"));
        return;
      }
      const res = parseRows(rows, existingNames);
      if ("error" in res) {
        toast.error(
          res.error === "no-header"
            ? tr("Could not find the Item name and Price columns. Please use the sample file.")
            : res.error === "too-many"
              ? tr("Up to {n} items in one file", { n: IMPORT_MAX_ROWS })
              : tr("The file has no items")
        );
        return;
      }
      setShowAllIssues(false);
      setStep({ kind: "check", file: f.name, ready: res.ready, issues: res.issues });
    } catch {
      toast.error(tr("Could not read this file. Please use the sample file."));
    } finally {
      setReading(false);
      if (input.current) input.current.value = "";
    }
  }

  async function save(rows: ImportRow[]) {
    setSaving(true);
    try {
      const res = await fetch("/api/products/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(body.error ?? tr("Unable to add the products."));
        return;
      }
      setStep({ kind: "done", added: body.added ?? 0, updated: body.updated ?? 0, newCategories: body.newCategories ?? 0 });
      const store = useCatalogStore.getState();
      void store.ensureManagedCatalog({ force: true });
      void store.ensurePosCatalog({ force: true });
    } catch {
      toast.error(tr("No internet. Please try again."));
    } finally {
      setSaving(false);
    }
  }

  const title = step.kind === "pick" ? tr("Upload from Excel") : step.kind === "check" ? tr("Check your items") : tr("Products added");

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
              <Stepper n={1} title={tr("Download the sample file")} text={tr("It has the right columns and a few example items.")}>
                <a href={SAMPLE} download="billo-products-sample.xlsx" className="inline-flex items-center gap-2 rounded-xl border border-border bg-paper px-3 py-2 text-sm font-semibold text-ink hover:border-brand">
                  <Download className="h-4 w-4" /> {tr("Download sample (.xlsx)")}
                </a>
              </Stepper>

              <Stepper n={2} title={tr("Fill your items")} text={tr("One item per row. Keep these columns:")}>
                <div className="rounded-xl border border-border overflow-hidden">
                  {COLUMNS.map((c, i) => (
                    <div key={c.name} className="text-sm" style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "7px 10px", borderTop: i ? "1px solid var(--color-border, #e5e7eb)" : undefined }}>
                      <span className="font-semibold text-ink">
                        {tr(c.name)}
                        {c.must && <span className="text-brand"> *</span>}
                      </span>
                      <span className="text-muted" style={{ textAlign: "right" }}>{c.hint}</span>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-muted" style={{ marginTop: 8 }}>
                  {tr("* must fill. Size is only for items with half and full plate: add two rows with the same item name, and write Half in one and Full in the other. Leave it empty if the item has one price.")}
                </p>
              </Stepper>

              <Stepper n={3} title={tr("Upload the file")} text={tr(".xlsx or .csv, up to {n} items", { n: IMPORT_MAX_ROWS })}>
                <input
                  ref={input}
                  type="file"
                  accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                  className="hidden"
                  onChange={(e) => e.target.files?.[0] && readFile(e.target.files[0])}
                />
                <Button className="w-full" loading={reading} onClick={() => input.current?.click()}>
                  <span className="inline-flex items-center gap-2">
                    <Upload className="h-4 w-4" /> {tr("Choose Excel file")}
                  </span>
                </Button>
              </Stepper>

              <div className="rounded-xl bg-paper text-sm text-muted" style={{ display: "flex", gap: 10, padding: 12 }}>
                <ImagePlus className="h-5 w-5 shrink-0 text-brand" />
                <span>{tr("No need to add photos in the sheet. You can add them later from Products.")}</span>
              </div>
            </>
          )}

          {step.kind === "check" && (
            <>
              <div className="text-sm text-muted" style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <FileSpreadsheet className="h-4 w-4 shrink-0" />
                <span className="truncate">{step.file}</span>
              </div>
              {(() => {
                const upd = step.ready.filter((r) => r.update).length;
                const knownCats = new Set(existingCategories.map((c) => c.trim().toLowerCase()));
                const newCatNames = new Set(
                  step.ready
                    .map((r) => r.category?.trim())
                    .filter((c): c is string => !!c && !knownCats.has(c.toLowerCase()))
                    .map((c) => c.toLowerCase())
                );
                return (
                  <>
                    <div style={{ display: "grid", gridTemplateColumns: upd ? "1fr 1fr 1fr" : "1fr 1fr", gap: 10 }}>
                      <Count tone="good" n={step.ready.length - upd} label={tr("new")} />
                      {upd > 0 && <Count tone="info" n={upd} label={tr("will update")} />}
                      <Count tone="warn" n={step.issues.length} label={tr("need fixing")} />
                    </div>
                    {newCatNames.size > 0 && (
                      <p className="text-xs font-semibold text-brand" style={{ margin: 0 }}>
                        {tr("{n} new categories will be created", { n: newCatNames.size })}
                      </p>
                    )}
                    {step.ready.some((r) => r.update) && (
                      <p className="text-xs text-muted">{tr("Items already in your products get the new price, category, GST and unit from the file. Photos stay.")}</p>
                    )}

                    {step.issues.length > 0 && (
                      <div className="rounded-xl border border-border">
                        {(showAllIssues ? step.issues : step.issues.slice(0, 5)).map((it, i) => (
                          <div key={i} className="text-sm" style={{ display: "flex", gap: 10, padding: "9px 12px", borderTop: i ? "1px solid var(--color-border, #e5e7eb)" : undefined }}>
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
                        {step.issues.length > 5 && !showAllIssues && (
                          <button onClick={() => setShowAllIssues(true)} className="w-full text-sm font-semibold text-brand" style={{ padding: 10, borderTop: "1px solid var(--color-border, #e5e7eb)" }}>
                            {tr("Show all {n}", { n: step.issues.length })}
                          </button>
                        )}
                      </div>
                    )}
                    {step.issues.length > 0 && (
                      <p className="text-xs text-muted">{tr("Rows that need fixing will be left out. Fix them in the file and upload again any time.")}</p>
                    )}

                    {step.ready.length > 0 && (
                      <div className="rounded-xl border border-border">
                        {step.ready.slice(0, 6).map((r, i) => {
                          const isNewCat = !!r.category && newCatNames.has(r.category.trim().toLowerCase());
                          return (
                            <div key={i} className="text-sm" style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "8px 12px", borderTop: i ? "1px solid var(--color-border, #e5e7eb)" : undefined }}>
                              <div style={{ minWidth: 0 }}>
                                <div className="font-semibold text-ink truncate">{productFullName(r.name, r.size)}</div>
                                <div className="text-xs text-muted">
                                  {r.category ?? tr("No category")}
                                  {isNewCat && <span style={{ marginLeft: 6, color: "#15803D", fontWeight: 700 }}>· {tr("New category")}</span>}
                                  {r.update && <span style={{ marginLeft: 6, color: "#1D4ED8", fontWeight: 700 }}>· {tr("Update")}</span>}
                                </div>
                              </div>
                              <div className="font-bold text-ink" style={{ whiteSpace: "nowrap" }}>₹{r.price}</div>
                            </div>
                          );
                        })}
                        {step.ready.length > 6 && (
                          <div className="text-xs text-muted" style={{ padding: "8px 12px", borderTop: "1px solid var(--color-border, #e5e7eb)" }}>
                            {tr("+ {n} more", { n: step.ready.length - 6 })}
                          </div>
                        )}
                      </div>
                    )}
                  </>
                );
              })()}
            </>
          )}

          {step.kind === "done" && (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 10, padding: "12px 0" }}>
              <div style={{ ...box, width: 64, height: 64, borderRadius: 999, background: "#DCFCE7" }}>
                <CheckCircle2 className="h-9 w-9" style={{ color: "#16A34A" }} />
              </div>
              <div className="text-xl font-extrabold text-ink">{tr("{n} products added", { n: step.added })}</div>
              {step.updated > 0 && <div className="text-sm font-semibold text-ink-soft">{tr("{n} products updated", { n: step.updated })}</div>}
              {step.newCategories > 0 && <div className="text-sm text-muted">{tr("{n} new categories made", { n: step.newCategories })}</div>}
              <div className="rounded-xl bg-paper text-sm text-muted" style={{ display: "flex", gap: 10, padding: 12, textAlign: "left", marginTop: 6 }}>
                <ImagePlus className="h-5 w-5 shrink-0 text-brand" />
                <span>{tr("Tip: tap any product to add its photo.")}</span>
              </div>
            </div>
          )}
        </div>

        <div className="border-t border-border p-4" style={{ display: "flex", gap: 10 }}>
          {step.kind === "check" && (
            <>
              <Button variant="secondary" onClick={() => setStep({ kind: "pick" })}>{tr("Back")}</Button>
              <Button className="flex-1" loading={saving} disabled={step.ready.length === 0} onClick={() => save(step.ready)}>
                {step.ready.some((r) => r.update) ? tr("Save {n} items", { n: step.ready.length }) : tr("Add {n} products", { n: step.ready.length })}
              </Button>
            </>
          )}
          {step.kind === "done" && (
            <>
              <Button variant="secondary" className="flex-1" onClick={onClose}>{tr("Go to Products")}</Button>
              <Button className="flex-1" onClick={() => (window.location.href = "/billing")}>
                <span className="inline-flex items-center gap-1">{tr("Start billing")} <ChevronRight className="h-4 w-4" /></span>
              </Button>
            </>
          )}
          {step.kind === "pick" && (
            <Button variant="ghost" className="flex-1" onClick={onClose}>{tr("Cancel")}</Button>
          )}
        </div>
      </div>
    </div>
  );
}

function Stepper({ n, title, text, children }: { n: number; title: string; text: string; children: React.ReactNode }) {
  return (
    <div style={{ display: "flex", gap: 12 }}>
      <div className="bg-brand text-white text-sm font-bold" style={{ ...box, width: 28, height: 28, borderRadius: 999 }}>{n}</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="font-bold text-ink">{title}</div>
        <div className="text-sm text-muted" style={{ marginBottom: 8 }}>{text}</div>
        {children}
      </div>
    </div>
  );
}

function Count({ tone, n, label }: { tone: "good" | "warn" | "info"; n: number; label: string }) {
  const c =
    tone === "good" ? { bg: "#F0FDF4", fg: "#15803D", bd: "#BBF7D0" } : tone === "info" ? { bg: "#EFF6FF", fg: "#1D4ED8", bd: "#BFDBFE" } : { bg: "#FFFBEB", fg: "#B45309", bd: "#FDE68A" };
  return (
    <div style={{ background: c.bg, border: `1px solid ${c.bd}`, borderRadius: 14, padding: "12px 14px" }}>
      <div style={{ color: c.fg, fontSize: 26, fontWeight: 800, lineHeight: 1 }}>{n}</div>
      <div style={{ color: c.fg, fontSize: 13, fontWeight: 600, marginTop: 4 }}>{label}</div>
    </div>
  );
}
