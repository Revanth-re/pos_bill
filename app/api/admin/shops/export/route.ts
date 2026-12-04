import { requireBilloAdmin } from "@/lib/subscription/adminGuard";
import { subscriptionError } from "@/lib/subscription/http";
import { loadFleet } from "@/lib/admin/fleet";
import { toCsv, csvResponse } from "@/lib/reports/csv";
import { istDateKey } from "@/lib/time";

/** GET /api/admin/shops/export — every shop with usage, plan and health as a CSV (Billo team only). */
export async function GET(req: Request) {
  try {
    await requireBilloAdmin();
    const q = (new URL(req.url).searchParams.get("q") ?? "").trim().toLowerCase();
    const { shops } = await loadFleet();
    const rows = shops
      .filter((s) => !q || [s.name, s.city, s.phone, s.owner?.name, s.owner?.email, s.owner?.phone].some((v) => v?.toLowerCase().includes(q)))
      .map((s) => [
        s.name, s.city, s.state, s.phone, s.owner?.name, s.owner?.email, s.owner?.phone,
        s.stage, s.plan.name, s.plan.kind, s.plan.endDate ? istDateKey(s.plan.endDate) : "", s.health,
        s.today, Math.round(s.todaySales), s.w, Math.round(s.wSales), s.m, Math.round(s.mSales), s.days7, s.days30,
        s.allBills, Math.round(s.allSales), s.products, s.staff, s.customers, s.devices, s.play,
        s.printer?.bluetooth ?? "", s.printer?.template ?? "", s.printer?.billLanguage ?? "", s.language, s.printFails7,
        s.rating ?? "", s.lastBillAt ? s.lastBillAt.toISOString() : "", s.lastSeenAt ? s.lastSeenAt.toISOString() : "", s.createdAt.toISOString(),
      ]);
    const csv = toCsv(
      ["Shop", "City", "State", "Shop phone", "Owner", "Owner email", "Owner mobile", "Status", "Plan", "Plan type", "Plan ends", "Health",
        "Bills today", "Sales today", "Bills 7d", "Sales 7d", "Bills 30d", "Sales 30d", "Days used 7d", "Days used 30d",
        "Bills all time", "Sales all time", "Products", "Logins", "Customers", "App devices", "Play Store devices",
        "Printer", "Bill template", "Bill language", "App language", "Print failures 7d", "Rating", "Last bill", "Last seen", "Joined"],
      rows
    );
    return csvResponse(csv, `billo-shops-${istDateKey(new Date())}.csv`);
  } catch (err) {
    return subscriptionError(err, "Unable to export shops.");
  }
}
