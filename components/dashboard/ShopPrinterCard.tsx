import { ExternalLink, Printer } from "lucide-react";
import { visiblePrinters } from "@/lib/marketing/printers";
import { trPhrase } from "@/lib/i18n/phrases";
import type { LanguageCode } from "@/lib/i18n/translations";

/** Home card linking to Billo's verified printers page (never links to Amazon directly from the app). */
export function ShopPrinterCard({ lang }: { lang: LanguageCode }) {
  const printers = visiblePrinters();
  if (printers.length === 0) return null;

  const sample = printers.find((p) => p.size === "58mm" && p.photo) ?? printers.find((p) => p.photo);

  return (
    <a
      href="/printers?src=app"
      target="_blank"
      rel="noopener"
      className="card flex items-center gap-3.5 transition-shadow hover:shadow-md"
      style={{ padding: 14, borderRadius: 16, border: "1.5px solid #B45309", background: "#FFFBEB", textDecoration: "none", flexWrap: "wrap" }}
    >
      {sample?.photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={sample.photo}
          alt={sample.name}
          style={{ width: 64, height: 64, objectFit: "contain", borderRadius: 12, background: "#fff", flexShrink: 0, padding: 4, border: "1px solid #FDE68A" }}
        />
      ) : (
        <div
          className="bg-brand-soft text-brand"
          style={{ width: 64, height: 64, borderRadius: 12, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}
        >
          <Printer style={{ width: 28, height: 28 }} aria-hidden />
        </div>
      )}

      <div style={{ flex: 1, minWidth: 160 }}>
        <p className="text-base font-extrabold text-ink" style={{ margin: 0 }}>
          {trPhrase("Shop your printer", lang)}
        </p>
        <p className="text-sm text-muted" style={{ margin: "2px 0 0" }}>
          {trPhrase("See 58mm & 80mm printers verified with Billo.", lang)}
        </p>
      </div>

      <span
        className="font-bold text-ink"
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          height: 40,
          padding: "0 14px",
          borderRadius: 10,
          background: "#F2D21B",
          fontSize: 13,
          flexShrink: 0,
          marginLeft: "auto",
        }}
      >
        {trPhrase("Shop now", lang)} <ExternalLink style={{ width: 15, height: 15 }} aria-hidden />
      </span>
    </a>
  );
}
