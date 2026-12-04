import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { requireSession, UnauthenticatedError } from "@/lib/auth";
import { assertPermission, PermissionError } from "@/lib/permissions";
import { checkFeatureAccess, PlanRestrictionError, planErrorResponse } from "@/lib/subscription/service";

const businessSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  gstin: z.string().max(20).optional(),
  gstEnabled: z.boolean().optional(),
  taxInclusive: z.boolean().optional(),
  cgstPercent: z.number().min(0).max(28).optional(),
  sgstPercent: z.number().min(0).max(28).optional(),
  igstPercent: z.number().min(0).max(28).optional(),
  invoicePrefix: z.string().min(1).max(10).optional(),
  language: z.enum(["en", "hi", "ta", "te", "kn", "ml", "mr", "bn", "gu", "pa"]).optional(),
  kitchenEnabled: z.boolean().optional(),
});

/** Tax settings the billing screen caches, so bill totals are exact even offline. */
export async function GET() {
  try {
    const session = await requireSession();
    const b = await prisma.business.findUniqueOrThrow({
      where: { id: session.businessId },
      select: { gstEnabled: true, taxInclusive: true, cgstPercent: true, sgstPercent: true, igstPercent: true },
    });
    return NextResponse.json({
      tax: {
        gstEnabled: b.gstEnabled,
        taxInclusive: b.taxInclusive,
        cgstPercent: Number(b.cgstPercent),
        sgstPercent: Number(b.sgstPercent),
        igstPercent: Number(b.igstPercent),
      },
    });
  } catch (err) {
    if (err instanceof PlanRestrictionError) return planErrorResponse(err);
    if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    console.error(err);
    return NextResponse.json({ error: "Unable to load settings." }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const session = await requireSession();
    assertPermission(session.role, "settings.manage");

    const parsed = businessSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid settings", issues: parsed.error.flatten() }, { status: 400 });
    }

    // Adding / changing the GSTIN (GST invoices) needs a plan with GST billing.
    if (parsed.data.gstin && parsed.data.gstin.trim()) {
      const cur = await prisma.business.findUnique({ where: { id: session.businessId }, select: { gstin: true } });
      if ((cur?.gstin ?? "").trim().toUpperCase() !== parsed.data.gstin.trim().toUpperCase()) {
        await checkFeatureAccess(session.businessId, "gst_billing");
      }
    }

    const business = await prisma.business.update({
      where: { id: session.businessId },
      data: parsed.data,
    });

    await prisma.auditLog.create({
      data: {
        businessId: session.businessId,
        staffId: session.staffId,
        action: "SETTINGS_UPDATED",
        entity: "Business",
        entityId: business.id,
        metadata: parsed.data,
      },
    });

    revalidateTag(`business-${session.businessId}`, { expire: 0 }); // app shell shows the new name/language now
    return NextResponse.json({ business });
  } catch (err) {
    if (err instanceof PlanRestrictionError) return planErrorResponse(err);
    if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    if (err instanceof PermissionError) return NextResponse.json({ error: "Not permitted" }, { status: 403 });
    console.error(err);
    return NextResponse.json({ error: "Unable to save settings. Please try again." }, { status: 500 });
  }
}
