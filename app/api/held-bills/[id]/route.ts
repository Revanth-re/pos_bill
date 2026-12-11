import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { requireSession, UnauthenticatedError } from "@/lib/auth";
import { assertPermission, PermissionError } from "@/lib/permissions";
import { holdBillSchema } from "@/validations/billing";
import { TICKET_ACTION, isOpenBill, type TicketMeta } from "@/lib/kitchen/tickets";

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession();
    const { id } = await params;

    const bill = await prisma.heldBill.findFirst({ where: { id, businessId: session.businessId }, select: { cartJson: true } });
    if (bill && isOpenBill(bill.cartJson)) {
      // Food already went to the kitchen: only the owner / manager can cancel it (stops "deleted after eating").
      if (session.role !== "OWNER" && session.role !== "MANAGER") {
        return NextResponse.json({ error: "Only the owner or manager can cancel a bill that was sent to the kitchen." }, { status: 403 });
      }
      const tickets = await prisma.auditLog.findMany({ where: { businessId: session.businessId, action: TICKET_ACTION, entityId: id } });
      await prisma.$transaction([
        ...tickets.map((t) => prisma.auditLog.update({ where: { id: t.id }, data: { metadata: { ...(t.metadata as TicketMeta), cancelled: true } } })),
        prisma.auditLog.create({ data: { businessId: session.businessId, staffId: session.staffId, action: "OPEN_BILL_CANCELLED", entity: "HeldBill", entityId: id, metadata: { table: bill.cartJson.table } } }),
      ]);
    }
    await prisma.heldBill.deleteMany({
      where: { id, businessId: session.businessId },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof UnauthenticatedError) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }
    console.error(err);
    return NextResponse.json({ error: "Unable to delete the held bill." }, { status: 500 });
  }
}

// PUT /api/held-bills/:id — save changes to a held bill that was resumed and held
// again (same bill stays in the list, no duplicate copy).
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession();
    assertPermission(session.role, "billing.create");
    const { id } = await params;
    const parsed = holdBillSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: "Invalid hold-bill payload" }, { status: 400 });
    // An open bill (sent to the kitchen) keeps its table and what the kitchen already got.
    const cur = await prisma.heldBill.findFirst({ where: { id, businessId: session.businessId }, select: { cartJson: true } });
    const keep = cur && isOpenBill(cur.cartJson) ? { kitchen: true, table: cur.cartJson.table, sentQty: cur.cartJson.sentQty } : {};
    const res = await prisma.heldBill.updateMany({
      where: { id, businessId: session.businessId },
      data: { cartJson: { ...parsed.data, ...keep }, label: "table" in keep ? undefined : parsed.data.label ?? undefined },
    });
    if (res.count === 0) return NextResponse.json({ error: "Held bill not found" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    if (err instanceof PermissionError) return NextResponse.json({ error: "Not permitted" }, { status: 403 });
    console.error(err);
    return NextResponse.json({ error: "Unable to hold the bill." }, { status: 500 });
  }
}
