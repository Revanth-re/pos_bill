import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { requireSession, UnauthenticatedError } from "@/lib/auth";
import { assertPermission, PermissionError } from "@/lib/permissions";

const schema = z.object({
  name: z.string().trim().min(1).max(40).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  /** false = remove the stall (kept for old reports; its categories become "no stall"). */
  isActive: z.boolean().optional(),
});

/** PATCH /api/stalls/:id — rename, recolour or remove a stall. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession();
    assertPermission(session.role, "settings.manage");
    const { id } = await params;
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Invalid stall" }, { status: 400 });
    const stall = await prisma.stall.findFirst({ where: { id, businessId: session.businessId } });
    if (!stall) return NextResponse.json({ error: "Stall not found" }, { status: 404 });
    const updated = await prisma.$transaction(async (tx) => {
      if (parsed.data.isActive === false) {
        await tx.category.updateMany({ where: { stallId: id }, data: { stallId: null } });
        await tx.product.updateMany({ where: { stallId: id }, data: { stallId: null } });
      }
      return tx.stall.update({ where: { id }, data: parsed.data, select: { id: true, name: true, color: true, isActive: true } });
    });
    return NextResponse.json({ stall: updated });
  } catch (err) {
    if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    if (err instanceof PermissionError) return NextResponse.json({ error: "Only the owner can change stalls." }, { status: 403 });
    console.error(err);
    return NextResponse.json({ error: "Unable to save the stall." }, { status: 500 });
  }
}
