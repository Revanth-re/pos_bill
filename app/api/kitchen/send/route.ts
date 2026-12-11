import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { requireSession, UnauthenticatedError } from "@/lib/auth";
import { assertPermission, PermissionError } from "@/lib/permissions";
import { getMenuScope } from "@/lib/menu";
import { holdBillSchema } from "@/validations/billing";
import { TICKET_ACTION, isOpenBill, newSince, qtyMap, ticketItems, type TicketMeta } from "@/lib/kitchen/tickets";

/**
 * POST /api/kitchen/send — "Send to Kitchen" (eat first, pay later).
 * New bill: saves it as an open bill for the table and sends every item.
 * Open bill again (customer ordered more): saves the cart and sends ONLY the new items as an extra ticket.
 * Nothing is charged and no stock moves until the bill is paid.
 */
const Body = holdBillSchema.extend({
  heldBillId: z.string().cuid().optional(),
  table: z.string().trim().min(1).max(20).optional(),
});

export async function POST(req: Request) {
  try {
    const session = await requireSession();
    assertPermission(session.role, "billing.create");
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Invalid order" }, { status: 400 });
    const { heldBillId, table: tableIn, ...cart } = parsed.data;

    const biz = await prisma.business.findUnique({ where: { id: session.businessId }, select: { kitchenEnabled: true } });
    if (!biz?.kitchenEnabled) return NextResponse.json({ error: "Turn on the Kitchen screen in Settings first." }, { status: 400 });

    const menuIds = (await getMenuScope(session.businessId)).ids;
    const result = await prisma.$transaction(async (tx) => {
      const existing = heldBillId
        ? await tx.heldBill.findFirst({ where: { id: heldBillId, businessId: session.businessId } })
        : null;
      if (heldBillId && !existing) throw new SendError("This bill was already paid or removed.", 404);
      const prev = existing && isOpenBill(existing.cartJson) ? existing.cartJson : null;
      const table = (prev?.table ?? tableIn ?? "").trim();
      if (!table) throw new SendError("Pick a table first.", 400);

      // Same table already eating with another open bill? Ask them to open that one instead.
      if (!prev) {
        const others = await tx.heldBill.findMany({ where: { businessId: session.businessId, ...(existing ? { NOT: { id: existing.id } } : {}) }, select: { cartJson: true } });
        if (others.some((o) => isOpenBill(o.cartJson) && o.cartJson.table.toLowerCase() === table.toLowerCase()))
          throw new SendError(`Table ${table} already has an open bill. Open it from Held and add items there.`, 409);
      }

      const add = newSince(cart.items, prev?.sentQty ?? {});
      const cartJson = { ...cart, kitchen: true as const, table, sentQty: qtyMap(cart.items) };
      const bill = existing
        ? await tx.heldBill.update({ where: { id: existing.id }, data: { cartJson, label: `Table ${table}` } })
        : await tx.heldBill.create({ data: { businessId: session.businessId, staffId: session.staffId, label: `Table ${table}`, cartJson } });

      let sent = 0;
      if (add.length) {
        const meta: TicketMeta = { table, items: await ticketItems(tx, menuIds, add), extra: !!prev, status: "NEW", statusAt: null };
        await tx.auditLog.create({ data: { businessId: session.businessId, staffId: session.staffId, action: TICKET_ACTION, entity: "HeldBill", entityId: bill.id, metadata: meta } });
        sent = meta.items.length;
      }
      return { heldBillId: bill.id, table, sent };
    });
    return NextResponse.json(result);
  } catch (e) {
    if (e instanceof SendError) return NextResponse.json({ error: e.message }, { status: e.status });
    if (e instanceof UnauthenticatedError) return NextResponse.json({ error: "Login required" }, { status: 401 });
    if (e instanceof PermissionError) return NextResponse.json({ error: "Not permitted" }, { status: 403 });
    console.error("[kitchen send]", e);
    return NextResponse.json({ error: "Could not send to kitchen. Please try again." }, { status: 500 });
  }
}

class SendError extends Error {
  constructor(msg: string, public status: number) {
    super(msg);
  }
}
