import { notFound, redirect } from "next/navigation";
import { UnauthenticatedError } from "@/lib/auth";
import { requireBilloAdmin } from "@/lib/subscription/adminGuard";
import { prisma } from "@/lib/db/prisma";
import { istDaysAgoStart } from "@/lib/time";
import { PRINTERS } from "@/lib/marketing/printers";
import { Page, PageHeader, Card } from "@/components/admin/ui";

export const dynamic = "force-dynamic";

/** Printer recommendations: taps on "Check price on Amazon" (last 30 days). Orders/earnings live in Amazon's report. */
export default async function AdminPrintersPage() {
  try {
    await requireBilloAdmin();
  } catch (err) {
    if (err instanceof UnauthenticatedError) redirect("/login");
    notFound();
  }

  const since = istDaysAgoStart(29);
  const clicks = await prisma.affiliateClick.findMany({
    where: { createdAt: { gte: since } },
    select: { printerSlug: true, src: true, businessId: true },
  });

  const appShops = new Set(clicks.filter((c) => c.src === "app" && c.businessId).map((c) => c.businessId)).size;
  const rows = PRINTERS.map((p) => {
    const mine = clicks.filter((c) => c.printerSlug === p.slug);
    return {
      slug: p.slug,
      name: p.name,
      web: mine.filter((c) => c.src === "web").length,
      app: mine.filter((c) => c.src === "app").length,
    };
  });

  const box = (label: string, value: number) => (
    <Card>
      <p style={{ fontSize: 12, fontWeight: 800, color: "#5b6766", margin: 0 }}>{label}</p>
      <p style={{ fontSize: 28, fontWeight: 900, margin: "4px 0 0" }}>{value}</p>
    </Card>
  );

  return (
    <Page>
      <PageHeader
        crumbs={[{ href: "/admin", label: "Admin" }, { label: "Printers" }]}
        title="Printer referrals"
        subtitle="Taps on Check price on Amazon · last 30 days"
      />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
        {box("TOTAL CLICKS", clicks.length)}
        {box("FROM WEBSITE", clicks.filter((c) => c.src === "web").length)}
        {box("FROM APP", clicks.filter((c) => c.src === "app").length)}
        {box("SHOPS FROM APP", appShops)}
      </div>
      <div style={{ marginTop: 16 }}>
        <Card>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
            <thead>
              <tr style={{ textAlign: "left", color: "#5b6766", fontSize: 12 }}>
                <th style={{ padding: 8 }}>PRINTER</th>
                <th style={{ padding: 8 }}>WEBSITE</th>
                <th style={{ padding: 8 }}>APP</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.slug} style={{ borderTop: "1px solid #eee" }}>
                  <td style={{ padding: 8, fontWeight: 700 }}>{r.name}</td>
                  <td style={{ padding: 8 }}>{r.web}</td>
                  <td style={{ padding: 8 }}>{r.app}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
      <p style={{ marginTop: 14, fontSize: 13, color: "#5b6766" }}>
        Orders and earnings: see the Amazon Associates report (Reports → by tracking ID). Amazon does not tell us who bought.
      </p>
    </Page>
  );
}
