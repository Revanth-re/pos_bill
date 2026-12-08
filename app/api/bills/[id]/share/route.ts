import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { requireSession, UnauthenticatedError } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { billShareCode } from "@/lib/billing/shareLink";

/** GET /api/bills/:id/share → { code } for the public bill link /b/<code>. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession();
    const { id } = await ctx.params;
    const inv = await prisma.invoice.findFirst({ where: { id, businessId: session.businessId }, select: { id: true, staffId: true } });
    if (!inv || (!can(session.role, "sales.view.all") && inv.staffId !== session.staffId)) {
      return NextResponse.json({ error: "Bill not found." }, { status: 404 });
    }
    return NextResponse.json({ code: billShareCode(inv.id) });
  } catch (err) {
    if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    console.error(err);
    return NextResponse.json({ error: "Unable to make the link." }, { status: 500 });
  }
}
