import Link from "next/link";
import { shopAcceptance } from "@/lib/legal/privacyAcceptance";
import { shownEmail } from "@/lib/auth/identity";
import { notFound } from "next/navigation";
import { Phone, Mail, MessageCircle, Crown, IndianRupee, ReceiptText, CalendarCheck, Wallet, Users, Ban } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { isBilloAdmin } from "@/lib/admin";
import { istDayStart, istDaysAgoStart, istDateKey, nowMs } from "@/lib/time";
import { ShopSetupCard } from "@/components/admin/ShopSetupCard";
import { ShopNotes } from "@/components/admin/ShopNotes";
import { normalizeFormat } from "@/lib/printing/billFormat";
import { BILL_LANGUAGES } from "@/lib/printing/billLabels";
import { LANGUAGES } from "@/lib/i18n/translations";
import { getTokenNumber } from "@/lib/billing/token";
import { getEntitlements } from "@/lib/subscription/service";
import { loadFleet, STAGE_TONE, PLAN_TONE, dayLabel } from "@/lib/admin/fleet";
import type { ReceiptData } from "@/lib/printing/types";
import { Page, PageHeader, Card, Kpi, Bars, Meter, Badge, Avatar, Health, CheckRow, inr, ago } from "@/components/admin/ui";

export const dynamic = "force-dynamic";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "setup", label: "Setup & printer" },
  { id: "bills", label: "Bills" },
  { id: "products", label: "Products" },
  { id: "staff", label: "Staff" },
  { id: "activity", label: "Activity & notes" },
] as const;
type Tab = (typeof TABS)[number]["id"];

const ACTION: Record<string, { label: string; color: string }> = {
  SUPPORT_NOTE: { label: "Support note", color: "#f59e0b" },
  APP_INSTALLED: { label: "Installed the app", color: "#16a34a" },
  APP_RATING: { label: "Rated the app", color: "#eab308" },
  APP_RATING_SKIPPED: { label: "Skipped rating", color: "#94a3b8" },
  PRINT_ISSUE: { label: "Printing problem", color: "#dc2626" },
  PRODUCT_CREATED: { label: "Added a product", color: "#0f766e" },
  PRODUCT_DELETED: { label: "Removed a product", color: "#94a3b8" },
  PRODUCT_PRICE_CHANGED: { label: "Changed a price", color: "#0f766e" },
  STAFF_ADDED: { label: "Added a staff login", color: "#6d28d9" },
  STAFF_PASSWORD_RESET: { label: "Reset a staff password", color: "#6d28d9" },
  PASSWORD_CHANGED: { label: "Changed own password", color: "#6d28d9" },
  SETTINGS_UPDATED: { label: "Changed settings", color: "#2563eb" },
  SHIFT_OPENED: { label: "Opened a shift", color: "#2563eb" },
  SHIFT_CLOSED: { label: "Closed a shift", color: "#2563eb" },
  DAY_CLOSED: { label: "Closed the day", color: "#2563eb" },
  BILL_REPRINTED: { label: "Reprinted a bill", color: "#64748b" },
  BILL_CANCELLED: { label: "Cancelled a bill", color: "#dc2626" },
  BILL_REFUNDED: { label: "Refunded a bill", color: "#dc2626" },
  EXPENSE_CREATED: { label: "Added an expense", color: "#64748b" },
  CUSTOMER_UPDATED: { label: "Updated a customer", color: "#64748b" },
  CUSTOMER_DELETED: { label: "Deleted a customer", color: "#64748b" },
  CREDIT_PAYMENT_RECEIVED: { label: "Udhaari payment received", color: "#16a34a" },
};

/** One shop in full, split into tabs: overview, setup & printer, bills, products, staff, activity & support notes. */
export default async function AdminShopPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const session = await requireSession();
  if (!isBilloAdmin(session.email)) notFound();
  const { id } = await params;
  const tabParam = (await searchParams).tab;
  const tab: Tab = TABS.some((t) => t.id === tabParam) ? (tabParam as Tab) : "overview";

  const shop = await prisma.business.findUnique({
    where: { id },
    select: {
      id: true, name: true, city: true, state: true, address: true, phone: true, email: true, gstin: true, gstEnabled: true, language: true, kitchenEnabled: true, createdAt: true,
      staff: { orderBy: { createdAt: "asc" }, select: { id: true, role: true, status: true, createdAt: true, lastSeenAt: true, lastSeenPath: true, user: { select: { id: true, name: true, email: true, phone: true } } } },
      _count: { select: { customers: true, products: true, invoices: true, expenses: true } },
    },
  });
  if (!shop) notFound();

  const live = { businessId: id, status: { notIn: ["CANCELLED", "REFUNDED"] as ("CANCELLED" | "REFUNDED")[] } };
  const d7 = istDaysAgoStart(6);
  const d30 = istDaysAgoStart(29);
  const today = istDayStart();
  const now = nowMs();
  const ownerUserIds = shop.staff.filter((s) => s.role === "OWNER").map((s) => s.user.id);

  const [fleet, ent, allTime, todayAgg, wAgg, mAgg, cancelled, credit, expenses30, pay30, top30, daily, outlets, notes] = await Promise.all([
    loadFleet(),
    getEntitlements(id).catch(() => null),
    prisma.invoice.aggregate({ where: live, _sum: { grandTotal: true }, _count: { _all: true }, _min: { createdAt: true } }),
    prisma.invoice.aggregate({ where: { ...live, createdAt: { gte: today } }, _sum: { grandTotal: true }, _count: { _all: true } }),
    prisma.invoice.aggregate({ where: { ...live, createdAt: { gte: d7 } }, _sum: { grandTotal: true }, _count: { _all: true } }),
    prisma.invoice.aggregate({ where: { ...live, createdAt: { gte: d30 } }, _sum: { grandTotal: true }, _count: { _all: true } }),
    prisma.invoice.count({ where: { businessId: id, status: { in: ["CANCELLED", "REFUNDED"] } } }),
    prisma.customer.aggregate({ where: { businessId: id }, _sum: { outstandingBalance: true } }),
    prisma.expense.aggregate({ where: { businessId: id, date: { gte: d30 } }, _sum: { amount: true } }),
    prisma.payment.groupBy({ by: ["method"], where: { invoice: { ...live, createdAt: { gte: d30 } } }, _sum: { amount: true }, _count: { _all: true } }),
    prisma.invoiceItem.groupBy({ by: ["productName"], where: { invoice: { ...live, createdAt: { gte: d30 } } }, _sum: { quantity: true, lineTotal: true }, orderBy: { _sum: { lineTotal: "desc" } }, take: 8 }),
    prisma.invoice.findMany({ where: { ...live, createdAt: { gte: d30 } }, select: { createdAt: true, grandTotal: true }, take: 50_000 }),
    ownerUserIds.length
      ? prisma.business.findMany({ where: { id: { not: id }, staff: { some: { userId: { in: ownerUserIds }, role: "OWNER" } } }, select: { id: true, name: true, city: true } })
      : Promise.resolve([]),
    prisma.auditLog.findMany({ where: { businessId: id, action: "SUPPORT_NOTE" }, orderBy: { createdAt: "desc" }, take: 5, select: { id: true, createdAt: true, metadata: true } }),
  ]);
  const row = fleet.shops.find((s) => s.id === id);

  const byDay = new Map<string, { n: number; s: number }>();
  for (let i = 29; i >= 0; i--) byDay.set(istDateKey(istDaysAgoStart(i)), { n: 0, s: 0 });
  for (const d of daily) {
    const x = byDay.get(istDateKey(d.createdAt));
    if (x) { x.n += 1; x.s += Number(d.grandTotal); }
  }
  const days = [...byDay.entries()];
  const allSales = Number(allTime._sum.grandTotal ?? 0);
  const allBills = allTime._count._all;
  const payTotal = pay30.reduce((a, p) => a + Number(p._sum.amount ?? 0), 0);
  const owner = shop.staff.find((s) => s.role === "OWNER")?.user;
  const privacy = await shopAcceptance(shop.id).catch(() => null);
  const phone = (shop.phone ?? owner?.phone ?? "").replace(/\D/g, "");
  const waPhone = phone.length === 10 ? `91${phone}` : phone;
  const fmt = (d?: Date | null, time = true) =>
    d ? d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", ...(time ? { hour: "numeric", minute: "2-digit" } : {}) }) : "—";

  const setup = [
    { ok: (row?.products ?? 0) > 0, label: `Products added (${shop._count.products})` },
    { ok: allBills > 0, label: allBills ? `First bill on ${fmt(allTime._min.createdAt, false)}` : "First bill made" },
    { ok: Boolean(row?.printer?.bluetooth), label: row?.printer?.bluetooth ? `Printer connected (${row.printer.bluetooth})` : "Bluetooth printer connected" },
    { ok: (row?.devices ?? 0) > 0, label: row?.devices ? `App installed on ${row.devices} device${row.devices > 1 ? "s" : ""}` : "App installed" },
    { ok: Boolean(shop.phone), label: "Shop mobile number added" },
    { ok: shop.staff.length > 1, label: shop.staff.length > 1 ? `${shop.staff.length - 1} staff login${shop.staff.length > 2 ? "s" : ""} added` : "Staff logins added" },
    { ok: Boolean(row?.printer?.logo), label: "Logo on bill" },
  ];

  return (
    <Page>
      <PageHeader title="" crumbs={[{ href: "/admin/shops", label: "Shops" }, { label: shop.name }]} />
      <div className="adm-card adm-hero" style={{ marginTop: -14 }}>
        <Avatar name={shop.name} />
        <div className="adm-hero-t">
          <h1>{shop.name}</h1>
          <p>
            {[shop.address, shop.city, shop.state].filter(Boolean).join(", ") || "No address"} · Joined {fmt(shop.createdAt, false)} ({ago(shop.createdAt, now)})
          </p>
          <p>
            {owner ? <>Owner <b style={{ color: "var(--a-ink)" }}>{owner.name}</b>{shownEmail(owner.email) ? ` · ${owner.email}` : ""}{owner.phone ? ` · ${owner.phone}` : ""}</> : "No owner"}
            {" · "}
            {privacy ? <>Privacy policy accepted {fmt(privacy.at, false)}{privacy.name ? ` by ${privacy.name}` : ""}</> : <>Privacy policy not accepted</>}
          </p>
          <div className="adm-hero-badges">
            {row && <Badge tone={STAGE_TONE[row.stage]} dot>{row.stage}</Badge>}
            {row && <Badge tone={PLAN_TONE[row.plan.kind]}><Crown style={{ width: 12, height: 12 }} /> {row.plan.name}{row.plan.endDate && row.plan.kind !== "Free" ? ` · till ${fmt(row.plan.endDate, false)}` : ""}</Badge>}
            {row && <Badge tone="gray">Health <Health score={row.health} /></Badge>}
            <Badge tone="gray">{LANGUAGES.find((l) => l.code === shop.language)?.label ?? shop.language}</Badge>
            {shop.gstEnabled && shop.gstin && <Badge tone="gray">GSTIN {shop.gstin}</Badge>}
            {shop.kitchenEnabled && <Badge tone="teal">Kitchen screen on</Badge>}
          </div>
        </div>
        <div className="adm-actions">
          {waPhone && <a href={`https://wa.me/${waPhone}`} target="_blank" rel="noopener" className="adm-btn wa"><MessageCircle /> WhatsApp</a>}
          {phone && <a href={`tel:${phone}`} className="adm-btn"><Phone /> Call</a>}
          {owner && shownEmail(owner.email) && <a href={`mailto:${owner.email}`} className="adm-btn"><Mail /> Email</a>}
          <Link href={`/admin/subscriptions?q=${encodeURIComponent(shop.name)}`} className="adm-btn"><Crown /> Plan</Link>
        </div>
      </div>

      {outlets.length > 0 && (
        <p className="adm-sub" style={{ marginTop: 10 }}>
          Other outlets of this owner:{" "}
          {outlets.map((o, i) => (
            <span key={o.id}>{i > 0 && ", "}<Link href={`/admin/shops/${o.id}`} className="adm-card-link">{o.name}</Link></span>
          ))}
        </p>
      )}

      <nav className="adm-ptabs" aria-label="Shop sections">
        {TABS.map((t) => (
          <Link key={t.id} href={`/admin/shops/${id}${t.id === "overview" ? "" : `?tab=${t.id}`}`} className={tab === t.id ? "on" : ""}>{t.label}</Link>
        ))}
      </nav>

      {tab === "overview" && (
        <div className="adm-stack">
          <div className="adm-kpis">
            <Kpi icon={IndianRupee} label="Billed all time" value={inr(allSales)} sub={`${allBills} bills · avg ${inr(allBills ? allSales / allBills : 0)}`} />
            <Kpi icon={CalendarCheck} label="Last 30 days" value={inr(Number(mAgg._sum.grandTotal ?? 0))} sub={`${mAgg._count._all} bills · ${row?.days30 ?? 0}/30 days used`} spark={days.map(([, x]) => x.s)} />
            <Kpi icon={ReceiptText} label="Last 7 days" value={inr(Number(wAgg._sum.grandTotal ?? 0))} delta={row ? { now: row.wSales, before: row.pwSales } : undefined} sub={`${wAgg._count._all} bills · vs prev 7 days`} />
            <Kpi icon={IndianRupee} label="Today" value={inr(Number(todayAgg._sum.grandTotal ?? 0))} sub={`${todayAgg._count._all} bills · last ${ago(row?.lastBillAt, now)}`} />
            <Kpi icon={Wallet} label="Udhaari pending" value={inr(Number(credit._sum.outstandingBalance ?? 0))} sub={`${shop._count.customers} customers`} />
            <Kpi icon={Wallet} label="Expenses (30 days)" value={inr(Number(expenses30._sum.amount ?? 0))} sub={`${shop._count.expenses} entries total`} />
            <Kpi icon={Ban} label="Cancelled / refunded" value={cancelled} sub={allBills ? `${Math.round((cancelled / (allBills + cancelled)) * 100)}% of bills` : undefined} />
            <Kpi icon={Users} label="Logins" value={shop.staff.length} sub={`last seen ${ago(row?.lastSeenAt, now)}`} />
          </div>

          <div className="adm-grid adm-g21">
            <Card title="Daily sales" subtitle="Last 30 days, India time">
              <Bars data={days.map(([k, x]) => ({ label: dayLabel(k), value: x.s, extra: `${x.n} bills` }))} format={inr} first={dayLabel(days[0]?.[0] ?? "")} />
            </Card>
            <Card title="Setup checklist" subtitle={`${setup.filter((s) => s.ok).length} of ${setup.length} done`}>
              {setup.map((s) => <CheckRow key={s.label} ok={s.ok}>{s.label}</CheckRow>)}
            </Card>
          </div>

          <div className="adm-grid adm-g3">
            <Card title="How customers paid" subtitle="Last 30 days">
              {pay30.length === 0 ? <p className="adm-empty">No payments yet.</p> : pay30
                .sort((a, b) => Number(b._sum.amount ?? 0) - Number(a._sum.amount ?? 0))
                .map((p) => <Meter key={p.method} label={p.method} value={Number(p._sum.amount ?? 0)} total={payTotal} right={`${inr(Number(p._sum.amount ?? 0))} · ${payTotal ? Math.round((Number(p._sum.amount ?? 0) / payTotal) * 100) : 0}%`} />)}
            </Card>
            <Card title="Top items" subtitle="Last 30 days">
              {top30.length === 0 ? <p className="adm-empty">No sales yet.</p> : (
                <ul className="adm-list">
                  {top30.map((t) => (
                    <li key={t.productName}>
                      <span className="grow"><b>{t.productName}</b><small>{Number(t._sum.quantity ?? 0)} sold</small></span>
                      <span style={{ fontWeight: 800 }} className="num">{inr(Number(t._sum.lineTotal ?? 0))}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card title="Support notes" subtitle="Calls, issues and fixes by the Billo team" action={<Link href={`/admin/shops/${id}?tab=activity`} className="adm-card-link">All activity</Link>}>
              {notes.length > 0 && (
                <div style={{ display: "grid", gap: 8, marginBottom: 12 }}>
                  {notes.slice(0, 3).map((n) => {
                    const m = (n.metadata ?? {}) as { text?: string; kind?: string; by?: string };
                    return <div key={n.id} className="adm-note">{m.text}<small>{m.kind ?? "NOTE"} · {m.by} · {ago(n.createdAt, now)}</small></div>;
                  })}
                </div>
              )}
              <ShopNotes shopId={id} />
            </Card>
          </div>
        </div>
      )}

      {tab === "setup" && <SetupTab id={id} shop={shop} ent={ent} />}
      {tab === "bills" && <BillsTab id={id} total={shop._count.invoices} />}
      {tab === "products" && <ProductsTab id={id} total={shop._count.products} />}
      {tab === "staff" && (
        <Card title={`Staff & logins (${shop.staff.length})`} flush>
          <div className="adm-tw">
            <table className="adm-table" style={{ minWidth: 760 }}>
              <thead><tr><th>Name</th><th>Role</th><th>Email</th><th>Mobile</th><th>Status</th><th>Last seen</th><th>Added</th></tr></thead>
              <tbody>
                {shop.staff.map((s) => (
                  <tr key={s.id}>
                    <td style={{ fontWeight: 700 }}>{s.user.name}</td>
                    <td><Badge tone={s.role === "OWNER" ? "violet" : s.role === "KITCHEN" ? "amber" : "teal"}>{s.role}</Badge></td>
                    <td>{shownEmail(s.user.email) || <span className="muted">mobile login</span>}</td>
                    <td>{s.user.phone ?? "—"}</td>
                    <td><Badge tone={s.status === "ACTIVE" ? "green" : "gray"}>{s.status}</Badge></td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      {s.lastSeenAt && now - s.lastSeenAt.getTime() < 2 * 60_000 ? <span className="adm-live" style={{ fontWeight: 800, color: "var(--a-good)" }}><i /> Online</span> : ago(s.lastSeenAt, now)}
                      {s.lastSeenPath && <div className="muted">on {s.lastSeenPath}</div>}
                    </td>
                    <td style={{ whiteSpace: "nowrap" }}>{fmt(s.createdAt, false)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {tab === "activity" && <ActivityTab id={id} />}
    </Page>
  );
}

async function SetupTab({ id, shop, ent }: { id: string; shop: { name: string; address: string | null; city: string | null; phone: string | null; gstin: string | null; language: string; kitchenEnabled: boolean }; ent: Awaited<ReturnType<typeof getEntitlements>> | null }) {
  const [printer, lastInv, installs, printIssues] = await Promise.all([
    prisma.printer.findFirst({ where: { businessId: id, isDefault: true } }),
    prisma.invoice.findFirst({
      where: { businessId: id },
      orderBy: { createdAt: "desc" },
      include: { items: true, payments: true, staff: { select: { user: { select: { name: true } } } }, order: { select: { type: true, customer: { select: { name: true } } } } },
    }),
    prisma.auditLog.findMany({ where: { businessId: id, action: "APP_INSTALLED" }, orderBy: { createdAt: "desc" }, take: 10, select: { createdAt: true, metadata: true } }),
    prisma.auditLog.findMany({ where: { businessId: id, action: "PRINT_ISSUE" }, orderBy: { createdAt: "desc" }, take: 15, select: { createdAt: true, metadata: true, staff: { select: { user: { select: { name: true } } } } } }),
  ]);
  const billFormat = normalizeFormat((printer?.config as { billFormat?: unknown } | null)?.billFormat);
  const lastReceipt: ReceiptData | null = lastInv
    ? {
        businessName: shop.name,
        businessAddress: [shop.address, shop.city, shop.phone].filter(Boolean).join(", ") || undefined,
        gstin: shop.gstin ?? undefined,
        invoiceNumber: lastInv.invoiceNumber,
        tokenNumber: await getTokenNumber(id, lastInv.createdAt),
        copyLabel: lastInv.status === "CANCELLED" || lastInv.status === "REFUNDED" ? lastInv.status : undefined,
        createdAt: lastInv.createdAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "2-digit", year: "numeric", hour: "numeric", minute: "2-digit" }),
        cashierName: lastInv.staff?.user?.name ?? "",
        orderType: lastInv.order?.type === "DINE_IN" ? "DINE_IN" : "TAKEAWAY",
        customerName: lastInv.order?.customer?.name ?? undefined,
        lines: lastInv.items.map((i) => ({ name: i.productName, qty: Number(i.quantity), unitPrice: Number(i.unitPrice), total: Number(i.lineTotal) })),
        subtotal: Number(lastInv.subtotal),
        discountTotal: Number(lastInv.discountTotal),
        cgstTotal: Number(lastInv.cgstTotal),
        sgstTotal: Number(lastInv.sgstTotal),
        igstTotal: Number(lastInv.igstTotal),
        grandTotal: Number(lastInv.grandTotal),
        payments: lastInv.payments.map((p) => ({ method: p.method, amount: Number(p.amount) })),
      }
    : null;
  return (
    <ShopSetupCard
      printerType={printer?.type ?? null}
      bluetoothName={printer?.bluetoothDeviceName ?? null}
      format={billFormat}
      appLanguage={shop.language}
      appLanguageLabel={LANGUAGES.find((l) => l.code === shop.language)?.label ?? shop.language}
      billLanguageLabel={BILL_LANGUAGES.find((l) => l.id === billFormat.billLanguage)?.name ?? billFormat.billLanguage}
      kitchenEnabled={shop.kitchenEnabled}
      planName={ent ? `${ent.plan.name}${ent.status === "TRIAL" ? " (free trial)" : ""}${ent.endDate ? ` · till ${new Date(ent.endDate).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })}` : ""}` : "—"}
      lastReceipt={lastReceipt}
      installs={installs.map((i) => {
        const m = (i.metadata ?? {}) as { platform?: string; source?: string };
        return { platform: [m.platform, m.source === "playstore" ? "Play Store" : "Chrome install"].filter(Boolean).join(" · "), at: i.createdAt.toISOString() };
      })}
      printIssues={printIssues.map((p) => {
        const m = (p.metadata ?? {}) as { ok?: boolean; ms?: number; error?: string; deviceName?: string; bytes?: number; fast?: boolean };
        return { at: p.createdAt.toISOString(), ok: Boolean(m.ok), ms: Number(m.ms ?? 0), error: m.error ?? null, device: m.deviceName ?? null, by: p.staff?.user?.name ?? "", bytes: typeof m.bytes === "number" ? m.bytes : null, fast: m.fast === true };
      })}
    />
  );
}

async function BillsTab({ id, total }: { id: string; total: number }) {
  const bills = await prisma.invoice.findMany({
    where: { businessId: id },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true, invoiceNumber: true, createdAt: true, grandTotal: true, status: true,
      order: { select: { type: true, label: true } },
      staff: { select: { user: { select: { name: true } } } },
      items: { select: { productName: true, quantity: true } },
      payments: { select: { method: true, amount: true } },
    },
  });
  return (
    <Card title={`Recent bills`} subtitle={`Last ${bills.length} of ${total}`} flush>
      <div className="adm-tw">
        <table className="adm-table" style={{ minWidth: 960 }}>
          <thead><tr><th>Bill</th><th>When (IST)</th><th>Type</th><th>Items</th><th>Paid by</th><th>Cashier</th><th className="r">Total</th><th>Status</th></tr></thead>
          <tbody>
            {bills.length === 0 && <tr><td colSpan={8} className="adm-empty">No bills yet.</td></tr>}
            {bills.map((b) => (
              <tr key={b.id}>
                <td style={{ fontWeight: 700, whiteSpace: "nowrap" }}>{b.invoiceNumber}</td>
                <td style={{ whiteSpace: "nowrap" }}>{b.createdAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</td>
                <td style={{ whiteSpace: "nowrap" }}>{b.order?.type === "DINE_IN" ? "Dine-in" : "Takeaway"}{b.order?.label ? ` · ${b.order.label}` : ""}</td>
                <td className="muted" style={{ fontSize: 13 }}>{b.items.map((i) => `${Number(i.quantity)}× ${i.productName}`).join(", ")}</td>
                <td style={{ whiteSpace: "nowrap" }}>{b.payments.map((p) => `${p.method} ${inr(Number(p.amount))}`).join(" + ") || "—"}</td>
                <td style={{ whiteSpace: "nowrap" }}>{b.staff?.user?.name ?? "—"}</td>
                <td className="r num" style={{ fontWeight: 800 }}>{inr(Number(b.grandTotal))}</td>
                <td><Badge tone={b.status === "CANCELLED" || b.status === "REFUNDED" ? "red" : "green"}>{b.status}</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

async function ProductsTab({ id, total }: { id: string; total: number }) {
  const products = await prisma.product.findMany({
    where: { businessId: id },
    orderBy: [{ status: "asc" }, { name: "asc" }],
    select: { id: true, name: true, alias: true, sellingPrice: true, gstPercent: true, status: true, imageUrl: true, category: { select: { name: true } } },
    take: 1000,
  });
  return (
    <Card title={`Products (${total})`} flush>
      <div className="adm-tw">
        <table className="adm-table" style={{ minWidth: 620 }}>
          <thead><tr><th>Name</th><th>Category</th><th className="r">Price</th><th className="r">GST</th><th>Photo</th><th>Status</th></tr></thead>
          <tbody>
            {products.length === 0 && <tr><td colSpan={6} className="adm-empty">No products yet.</td></tr>}
            {products.map((p) => (
              <tr key={p.id}>
                <td><b>{p.name}</b>{p.alias && <div className="muted">{p.alias}</div>}</td>
                <td>{p.category?.name ?? "—"}</td>
                <td className="r num" style={{ fontWeight: 700 }}>{inr(Number(p.sellingPrice))}</td>
                <td className="r num">{Number(p.gstPercent)}%</td>
                <td>{p.imageUrl ? <Badge tone="teal">Yes</Badge> : <Badge tone="gray">No</Badge>}</td>
                <td><Badge tone={p.status === "ACTIVE" ? "green" : "gray"}>{p.status}</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

async function ActivityTab({ id }: { id: string }) {
  const [logs, subEvents] = await Promise.all([
    prisma.auditLog.findMany({
      where: { businessId: id, action: { notIn: ["BILL_CREATED"] } },
      orderBy: { createdAt: "desc" },
      take: 120,
      select: { id: true, action: true, entity: true, createdAt: true, metadata: true, staff: { select: { user: { select: { name: true } } } } },
    }),
    prisma.subscriptionEvent.findMany({ where: { businessId: id }, orderBy: { createdAt: "desc" }, take: 30 }),
  ]);
  const now = nowMs();
  type Ev = { id: string; at: Date; title: string; detail: string; color: string; note?: boolean };
  const events: Ev[] = [
    ...logs.map((l) => {
      const a = ACTION[l.action] ?? { label: l.action.replace(/_/g, " ").toLowerCase().replace(/^./, (c) => c.toUpperCase()), color: "#94a3b8" };
      const m = (l.metadata ?? {}) as Record<string, unknown>;
      let detail = l.staff?.user?.name ?? "";
      if (l.action === "SUPPORT_NOTE") detail = `${String(m.kind ?? "NOTE")} · by ${String(m.by ?? "Billo team")} — ${String(m.text ?? "")}`;
      else if (l.action === "PRINT_ISSUE") detail = `${m.ok ? `Slow (${Math.round(Number(m.ms ?? 0) / 100) / 10}s)` : "Failed"}${m.error ? ` · ${String(m.error)}` : ""}${m.deviceName ? ` · ${String(m.deviceName)}` : ""}${detail ? ` · ${detail}` : ""}`;
      else if (l.action === "APP_RATING") detail = `${Number(m.stars ?? 0)} / 5 stars${detail ? ` · ${detail}` : ""}`;
      else if (l.action === "APP_INSTALLED") detail = [m.platform, m.source === "playstore" ? "Play Store" : "Chrome"].filter(Boolean).join(" · ");
      return { id: l.id, at: l.createdAt, title: a.label, detail, color: a.color, note: l.action === "SUPPORT_NOTE" };
    }),
    ...subEvents.map((e) => ({
      id: e.id,
      at: e.createdAt,
      title: `Plan: ${e.type.replace(/_/g, " ").toLowerCase()}`,
      detail: [e.fromPlan && e.toPlan ? `${e.fromPlan} → ${e.toPlan}` : e.toPlan ?? "", e.reason ?? "", e.actorEmail ? "by Billo team" : ""].filter(Boolean).join(" · "),
      color: "#6d28d9",
    })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());

  return (
    <div className="adm-grid adm-g21">
      <Card title="Timeline" subtitle="Everything this shop (and the Billo team) did — newest first. Bills are on the Bills tab.">
        {events.length === 0 ? <p className="adm-empty">No activity yet.</p> : (
          <ul className="adm-tl">
            {events.map((e) => (
              <li key={e.id}>
                <span className="pt" style={{ background: e.color }} />
                <b>{e.title}</b>
                {e.detail && <span style={{ color: e.note ? "#92400e" : "var(--a-ink-2)" }}> — {e.detail}</span>}
                <small>{e.at.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })} · {ago(e.at, now)}</small>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <div className="adm-stack">
        <Card title="Add a support note" subtitle="Only the Billo team sees these">
          <ShopNotes shopId={id} />
        </Card>
        <Card title="Legend">
          <div className="adm-chips">
            <Badge tone="amber">Support note</Badge><Badge tone="red">Printing problem</Badge><Badge tone="green">App installed</Badge><Badge tone="violet">Plan change</Badge><Badge tone="blue">Settings / shifts</Badge>
          </div>
          <p className="adm-foot" style={{ marginTop: 12 }}>App installs and printer problems are reported by the app automatically.</p>
        </Card>
      </div>
    </div>
  );
}
