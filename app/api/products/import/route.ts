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
      prisma.product.findMany({ where: { businessId: { in: scope.ids } }, select: { id: true, name: true, businessId: true } }),
      prisma.category.findMany({ where: { businessId }, select: { id: true, name: true, sortOrder: true } }),
      prisma.stall.findMany({ where: { businessId, isActive: true }, select: { id: true, name: true } }),
    ]);
    // Items already in the shop get updated (price, category, GST, unit).
    // Items from a shared main-branch menu are left alone.
    const mine = new Map<string, string>();
    const shared = new Set<string>();
    for (const p of existing) {
      const k = p.name.trim().toLowerCase();
      if (p.businessId === businessId) mine.set(k, p.id);
      else shared.add(k);
    }
    const catByName = new Map(cats.map((c) => [c.name.trim().toLowerCase(), c.id]));
    const stallByName = new Map(stalls.map((s) => [s.name.trim().toLowerCase(), s.id]));
    let nextSort = cats.reduce((m, c) => Math.max(m, c.sortOrder), 0) + 1;

    const seen = new Set<string>();
    const rows = parsed.data.rows.filter((r) => {
      const full = productFullName(r.name, r.size || undefined).toLowerCase();
      if (seen.has(full) || (shared.has(full) && !mine.has(full))) return false;
      seen.add(full);
      return true;
    });

    // Fast path: a few bulk queries instead of one query per row/category
    // (matters a lot on a remote database).
    const newCats = [...new Map(
      rows.map((r) => r.category?.trim()).filter((c): c is string => !!c && !catByName.has(c.toLowerCase())).map((c) => [c.toLowerCase(), c])
    ).values()];
    if (newCats.length) {
      await prisma.category.createMany({
        data: newCats.map((name) => ({ businessId, name, sortOrder: nextSort++ })),
        skipDuplicates: true,
      });
      const made = await prisma.category.findMany({ where: { businessId, name: { in: newCats } }, select: { id: true, name: true } });
      for (const c of made) catByName.set(c.name.trim().toLowerCase(), c.id);
    }
    const fields = (r: (typeof rows)[number]) => ({
      name: productFullName(r.name, r.size || undefined),
      sellingPrice: r.price,
      gstPercent: r.gst,
      unit: r.unit,
      categoryId: r.category ? catByName.get(r.category.trim().toLowerCase()) ?? null : null,
      sizeGroup: r.size ? r.name : null,
      sizeLabel: r.size ? r.size : null,
    });
    const idOf = (r: (typeof rows)[number]) => mine.get(productFullName(r.name, r.size || undefined).toLowerCase());
    const toAdd = rows.filter((r) => !idOf(r));
    const toUpdate = rows.filter((r) => idOf(r));
    const data = toAdd.map((r) => ({
      businessId,
      ...fields(r),
      categoryId: fields(r).categoryId ?? undefined,
      stallId: r.stall ? stallByName.get(r.stall.trim().toLowerCase()) ?? null : null,
      trackInventory: false,
    }));
    const [made] = await prisma.$transaction([
      prisma.product.createMany({ data }),
      ...toUpdate.map((r) =>
        prisma.product.update({
          where: { id: idOf(r)! },
          data: {
            ...fields(r),
            status: "ACTIVE",
            ...(r.stall ? { stallId: stallByName.get(r.stall.trim().toLowerCase()) ?? null } : {}),
          },
        })
      ),
      prisma.auditLog.create({
        data: {
          businessId,
          staffId: session.staffId,
          action: "PRODUCTS_IMPORTED",
          entity: "Product",
          entityId: businessId,
          metadata: { added: data.length, updated: toUpdate.length, newCategories: newCats.length },
        },
      }),
    ]);
    const result = { added: made.count, updated: toUpdate.length, newCategories: newCats.length };

    return NextResponse.json({ ...result, skipped: parsed.data.rows.length - rows.length }, { status: 201 });
  } catch (err) {
    if (err instanceof PlanRestrictionError) return planErrorResponse(err);
    if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    if (err instanceof PermissionError) return NextResponse.json({ error: "Not permitted" }, { status: 403 });
    console.error(err);
    return NextResponse.json({ error: "Unable to add the products." }, { status: 500 });
  }
}
