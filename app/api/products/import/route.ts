import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { requireSession, UnauthenticatedError } from "@/lib/auth";
import { getMenuScope } from "@/lib/menu";
import { assertPermission, PermissionError } from "@/lib/permissions";
import { checkPlanLimit, PlanRestrictionError, planErrorResponse } from "@/lib/subscription/service";
import { GST_RATES, IMPORT_MAX_ROWS, productFullName } from "@/lib/products/importRows";

// POST /api/products/import — add many products from an Excel sheet.
// The browser already checked the rows; we check them again here.
const rowSchema = z.object({
  name: z.string().trim().min(1).max(100),
  price: z.number().positive().max(1_000_000),
  category: z.string().trim().max(60).optional(),
  size: z.string().trim().max(30).optional(),
  gst: z.number().refine((n) => (GST_RATES as readonly number[]).includes(n)).default(0),
  unit: z.string().trim().min(1).max(20).default("pc"),
  stall: z.string().trim().max(60).optional(),
});
const bodySchema = z.object({ rows: z.array(rowSchema).min(1).max(IMPORT_MAX_ROWS) });

export async function POST(req: Request) {
  try {
    const session = await requireSession();
    assertPermission(session.role, "products.create");
    await checkPlanLimit(session.businessId, "maxProducts");

    const parsed = bodySchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Some rows are not valid. Please check the file again." }, { status: 400 });
    }
    const businessId = session.businessId;
    const scope = await getMenuScope(businessId);

    const [existing, cats, stalls] = await Promise.all([
      prisma.product.findMany({ where: { businessId: { in: scope.ids } }, select: { name: true } }),
      prisma.category.findMany({ where: { businessId }, select: { id: true, name: true, sortOrder: true } }),
      prisma.stall.findMany({ where: { businessId, isActive: true }, select: { id: true, name: true } }),
    ]);
    const have = new Set(existing.map((p) => p.name.trim().toLowerCase()));
    const catByName = new Map(cats.map((c) => [c.name.trim().toLowerCase(), c.id]));
    const stallByName = new Map(stalls.map((s) => [s.name.trim().toLowerCase(), s.id]));
    let nextSort = cats.reduce((m, c) => Math.max(m, c.sortOrder), 0) + 1;

    // Rows to save (skip names already there or repeated in the file).
    const rows = parsed.data.rows.filter((r) => {
      const full = productFullName(r.name, r.size || undefined).toLowerCase();
      if (have.has(full)) return false;
      have.add(full);
      return true;
    });

    // Size rows become "Veg Biryani (Half)" etc., grouped by item name.
    const result = await prisma.$transaction(
      async (tx) => {
        let newCategories = 0;
        for (const r of rows) {
          const c = r.category?.trim();
          if (c && !catByName.has(c.toLowerCase())) {
            const made = await tx.category.create({ data: { businessId, name: c, sortOrder: nextSort++ } });
            catByName.set(c.toLowerCase(), made.id);
            newCategories++;
          }
        }
        const data = rows.map((r) => ({
          businessId,
          name: productFullName(r.name, r.size || undefined),
          sellingPrice: r.price,
          gstPercent: r.gst,
          unit: r.unit,
          categoryId: r.category ? catByName.get(r.category.trim().toLowerCase()) : undefined,
          stallId: r.stall ? stallByName.get(r.stall.trim().toLowerCase()) ?? null : null,
          sizeGroup: r.size ? r.name : null,
          sizeLabel: r.size ? r.size : null,
          trackInventory: false,
        }));
        const made = data.length ? await tx.product.createMany({ data }) : { count: 0 };
        await tx.auditLog.create({
          data: {
            businessId,
            staffId: session.staffId,
            action: "PRODUCTS_IMPORTED",
            entity: "Product",
            entityId: businessId,
            metadata: { added: data.length, newCategories },
          },
        });
        return { added: made.count, newCategories };
      },
      { timeout: 30_000 }
    );

    return NextResponse.json({ ...result, skipped: parsed.data.rows.length - rows.length }, { status: 201 });
  } catch (err) {
    if (err instanceof PlanRestrictionError) return planErrorResponse(err);
    if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    if (err instanceof PermissionError) return NextResponse.json({ error: "Not permitted" }, { status: 403 });
    console.error(err);
    return NextResponse.json({ error: "Unable to add the products." }, { status: 500 });
  }
}
