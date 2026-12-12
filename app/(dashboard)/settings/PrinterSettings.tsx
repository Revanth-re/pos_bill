"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/LanguageProvider";
import type { PrinterType } from "@/lib/printing/types";
import { ExternalLink } from "lucide-react";
import { useTr } from "@/lib/i18n/useTr";
import { visiblePrinters } from "@/lib/marketing/printers";

export function PrinterSettings({ initialType }: { initialType: PrinterType }) {
  const t = useT();
  const tr = useTr();
  const OPTIONS: { type: PrinterType; label: string; hint: string }[] = [
    { type: "THERMAL_58MM", label: t("printer.58mm"), hint: t("printer.58mmHint") },
    { type: "THERMAL_80MM", label: t("printer.80mm"), hint: t("printer.80mmHint") },
    { type: "A4", label: t("printer.a4"), hint: t("printer.a4Hint") },
    { type: "BROWSER", label: t("printer.browser"), hint: t("printer.browserHint") },
  ];
  const [selected, setSelected] = useState<PrinterType>(initialType);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  async function handleSelect(type: PrinterType) {
    setSelected(type);
    setSaving(true);
    setSaved(false);
    const res = await fetch("/api/printers/default", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type }),
    });
    setSaving(false);
    if (res.ok) setSaved(true);
  }

  return (
    <div>
      <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
        {OPTIONS.map((opt) => (
          <button
            key={opt.type}
            onClick={() => handleSelect(opt.type)}
            className={cn(
              "touch-target rounded-xl border p-3 text-left transition-colors duration-150",
              selected === opt.type ? "border-brand bg-brand-soft/70 ring-1 ring-brand" : "border-border hover:border-brand/40"
            )}
          >
            <p className="text-sm font-bold text-ink">{opt.label}</p>
            <p className="text-sm text-muted">{opt.hint}</p>
          </button>
        ))}
      </div>
      {saving && <p className="mt-2 text-sm text-muted">{t("common.loading")}</p>}
      {saved && !saving && <p className="mt-2 text-sm font-semibold text-success">{t("printer.updated")}</p>}

      {/* Printer recommendations: opens our website page (the app never links to Amazon directly). */}
      {visiblePrinters().length > 0 && (
        <div style={{ marginTop: 16, borderRadius: 14, border: "1.5px solid #B45309", background: "#FFFBEB", padding: 14 }}>
          <p className="text-base font-bold text-ink" style={{ margin: 0 }}>{tr("Don't have a printer?")}</p>
          <p className="text-sm text-muted" style={{ margin: "4px 0 0" }}>{tr("See printers we tested with Billo. 58mm and 80mm, Bluetooth, Android.")}</p>
          <a
            href="/printers?src=app"
            target="_blank"
            rel="noopener"
            className="font-bold text-ink"
            style={{ marginTop: 12, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, height: 46, borderRadius: 12, background: "#F2D21B" }}
          >
            <ExternalLink style={{ width: 18, height: 18 }} aria-hidden /> {tr("See tested printers")}
          </a>
        </div>
      )}
    </div>
  );
}
