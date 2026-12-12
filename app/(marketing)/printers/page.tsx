import type { Metadata } from "next";
import Link from "next/link";
import { PageHero } from "@/components/marketing/PageHero";
import { AmazonButton, AmazonDisclosure } from "@/components/marketing/AmazonButton";
import { amazonHref, visiblePrinters } from "@/lib/marketing/printers";
import { whatsapp } from "@/lib/marketing/site";
import { PrinterPhoto, TestedChip } from "./PrinterPhoto";

export const metadata: Metadata = {
  title: "Printers that work with Billo | getbillo.in",
  description: "58mm and 80mm Bluetooth thermal printers we tested with Billo for tea stalls, tiffin centres and restaurants.",
  alternates: { canonical: "/printers" },
};

const FILTERS = [
  { key: "all", label: "All" },
  { key: "58mm", label: "58mm" },
  { key: "80mm", label: "80mm" },
  { key: "portable", label: "Portable" },
] as const;

type FilterKey = (typeof FILTERS)[number]["key"];

export default async function PrintersPage({
  searchParams,
}: {
  searchParams: Promise<{ size?: string; type?: string; src?: string }>;
}) {
  const sp = await searchParams;
  const src = sp.src === "app" ? "app" : "web";
  const activeFilter: FilterKey =
    sp.type === "portable"
      ? "portable"
      : sp.size === "58mm"
        ? "58mm"
        : sp.size === "80mm"
          ? "80mm"
          : "all";

  const all = visiblePrinters();
  const list = all.filter((p) =>
    activeFilter === "all" ? true : activeFilter === "portable" ? p.portable : p.size === activeFilter
  );

  const filterHref = (key: FilterKey) => {
    const params = new URLSearchParams();
    if (key === "58mm" || key === "80mm") params.set("size", key);
    if (key === "portable") params.set("type", "portable");
    if (src === "app") params.set("src", "app");
    const qs = params.toString();
    return qs ? `/printers?${qs}` : "/printers";
  };

  return (
    <>
      <PageHero
        crumbs={[{ name: "Printers", href: "/printers" }]}
        eyebrow="Bill printers"
        title="Printers that work with Billo"
        text="We have verified these printers working fine with Billo — please order and enjoy billing."
      />
      <section className="container-x py-10">
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {FILTERS.map((x) => (
            <Link
              key={x.key}
              href={filterHref(x.key)}
              className={x.key === activeFilter ? "bg-brand text-white" : "bg-surface text-ink"}
              style={{
                padding: "8px 16px",
                borderRadius: 999,
                fontWeight: 700,
                fontSize: 14,
                border: "1px solid var(--border, #d5d9d6)",
              }}
            >
              {x.label}
            </Link>
          ))}
        </div>

        <div className="card" style={{ padding: "10px 14px", marginTop: 14 }}>
          <AmazonDisclosure />
        </div>

        {all.length === 0 ? (
          <div className="card" style={{ padding: 20, marginTop: 16 }}>
            <p className="font-bold" style={{ margin: 0 }}>
              Verified printer links are being added now. Please check back shortly.
            </p>
          </div>
        ) : list.length === 0 ? (
          <div className="card" style={{ padding: 20, marginTop: 16 }}>
            <p className="font-bold" style={{ margin: 0 }}>
              No printers match this filter.{" "}
              <Link href={filterHref("all")} className="font-bold text-brand">
                Show all printers
              </Link>
              .
            </p>
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 16, marginTop: 16 }}>
            {list.map((p) => (
              <div key={p.slug} className="card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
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
                <Link href={`/printers/${p.slug}${src === "app" ? "?src=app" : ""}`} className="text-ink" style={{ fontWeight: 800, fontSize: 17 }}>
                  {p.name}
                </Link>
                <p className="text-muted" style={{ fontSize: 14, margin: 0 }}>
                  Best for: {p.bestFor}
                </p>
                <div style={{ marginTop: "auto", display: "flex", flexDirection: "column", gap: 8 }}>
                  <AmazonButton slug={p.slug} href={amazonHref(p, src)} src={src} />
                  <Link
                    href={`/printers/${p.slug}${src === "app" ? "?src=app" : ""}`}
                    className="text-brand"
                    style={{ textAlign: "center", fontWeight: 700, fontSize: 14 }}
                  >
                    Details
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}

        <p className="text-muted" style={{ fontSize: 13, marginTop: 18 }}>
          Billo prints over Bluetooth from Chrome on Android. Not sure?{" "}
          <a href={whatsapp("Hi Billo, which printer should I buy for my shop?")} target="_blank" rel="noopener" className="font-bold text-brand">
            Ask us on WhatsApp
          </a>{" "}
          before buying.
        </p>
      </section>
    </>
  );
}
