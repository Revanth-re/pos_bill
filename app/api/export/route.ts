import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { requireSession, UnauthenticatedError } from "@/lib/auth";
import { assertPermission, PermissionError } from "@/lib/permissions";
import { checkFeatureAccess, PlanRestrictionError, planErrorResponse } from "@/lib/subscription/service";
import { parseRange, istDateString, istDateTime } from "@/lib/reports/range";
import { toCsv, csvResponse } from "@/lib/reports/csv";
import { getStalls, parseStall, stallSlug } from "@/lib/stalls/server";
import { forStall, totalsByStall, expenseStallWhere, NO_STALL } from "@/lib/stalls/split";

const ACTIVE = { notIn: ["CANCELLED", "REFUNDED"] as ("CANCELLED" | "REFUNDED")[] };

/**
 * Excel/CSV downloads (Pro plan and above: feature "export_reports").
 *   /api/export?type=bills|items|daily|expenses&from=YYYY-MM-DD&to=YYYY-MM-DD
 */
export async function GET(req: Request) {
  try {
    const session = await requireSession();
    assertPermission(session.role, "reports.view");
    await checkFeatureAccess(session.businessId, "export_reports");
    const url = new URL(req.url);
    const type = url.searchParams.get("type") ?? "bills";
    const { start, end, from, to } = parseRange(url.searchParams.get("from"), url.searchParams.get("to"));
    const businessId = session.businessId;
    // Stalls: ?stall=<id> = only that stall's share; otherwise a "Stall" column is added.
    const stallsCfg = await getStalls(businessId);
    const stallsOn = stallsCfg.enabled;
    const stallId = stallsOn ? parseStall(url.searchParams.get("stall"), stallsCfg.all) : null;
    const stallName = (id: string | null) => (id ? stallsCfg.all.find((x) => x.id === id)?.name ?? "" : "");
    const name = (t: string) => `billo-${t}${stallSlug(stallId, stallsCfg.all)}-${from}-to-${to}.csv`;

    if (type === "bills") {
      const bills = await prisma.invoice.findMany({
        where: { businessId, createdAt: { gte: start, lte: end } },
        orderBy: { createdAt: "asc" },
        take: 50_000,
        include: {
          payments: { select: { method: true, amount: true } },
          staff: { select: { user: { select: { name: true } } } },
          order: { select: { type: true, customer: { select: { name: true } } } },
          items: { select: { lineTotal: true, stallId: true } },
        },
      });
      const rows = forStall(bills, stallId).map((b) => [
        istDateTime(b.createdAt), b.invoiceNumber, b.status, b.order.type === "DINE_IN" ? "Dine-in" : "Takeaway",
        b.order.customer?.name ?? "", b.staff.user.name, b.items.length,
        Number(b.subtotal), Number(b.discountTotal), Number(b.cgstTotal), Number(b.sgstTotal), Number(b.igstTotal), Number(b.grandTotal),
        b.payments.map((p) => `${p.method} ${Number(p.amount)}`).join(" + "),
        ...(stallsOn ? [[...new Set(b.items.map((i) => stallName(i.stallId) || "Not set"))].join(" + ")] : []),
      ]);
      return csvResponse(toCsv(["Date & time", "Bill no", "Status", "Type", "Customer", "Cashier", "Items", "Subtotal", "Discount", "CGST", "SGST", "IGST", "Total", "Paid by", ...(stallsOn ? ["Stall"] : [])], rows), name("bills"));
    }

    if (type === "items") {
      const grouped = await prisma.invoiceItem.groupBy({
        by: ["productName", "stallId"],
        where: { invoice: { businessId, createdAt: { gte: start, lte: end }, status: ACTIVE }, ...(stallId ? { stallId: stallId === NO_STALL ? null : stallId } : {}) },
        _sum: { quantity: true, lineTotal: true },
        _count: { _all: true },
      });
      const rows = grouped
        .map((g) => ({ n: g.productName, st: g.stallId, q: Number(g._sum.quantity ?? 0), t: Number(g._sum.lineTotal ?? 0), c: g._count._all }))
        .sort((a, b) => b.t - a.t)
        .map((g) => [g.n, ...(stallsOn ? [stallName(g.st) || "Not set"] : []), g.q, g.c, g.t, g.q ? g.t / g.q : 0]);
      return csvResponse(toCsv(["Item", ...(stallsOn ? ["Stall"] : []), "Quantity sold", "Bills", "Sales (₹)", "Average price (₹)"], rows), name("item-sales"));
    }

    if (type === "daily") {
      const [bills, expenses] = await Promise.all([
        prisma.invoice.findMany({ where: { businessId, createdAt: { gte: start, lte: end }, status: ACTIVE }, select: { createdAt: true, grandTotal: true, payments: { select: { method: true, amount: true } }, items: { select: { lineTotal: true, stallId: true } } } }).then((b) => forStall(b, stallId)),
        prisma.expense.findMany({ where: { businessId, date: { gte: start, lte: end }, ...expenseStallWhere(stallId) }, select: { date: true, amount: true } }),
      ]);
      const days = new Map<string, { bills: number; sales: number; cash: number; upi: number; card: number; credit: number; exp: number }>();
      const day = (k: string) => days.get(k) ?? days.set(k, { bills: 0, sales: 0, cash: 0, upi: 0, card: 0, credit: 0, exp: 0 }).get(k)!;
      for (const b of bills) {
        const d = day(istDateString(b.createdAt));
        d.bills++;
        d.sales += Number(b.grandTotal);
        for (const p of b.payments) {
          const k = p.method === "CASH" ? "cash" : p.method === "UPI" ? "upi" : p.method === "CARD" ? "card" : "credit";
          d[k] += Number(p.amount);
        }
      }
      for (const e of expenses) day(istDateString(e.date)).exp += Number(e.amount);
      const rows = [...days.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, d]) => [k, d.bills, d.sales, d.cash, d.upi, d.card, d.credit, d.exp, d.sales - d.exp]);
      return csvResponse(toCsv(["Date", "Bills", "Sales (₹)", "Cash", "UPI", "Card", "Credit/Udhaari", "Expenses", "Sales − Expenses"], rows), name("daily-summary"));
    }

    if (type === "expenses") {
      const ex = await prisma.expense.findMany({ where: { businessId, date: { gte: start, lte: end }, ...expenseStallWhere(stallId) }, orderBy: { date: "asc" }, include: { category: { select: { name: true } } }, take: 50_000 });
      const rows = ex.map((e) => [istDateString(e.date), e.category.name, ...(stallsOn ? [stallName(e.stallId) || "Whole shop"] : []), e.description ?? "", e.paymentMethod, Number(e.amount)]);
      return csvResponse(toCsv(["Date", "Category", ...(stallsOn ? ["Stall"] : []), "Description", "Paid by", "Amount (₹)"], rows), name("expenses"));
    }

    if (type === "stalls" && stallsOn) {
      const [bills, expenses] = await Promise.all([
        prisma.invoice.findMany({ where: { businessId, createdAt: { gte: start, lte: end }, status: ACTIVE }, select: { grandTotal: true, payments: { select: { method: true, amount: true } }, items: { select: { lineTotal: true, stallId: true } } } }),
        prisma.expense.findMany({ where: { businessId, date: { gte: start, lte: end } }, select: { amount: true, stallId: true } }),
      ]);
      const rows = totalsByStall(bills, stallsCfg.all, expenses).map((r) => [r.name, r.bills, r.sales, r.cash, r.upi, r.card, r.credit, r.expenses, Math.round((r.sales - r.expenses) * 100) / 100]);
      return csvResponse(toCsv(["Stall", "Bills", "Sales (₹)", "Cash", "UPI", "Card", "Credit/Udhaari", "Expenses", "Sales − Expenses"], rows), name("stall-summary"));
    }

    return NextResponse.json({ error: "Unknown report" }, { status: 400 });
  } catch (err) {
    if (err instanceof PlanRestrictionError) return planErrorResponse(err);
    if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    if (err instanceof PermissionError) return NextResponse.json({ error: "Not permitted" }, { status: 403 });
    console.error(err);
    return NextResponse.json({ error: "Unable to export." }, { status: 500 });
  }
}
