import { NextResponse } from "next/server";
import { istDayStart, istDateKey } from "@/lib/time";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { requireSession, UnauthenticatedError } from "@/lib/auth";
import { assertPermission, PermissionError } from "@/lib/permissions";
import { getStalls } from "@/lib/stalls/server";
import { totalsByStall, type SplittableInvoice } from "@/lib/stalls/split";

/** Start of today in India time (for createdAt queries). */
function todayDateOnly(): Date {
  return istDayStart();
}

/** Today's India calendar date as a DATE value (DayClosing.date is a date-only column). */
function todayKey(): Date {
  return new Date(`${istDateKey(new Date())}T00:00:00.000Z`);
}

async function computeTodaySummary(businessId: string) {
  const start = todayDateOnly();

  const [invoices, expenses, lastClosing, refundLogs] = await Promise.all([
    prisma.invoice.findMany({
      where: { businessId, createdAt: { gte: start }, status: { notIn: ["CANCELLED", "REFUNDED"] } },
      include: { payments: true, items: { select: { lineTotal: true, stallId: true } } },
    }),
    prisma.expense.aggregate({
      where: { businessId, date: { gte: start } },
      _sum: { amount: true },
    }),
    prisma.dayClosing.findFirst({ where: { businessId }, orderBy: { date: "desc" } }),
    prisma.auditLog.findMany({
      where: { businessId, action: { in: ["BILL_REFUNDED", "BILL_CANCELLED"] }, createdAt: { gte: start } },
      select: { metadata: true },
    }),
  ]);

  // Today's bills that were refunded/cancelled are already excluded from sales,
  // so only refunds of *earlier* days' bills take cash out of today's drawer.
  let refundsTotal = 0, cashRefunds = 0;
  for (const log of refundLogs) {
    const m = (log.metadata ?? {}) as unknown as { amount?: number; cashAmount?: number; sameDay?: boolean };
    refundsTotal += Number(m.amount ?? 0);
    if (!m.sameDay) cashRefunds += Number(m.cashAmount ?? 0);
  }

  let cashSales = 0, upiSales = 0, cardSales = 0, creditSales = 0, discountsTotal = 0;
  for (const inv of invoices) {
    discountsTotal += Number(inv.discountTotal);
    for (const p of inv.payments) {
      if (p.method === "CASH") cashSales += Number(p.amount);
      else if (p.method === "UPI") upiSales += Number(p.amount);
      else if (p.method === "CARD") cardSales += Number(p.amount);
      else if (p.method === "CREDIT") creditSales += Number(p.amount);
    }
  }
  const totalSales = invoices.reduce((sum, i) => sum + Number(i.grandTotal), 0);
  const expensesTotal = Number(expenses._sum.amount ?? 0);
  const openingCash = lastClosing ? Number(lastClosing.actualCash) : 0;
  const expectedCash = openingCash + cashSales - expensesTotal - cashRefunds;

  return { byStall: await stallSplitToday(businessId, invoices), totalSales, cashSales, upiSales, cardSales, creditSales, expensesTotal, discountsTotal, refundsTotal, cashRefunds, openingCash, expectedCash };
}

/** Stalls feature: today's sales, cash / UPI and expenses per stall (empty when stalls are off). */
async function stallSplitToday(businessId: string, invoices?: SplittableInvoice[]) {
  const cfg = await getStalls(businessId);
  if (!cfg.enabled) return [];
  const start = todayDateOnly();
  const [inv, exp] = await Promise.all([
    invoices
      ? Promise.resolve(invoices)
      : prisma.invoice.findMany({
          where: { businessId, createdAt: { gte: start }, status: { notIn: ["CANCELLED", "REFUNDED"] } },
          select: { grandTotal: true, payments: { select: { method: true, amount: true } }, items: { select: { lineTotal: true, stallId: true } } },
        }),
    prisma.expense.findMany({ where: { businessId, date: { gte: start } }, select: { amount: true, stallId: true } }),
  ]);
  return totalsByStall(inv, cfg.all, exp);
}

export async function GET() {
  try {
    const session = await requireSession();
    const existing = await prisma.dayClosing.findUnique({
      where: { businessId_date: { businessId: session.businessId, date: todayKey() } },
    });

    if (existing) {
      return NextResponse.json({ closed: true, closing: existing, byStall: await stallSplitToday(session.businessId) });
    }

    const summary = await computeTodaySummary(session.businessId);
    return NextResponse.json({ closed: false, summary });
  } catch (err) {
    if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    console.error(err);
    return NextResponse.json({ error: "Unable to load day closing summary." }, { status: 500 });
  }
}

const closeSchema = z.object({ actualCash: z.number().nonnegative() });

export async function POST(req: Request) {
  try {
    const session = await requireSession();
    assertPermission(session.role, "dayClosing.perform");

    const parsed = closeSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: "Enter the counted cash amount." }, { status: 400 });

    const alreadyClosed = await prisma.dayClosing.findUnique({
      where: { businessId_date: { businessId: session.businessId, date: todayKey() } },
    });
    if (alreadyClosed) {
      return NextResponse.json({ error: "Today has already been closed." }, { status: 409 });
    }

    const summary = await computeTodaySummary(session.businessId);
    const cashDifference = parsed.data.actualCash - summary.expectedCash;

    const closing = await prisma.dayClosing.create({
      data: {
        businessId: session.businessId,
        date: todayKey(),
        totalSales: summary.totalSales,
        cashSales: summary.cashSales,
        upiSales: summary.upiSales,
        cardSales: summary.cardSales,
        creditSales: summary.creditSales,
        expensesTotal: summary.expensesTotal,
        discountsTotal: summary.discountsTotal,
        refundsTotal: summary.refundsTotal,
        openingCash: summary.openingCash,
        expectedCash: summary.expectedCash,
        actualCash: parsed.data.actualCash,
        cashDifference,
        closedByStaffId: session.staffId,
        locked: true,
      },
    });

    await prisma.auditLog.create({
      data: {
        businessId: session.businessId,
        staffId: session.staffId,
        action: "DAY_CLOSED",
        entity: "DayClosing",
        entityId: closing.id,
        metadata: { cashDifference },
      },
    });

    return NextResponse.json({ closing });
  } catch (err) {
    if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    if (err instanceof PermissionError) return NextResponse.json({ error: "Not permitted" }, { status: 403 });
    console.error(err);
    return NextResponse.json({ error: "Unable to close the day." }, { status: 500 });
  }
}
