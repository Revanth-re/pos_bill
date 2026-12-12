import Link from "next/link";
import { amazonHref, type PrinterInfo } from "@/lib/marketing/printers";
import { AmazonButton } from "@/components/marketing/AmazonButton";
import { PrinterPhoto, TestedChip } from "@/app/(marketing)/printers/PrinterPhoto";

/** Shared card for a verified printer or paper roll on /printers and the home page. */
export function PrinterCard({ p, src = "web" }: { p: PrinterInfo; src?: "web" | "app" }) {
  const detailHref = `/printers/${p.slug}${src === "app" ? "?src=app" : ""}`;
  return (
    <div className="card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
      <PrinterPhoto p={p} h={150} />
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <span className="bg-brand-soft text-brand" style={{ fontSize: 12, fontWeight: 800, borderRadius: 999, padding: "3px 10px" }}>
          {p.size}
        </span>
        {p.portable && (
          <span className="bg-brand-soft text-brand" style={{ fontSize: 12, fontWeight: 800, borderRadius: 999, padding: "3px 10px" }}>
            Portable
          </span>
        )}
        <TestedChip />
      </div>
      <Link href={detailHref} className="text-ink" style={{ fontWeight: 800, fontSize: 17 }}>
        {p.name}
      </Link>
      <p className="text-muted" style={{ fontSize: 14, margin: 0 }}>
        Best for: {p.bestFor}
      </p>
      <div style={{ marginTop: "auto", display: "flex", flexDirection: "column", gap: 8 }}>
        <AmazonButton slug={p.slug} href={amazonHref(p, src)} src={src} />
        <Link href={detailHref} className="text-brand" style={{ textAlign: "center", fontWeight: 700, fontSize: 14 }}>
          Details
        </Link>
      </div>
    </div>
  );
}
