import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { requireSession, UnauthenticatedError } from "@/lib/auth";
import { assertPermission, PermissionError } from "@/lib/permissions";
import { checkFeatureAccess, PlanRestrictionError, planErrorResponse } from "@/lib/subscription/service";
import { parseRange, istDateString, istHour, istWeekday } from "@/lib/reports/range";

const ACTIVE = { notIn: ["CANCELLED", "REFUNDED"] as ("CANCELLED" | "REFUNDED")[] };
const pct = (now: number, before: number) => (before > 0 ? Math.round(((now - before) / before) * 1000) / 10 : null);

/** Advanced analytics (Pro plan and above: feature "analytics"). */
export async function GET(req: Request) {
  try {
    const session = await requireSession();
    assertPermission(session.role, "reports.view");
    await checkFeatureAccess(session.businessId, "analytics");
    const url = new URL(req.url);
    const { start, end, from, to } = parseRange(url.searchParams.get("from"), url.searchParams.get("to"));
    const span = end.getTime() - start.getTime() + 1;
    const prevStart = new Date(start.getTime() - span);
    const businessId = session.businessId;

    const [bills, prev, items] = await Promise.all([
      prisma.invoice.findMany({
        where: { businessId, createdAt: { gte: start, lte: end }, status: ACTIVE },
        select: { createdAt: true, grandTotal: true, discountTotal: true, payments: { select: { method: true, amount: true } }, order: { select: { type: true, customerId: true } } },
        take: 100_000,
      }),
      prisma.invoice.aggregate({ where: { businessId, createdAt: { gte: prevStart, lt: start }, status: ACTIVE }, _sum: { grandTotal: true }, _count: { _all: true } }),
      prisma.invoiceItem.groupBy({
        by: ["productName"],
        where: { invoice: { businessId, createdAt: { gte: start, lte: end }, status: ACTIVE } },
        _sum: { quantity: true, lineTotal: true },
      }),
    ]);

    const hours = Array.from({ length: 24 }, (_, h) => ({ hour: h, sales: 0, bills: 0 }));
    const weekdays = Array.from({ length: 7 }, (_, d) => ({ day: d, sales: 0, bills: 0, days: new Set<string>() }));
    const daily = new Map<string, { sales: number; bills: number }>();
    const pay: Record<string, number> = {};
    const types = { DINE_IN: { sales: 0, bills: 0 }, TAKEAWAY: { sales: 0, bills: 0 } };
    const perCustomer = new Map<string, number>();
    let sales = 0, discount = 0;
    for (const b of bills) {
      const t = Number(b.grandTotal);
      sales += t;
      discount += Number(b.discountTotal);
      const h = hours[istHour(b.createdAt)];
      h.sales += t; h.bills++;
      const ds = istDateString(b.createdAt);
      const w = weekdays[istWeekday(b.createdAt)];
      w.sales += t; w.bills++; w.days.add(ds);
      const d = daily.get(ds) ?? { sales: 0, bills: 0 };
      d.sales += t; d.bills++; daily.set(ds, d);
      for (const p of b.payments) pay[p.method] = (pay[p.method] ?? 0) + Number(p.amount);
      const ty = types[b.order.type as "DINE_IN" | "TAKEAWAY"] ?? types.TAKEAWAY;
      ty.sales += t; ty.bills++;
      if (b.order.customerId) perCustomer.set(b.order.customerId, (perCustomer.get(b.order.customerId) ?? 0) + 1);
    }
    const prevSales = Number(prev._sum.grandTotal ?? 0);
    const prevBills = prev._count._all;
    const avg = bills.length ? sales / bills.length : 0;
    const prevAvg = prevBills ? prevSales / prevBills : 0;
    const itemRows = items.map((i) => ({ name: i.productName, qty: Number(i._sum.quantity ?? 0), sales: Number(i._sum.lineTotal ?? 0) }));
    const peak = [...hours].sort((a, b) => b.sales - a.sales)[0];
    const dailyArr = [...daily.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, v]) => ({ date, ...v, avg: v.bills ? v.sales / v.bills : 0 }));
    const bestDay = [...dailyArr].sort((a, b) => b.sales - a.sales)[0] ?? null;

    return NextResponse.json({
      from, to,
      summary: {
        sales, bills: bills.length, avgBill: avg, discount,
        salesChange: pct(sales, prevSales), billsChange: pct(bills.length, prevBills), avgChange: pct(avg, prevAvg),
        peakHour: peak && peak.bills ? peak.hour : null, bestDay,
      },
      hourly: hours.filter((h) => h.bills > 0 || (h.hour >= 6 && h.hour <= 23)),
      weekday: weekdays.map((w) => ({ day: w.day, avgSales: w.days.size ? w.sales / w.days.size : 0, bills: w.bills })),
      daily: dailyArr,
      topItems: [...itemRows].sort((a, b) => b.sales - a.sales).slice(0, 10),
      slowItems: [...itemRows].sort((a, b) => a.qty - b.qty).slice(0, 5),
      payments: Object.entries(pay).map(([method, amount]) => ({ method, amount })).sort((a, b) => b.amount - a.amount),
      orderTypes: types,
      customers: { known: perCustomer.size, repeat: [...perCustomer.values()].filter((n) => n >= 2).length },
    });
  } catch (err) {
    if (err instanceof PlanRestrictionError) return planErrorResponse(err);
    if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    if (err instanceof PermissionError) return NextResponse.json({ error: "Not permitted" }, { status: 403 });
    console.error(err);
    return NextResponse.json({ error: "Unable to load analytics." }, { status: 500 });
  }
}
