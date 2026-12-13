import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { requireSession, UnauthenticatedError } from "@/lib/auth";
import { assertPermission, PermissionError } from "@/lib/permissions";

const renameSchema = z.object({
  name: z.string().trim().min(1).max(60),
});

/** PATCH /api/categories/[id] — rename a category belonging to this shop. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession();
    assertPermission(session.role, "products.edit");
    const { id } = await params;

    const parsed = renameSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Invalid category name" }, { status: 400 });

    const existing = await prisma.category.findFirst({ where: { id, businessId: session.businessId } });
    if (!existing) return NextResponse.json({ error: "Category not found" }, { status: 404 });

    const dup = await prisma.category.findFirst({
      where: {
        businessId: session.businessId,
        id: { not: id },
        name: { equals: parsed.data.name, mode: "insensitive" },
      },
    });
    if (dup) return NextResponse.json({ error: "A category with this name already exists." }, { status: 409 });

    const category = await prisma.category.update({ where: { id }, data: { name: parsed.data.name } });
    return NextResponse.json({ category });
  } catch (err) {
    if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    if (err instanceof PermissionError) return NextResponse.json({ error: "Not permitted" }, { status: 403 });
    console.error(err);
    return NextResponse.json({ error: "Unable to rename the category." }, { status: 500 });
  }
}

/** DELETE /api/categories/[id] — delete a category; products in it remain intact with no category. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession();
    assertPermission(session.role, "products.delete");
    const { id } = await params;

    const existing = await prisma.category.findFirst({ where: { id, businessId: session.businessId } });
    if (!existing) return NextResponse.json({ error: "Category not found" }, { status: 404 });

    await prisma.$transaction([
      prisma.product.updateMany({ where: { businessId: session.businessId, categoryId: id }, data: { categoryId: null } }),
      prisma.category.delete({ where: { id } }),
    ]);

    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    if (err instanceof PermissionError) return NextResponse.json({ error: "Not permitted" }, { status: 403 });
    console.error(err);
    return NextResponse.json({ error: "Unable to remove the category." }, { status: 500 });
  }
}
