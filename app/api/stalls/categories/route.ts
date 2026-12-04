import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { requireSession, UnauthenticatedError } from "@/lib/auth";
import { assertPermission, PermissionError } from "@/lib/permissions";

const schema = z.object({ categoryId: z.string().min(1), stallId: z.string().min(1).nullable() });

/** PUT /api/stalls/categories — put a category (and so its products) under a stall, or none. */
export async function PUT(req: Request) {
  try {
    const session = await requireSession();
    assertPermission(session.role, "settings.manage");
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    const { categoryId, stallId } = parsed.data;
    const [cat, stall] = await Promise.all([
      prisma.category.findFirst({ where: { id: categoryId, businessId: session.businessId } }),
      stallId ? prisma.stall.findFirst({ where: { id: stallId, businessId: session.businessId, isActive: true } }) : Promise.resolve(true),
    ]);
    if (!cat || !stall) return NextResponse.json({ error: "Not found" }, { status: 404 });
    await prisma.category.update({ where: { id: categoryId }, data: { stallId } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    if (err instanceof PermissionError) return NextResponse.json({ error: "Only the owner can change stalls." }, { status: 403 });
    console.error(err);
    return NextResponse.json({ error: "Unable to save." }, { status: 500 });
  }
}
