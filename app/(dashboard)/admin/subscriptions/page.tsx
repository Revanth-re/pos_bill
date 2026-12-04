import { SUBSCRIPTIONS_ON } from "@/lib/subscription/flag";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { isBilloAdmin } from "@/lib/admin";
import { IndianRupee, Wallet, Crown, AlertTriangle } from "lucide-react";
import { fmtIST } from "@/components/admin/AdminNav";
import { Page, PageHeader, Kpi } from "@/components/admin/ui";
import { listPlans } from "@/lib/subscription/service";
import { isSubscriptionLive, priceFor } from "@/lib/subscription/core";
import { PlansEditor } from "./PlansEditor";
import { SubActions } from "./SubActions";

export const dynamic = "force-dynamic";
const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");

/** Billo team: plans, prices, limits, features and every shop's subscription. */
export default async function AdminSubscriptionsPage({ searchParams }: { searchParams: Promise<{ q?: string; show?: string }> }) {
  const session = await requireSession();
  if (!isBilloAdmin(session.email)) notFound();
  const { q = "", show = "all" } = await searchParams;
  const term = q.trim();
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

  const [plans, subs, totalBusinesses, paidAgg, monthAgg, failed, okCount] = await Promise.all([
    listPlans({ includeInactive: true }),
    prisma.businessSubscription.findMany({
      where: term ? { business: { OR: [{ name: { contains: term, mode: "insensitive" } }, { phone: { contains: term } }, { email: { contains: term, mode: "insensitive" } }, { city: { contains: term, mode: "insensitive" } }] } } : {},
      include: { business: { select: { id: true, name: true, city: true, phone: true } }, plan: true, payments: { where: { status: "PAID" }, orderBy: { paidAt: "desc" }, take: 1 } },
      orderBy: { updatedAt: "desc" },
      take: 400,
    }),
    prisma.business.count(),
    prisma.subscriptionPayment.aggregate({ where: { status: "PAID" }, _sum: { amount: true } }),
    prisma.subscriptionPayment.aggregate({ where: { status: "PAID", paidAt: { gte: monthStart } }, _sum: { amount: true } }),
    prisma.subscriptionPayment.count({ where: { status: "FAILED" } }),
    prisma.subscriptionPayment.count({ where: { status: "PAID" } }),
  ]);

  // Counts by the plan each shop really has now (ended plans count as the fallback).
  const fallback = plans.find((p) => p.isFallback);
  const byPlan = new Map<string, number>();
  let active = 0, expired = 0, trials = 0, mrr = 0;
  for (const s of subs) {
    const live = isSubscriptionLive(s, now);
    const pid = live ? s.planId : fallback?.id ?? s.planId;
    byPlan.set(pid, (byPlan.get(pid) ?? 0) + 1);
    if (!s.plan.isFallback) {
      if (live && s.status === "TRIAL") trials++;
      else if (live) {
        active++;
        if (s.status !== "CANCELLED" && s.billingCycle) mrr += s.billingCycle === "ANNUAL" ? priceFor(s.plan, "ANNUAL") / 12 : priceFor(s.plan, "MONTHLY");
      } else expired++;
    }
  }
  const withoutRow = term ? 0 : Math.max(0, totalBusinesses - subs.length);
  if (fallback) byPlan.set(fallback.id, (byPlan.get(fallback.id) ?? 0) + withoutRow);

  const rows = subs.filter((s) => {
    const live = isSubscriptionLive(s, now);
    if (show === "expired") return !live && !s.plan.isFallback;
    if (show === "paid") return live && !s.plan.isFallback && s.status !== "TRIAL";
    if (show === "trial") return live && s.status === "TRIAL";
    return true;
  });

  return (
    <Page>
      <PageHeader title="Subscriptions" subtitle={`Plans, prices, revenue and every shop's subscription · ${totalBusinesses} businesses`} />
      {!SUBSCRIPTIONS_ON && (
        <div className="adm-alert amber" style={{ marginBottom: 16 }}>
          <span>
            <b>Plans are switched OFF for shops.</b> Every shop gets every feature free, and the app and website show no plans, prices or payments.
            You can still set up plans here. To go live, set <code>NEXT_PUBLIC_SUBSCRIPTIONS_ENABLED=true</code> in Vercel and redeploy.
          </span>
        </div>
      )}
      <div className="adm-kpis" style={{ marginBottom: 16 }}>
        <Kpi icon={IndianRupee} label="MRR (projected)" value={inr(mrr)} sub={`ARR ${inr(mrr * 12)}`} />
        <Kpi icon={Wallet} label="Collected this month" value={inr((monthAgg._sum.amount ?? 0) / 100)} sub={`all time ${inr((paidAgg._sum.amount ?? 0) / 100)} · ${okCount} payments`} />
        <Kpi icon={Crown} label="Active paid" value={active} sub={`${trials} on free trial · ${expired} expired`} />
        <Kpi icon={AlertTriangle} label="Failed payments" value={failed} sub="all time" href="/admin/support#risk" />
      </div>
      <div className="adm-kpis" style={{ marginBottom: 16 }}>
        {plans.map((p) => <Kpi key={p.id} label={`${p.name} plan`} value={byPlan.get(p.id) ?? 0} sub={p.isActive ? `${totalBusinesses ? Math.round(((byPlan.get(p.id) ?? 0) / totalBusinesses) * 100) : 0}% of shops` : "hidden plan"} />)}
      </div>

      <PlansEditor plans={plans} />

      <section className="adm-card" style={{ padding: 18, marginTop: 16 }}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 style={{ fontSize: 15, fontWeight: 800, margin: 0 }}>Customer subscriptions</h2>
          <form className="flex flex-wrap gap-2">
            <input name="q" defaultValue={q} placeholder="Search shop, phone, email, city" className="adm-input" style={{ width: 260 }} />
            <select name="show" defaultValue={show} className="adm-input">
              <option value="all">All</option><option value="paid">Paid active</option><option value="trial">Free trial</option><option value="expired">Expired</option>
            </select>
            <button className="adm-btn primary">Search</button>
          </form>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="adm-table" style={{ minWidth: 900 }}>
            <thead><tr><th>Shop</th><th>Plan</th><th>Cycle</th><th>Status</th><th>Ends</th><th>Last payment</th><th>Actions</th></tr></thead>
            <tbody>
              {rows.map((s) => {
                const live = isSubscriptionLive(s, now);
                const days = s.endDate ? Math.ceil((s.endDate.getTime() - now.getTime()) / 86_400_000) : null;
                const status = !live && !s.plan.isFallback ? "Expired → Free" : s.status === "TRIAL" ? "Free trial" : s.status === "CANCELLED" ? "Cancelled" : days !== null && days <= 7 ? `Ends in ${days}d` : "Active";
                const cls = status.startsWith("Expired") ? "bg-red-100 text-red-800" : status.startsWith("Ends") || status === "Cancelled" ? "bg-amber-100 text-amber-900" : status === "Free trial" ? "bg-sky-100 text-sky-800" : "bg-green-100 text-green-800";
                const last = s.payments[0];
                return (
                  <tr key={s.id}>
                    <td><Link href={`/admin/shops/${s.business.id}`} className="font-bold text-ink hover:underline">{s.business.name}</Link><br /><span className="text-xs text-muted">{s.business.city ?? s.business.phone ?? ""}</span></td>
                    <td>{s.plan.name}</td>
                    <td>{s.billingCycle === "ANNUAL" ? "Annual" : s.billingCycle === "MONTHLY" ? "Monthly" : "—"}</td>
                    <td><span className={`rounded-full px-2 py-0.5 text-xs font-bold ${cls}`}>{status}</span></td>
                    <td>{!s.endDate && !s.plan.isFallback ? <b>Lifetime</b> : fmtIST(s.endDate, false)}</td>
                    <td>{last ? `${inr(last.amount / 100)} · ${fmtIST(last.paidAt, false)}` : "—"}</td>
                    <td><SubActions businessId={s.business.id} shopName={s.business.name} plans={plans.map((p) => ({ slug: p.slug, name: p.name }))} /></td>
                  </tr>
                );
              })}
              {rows.length === 0 && <tr><td colSpan={7} className="py-6 text-center text-muted">No shops match.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </Page>
  );
}
