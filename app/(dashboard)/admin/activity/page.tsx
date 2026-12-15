import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { isBilloAdmin } from "@/lib/admin";
import { nowMs } from "@/lib/time";
import { Page, PageHeader, Card, Badge, Pills, ShopCell, ago, type Tone } from "@/components/admin/ui";

export const dynamic = "force-dynamic";

const GROUPS: Record<string, { label: string; actions: string[]; tone: Tone }> = {
  support: { label: "Support notes", actions: ["SUPPORT_NOTE"], tone: "amber" },
  app: { label: "Installs & ratings", actions: ["APP_INSTALLED", "APP_RATING"], tone: "green" },
  printing: { label: "Printing", actions: ["PRINT_ISSUE", "BILL_REPRINTED"], tone: "red" },
  menu: { label: "Products", actions: ["PRODUCT_CREATED", "PRODUCT_DELETED", "PRODUCT_PRICE_CHANGED"], tone: "teal" },
  staff: { label: "Staff", actions: ["STAFF_ADDED", "STAFF_PASSWORD_RESET"], tone: "violet" },
  money: { label: "Bills & money", actions: ["BILL_CANCELLED", "BILL_REFUNDED", "CREDIT_PAYMENT_RECEIVED", "EXPENSE_CREATED", "DAY_CLOSED", "SHIFT_OPENED", "SHIFT_CLOSED"], tone: "blue" },
  settings: { label: "Settings", actions: ["SETTINGS_UPDATED", "CUSTOMER_UPDATED", "CUSTOMER_DELETED"], tone: "gray" },
};
const toneOf = (action: string): Tone => Object.values(GROUPS).find((g) => g.actions.includes(action))?.tone ?? "gray";
const nice = (a: string) => a.replace(/_/g, " ").toLowerCase().replace(/^./, (c) => c.toUpperCase());

/** Everything happening across all shops (except individual bills) — newest first, filterable. */
export default async function AdminActivityPage({ searchParams }: { searchParams: Promise<{ g?: string; q?: string }> }) {
  const session = await requireSession();
  if (!isBilloAdmin(session.email)) notFound();
  const sp = await searchParams;
  const g = sp.g && GROUPS[sp.g] ? sp.g : "";
  const q = (sp.q ?? "").trim();
  const now = nowMs();

  const logs = await prisma.auditLog.findMany({
    where: {
      action: g ? { in: GROUPS[g].actions } : { notIn: ["BILL_CREATED", "APP_RATING_SKIPPED"] },
      ...(q ? { business: { name: { contains: q, mode: "insensitive" } } } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 300,
    select: { id: true, action: true, createdAt: true, metadata: true, business: { select: { id: true, name: true, city: true } }, staff: { select: { role: true, user: { select: { name: true } } } } },
  });

  const detail = (action: string, meta: unknown) => {
    const m = (meta ?? {}) as Record<string, unknown>;
    if (action === "SUPPORT_NOTE") return `${String(m.kind ?? "NOTE")} · ${String(m.by ?? "")}: ${String(m.text ?? "")}`;
    if (action === "PRINT_ISSUE") return `${m.ok ? `slow ${Math.round(Number(m.ms ?? 0) / 100) / 10}s` : "failed"}${m.error ? ` · ${String(m.error)}` : ""}${m.deviceName ? ` · ${String(m.deviceName)}` : ""}`;
    if (action === "APP_RATING") return `${Number(m.stars ?? 0)} / 5 stars`;
    if (action === "APP_INSTALLED") return [m.platform, m.source === "playstore" ? "Play Store" : "Chrome"].filter(Boolean).join(" · ");
    if (typeof m.name === "string") return m.name;
    return "";
  };

  const link = (over: Record<string, string>) => {
    const p = new URLSearchParams({ ...(g ? { g } : {}), ...(q ? { q } : {}), ...over });
    for (const [k, v] of [...p.entries()]) if (!v) p.delete(k);
    return `/admin/activity${p.toString() ? `?${p}` : ""}`;
  };

  return (
    <Page>
      <PageHeader title="Activity log" subtitle="What's happening across every shop — newest first (individual bills are left out)." />
      <Card flush>
        <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 12, borderBottom: "1px solid var(--a-line)" }}>
          <form action="/admin/activity" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {g && <input type="hidden" name="g" value={g} />}
            <input name="q" defaultValue={q} placeholder="Filter by shop name" className="adm-input" style={{ flex: 1, minWidth: 200 }} aria-label="Shop name" />
            <button className="adm-btn primary" type="submit">Filter</button>
          </form>
          <Pills items={[{ href: link({ g: "" }), label: "Everything", on: !g }, ...Object.entries(GROUPS).map(([k, v]) => ({ href: link({ g: k }), label: v.label, on: g === k }))]} />
        </div>
        <div className="adm-tw">
          <table className="adm-table" style={{ minWidth: 820 }}>
            <thead><tr><th>When</th><th>Shop</th><th>What</th><th>Details</th><th>By</th></tr></thead>
            <tbody>
              {logs.length === 0 && <tr><td colSpan={5} className="adm-empty">Nothing here yet.</td></tr>}
              {logs.map((l) => (
                <tr key={l.id}>
                  <td style={{ whiteSpace: "nowrap" }}><b>{ago(l.createdAt, now)}</b><div className="muted">{l.createdAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</div></td>
                  <td><ShopCell id={l.business.id} name={l.business.name} sub={l.business.city ?? undefined} /></td>
                  <td><Badge tone={toneOf(l.action)}>{l.action === "SUPPORT_NOTE" ? "Support note" : nice(l.action)}</Badge></td>
                  <td style={{ maxWidth: 380, color: "var(--a-ink-2)" }}>{detail(l.action, l.metadata) || <span className="muted">—</span>}</td>
                  <td style={{ whiteSpace: "nowrap" }}>{l.action === "SUPPORT_NOTE" ? <Badge tone="amber">Billo team</Badge> : l.staff ? <>{l.staff.user.name}<div className="muted">{l.staff.role.toLowerCase()}</div></> : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <p className="adm-foot">Showing the latest {logs.length}. Open a shop for its full timeline. <Link href="/admin/support" className="adm-card-link">Support center <ChevronRight className="inline h-4 w-4 shrink-0 align-[-3px]" strokeWidth={3} aria-hidden /></Link></p>
    </Page>
  );
}

// ih