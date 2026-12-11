import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { requireSession, UnauthenticatedError } from "@/lib/auth";
import { istDayStart } from "@/lib/time";
import { SKIP_ACTION, TICKET_ACTION, type TicketMeta } from "@/lib/kitchen/tickets";

/**
 * Kitchen Display (KDS). Every bill made today is a kitchen order:
 *   NEW → COOKING → READY → SERVED (done, hidden)
 * The status is saved as one audit-log marker per bill (action KITCHEN_<STATUS>),
 * so no table change is needed. Cancelled / refunded bills drop off the screen.
 */
export const dynamic = "force-dynamic";

const STATUSES = ["COOKING", "READY", "SERVED"] as const;
type Marked = (typeof STATUSES)[number];
const ACTIONS = STATUSES.map((s) => `KITCHEN_${s}`);

export async function GET() {
  try {
    const session = await requireSession();
    const start = istDayStart();
    const [invoices, marks, skips, tickets] = await Promise.all([
      prisma.invoice.findMany({
        where: { businessId: session.businessId, createdAt: { gte: start } },
        select: {
          id: true,
          status: true,
          createdAt: true,
          items: { select: { productName: true, quantity: true, product: { select: { alias: true } } } },
          order: { select: { type: true, label: true } },
        },
        orderBy: { createdAt: "asc" },
      }),
      prisma.auditLog.findMany({
        where: { businessId: session.businessId, action: { in: ACTIONS }, createdAt: { gte: start } },
        select: { entityId: true, action: true, createdAt: true },
        orderBy: { createdAt: "asc" },
      }),
      prisma.auditLog.findMany({
        where: { businessId: session.businessId, action: SKIP_ACTION, createdAt: { gte: start } },
        select: { entityId: true },
      }),
      // "Eat first, pay later" tickets sent from open bills (table orders).
      prisma.auditLog.findMany({
        where: { businessId: session.businessId, action: TICKET_ACTION, createdAt: { gte: start } },
        select: { id: true, createdAt: true, metadata: true },
        orderBy: { createdAt: "asc" },
      }),
    ]);
    const skip = new Set(skips.map((x) => x.entityId));
    const mark = new Map<string, { status: Marked; at: Date }>();
    for (const m of marks) if (m.entityId) mark.set(m.entityId, { status: m.action.slice(8) as Marked, at: m.createdAt });

    const orders = invoices
      .map((inv, i) => {
        const m = mark.get(inv.id);
        return {
          id: inv.id,
          token: i + 1, // same token number as the printed bill
          cancelled: inv.status === "CANCELLED" || inv.status === "REFUNDED",
          createdAt: inv.createdAt.toISOString(),
          type: inv.order?.type ?? "TAKEAWAY",
          label: inv.order?.label ?? null,
          items: inv.items.map((it) => ({ name: it.productName, alias: it.product?.alias || null, qty: Number(it.quantity) })),
          status: (m?.status ?? "NEW") as "NEW" | Marked,
          statusAt: m?.at.toISOString() ?? null,
        };
      })
      .filter((o) => !o.cancelled && !skip.has(o.id))
      .map((o) => ({ ...o, table: null as string | null, extra: false }));
    for (const t of tickets) {
      const m = t.metadata as TicketMeta | null;
      if (!m || m.cancelled || !Array.isArray(m.items)) continue;
      orders.push({
        id: "t_" + t.id,
        token: 0,
        cancelled: false,
        createdAt: t.createdAt.toISOString(),
        type: "DINE_IN",
        label: null,
        items: m.items.map((it) => ({ name: it.name, alias: null, qty: Number(it.qty) })),
        status: m.status ?? "NEW",
        statusAt: m.statusAt ?? null,
        table: m.table,
        extra: !!m.extra,
      });
    }
    orders.sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));

    return NextResponse.json({
      now: new Date().toISOString(),
      orders: orders.filter((o) => o.status !== "SERVED"),
      served: orders
        .filter((o) => o.status === "SERVED")
        .sort((a, b) => (b.statusAt! > a.statusAt! ? 1 : -1))
        .slice(0, 15),
    });
  } catch (e) {
    if (e instanceof UnauthenticatedError) return NextResponse.json({ error: "Login required" }, { status: 401 });
    console.error("[kitchen GET]", e);
    return NextResponse.json({ error: "Could not load kitchen orders" }, { status: 500 });
  }
}

const Body = z.object({ invoiceId: z.string().min(1), status: z.enum(["NEW", "COOKING", "READY", "SERVED"]) });

export async function POST(req: Request) {
  try {
    const session = await requireSession();
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });
    const { invoiceId, status } = parsed.data;
    // A table ticket (eat first, pay later): its status lives on the ticket itself.
    if (invoiceId.startsWith("t_")) {
      const t = await prisma.auditLog.findFirst({ where: { id: invoiceId.slice(2), businessId: session.businessId, action: TICKET_ACTION } });
      if (!t) return NextResponse.json({ error: "Order not found" }, { status: 404 });
      const meta: TicketMeta = { ...(t.metadata as TicketMeta), status, statusAt: status === "NEW" ? null : new Date().toISOString() };
      await prisma.auditLog.update({ where: { id: t.id }, data: { metadata: meta } });
      return NextResponse.json({ ok: true });
    }
    const inv = await prisma.invoice.findFirst({ where: { id: invoiceId, businessId: session.businessId }, select: { id: true } });
    if (!inv) return NextResponse.json({ error: "Order not found" }, { status: 404 });

    // One marker per bill: replace the old one (NEW = no marker).
    await prisma.$transaction(async (tx) => {
      await tx.auditLog.deleteMany({ where: { businessId: session.businessId, action: { in: ACTIONS }, entityId: invoiceId } });
      if (status !== "NEW") {
        await tx.auditLog.create({
          data: { businessId: session.businessId, staffId: session.staffId, action: `KITCHEN_${status}`, entity: "Invoice", entityId: invoiceId },
        });
      }
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof UnauthenticatedError) return NextResponse.json({ error: "Login required" }, { status: 401 });
    console.error("[kitchen POST]", e);
    return NextResponse.json({ error: "Could not update order" }, { status: 500 });
  }
}
