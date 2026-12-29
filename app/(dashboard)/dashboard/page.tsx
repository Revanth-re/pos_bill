import { ChevronRight } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { istDayStart } from "@/lib/time";
import { prisma } from "@/lib/db/prisma";
import { can } from "@/lib/permissions";
import { getBusinessInsights, getQuickInsights } from "@/lib/insights/getBusinessInsights";
import { formatINR } from "@/lib/utils";
import { DashboardCharts } from "@/components/dashboard/DashboardCharts";
import { DashboardText } from "@/components/dashboard/DashboardText";
import { RatingPrompt } from "@/components/dashboard/RatingPrompt";
import { AddProductsNudge } from "@/components/dashboard/AddProductsNudge";
import { ShopPrinterCard } from "@/components/dashboard/ShopPrinterCard";
import { getMenuScope } from "@/lib/menu";
import { pendingRatingMilestone } from "@/lib/rating";
import Link from "next/link";
import { getStalls } from "@/lib/stalls/server";
import { totalsByStall } from "@/lib/stalls/split";
import { trPhrase } from "@/lib/i18n/phrases";
import type { LanguageCode } from "@/lib/i18n/translations";
import { SUBSCRIPTIONS_ON } from "@/lib/subscription/flag";
import { getEntitlements } from "@/lib/subscription/service";
import { hasFeature } from "@/lib/subscription/core";
import { parseRange, RANGE_LABEL, istDateStr } from "@/lib/dashboard/range";
import { DashboardRangePicker } from "@/components/dashboard/DashboardRangePicker";

/** This moment, 24 hours ago (for "vs yesterday"). */
function sameTimeYesterday() {
  return new Date(Date.now() - 86_400_000);
}

// "Today" = India-time day (servers run in UTC).
const startOfToday = () => istDayStart();

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ range?: string; from?: string; to?: string }> }) {
  const session = await requireSession();
  // Period chosen at the top (Today, Yesterday, Last 7 days … Custom). Default: today.
  const period = parseRange(await searchParams);
  const isToday = period.key === "today";
  const since = isToday ? startOfToday() : period.from;
  const until = isToday ? new Date(since.getTime() + 86_400_000) : period.to;
  const lang = ((await prisma.business.findUnique({ where: { id: session.businessId }, select: { language: true } }))?.language ?? "en") as LanguageCode;

  const invWhere = { businessId: session.businessId, createdAt: { gte: since, lt: until }, status: { notIn: ["CANCELLED" as const, "REFUNDED" as const] } };
  // Today (and short periods): the bills themselves. Longer periods: totals only (keeps it fast).
  const loadRows = period.days <= 31;
  const [todayInvoices, lowStockProducts, outstandingCredit, activeSubs, insights, todayExpenses] = await Promise.all([
    loadRows
      ? prisma.invoice.findMany({
          where: invWhere,
          include: { payments: { select: { method: true, amount: true } }, items: { select: { productName: true, quantity: true, lineTotal: true, stallId: true } } },
        })
      : Promise.resolve([] as never[]),
    prisma.product.findMany({
      where: { businessId: session.businessId, trackInventory: true, status: "ACTIVE" },
      select: { currentStock: true, minStock: true },
    }),
    prisma.customer.aggregate({
      where: { businessId: session.businessId, outstandingBalance: { gt: 0 } },
      _sum: { outstandingBalance: true },
    }),
    prisma.tiffinSubscription.count({ where: { businessId: session.businessId, status: "ACTIVE" } }),
    getBusinessInsights(session.businessId),
    prisma.expense.aggregate({ where: { businessId: session.businessId, date: { gte: since, lt: until } }, _sum: { amount: true } }),
  ]);
  // Long periods: sales, bills, payments and top items straight from the database.
  const [bigTotals, bigPayments, bigTop] = loadRows
    ? [null, null, null]
    : await Promise.all([
        prisma.invoice.aggregate({ where: invWhere, _sum: { grandTotal: true }, _count: { _all: true } }),
        prisma.payment.groupBy({ by: ["method"], where: { invoice: invWhere }, _sum: { amount: true } }),
        prisma.invoiceItem.groupBy({ by: ["productName"], where: { invoice: invWhere }, _sum: { quantity: true }, orderBy: { _sum: { quantity: "desc" } }, take: 3 }),
      ]);
  const lowStockCount = lowStockProducts.filter((p) => Number(p.currentStock) <= Number(p.minStock)).length;

  const todaySales = bigTotals ? Number(bigTotals._sum.grandTotal ?? 0) : todayInvoices.reduce((sum, inv) => sum + Number(inv.grandTotal), 0);
  const todayOrders = bigTotals ? bigTotals._count._all : todayInvoices.length;
  const canViewProfit = can(session.role, "profit.view");

  const byMethod: Record<string, number> = { CASH: 0, UPI: 0, CARD: 0, CREDIT: 0 };
  if (bigPayments) for (const p of bigPayments) byMethod[p.method] += Number(p._sum.amount ?? 0);
  else for (const inv of todayInvoices) for (const p of inv.payments) byMethod[p.method] += Number(p.amount);
  const paidTotal = Object.values(byMethod).reduce((a, b) => a + b, 0);
  const payments = (["CASH", "UPI", "CARD", "CREDIT"] as const).map((m) => ({
    label: m === "CASH" ? "Cash" : m === "UPI" ? "UPI" : m === "CARD" ? "Card" : "Credit",
    value: formatINR(byMethod[m]),
    share: paidTotal > 0 ? (byMethod[m] / paidTotal) * 100 : 0,
  }));
  // Today: vs the same time yesterday. Other periods: vs the same-length period just before.
  const yStart = isToday ? new Date(since.getTime() - 86_400_000) : period.prevFrom;
  const yNow = isToday ? sameTimeYesterday() : new Date(period.prevTo.getTime() - 1);
  const ySales = await prisma.invoice.aggregate({
    where: { businessId: session.businessId, createdAt: { gte: yStart, lte: yNow }, status: { notIn: ["CANCELLED", "REFUNDED"] } },
    _sum: { grandTotal: true },
  });
  const yTotal = Number(ySales._sum.grandTotal ?? 0);
  const vsYesterday = yTotal > 0 ? Math.round(((todaySales - yTotal) / yTotal) * 100) : null;
  // Top 3 items today (by quantity).
  const qtyByItem = new Map<string, number>();
  for (const inv of todayInvoices) for (const it of inv.items) qtyByItem.set(it.productName, (qtyByItem.get(it.productName) ?? 0) + Number(it.quantity));
  const topItems = bigTop
    ? bigTop.map((r) => ({ name: r.productName, qty: Math.round(Number(r._sum.quantity ?? 0) * 100) / 100 }))
    : [...qtyByItem.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([name, qty]) => ({ name, qty: Math.round(qty * 100) / 100 }));
  const [quickInsights, ratingMilestone, productCount] = await Promise.all([
    isToday ? getQuickInsights(session.businessId, todayInvoices, todaySales) : Promise.resolve([] as string[]),
    session.role === "OWNER" ? pendingRatingMilestone(session.businessId) : Promise.resolve(null),
    getMenuScope(session.businessId).then((m) => prisma.product.count({ where: { businessId: { in: m.ids } } })),
  ]);
  const canAddProducts = can(session.role, "products.edit");
  // "Get started" card (owner / manager) and the slim expense / profit line.
  const isManager = can(session.role, "settings.manage");
  const canExpense =
    can(session.role, "expenses.manage") &&
    (!SUBSCRIPTIONS_ON || hasFeature((await getEntitlements(session.businessId)).plan, "expenses"));
  const [printerRow, anyExpense, expenseCategories] = await Promise.all([
    prisma.printer.findFirst({ where: { businessId: session.businessId, bluetoothDeviceName: { not: null } }, select: { bluetoothDeviceName: true } }),
    isManager ? prisma.expense.count({ where: { businessId: session.businessId } }) : 0,
    canExpense ? prisma.expenseCategory.findMany({ where: { businessId: session.businessId }, orderBy: [{ isDefault: "desc" }, { name: "asc" }], select: { id: true, name: true } }) : [],
  ]);
  const setup = isManager ? { hasProducts: productCount > 0, printerConnected: Boolean(printerRow?.bluetoothDeviceName), hasExpense: anyExpense > 0 || !canExpense } : null;
  const todayExpenseAmount = Number(todayExpenses._sum.amount ?? 0);
  // Stalls: today's sales / cash / UPI per stall
  const stallsCfg = await getStalls(session.businessId);
  const byStall =
    stallsCfg.enabled && stallsCfg.stalls.length && loadRows
      ? totalsByStall(
          todayInvoices,
          stallsCfg.all,
          await prisma.expense.findMany({ where: { businessId: session.businessId, date: { gte: since, lt: until } }, select: { amount: true, stallId: true } })
        )
      : [];

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 p-4 lg:p-6">
      {productCount === 0 && canAddProducts && !setup && <AddProductsNudge />}
      <DashboardText
        period={{ key: period.key, label: RANGE_LABEL[period.key], from: period.fromStr, to: period.toStr }}
        rangePicker={<DashboardRangePicker current={period.key} from={period.fromStr} to={period.toStr} today={istDateStr(new Date())} />}
        firstName={session.name.split(" ")[0]}
        todaySales={formatINR(todaySales)}
        todayOrders={String(todayOrders)}
        lowStockCount={String(lowStockCount)}
        lowStockDanger={lowStockCount > 0}
        outstandingCredit={formatINR(Number(outstandingCredit._sum.outstandingBalance ?? 0))}
        activeSubs={String(activeSubs)}
        canViewProfit={canViewProfit}
        insights={insights}
        avgBill={formatINR(todayOrders ? todaySales / todayOrders : 0)}
        payments={payments}
        quickInsights={quickInsights}
        todayExpenses={formatINR(Number(todayExpenses._sum.amount ?? 0))}
        shopPrinterCard={printerRow?.bluetoothDeviceName ? undefined : <ShopPrinterCard lang={lang} />}
        vsYesterday={vsYesterday}
        topItems={topItems}
        canBill={can(session.role, "billing.create")}
        setup={setup}
        expense={
          canExpense
            ? {
                todayExpenseAmount,
                todaySalesAmount: todaySales,
                categories: expenseCategories,
                fmt: { sales: formatINR(todaySales).replace(/\.00$/, ""), expenses: formatINR(todayExpenseAmount).replace(/\.00$/, ""), profit: formatINR(todaySales - todayExpenseAmount).replace(/\.00$/, "") },
              }
            : null
        }
      />

      {byStall.length > 0 && (
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-lg font-extrabold text-ink">{isToday ? trPhrase("Today by stall", lang) : `${trPhrase("By stall", lang)} · ${trPhrase(RANGE_LABEL[period.key], lang)}`}</h2>
            <Link href="/sales" className="flex items-center gap-0.5 text-sm font-bold text-brand">{trPhrase("Details", lang)} <ChevronRight className="inline h-4 w-4 shrink-0 align-[-3px]" strokeWidth={3} aria-hidden /></Link>
          </div>
          <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-4">
            {byStall.map((r) => (
              <div key={r.id} className="rounded-2xl p-4 text-white shadow-sm" style={{ background: r.color }}>
                <p className="text-sm font-bold opacity-90">{r.name}</p>
                <p className="text-2xl font-extrabold tabular">{formatINR(r.sales)}</p>
                <p className="text-xs opacity-90">
                  {r.bills} {trPhrase("bills", lang)} · {trPhrase("Cash", lang)} {formatINR(r.cash).replace(/\.00$/, "")} · UPI {formatINR(r.upi).replace(/\.00$/, "")}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      <DashboardCharts />
      {ratingMilestone && <RatingPrompt milestone={ratingMilestone} />}
    </div>
  );
}
