import { prisma } from "@/lib/db/prisma";
import { istDayStart, istDaysAgoStart, istDateKey, nowMs } from "@/lib/time";
import { listPlans } from "@/lib/subscription/service";
import { isSubscriptionLive, priceFor } from "@/lib/subscription/core";

/**
 * Everything the Billo admin console needs about every shop, in one pass:
 * usage, plan, app installs, ratings, printing problems, setup progress and a health score.
 */

export type Stage = "Onboarding" | "Active today" | "This week" | "Slipping" | "Inactive";
export type PlanKind = "Free" | "Trial" | "Paid" | "Expired";

export interface ShopRow {
  id: string;
  name: string;
  city: string | null;
  state: string | null;
  phone: string | null;
  language: string;
  createdAt: Date;
  kitchenEnabled: boolean;
  gst: boolean;
  owner: { name: string; email: string; phone: string | null } | null;
  products: number;
  staff: number;
  customers: number;
  today: number;
  todaySales: number;
  w: number;
  wSales: number;
  pw: number;
  pwSales: number;
  m: number;
  mSales: number;
  days7: number;
  days30: number;
  lastBillAt: Date | null;
  allBills: number;
  allSales: number;
  devices: number;
  play: number;
  rating: number | null;
  printFails7: number;
  printSlow7: number;
  printer: { type: string; bluetooth: string | null; template: string | null; billLanguage: string | null; paper: string | null; logo: boolean } | null;
  plan: { name: string; kind: PlanKind; endDate: Date | null; cycle: string | null };
  lastSeenAt: Date | null;
  stage: Stage;
  health: number;
}

export interface Fleet {
  shops: ShopRow[];
  daily: { key: string; bills: number; sales: number; active: number; signups: number }[];
  online: { id: string; role: string; lastSeenAt: Date | null; lastSeenPath: string | null; name: string; businessId: string; businessName: string }[];
  active15: number;
  ratings: { avg: number; count: number };
  plans: { id: string; name: string; isFallback: boolean }[];
  mrr: number;
}

const LIVE = { status: { notIn: ["CANCELLED", "REFUNDED"] as ("CANCELLED" | "REFUNDED")[] } };

export async function loadFleet(): Promise<Fleet> {
  const now = nowMs();
  const today = istDayStart();
  const d7 = istDaysAgoStart(6);
  const d14 = istDaysAgoStart(13);
  const d30 = istDaysAgoStart(29);

  const [businesses, last, recent, installs, ratings, prints, printers, subs, plans, owners, seen, online, active15] = await Promise.all([
    prisma.business.findMany({
      select: {
        id: true, name: true, city: true, state: true, phone: true, language: true, createdAt: true, kitchenEnabled: true, gstEnabled: true, gstin: true,
        _count: { select: { staff: true, products: true, customers: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.invoice.groupBy({ by: ["businessId"], where: LIVE, _max: { createdAt: true }, _count: { _all: true }, _sum: { grandTotal: true } }),
    prisma.invoice.findMany({ where: { createdAt: { gte: d30 }, ...LIVE }, select: { businessId: true, createdAt: true, grandTotal: true }, take: 200_000 }),
    prisma.auditLog.findMany({ where: { action: "APP_INSTALLED" }, select: { businessId: true, metadata: true } }),
    prisma.auditLog.findMany({ where: { action: "APP_RATING" }, select: { businessId: true, metadata: true }, orderBy: { createdAt: "asc" } }),
    prisma.auditLog.findMany({ where: { action: "PRINT_ISSUE", createdAt: { gte: d7 } }, select: { businessId: true, metadata: true } }),
    prisma.printer.findMany({ where: { isDefault: true }, select: { businessId: true, type: true, bluetoothDeviceName: true, config: true } }),
    prisma.businessSubscription.findMany({ select: { businessId: true, planId: true, status: true, billingCycle: true, endDate: true, trialEndDate: true } }),
    listPlans({ includeInactive: true }),
    prisma.staff.findMany({
      where: { role: "OWNER" },
      orderBy: { createdAt: "asc" },
      select: { businessId: true, userId: true, business: { select: { createdAt: true } }, user: { select: { name: true, email: true, phone: true } } },
    }),
    prisma.staff.groupBy({ by: ["businessId"], _max: { lastSeenAt: true } }),
    prisma.staff.findMany({
      where: { lastSeenAt: { gte: new Date(now - 2 * 60_000) } },
      orderBy: { lastSeenAt: "desc" },
      select: { id: true, role: true, lastSeenAt: true, lastSeenPath: true, user: { select: { name: true } }, business: { select: { id: true, name: true } } },
    }),
    prisma.staff.count({ where: { lastSeenAt: { gte: new Date(now - 15 * 60_000) } } }),
  ]);

  // ---- plan per shop: subscriptions live on the owner's main (oldest) business ----
  const ownerOf = new Map<string, (typeof owners)[number]>();
  for (const o of owners) if (!ownerOf.has(o.businessId)) ownerOf.set(o.businessId, o);
  const mainOfUser = new Map<string, { id: string; at: number }>();
  for (const o of owners) {
    const cur = mainOfUser.get(o.userId);
    const at = o.business.createdAt.getTime();
    if (!cur || at < cur.at) mainOfUser.set(o.userId, { id: o.businessId, at });
  }
  const subOf = new Map(subs.map((s) => [s.businessId, s]));
  const planById = new Map(plans.map((p) => [p.id, p]));
  const fallback = plans.find((p) => p.isFallback);
  const planFor = (businessId: string): ShopRow["plan"] => {
    const o = ownerOf.get(businessId);
    const main = o ? mainOfUser.get(o.userId)?.id ?? businessId : businessId;
    const s = subOf.get(main);
    if (!s) return { name: fallback?.name ?? "Free", kind: "Free", endDate: null, cycle: null };
    const p = planById.get(s.planId);
    const live = isSubscriptionLive(s);
    if (!p || p.isFallback) return { name: p?.name ?? "Free", kind: "Free", endDate: null, cycle: null };
    if (!live) return { name: `${p.name} (ended)`, kind: "Expired", endDate: s.endDate ?? s.trialEndDate, cycle: s.billingCycle };
    return { name: p.name, kind: s.status === "TRIAL" ? "Trial" : "Paid", endDate: s.status === "TRIAL" ? s.trialEndDate ?? s.endDate : s.endDate, cycle: s.billingCycle };
  };

  // ---- usage from bills ----
  type U = { today: number; todaySales: number; w: number; wSales: number; pw: number; pwSales: number; m: number; mSales: number; d7: Set<string>; d30: Set<string> };
  const use = new Map<string, U>();
  const days = new Map<string, { bills: number; sales: number; shops: Set<string>; signups: number }>();
  for (let i = 29; i >= 0; i--) days.set(istDateKey(istDaysAgoStart(i)), { bills: 0, sales: 0, shops: new Set(), signups: 0 });
  for (const inv of recent) {
    const u = use.get(inv.businessId) ?? { today: 0, todaySales: 0, w: 0, wSales: 0, pw: 0, pwSales: 0, m: 0, mSales: 0, d7: new Set<string>(), d30: new Set<string>() };
    const amt = Number(inv.grandTotal);
    const key = istDateKey(inv.createdAt);
    u.m += 1;
    u.mSales += amt;
    u.d30.add(key);
    if (inv.createdAt >= d7) {
      u.w += 1;
      u.wSales += amt;
      u.d7.add(key);
    } else if (inv.createdAt >= d14) {
      u.pw += 1;
      u.pwSales += amt;
    }
    if (inv.createdAt >= today) {
      u.today += 1;
      u.todaySales += amt;
    }
    use.set(inv.businessId, u);
    const d = days.get(key);
    if (d) {
      d.bills += 1;
      d.sales += amt;
      d.shops.add(inv.businessId);
    }
  }
  for (const b of businesses) {
    const d = days.get(istDateKey(b.createdAt));
    if (d) d.signups += 1;
  }
  const lastBill = new Map(last.map((l) => [l.businessId, l]));

  const inst = new Map<string, { devices: number; play: number }>();
  for (const r of installs) {
    const x = inst.get(r.businessId) ?? { devices: 0, play: 0 };
    x.devices += 1;
    if ((r.metadata as { source?: string } | null)?.source === "playstore") x.play += 1;
    inst.set(r.businessId, x);
  }
  const starsOf = (m: unknown) => Number((m as { stars?: number } | null)?.stars ?? 0);
  const rating = new Map<string, number>();
  for (const r of ratings) rating.set(r.businessId, starsOf(r.metadata));
  const pr = new Map<string, { fails: number; slow: number }>();
  for (const p of prints) {
    const m = (p.metadata ?? {}) as { ok?: boolean };
    const x = pr.get(p.businessId) ?? { fails: 0, slow: 0 };
    if (m.ok) x.slow += 1;
    else x.fails += 1;
    pr.set(p.businessId, x);
  }
  const printerOf = new Map(
    printers.map((p) => {
      const f = ((p.config as { billFormat?: Record<string, unknown> } | null)?.billFormat ?? null) as Record<string, unknown> | null;
      return [
        p.businessId,
        {
          type: p.type,
          bluetooth: p.bluetoothDeviceName,
          template: (f?.template as string) ?? null,
          billLanguage: (f?.billLanguage as string) ?? null,
          paper: (f?.paper as string) ?? null,
          logo: Boolean(f?.logo),
        },
      ];
    })
  );
  const seenOf = new Map(seen.map((s) => [s.businessId, s._max.lastSeenAt]));

  const shops: ShopRow[] = businesses.map((b) => {
    const u = use.get(b.id);
    const lb = lastBill.get(b.id);
    const lastAt = lb?._max.createdAt ?? null;
    const ins = inst.get(b.id);
    const p = pr.get(b.id);
    const o = ownerOf.get(b.id);
    const ageDays = (now - b.createdAt.getTime()) / 86_400_000;
    const sinceBill = lastAt ? (now - lastAt.getTime()) / 86_400_000 : Infinity;
    const stage: Stage = !lastAt
      ? ageDays < 7 ? "Onboarding" : "Inactive"
      : u?.today ? "Active today" : sinceBill <= 7 ? "This week" : sinceBill <= 30 ? "Slipping" : "Inactive";

    // Health 0–100: recent use, steady use, setup done, printing OK.
    let health = 0;
    health += !lastAt ? 0 : u?.today ? 35 : sinceBill <= 3 ? 26 : sinceBill <= 7 ? 16 : sinceBill <= 30 ? 6 : 0;
    health += Math.min(7, u?.d7.size ?? 0) * 4; // up to 28
    health += ins ? 10 : 0;
    health += b._count.products >= 5 ? 9 : b._count.products > 0 ? 4 : 0;
    health += printerOf.get(b.id)?.bluetooth ? 6 : 0;
    health += p?.fails ? (p.fails >= 3 ? -10 : -4) : 6;
    health += b._count.staff > 1 ? 6 : 0;
    health = Math.max(0, Math.min(100, health));

    return {
      id: b.id,
      name: b.name,
      city: b.city,
      state: b.state,
      phone: b.phone,
      language: b.language,
      createdAt: b.createdAt,
      kitchenEnabled: b.kitchenEnabled,
      gst: b.gstEnabled && Boolean(b.gstin),
      owner: o ? { name: o.user.name, email: o.user.email, phone: o.user.phone } : null,
      products: b._count.products,
      staff: b._count.staff,
      customers: b._count.customers,
      today: u?.today ?? 0,
      todaySales: u?.todaySales ?? 0,
      w: u?.w ?? 0,
      wSales: u?.wSales ?? 0,
      pw: u?.pw ?? 0,
      pwSales: u?.pwSales ?? 0,
      m: u?.m ?? 0,
      mSales: u?.mSales ?? 0,
      days7: u?.d7.size ?? 0,
      days30: u?.d30.size ?? 0,
      lastBillAt: lastAt,
      allBills: lb?._count._all ?? 0,
      allSales: Number(lb?._sum.grandTotal ?? 0),
      devices: ins?.devices ?? 0,
      play: ins?.play ?? 0,
      rating: rating.get(b.id) ?? null,
      printFails7: p?.fails ?? 0,
      printSlow7: p?.slow ?? 0,
      printer: printerOf.get(b.id) ?? null,
      plan: planFor(b.id),
      lastSeenAt: seenOf.get(b.id) ?? null,
      stage,
      health,
    };
  });

  let mrr = 0;
  for (const s of subs) {
    const p = planById.get(s.planId);
    if (!p || p.isFallback || s.status === "TRIAL" || s.status === "CANCELLED" || !s.billingCycle || !isSubscriptionLive(s)) continue;
    mrr += s.billingCycle === "ANNUAL" ? priceFor(p, "ANNUAL") / 12 : priceFor(p, "MONTHLY");
  }
  const avg = ratings.length ? ratings.reduce((a, r) => a + starsOf(r.metadata), 0) / ratings.length : 0;
  return {
    shops,
    daily: [...days.entries()].map(([key, d]) => ({ key, bills: d.bills, sales: d.sales, active: d.shops.size, signups: d.signups })),
    online: online.map((o) => ({ id: o.id, role: o.role, lastSeenAt: o.lastSeenAt, lastSeenPath: o.lastSeenPath, name: o.user.name, businessId: o.business.id, businessName: o.business.name })),
    active15,
    ratings: { avg, count: ratings.length },
    plans: plans.map((p) => ({ id: p.id, name: p.name, isFallback: Boolean(p.isFallback) })),
    mrr,
  };
}

export const STAGE_TONE: Record<Stage, "green" | "teal" | "amber" | "red" | "blue"> = {
  "Active today": "green",
  "This week": "teal",
  Slipping: "amber",
  Inactive: "red",
  Onboarding: "blue",
};
export const PLAN_TONE: Record<PlanKind, "gray" | "blue" | "violet" | "red"> = { Free: "gray", Trial: "blue", Paid: "violet", Expired: "red" };

export function dayLabel(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
}
