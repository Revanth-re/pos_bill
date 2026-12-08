import { NextResponse } from "next/server";
import { requireSession, UnauthenticatedError } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { renderInvoicePdf } from "@/lib/pdf/invoicePdf";
import { loadBill, pdfFileName } from "@/lib/billing/billForShare";
import { checkFeatureAccess, PlanRestrictionError, planErrorResponse } from "@/lib/subscription/service";

export const runtime = "nodejs";

/** Real PDF of one bill (Starter plan and above: feature "pdf_invoices"). */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession();
    await checkFeatureAccess(session.businessId, "pdf_invoices");
    const { id } = await ctx.params;
    const found = await loadBill(id, session.businessId);
    if (!found || (!can(session.role, "sales.view.all") && found.staffId !== session.staffId)) {
      return NextResponse.json({ error: "Bill not found." }, { status: 404 });
    }
    const pdf = await renderInvoicePdf(found.bill);
    return new Response(Buffer.from(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${pdfFileName(found.bill.invoiceNumber)}"`,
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
