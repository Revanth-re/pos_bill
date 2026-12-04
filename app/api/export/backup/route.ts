import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { requireSession, UnauthenticatedError } from "@/lib/auth";
import { checkFeatureAccess, PlanRestrictionError, planErrorResponse } from "@/lib/subscription/service";
import { istDateString } from "@/lib/reports/range";

/**
 * Full data backup the owner can keep (Starter plan and above: feature "cloud_backup").
 * Everything is always saved safely on Billo's servers; this is the shop's own copy.
 */
export async function GET() {
  try {
    const session = await requireSession();
    if (session.role !== "OWNER") return NextResponse.json({ error: "Only the owner can download a backup." }, { status: 403 });
    await checkFeatureAccess(session.businessId, "cloud_backup");
    const businessId = session.businessId;
    const [business, categories, products, customers, ledger, invoices, expenseCategories, expenses, staff] = await Promise.all([
      prisma.business.findUnique({ where: { id: businessId }, select: { name: true, phone: true, email: true, address: true, city: true, state: true, pincode: true, gstin: true, invoicePrefix: true, createdAt: true } }),
      prisma.category.findMany({ where: { businessId }, select: { id: true, name: true } }),
      prisma.product.findMany({ where: { businessId }, select: { id: true, name: true, categoryId: true, unit: true, sellingPrice: true, purchasePrice: true, gstPercent: true, status: true, sku: true, barcode: true } }),
      prisma.customer.findMany({ where: { businessId }, select: { id: true, name: true, phone: true, email: true, address: true, outstandingBalance: true, createdAt: true } }),
      prisma.customerLedger.findMany({ where: { businessId }, take: 100_000 }),
      prisma.invoice.findMany({
        where: { businessId },
        orderBy: { createdAt: "asc" },
        take: 100_000,
        select: {
          invoiceNumber: true, createdAt: true, status: true, subtotal: true, discountTotal: true, cgstTotal: true, sgstTotal: true, igstTotal: true, grandTotal: true,
          items: { select: { productName: true, quantity: true, unitPrice: true, lineTotal: true, gstPercent: true } },
          payments: { select: { method: true, amount: true } },
          order: { select: { type: true, customerId: true } },
        },
      }),
      prisma.expenseCategory.findMany({ where: { businessId }, select: { id: true, name: true } }),
      prisma.expense.findMany({ where: { businessId }, select: { date: true, amount: true, description: true, paymentMethod: true, categoryId: true } }),
      prisma.staff.findMany({ where: { businessId }, select: { role: true, status: true, user: { select: { name: true, email: true } } } }),
    ]);
    const body = JSON.stringify({ format: "billo-backup-v1", exportedAt: new Date().toISOString(), business, categories, products, customers, ledger, invoices, expenseCategories, expenses, staff });  // money values are exact decimal strings
    return new Response(body, {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="billo-backup-${istDateString(new Date())}.json"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    if (err instanceof PlanRestrictionError) return planErrorResponse(err);
    if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    console.error(err);
    return NextResponse.json({ error: "Unable to make the backup." }, { status: 500 });
  }
}
