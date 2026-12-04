import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { requireSession, UnauthenticatedError } from "@/lib/auth";
import { assertPermission, PermissionError } from "@/lib/permissions";
import { checkFeatureAccess, PlanRestrictionError, planErrorResponse } from "@/lib/subscription/service";
import { parseRange, istDateString } from "@/lib/reports/range";
import { renderSalesReportPdf } from "@/lib/pdf/reportPdf";
import { getStalls, parseStall, stallSlug } from "@/lib/stalls/server";
import { forStall, totalsByStall, NO_STALL } from "@/lib/stalls/split";

export const runtime = "nodejs";

/** Sales report PDF for any period, e.g. a whole month (Starter plan and above: feature "pdf_invoices"). */
export async function GET(req: Request) {
  try {
    const session = await requireSession();
    assertPermission(session.role, "reports.view");
    await checkFeatureAccess(session.businessId, "pdf_invoices");
    const url = new URL(req.url);
    const { start, end, from, to } = parseRange(url.searchParams.get("from"), url.searchParams.get("to"));
    const businessId = session.businessId;
    const range = { gte: start, lte: end };
    const stallsCfg = await getStalls(businessId);
    const stallId = stallsCfg.enabled ? parseStall(url.searchParams.get("stall"), stallsCfg.all) : null;

    const [biz, bills, items, expenses] = await Promise.all([
      prisma.business.findUnique({ where: { id: businessId }, select: { name: true, address: true, city: true, phone: true, gstin: true } }),
      prisma.invoice.findMany({
        where: { businessId, createdAt: range },
        select: { createdAt: true, status: true, grandTotal: true, discountTotal: true, cgstTotal: true, sgstTotal: true, igstTotal: true, payments: { select: { method: true, amount: true } }, staff: { select: { user: { select: { name: true } } } }, items: { select: { lineTotal: true, stallId: true } } },
        take: 100_000,
      }),
      prisma.invoiceItem.groupBy({
        by: ["productName"],
        where: { invoice: { businessId, createdAt: range, status: { notIn: ["CANCELLED", "REFUNDED"] } }, ...(stallId ? { stallId: stallId === NO_STALL ? null : stallId } : {}) },
        _sum: { quantity: true, lineTotal: true },
      }),
      prisma.expense.findMany({ where: { businessId, date: range }, select: { date: true, amount: true, stallId: true, category: { select: { name: true } } } }),
    ]);
    const allBills = bills;
    const allExpenses = expenses;
    // Stalls: only this stall's share of each bill and its own expenses.
    const billsF = forStall(allBills, stallId);
    const expensesF = stallId ? allExpenses.filter((e) => (e.stallId ?? NO_STALL) === stallId) : allExpenses;

    const s = { sales: 0, bills: 0, avgBill: 0, discount: 0, cgst: 0, sgst: 0, igst: 0, cancelled: 0, cancelledAmount: 0, expenses: 0 };
    const pay = new Map<string, number>();
    const days = new Map<string, { bills: number; sales: number; cash: number; upi: number; card: number; other: number; expenses: number }>();
    const day = (k: string) => days.get(k) ?? days.set(k, { bills: 0, sales: 0, cash: 0, upi: 0, card: 0, other: 0, expenses: 0 }).get(k)!;
    const cashiers = new Map<string, { bills: number; sales: number }>();
    for (const b of billsF) {
      const t = Number(b.grandTotal);
      if (b.status === "CANCELLED" || b.status === "REFUNDED") {
        s.cancelled++;
        s.cancelledAmount += t;
        continue;
      }
      s.sales += t; s.bills++;
      s.discount += Number(b.discountTotal);
      s.cgst += Number(b.cgstTotal); s.sgst += Number(b.sgstTotal); s.igst += Number(b.igstTotal);
      const d = day(istDateString(b.createdAt));
      d.bills++; d.sales += t;
      for (const p of b.payments) {
        const a = Number(p.amount);
        pay.set(p.method, (pay.get(p.method) ?? 0) + a);
        if (p.method === "CASH") d.cash += a; else if (p.method === "UPI") d.upi += a; else if (p.method === "CARD") d.card += a; else d.other += a;
      }
      const c = cashiers.get(b.staff.user.name) ?? { bills: 0, sales: 0 };
      c.bills++; c.sales += t; cashiers.set(b.staff.user.name, c);
    }
    s.avgBill = s.bills ? s.sales / s.bills : 0;
    const byCat = new Map<string, number>();
    for (const e of expensesF) {
      const a = Number(e.amount);
      s.expenses += a;
      day(istDateString(e.date)).expenses += a;
      byCat.set(e.category.name, (byCat.get(e.category.name) ?? 0) + a);
    }

    const pdf = await renderSalesReportPdf({
      businessName: biz?.name ?? "My shop",
      address: [biz?.address, biz?.city, biz?.phone].filter(Boolean).join(", ") || null,
      gstin: biz?.gstin ?? null,
      from, to,
      summary: s,
      payments: [...pay.entries()].map(([method, amount]) => ({ method, amount })).sort((a, b) => b.amount - a.amount),
      daily: [...days.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, v]) => ({ date, ...v })),
      topItems: items.map((i) => ({ name: i.productName, qty: Number(i._sum.quantity ?? 0), sales: Number(i._sum.lineTotal ?? 0) })).sort((a, b) => b.sales - a.sales).slice(0, 40),
      expensesByCategory: [...byCat.entries()].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount),
      cashiers: [...cashiers.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.sales - a.sales),
      stallName: stallId ? (stallId === NO_STALL ? "Not set" : stallsCfg.all.find((x) => x.id === stallId)?.name ?? null) : null,
      stalls: stallsCfg.enabled && !stallId ? totalsByStall(allBills.filter((b) => b.status !== "CANCELLED" && b.status !== "REFUNDED"), stallsCfg.all, allExpenses) : undefined,
    });
    return new Response(Buffer.from(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="billo-sales-report${stallSlug(stallId, stallsCfg.all)}-${from}-to-${to}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    if (err instanceof PlanRestrictionError) return planErrorResponse(err);
    if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    if (err instanceof PermissionError) return NextResponse.json({ error: "Not permitted" }, { status: 403 });
    console.error(err);
    return NextResponse.json({ error: "Unable to make the report." }, { status: 500 });
  }
}
