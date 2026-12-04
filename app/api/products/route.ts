import { NextResponse } from "next/server";
import { checkPlanLimit, PlanRestrictionError, planErrorResponse } from "@/lib/subscription/service";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { requireSession, UnauthenticatedError } from "@/lib/auth";
import { getMenuScope, mergeByName } from "@/lib/menu";
import { assertPermission, PermissionError } from "@/lib/permissions";

const productSchema = z.object({
  name: z.string().min(1).max(120),
  alias: z.string().max(120).optional(),
  sku: z.string().max(60).optional(),
  barcode: z.string().max(60).optional(),
  // "No category" in the form sends "" — treat it as no category.
  categoryId: z.preprocess((v) => (v === "" || v === null ? undefined : v), z.string().cuid().optional()),
  unit: z.string().min(1).max(20).default("pc"),
  purchasePrice: z.number().nonnegative().default(0),
  sellingPrice: z.number().positive(),
  mrp: z.number().nonnegative().optional(),
  gstPercent: z.number().min(0).max(28).default(5),
  trackInventory: z.boolean().default(true),
  currentStock: z.number().nonnegative().default(0),
  minStock: z.number().nonnegative().default(0),
  imageUrl: z.string().max(500).optional(),
  sizeGroup: z.string().trim().max(120).optional(),
  sizeLabel: z.string().trim().max(40).optional(),
  stallId: z.string().min(1).nullable().optional(),
});

// GET /api/products?q=search — used by POS search (name/SKU/barcode/alias)
// and by the product management screen. Kept to a single indexed query so
// it stays fast on a shared tablet with a mediocre connection.
export async function GET(req: Request) {
  try {
    const session = await requireSession();
    const { searchParams } = new URL(req.url);
    const q = searchParams.get("q")?.trim();
    const categoryId = searchParams.get("categoryId") ?? undefined;
    const statusAll = searchParams.get("status") === "all";
    const limitParam = Number(searchParams.get("limit") ?? (statusAll ? 500 : 200));
    const take = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 500) : 200;

    const scope = await getMenuScope(session.businessId);
    const rows = await prisma.product.findMany({
      where: {
        businessId: { in: scope.ids },
        openPrice: false,
        ...(statusAll ? {} : { status: "ACTIVE" }),
        ...(categoryId ? { categoryId } : {}),
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: "insensitive" } },
                { alias: { contains: q, mode: "insensitive" } },
                { sku: { contains: q, mode: "insensitive" } },
                { barcode: { equals: q } },
              ],
            }
          : {}),
      },
      include: { category: { select: { name: true } } },
      orderBy: { name: "asc" },
      take,
    });

    // Main shop's items show in every outlet; point them at this outlet's same-name category.
    const products = mergeByName(rows, session.businessId);
    if (scope.ids.length > 1) {
      const ownCats = await prisma.category.findMany({ where: { businessId: session.businessId }, select: { id: true, name: true } });
      const byName = new Map(ownCats.map((c) => [c.name.trim().toLowerCase(), c.id]));
      for (const p of products) {
        if (p.shared && p.category) p.categoryId = byName.get(p.category.name.trim().toLowerCase()) ?? p.categoryId;
      }
    }
    return NextResponse.json({ products, sharedFrom: scope.ids.length > 1 ? scope.mainName : null });
  } catch (err) {
    if (err instanceof PlanRestrictionError) return planErrorResponse(err);
    if (err instanceof UnauthenticatedError) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }
    console.error(err);
    return NextResponse.json({ error: "Unable to load products." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await requireSession();
    assertPermission(session.role, "products.create");
    await checkPlanLimit(session.businessId, "maxProducts");

    const parsed = productSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid product data", issues: parsed.error.flatten() },
        { status: 400 }
      );
    }

    if (parsed.data.stallId && !(await prisma.stall.findFirst({ where: { id: parsed.data.stallId, businessId: session.businessId, isActive: true } }))) {
      return NextResponse.json({ error: "Stall not found" }, { status: 404 });
    }
    const product = await prisma.product.create({
      data: { ...parsed.data, businessId: session.businessId },
    });

    await prisma.auditLog.create({
      data: {
        businessId: session.businessId,
        staffId: session.staffId,
        action: "PRODUCT_CREATED",
        entity: "Product",
        entityId: product.id,
      },
    });

    return NextResponse.json({ product }, { status: 201 });
  } catch (err) {
    if (err instanceof PlanRestrictionError) return planErrorResponse(err);
    if (err instanceof UnauthenticatedError) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }
    if (err instanceof PermissionError) {
      return NextResponse.json({ error: "Not permitted" }, { status: 403 });
    }
    console.error(err);
    return NextResponse.json({ error: "Unable to save the product." }, { status: 500 });
  }
}
