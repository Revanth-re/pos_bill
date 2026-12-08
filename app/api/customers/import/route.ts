import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { requireSession, UnauthenticatedError } from "@/lib/auth";
import { assertPermission, PermissionError } from "@/lib/permissions";
import { CUSTOMER_IMPORT_MAX, cleanPhone } from "@/lib/customers/importRows";

// POST /api/customers/import — add many customers from an Excel sheet.
const rowSchema = z.object({
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(20).optional(),
  address: z.string().trim().max(300).optional(),
});
const bodySchema = z.object({ rows: z.array(rowSchema).min(1).max(CUSTOMER_IMPORT_MAX) });

export async function POST(req: Request) {
  try {
    const session = await requireSession();
    assertPermission(session.role, "customers.manage");
    const parsed = bodySchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Some rows are not valid. Please check the file again." }, { status: 400 });
    }
    const businessId = session.businessId;
    const existing = await prisma.customer.findMany({ where: { businessId }, select: { name: true, phone: true } });
    const phones = new Set(existing.map((c) => c.phone && cleanPhone(c.phone)).filter(Boolean) as string[]);
    const names = new Set(existing.filter((c) => !c.phone).map((c) => c.name.trim().toLowerCase()));

    const data: { businessId: string; name: string; phone?: string; address?: string }[] = [];
    for (const r of parsed.data.rows) {
      const phone = r.phone ? cleanPhone(r.phone) : null;
      if (r.phone && !phone) continue;
      if (phone ? phones.has(phone) : names.has(r.name.toLowerCase())) continue;
      if (phone) phones.add(phone);
      else names.add(r.name.toLowerCase());
      data.push({ businessId, name: r.name, ...(phone ? { phone } : {}), ...(r.address ? { address: r.address } : {}) });
    }

    const [made] = await prisma.$transaction([
      prisma.customer.createMany({ data }),
      prisma.auditLog.create({
        data: { businessId, staffId: session.staffId, action: "CUSTOMERS_IMPORTED", entity: "Customer", entityId: businessId, metadata: { added: data.length } },
      }),
    ]);
    return NextResponse.json({ added: made.count, skipped: parsed.data.rows.length - data.length }, { status: 201 });
  } catch (err) {
    if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    if (err instanceof PermissionError) return NextResponse.json({ error: "Not permitted" }, { status: 403 });
    console.error(err);
    return NextResponse.json({ error: "Unable to add the customers." }, { status: 500 });
  }
}
