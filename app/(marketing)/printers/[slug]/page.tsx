import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Check, X } from "lucide-react";
import { PageHero } from "@/components/marketing/PageHero";
import { AmazonButton, AmazonDisclosure } from "@/components/marketing/AmazonButton";
import { amazonHref, findPrinter, visiblePrinters } from "@/lib/marketing/printers";
import { whatsapp } from "@/lib/marketing/site";
import { PrinterPhoto, TestedChip } from "../PrinterPhoto";

export function generateStaticParams() {
  return visiblePrinters().map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const p = findPrinter((await params).slug);
  if (!p) return {};
  return {
    title: `${p.name} for Billo billing | getbillo.in`,
    description: `${p.size} ${p.kind === "paper" ? "thermal paper rolls" : "thermal printer"} verified with Billo. Best for ${p.bestFor.toLowerCase()}.`,
    alternates: { canonical: `/printers/${p.slug}` },
  };
}

export default async function PrinterDetail({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ src?: string }>;
}) {
  const p = findPrinter((await params).slug);
  if (!p) notFound();
  const src = (await searchParams).src === "app" ? "app" : "web";
  const testedLabel = p.testedOn ? `Tested ${p.testedOn}` : "Tested with Billo";

  return (
    <>
      <PageHero
        crumbs={[
          { name: "Printers", href: "/printers" },
          { name: p.name, href: `/printers/${p.slug}` },
        ]}
        eyebrow={p.kind === "paper" ? `${p.size} thermal paper rolls` : `${p.size} thermal printer`}
        title={p.name}
        text={`Best for: ${p.bestFor}.`}
      />
      <section className="container-x py-10" style={{ maxWidth: 720 }}>
        <PrinterPhoto p={p} h={240} />
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 12 }}>
          <span className="bg-brand-soft text-brand" style={{ fontSize: 12, fontWeight: 800, borderRadius: 999, padding: "3px 10px" }}>
            {p.size}
          </span>
          {p.portable && (
            <span className="bg-brand-soft text-brand" style={{ fontSize: 12, fontWeight: 800, borderRadius: 999, padding: "3px 10px" }}>
              Portable
            </span>
          )}
          <TestedChip label={testedLabel} />
        </div>
        <div className="card" style={{ padding: 16, marginTop: 14 }}>
          <p style={{ fontSize: 15, fontWeight: 800, margin: 0 }} className="text-ink">
            What we tested with Billo
          </p>
          {p.checks.length === 0 ? (
            <p className="text-muted" style={{ marginTop: 6, marginBottom: 0 }}>
              Printed real Billo bills on this printer.
            </p>
          ) : (
            <ul style={{ listStyle: "none", padding: 0, margin: "10px 0 0", display: "flex", flexDirection: "column", gap: 8 }}>
              {p.checks.map((c) => (
                <li key={c.label} style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  {c.ok ? (
                    <Check style={{ width: 16, height: 16, color: "#15803D", flexShrink: 0 }} aria-hidden />
                  ) : (
                    <X style={{ width: 16, height: 16, color: "#b91c1c", flexShrink: 0 }} aria-hidden />
                  )}
                  <span>{c.label}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div style={{ marginTop: 16, display: "flex", flexDirection: "column", gap: 10 }}>
          <AmazonButton slug={p.slug} href={amazonHref(p, src)} src={src} big />
          <AmazonDisclosure />
        </div>
        <p className="text-muted" style={{ fontSize: 13, marginTop: 18 }}>
          Questions before buying?{" "}
          <a href={whatsapp(`Hi Billo, is ${p.name} good for my shop?`)} target="_blank" rel="noopener" className="font-bold text-brand">
            Ask us on WhatsApp
          </a>
          .
        </p>
      </section>
    </>
  );
}
