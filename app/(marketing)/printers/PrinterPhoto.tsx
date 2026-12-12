import { Printer } from "lucide-react";
import type { PrinterInfo } from "@/lib/marketing/printers";

/** Our own photo, or a printer icon (we never copy marketplace images). */
export function PrinterPhoto({ p, h }: { p: PrinterInfo; h: number }) {
  if (p.photo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={p.photo} alt={p.name} style={{ width: "100%", height: h, objectFit: "contain", borderRadius: 12, background: "#fff" }} />;
  }
  return (
    <div className="bg-brand-soft" style={{ width: "100%", height: h, borderRadius: 12, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <Printer className="text-brand" style={{ width: h / 3, height: h / 3 }} aria-hidden />
    </div>
  );
}

export function TestedChip({ label = "Tested with Billo" }: { label?: string }) {
  return (
    <span style={{ fontSize: 12, fontWeight: 800, borderRadius: 999, padding: "3px 10px", background: "#DCFCE7", color: "#15803D" }}>
      {label}
    </span>
  );
}
