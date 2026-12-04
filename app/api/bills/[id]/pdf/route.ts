import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { requireSession, UnauthenticatedError } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { getTokenNumber } from "@/lib/billing/token";
import { renderInvoicePdf } from "@/lib/pdf/invoicePdf";
import { checkFeatureAccess, PlanRestrictionError, planErrorResponse } from "@/lib/subscription/service";

export const runtime = "nodejs";

/** Real PDF of one bill (Starter plan and above: feature "pdf_invoices"). */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession();
    await checkFeatureAccess(session.businessId, "pdf_invoices");
    const { id } = await ctx.params;
    const inv = await prisma.invoice.findFirst({
      where: { id, businessId: session.businessId },
      include: {
        items: true,
        payments: true,
        staff: { include: { user: { select: { name: true } } } },
        order: { include: { customer: { select: { name: true } } } },
        business: { select: { name: true, address: true, city: true, phone: true, gstin: true } },
      },
    });
    if (!inv || (!can(session.role, "sales.view.all") && inv.staffId !== session.staffId)) {
      return NextResponse.json({ error: "Bill not found." }, { status: 404 });
    }
    const b = inv.business;
    const pdf = await renderInvoicePdf({
      invoiceNumber: inv.invoiceNumber,
      tokenNumber: await getTokenNumber(session.businessId, inv.createdAt),
      createdAt: inv.createdAt,
      status: inv.status,
      cashier: inv.staff.user.name,
      orderType: inv.order.type,
      customerName: inv.order.customer?.name ?? null,
      business: { name: b.name, address: [b.address, b.city, b.phone].filter(Boolean).join(", ") || null, gstin: b.gstin },
      items: inv.items.map((i) => ({ name: i.productName, qty: Number(i.quantity), unitPrice: Number(i.unitPrice), total: Number(i.lineTotal) })),
      subtotal: Number(inv.subtotal),
      discountTotal: Number(inv.discountTotal),
      cgstTotal: Number(inv.cgstTotal),
      sgstTotal: Number(inv.sgstTotal),
      igstTotal: Number(inv.igstTotal),
      grandTotal: Number(inv.grandTotal),
      payments: inv.payments.map((p) => ({ method: p.method, amount: Number(p.amount) })),
    });
    return new Response(Buffer.from(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${inv.invoiceNumber.replace(/[^A-Za-z0-9_-]/g, "_")}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    if (err instanceof PlanRestrictionError) return planErrorResponse(err);
    if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    console.error(err);
    return NextResponse.json({ error: "Unable to make the PDF." }, { status: 500 });
  }
}
