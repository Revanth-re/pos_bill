import { NextResponse } from "next/server";
import { istDayStart, istDayEnd, istDaysAgoStart, istStartOfDateString, istEndOfDateString, istDateKey } from "@/lib/time";
import { prisma } from "@/lib/db/prisma";
import { requireSession, UnauthenticatedError } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { getStalls, parseStall } from "@/lib/stalls/server";
import { forStall, totalsByStall, NO_STALL } from "@/lib/stalls/split";

// All ranges are India-time days (servers run in UTC).
function resolveRange(searchParams: URLSearchParams): { start: Date; end: Date } {
  const range = searchParams.get("range") ?? "today";
  const end = istDayEnd();

  if (range === "custom") {
    const ok = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
    const s = ok(searchParams.get("start"));
    const e = ok(searchParams.get("end"));
    let start = s ? istStartOfDateString(s) : istDayStart();
    let stop = e ? istEndOfDateString(e) : end;
    if (start > stop) [start, stop] = [new Date(stop.getTime() - 86_400_000 + 1), new Date(start.getTime() + 86_400_000 - 1)];
    // Keep one report to at most ~2 years so a mistaken date can't load everything.
    const MAX = 731 * 86_400_000;
    if (stop.getTime() - start.getTime() > MAX) start = new Date(stop.getTime() - MAX);
    return { start, end: stop };
  }
  if (range === "yesterday") return { start: istDaysAgoStart(1), end: new Date(istDayStart().getTime() - 1) };
  if (range === "week") return { start: istDaysAgoStart(7), end };
  if (range === "month") return { start: istDaysAgoStart(30), end };
  return { start: istDayStart(), end };
}

export async function GET(req: Request) {
  try {
    const session = await requireSession();
    // Owner / manager: whole shop. Cashier: only their own bills. Kitchen: nothing.
    const seeAll = can(session.role, "sales.view.all");
    if (!seeAll && !can(session.role, "sales.view.own")) {
      return NextResponse.json({ error: "Not allowed" }, { status: 403 });
    }
    const { searchParams } = new URL(req.url);
    const { start, end } = resolveRange(searchParams);

    const stallsCfg = await getStalls(session.businessId);
    const stallId = stallsCfg.enabled ? parseStall(searchParams.get("stall"), stallsCfg.all) : null;
    const allInvoices = await prisma.invoice.findMany({
      where: {
        businessId: session.businessId,
        createdAt: { gte: start, lte: end },
        status: { notIn: ["CANCELLED", "REFUNDED"] },
        ...(seeAll ? {} : { staffId: session.staffId }),
      },
      include: {
        items: true,
        payments: true,
        staff: { include: { user: { select: { name: true } } } },
      },
      orderBy: { createdAt: "asc" },
    });
    const expenses = stallsCfg.enabled && seeAll
      ? await prisma.expense.findMany({ where: { businessId: session.businessId, date: { gte: start, lte: end } }, select: { amount: true, stallId: true } })
      : [];
    // Stalls: only the chosen stall's share of each bill (null = whole shop).
    const invoices = forStall(allInvoices, stallId);
    const byStall = stallsCfg.enabled ? totalsByStall(allInvoices, stallsCfg.all, expenses) : [];
    const expensesTotal = expenses
      .filter((e) => !stallId || (e.stallId ?? NO_STALL) === stallId)
      .reduce((a, e) => a + Number(e.amount), 0);

    const totalSales = invoices.reduce((sum, i) => sum + Number(i.grandTotal), 0);
    const totalOrders = invoices.length;
    const avgOrderValue = totalOrders > 0 ? totalSales / totalOrders : 0;

    const byProductMap = new Map<string, { name: string; quantity: number; revenue: number }>();
    for (const inv of invoices) {
      for (const item of inv.items) {
        const existing = byProductMap.get(item.productName) ?? { name: item.productName, quantity: 0, revenue: 0 };
        existing.quantity += Number(item.quantity);
        existing.revenue += Number(item.lineTotal);
        byProductMap.set(item.productName, existing);
      }
    }
    const byProduct = Array.from(byProductMap.values()).sort((a, b) => b.revenue - a.revenue);

    const byPaymentMap = new Map<string, number>();
    for (const inv of invoices) {
      for (const p of inv.payments) {
        byPaymentMap.set(p.method, (byPaymentMap.get(p.method) ?? 0) + Number(p.amount));
      }
    }
    const byPayment = Array.from(byPaymentMap.entries()).map(([method, amount]) => ({ method, amount }));

    const byCashierMap = new Map<string, { name: string; sales: number; bills: number }>();
    for (const inv of invoices) {
      const name = inv.staff.user.name;
      const existing = byCashierMap.get(name) ?? { name, sales: 0, bills: 0 };
      existing.sales += Number(inv.grandTotal);
      existing.bills += 1;
      byCashierMap.set(name, existing);
    }
    const byCashier = Array.from(byCashierMap.values()).sort((a, b) => b.sales - a.sales);

    const dailyMap = new Map<string, number>();
    for (const inv of invoices) {
      const day = istDateKey(inv.createdAt);
      dailyMap.set(day, (dailyMap.get(day) ?? 0) + Number(inv.grandTotal));
    }
    const dailySeries = Array.from(dailyMap.entries())
      .map(([date, sales]) => ({ date, sales }))
      .sort((a, b) => a.date.localeCompare(b.date));

    return NextResponse.json({
      totalSales,
      totalOrders,
      avgOrderValue,
      byProduct,
      byPayment,
      byCashier: seeAll ? byCashier : [],
      dailySeries,
      stallsEnabled: stallsCfg.enabled,
      stalls: stallsCfg.enabled ? stallsCfg.stalls : [],
      stall: stallId,
      byStall: seeAll ? byStall : [],
      expensesTotal: seeAll ? expensesTotal : 0,
    });
  } catch (err) {
    if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    console.error(err);
    return NextResponse.json({ error: "Unable to load the sales report." }, { status: 500 });
  }
}
