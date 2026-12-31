"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ImagePlus, Printer, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ReceiptPreview, SAMPLE_RECEIPT } from "@/components/pos/ReceiptPreview";
import {
  applyTemplate,
  cacheBillFormat,
  DEFAULT_FORMAT,
  TEMPLATES,
  type BillFormat,
} from "@/lib/printing/billFormat";
import { getPrinterAdapter } from "@/lib/printing/getPrinterAdapter";
import { choosePrinter, reconnectSavedPrinter, writeToPrinter } from "@/lib/printing/bluetoothPairing";
import { widthTestBytes } from "@/lib/printing/escpos";
import { imageFileToLogo } from "@/lib/printing/logo";
import { BILL_LANGUAGES, billLabels } from "@/lib/printing/billLabels";
import { toast } from "@/stores/toastStore";
import { Toggle } from "@/components/ui/Toggle";
import { cn } from "@/lib/utils";
import { useTr } from "@/lib/i18n/useTr";

/** Sample item names (Idly, Masala Dosa, Filter Coffee) for the preview in each bill language. */
const SAMPLE_LOCAL_NAMES: Record<string, string[]> = {
  te: ["ఇడ్లీ (2)", "మసాలా దోశ", "ఫిల్టర్ కాఫీ"],
  hi: ["इडली (2)", "मसाला डोसा", "फ़िल्टर कॉफ़ी"],
  ta: ["இட்லி (2)", "மசாலா தோசை", "ஃபில்டர் காபி"],
  kn: ["ಇಡ್ಲಿ (2)", "ಮಸಾಲೆ ದೋಸೆ", "ಫಿಲ್ಟರ್ ಕಾಫಿ"],
  ml: ["ഇഡ്ഡലി (2)", "മസാല ദോശ", "ഫിൽറ്റർ കാപ്പി"],
  mr: ["इडली (2)", "मसाला डोसा", "फिल्टर कॉफी"],
  bn: ["ইডলি (2)", "মশলা দোসা", "ফিল্টার কফি"],
  gu: ["ઇડલી (2)", "મસાલા ઢોસા", "ફિલ્ટર કોફી"],
  pa: ["ਇਡਲੀ (2)", "ਮਸਾਲਾ ਡੋਸਾ", "ਫਿਲਟਰ ਕੌਫੀ"],
};

type BoolKey = {
  [K in keyof BillFormat]: BillFormat[K] extends boolean ? K : never;
}[keyof BillFormat];

const OPTIONS: { key: BoolKey; label: string }[] = [
  { key: "showLogo", label: "Shop logo" },
  { key: "showAddress", label: "Address & phone" },
  { key: "showGstin", label: "GSTIN" },
  { key: "showCashier", label: "Cashier name" },
  { key: "showCustomer", label: "Customer name" },
  { key: "showOrderType", label: "Dine-in / Takeaway" },
  { key: "showItemRate", label: "Item rate (qty × price)" },
  { key: "showTaxBreakup", label: "CGST / SGST break-up" },
  { key: "showPayment", label: "Payment method" },
  { key: "kitchenCopy", label: "Print kitchen slip too" },
];

export function BillFormatSettings({
  initial,
  businessName,
  businessAddress,
  gstin,
  canEdit,
}: {
  initial: BillFormat;
  businessName: string;
  businessAddress: string | null;
  gstin: string | null;
  canEdit: boolean;
}) {
  const tr = useTr();
  const [format, setFormat] = useState<BillFormat>(initial);
  const [savedFormat, setSavedFormat] = useState<BillFormat>(initial);
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(format) !== JSON.stringify(savedFormat);

  const sampleNames = SAMPLE_LOCAL_NAMES[format.billLanguage];
  const sample = {
    ...SAMPLE_RECEIPT,
    lines: SAMPLE_RECEIPT.lines.map((l, i) => ({ ...l, localName: sampleNames?.[i] })),
    businessName: businessName || SAMPLE_RECEIPT.businessName,
    businessAddress: businessAddress || SAMPLE_RECEIPT.businessAddress,
    gstin: gstin || SAMPLE_RECEIPT.gstin,
  };

  const set = <K extends keyof BillFormat>(k: K, v: BillFormat[K]) => setFormat((f) => ({ ...f, [k]: v }));
  const fileRef = useRef<HTMLInputElement>(null);

  async function onLogoFile(file?: File) {
    if (!file) return;
    try {
      const logo = await imageFileToLogo(file);
      setFormat((f) => ({ ...f, logo, showLogo: true }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tr("Couldn't use this image."));
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  // Auto-save: every change is saved shortly after it's made (text fields wait until typing pauses).
  const [saveError, setSaveError] = useState(false);
  useEffect(() => {
    if (!canEdit || !dirty) return;
    const toSave = format;
    const id = window.setTimeout(async () => {
      setSaving(true);
      try {
        const res = await fetch("/api/printers/format", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ format: toSave }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error ?? tr("Couldn't save the bill format."));
        cacheBillFormat(body.format);
        setSavedFormat(toSave);
        setSaveError(false);
      } catch (e) {
        setSaveError(true);
        toast.error(e instanceof Error ? e.message : tr("Couldn't save the bill format."));
      } finally {
        setSaving(false);
      }
    }, 600);
    return () => window.clearTimeout(id);
  }, [format, dirty, canEdit]);

  async function testPrint() {
    try {
      cacheBillFormat(format); // print exactly what's on screen
      if (!(await reconnectSavedPrinter())) await choosePrinter();
      await getPrinterAdapter(format.paper === "80" ? "THERMAL_80MM" : "THERMAL_58MM").print({ ...sample, copyLabel: "TEST PRINT" });
      toast.success(tr("Test bill printed"));
    } catch (e) {
      const err = e as { name?: string; message?: string };
      if (err.name !== "NotFoundError") toast.error(tr(err.message || "Couldn't print."));
    } finally {
      cacheBillFormat(savedFormat);
    }
  }

  async function widthTest() {
    try {
      if (!(await reconnectSavedPrinter())) await choosePrinter();
      await writeToPrinter(widthTestBytes(format.paper));
      toast.success(tr("Width test printed — pick the last number that fits on one line"));
    } catch (e) {
      const err = e as { name?: string; message?: string };
      if (err.name !== "NotFoundError") toast.error(tr(err.message || "Couldn't print."));
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)]">
      <div className="min-w-0 space-y-5">
        {/* Templates */}
        <div>
          <p className="field-label">{tr("Template")}</p>
          <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
            {TEMPLATES.map((t) => {
              const active = format.template === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  disabled={!canEdit}
                  onClick={() => setFormat((f) => applyTemplate(f, t.id))}
                  className={cn(
                    "relative min-h-16 rounded-xl border p-3 text-left transition-all duration-150",
                    active ? "border-brand bg-brand-soft/70 ring-1 ring-brand" : "border-border bg-surface hover:border-brand/40",
                    !canEdit && "cursor-not-allowed opacity-70"
                  )}
                >
                  {active && (
                    <span className="absolute right-2.5 top-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-brand">
                      <Check className="h-3 w-3 text-white" />
                    </span>
                  )}
                  <p className="pr-6 text-sm font-bold text-ink">{tr(t.name)}</p>
                  <p className="mt-0.5 text-xs text-muted">{tr(t.description)}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Bill language */}
        <div>
          <label className="field-label" htmlFor="bill-language">{tr("Bill language")}</label>
          <select
            id="bill-language"
            className="field"
            disabled={!canEdit}
            value={format.billLanguage}
            onChange={(e) => {
              const lang = e.target.value;
              setFormat((f) => {
                // If the footer is still a standard "Thank you" line, switch it to the new language too.
                const standard = BILL_LANGUAGES.some((l) => billLabels(l.id).thankYou === f.footerNote);
                return { ...f, billLanguage: lang, footerNote: standard ? billLabels(lang).thankYou : f.footerNote };
              });
            }}
          >
            {BILL_LANGUAGES.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-muted">
            {tr("Words like Bill, Item, Total print in this language. English is fastest; other languages print as a picture and take a little longer.")}
          </p>
        </div>

        {/* Paper + token */}
        <div className="grid gap-4 sm:grid-cols-2">
          <Segment
            label="Paper width"
            value={format.paper}
            disabled={!canEdit}
            options={[
              { value: "58", label: "58 mm" },
              { value: "80", label: "80 mm" },
            ]}
            onChange={(v) => setFormat((f) => ({ ...f, paper: v as BillFormat["paper"], charsPerLine: 0 }))}
          />
          <Segment
            label="Token number"
            value={format.tokenSize}
            disabled={!canEdit}
            options={[
              { value: "off", label: "Off" },
              { value: "normal", label: "Normal" },
              { value: "large", label: "Large" },
            ]}
            onChange={(v) => set("tokenSize", v as BillFormat["tokenSize"])}
          />
          <Segment
            label="Letter size"
            value={format.textSize}
            disabled={!canEdit}
            options={[
              { value: "normal", label: "Normal" },
              { value: "large", label: "Large" },
              { value: "xlarge", label: "Extra large" },
            ]}
            onChange={(v) => set("textSize", v as BillFormat["textSize"])}
          />
          <Segment
            label="Line gap"
            value={format.lineGap}
            disabled={!canEdit}
            options={[
              { value: "compact", label: "Compact" },
              { value: "normal", label: "Normal" },
              { value: "relaxed", label: "Relaxed" },
            ]}
            onChange={(v) => set("lineGap", v as BillFormat["lineGap"])}
          />
          <p className="text-xs text-muted sm:col-span-2" style={{ marginTop: -6 }}>
            {tr("Large letters are easier to read. They print as a picture, so a bill takes a second longer. Relaxed gap uses a little more paper.")}
          </p>
          <div className="sm:col-span-2">
            <Segment
              label="After payment"
              value={format.printMode}
              disabled={!canEdit}
              options={[
                { value: "always", label: "Print bill" },
                { value: "ask", label: "Ask first" },
                { value: "never", label: "Don't print" },
              ]}
              onChange={(v) => set("printMode", v as BillFormat["printMode"])}
            />
            <p className="mt-1.5 text-xs text-muted">
              {tr(format.printMode === "never"
                ? "Cash / UPI just saves the bill — no paper. Good for tea, juice and small bills. Reprint any time from Bills."
                : format.printMode === "ask"
                ? "The bill is saved and the Print button shows — print only when the customer wants it."
                : "Every bill prints as soon as you tap Cash or UPI.")}
            </p>
          </div>
          <div className="sm:col-span-2">
            <p className="mb-1.5 text-sm font-semibold text-ink-soft">{tr("Printer line width (characters)")}</p>
            <div className="flex flex-wrap items-center gap-2">
              {(format.paper === "58" ? [0, 31, 30, 29, 28] : [0, 46, 44, 42]).map((n) => (
                <button
                  key={n}
                  type="button"
                  disabled={!canEdit}
                  onClick={() => set("charsPerLine", n)}
                  className={cn(
                    "min-h-10 rounded-xl border px-3 text-sm font-semibold",
                    (format.charsPerLine || 0) === n ? "border-brand bg-brand-soft text-brand-dark" : "border-border text-ink-soft"
                  )}
                >
                  {n === 0 ? tr("Standard ({n})", { n: format.paper === "58" ? 32 : 48 }) : n}
                </button>
              ))}
              <Button variant="secondary" size="sm" onClick={widthTest}>
                <Printer className="h-4 w-4" /> {tr("Width test")}
              </Button>
            </div>
            <p className="mt-1.5 text-xs text-muted">
              {tr("Bill lines breaking or columns not straight? Tap Width test, see the last number that fits on one line, and pick that number here.")}
            </p>
          </div>
        </div>

        {/* Logo */}
        <div>
          <p className="field-label">{tr("Shop logo")}</p>
          <div className="rounded-xl border border-border bg-surface p-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={!canEdit}
                onClick={() => fileRef.current?.click()}
                aria-label={format.logo ? tr("Change") : tr("Upload")}
                className="flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-dashed border-brand/40 bg-brand-soft"
                style={{ width: 64, height: 64 }}
              >
                {format.logo ? (
                  <img src={format.logo.preview} alt="Logo on bill" style={{ maxWidth: 56, maxHeight: 56, objectFit: "contain", imageRendering: "pixelated", background: "#fff" }} />
                ) : (
                  <ImagePlus className="h-7 w-7 text-brand" />
                )}
              </button>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink">{format.logo ? tr("Logo added") : tr("Add your restaurant / hotel logo")}</p>
                <p className="mt-0.5 text-xs text-muted">{tr("Prints small in black & white at the top of every bill.")}</p>
              </div>
            </div>
            <div className="mt-3 flex gap-2">
              <Button size="sm" variant="secondary" className="flex-1" disabled={!canEdit} onClick={() => fileRef.current?.click()}>
                <ImagePlus className="h-4 w-4" /> {format.logo ? tr("Change") : tr("Upload")}
              </Button>
              {format.logo && (
                <Button size="sm" variant="ghost" className="flex-1" disabled={!canEdit} onClick={() => set("logo", null)}>
                  <Trash2 className="h-4 w-4" /> {tr("Remove")}
                </Button>
              )}
            </div>
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => void onLogoFile(e.target.files?.[0])} />
          </div>
        </div>

        {/* Show / hide */}
        <div>
          <p className="field-label">{tr("Show on bill")}</p>
          <div className="overflow-hidden rounded-xl border border-border">
            {OPTIONS.map((o) => (
              <label
                key={o.key}
                className={cn("flex min-h-12 cursor-pointer items-center justify-between gap-3 border-b border-border px-3 last:border-b-0", !canEdit && "cursor-not-allowed opacity-70")}
              >
                <span className="text-sm font-medium text-ink">{tr(o.label)}</span>
                <Switch checked={format[o.key]} disabled={!canEdit} onChange={(v) => set(o.key, v)} />
              </label>
            ))}
          </div>
        </div>

        {/* Notes */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="field-label">{tr("Header line")}</label>
            <input className="field" maxLength={120} disabled={!canEdit} value={format.headerNote} onChange={(e) => set("headerNote", e.target.value)} placeholder={tr("e.g. Pure Veg · Since 1998")} />
          </div>
          <div>
            <label className="field-label">{tr("Footer line")}</label>
            <input className="field" maxLength={120} disabled={!canEdit} value={format.footerNote} onChange={(e) => set("footerNote", e.target.value)} placeholder={tr("e.g. Thank you, visit again!")} />
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Button variant="secondary" className="sm:flex-1" onClick={testPrint}>
            <Printer className="h-4 w-4" /> {tr("Test print")}
          </Button>
          {canEdit && (
            <Button variant="ghost" onClick={() => setFormat({ ...DEFAULT_FORMAT, logo: format.logo })}>
              <RotateCcw className="h-4 w-4" /> {tr("Reset")}
            </Button>
          )}
        </div>
        {canEdit && (
          <p className={cn("flex items-center gap-1.5 text-xs font-medium", saveError ? "text-danger" : "text-muted")} aria-live="polite">
            {saveError && !saving ? (
              tr("Not saved — check your internet and change again")
            ) : saving || dirty ? (
              tr("Saving…")
            ) : (
              <>
                <Check className="h-3.5 w-3.5 text-success" /> {tr("Saved automatically for all devices")}
              </>
            )}
          </p>
        )}
        {!canEdit && <p className="text-xs text-muted">{tr("Only the owner can change the bill format.")}</p>}
      </div>

      {/* Live preview */}
      <div className="min-w-0 lg:sticky lg:top-6 lg:self-start">
        <p className="field-label flex items-center justify-between">
          {tr("Live preview")} <span className="text-xs font-medium text-muted">{format.paper} mm</span>
        </p>
        <div className="rounded-2xl bg-paper p-4 ring-1 ring-border">
          <ReceiptPreview data={sample} format={format} />
        </div>
      </div>
    </div>
  );
}

function Switch({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return <Toggle checked={checked} onChange={onChange} disabled={disabled} />;
}

function Segment({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  const tr = useTr();
  return (
    <div>
      <p className="field-label">{tr(label)}</p>
      <div className="flex rounded-xl border border-border bg-paper p-1">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            disabled={disabled}
            onClick={() => onChange(o.value)}
            className={cn(
              "min-h-10 flex-1 rounded-lg text-sm font-semibold transition-all duration-150",
              value === o.value ? "bg-surface text-brand-dark shadow-sm" : "text-muted hover:text-ink"
            )}
          >
            {tr(o.label)}
          </button>
        ))}
      </div>
    </div>
  );
}
