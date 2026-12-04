"use client";

import { useEffect, useRef, useState } from "react";
import { Search, ScanLine } from "lucide-react";
import { useT } from "@/lib/i18n/LanguageProvider";

/**
 * USB/Bluetooth barcode scanners behave as HID keyboards: they "type" the
 * barcode digits very fast and then send Enter. We don't need special
 * driver code for that — a focused text input with debounced search plus
 * an Enter handler that fires an exact-match search covers it. Camera
 * scanning (getUserMedia + a barcode-detection lib) is left as an
 * extension point behind the ScanLine button below.
 */
export function ProductSearch({
  onSearch,
  onBarcodeEnter,
}: {
  onSearch: (query: string) => void;
  onBarcodeEnter: (code: string) => void;
}) {
  const [value, setValue] = useState("");
  const t = useT();
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // No auto-focus on phones/tablets (it pops the keyboard). On a desktop with a mouse,
  // focus the box so a barcode scanner works straight away.
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => onSearch(value), 150);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <div className="flex items-center gap-2 rounded-xl border border-border bg-surface px-3 touch-target transition-shadow focus-within:border-brand focus-within:ring-3 focus-within:ring-brand-soft">
      <Search className="h-4 w-4 text-muted shrink-0" />
      <input
        ref={inputRef}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && value.trim()) {
            onBarcodeEnter(value.trim());
            setValue("");
          }
        }}
        placeholder={t("pos.search")}
        className="min-w-0 flex-1 bg-transparent py-3 text-sm outline-none placeholder:text-muted"
      />
      <button
        type="button"
        title="Camera barcode scan (connect a scanner integration)"
        className="shrink-0 rounded-lg p-1.5 text-muted hover:bg-paper"
      >
        <ScanLine className="h-4 w-4" />
      </button>
    </div>
  );
}
