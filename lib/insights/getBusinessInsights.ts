import { prisma } from "@/lib/db/prisma";
import { istDayStart, istDaysAgoStart, istHour } from "@/lib/time";
import type { NotificationType } from "@prisma/client";

export interface Insight {
  type: NotificationType;
  /** Icon name, drawn by the dashboard (no emojis in the app). */
  icon: "down" | "up" | "money" | "calendar";
  title: string;
  message: string;
  actionLabel: string;
  actionUrl: string;
}

/**
 * Computes today's business alerts directly from live data — no chatbot,
 * no free-form LLM text, just thresholds and comparisons against the
 * app's own numbers, per spec §15 ("Do NOT build a chatbot... focus only
 * on automatically generated business insights from the application's
 * own data"). This intentionally stays simple for Phase 1/4 — a fuller
 * version would add week-over-week trend and food-cost alerts once
 * Sales Tracking (Phase 2) and Recipes (Phase 4) have enough history.
 */
export async function getBusinessInsights(businessId: string): Promise<Insight[]> {
  const insights: Insight[] = [];

  // (No stock insights — Billo sells by plate and doesn't count stock.)

  // India-time days (servers run in UTC).
  const yesterdayStart = istDaysAgoStart(1);
  const yesterdayEnd = new Date(istDayStart().getTime() - 1);
  const dayBeforeStart = istDaysAgoStart(2);
  const dayBeforeEnd = new Date(yesterdayStart.getTime() - 1);

  const [yesterdayInvoices, dayBeforeInvoices] = await Promise.all([
    prisma.invoice.findMany({
      where: { businessId, createdAt: { gte: yesterdayStart, lte: yesterdayEnd }, status: { notIn: ["CANCELLED", "REFUNDED"] } },
      select: { grandTotal: true },
    }),
    prisma.invoice.findMany({
      where: { businessId, createdAt: { gte: dayBeforeStart, lte: dayBeforeEnd }, status: { notIn: ["CANCELLED", "REFUNDED"] } },
      select: { grandTotal: true },
    }),
  ]);
  const yesterdaySales = yesterdayInvoices.reduce((sum, i) => sum + Number(i.grandTotal), 0);
  const dayBeforeSales = dayBeforeInvoices.reduce((sum, i) => sum + Number(i.grandTotal), 0);

  if (dayBeforeSales > 0) {
    const changePercent = ((yesterdaySales - dayBeforeSales) / dayBeforeSales) * 100;
    if (changePercent <= -10) {
      insights.push({
        type: "SALES_DROP",
        icon: "down",
        title: `Sales dropped ${Math.abs(changePercent).toFixed(0)}% yesterday`,
        message: `₹${yesterdaySales.toLocaleString("en-IN")} vs ₹${dayBeforeSales.toLocaleString("en-IN")} the day before`,
        actionLabel: "View Sales",
        actionUrl: "/sales",
      });
    } else if (changePercent >= 15) {
      insights.push({
        type: "INFO",
        icon: "up",
        title: `Sales grew ${changePercent.toFixed(0)}% yesterday`,
        message: `₹${yesterdaySales.toLocaleString("en-IN")} vs ₹${dayBeforeSales.toLocaleString("en-IN")} the day before`,
        actionLabel: "View Sales",
        actionUrl: "/sales",
      });
    }
  }

  const customersWithCredit = await prisma.customer.aggregate({
    where: { businessId, outstandingBalance: { gt: 0 } },
    _sum: { outstandingBalance: true },
    _count: true,
  });
  const pendingCredit = Number(customersWithCredit._sum.outstandingBalance ?? 0);
  if (pendingCredit > 0) {
    insights.push({
      type: "PENDING_CREDIT",
      icon: "money",
      title: `₹${pendingCredit.toLocaleString("en-IN")} customer credit pending`,
      message: `Across ${customersWithCredit._count} customer${customersWithCredit._count > 1 ? "s" : ""}`,
      actionLabel: "View Udhaari",
      actionUrl: "/customers",
    });
  }

  const soonExpiring = await prisma.tiffinSubscription.count({
    where: {
      businessId,
      status: "ACTIVE",
      endDate: { lte: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000) },
    },
  });
  if (soonExpiring > 0) {
    insights.push({
      type: "TIFFIN_EXPIRY",
      icon: "calendar",
      title: `${soonExpiring} tiffin plan${soonExpiring > 1 ? "s" : ""} expiring within 3 days`,
      message: "Renew before the customer runs out of meals",
      actionLabel: "View Tiffin",
      actionUrl: "/tiffin",
    });
  }

  return insights;
}

/**
 * Three short, plain-English lines for the owner dashboard:
 * vs-yesterday trend (same time of day), peak hour, best seller.
 */
export async function getQuickInsights(
  businessId: string,
  todayInvoices: { createdAt: Date; grandTotal: unknown; items: { productName: string; quantity: unknown }[] }[],
  todaySales: number
): Promise<string[]> {
  const lines: string[] = [];
  if (todayInvoices.length === 0) return ["No sales recorded today yet."];

  // Compare with yesterday up to the same clock time, so the morning isn't compared to a full day.
  const now = new Date();
  const yStart = istDaysAgoStart(1);
  const ySameTime = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const ySales = await prisma.invoice.aggregate({
    where: { businessId, createdAt: { gte: yStart, lte: ySameTime }, status: { notIn: ["CANCELLED", "REFUNDED"] } },
    _sum: { grandTotal: true },
  });
  const y = Number(ySales._sum.grandTotal ?? 0);
  if (y > 0) {
    const pct = Math.round(((todaySales - y) / y) * 100);
    lines.push(pct === 0 ? "Sales are level with yesterday." : `Sales are ${Math.abs(pct)}% ${pct > 0 ? "higher" : "lower"} than yesterday.`);
  }

  const byHour = new Map<number, number>();
  for (const inv of todayInvoices) {
    const h = istHour(inv.createdAt); // India time
    byHour.set(h, (byHour.get(h) ?? 0) + Number(inv.grandTotal));
  }
  const [peak] = Array.from(byHour.entries()).sort((a, b) => b[1] - a[1]);
  if (peak) {
    const fmt = (h: number) => `${((h + 11) % 12) + 1} ${h < 12 ? "AM" : "PM"}`;
    lines.push(`Peak sales between ${fmt(peak[0])} – ${fmt((peak[0] + 1) % 24)}.`);
  }

  const byItem = new Map<string, number>();
  for (const inv of todayInvoices) for (const it of inv.items) byItem.set(it.productName, (byItem.get(it.productName) ?? 0) + Number(it.quantity));
  const [best] = Array.from(byItem.entries()).sort((a, b) => b[1] - a[1]);
  if (best) lines.push(`${best[0]} is today's best-selling product.`);

  return lines;
}
