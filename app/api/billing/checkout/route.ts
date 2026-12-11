import { dayStart } from "@/lib/billing/token";
import { NextResponse } from "next/server";
import { alertDbDown } from "@/lib/alerts";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireSession, UnauthenticatedError } from "@/lib/auth";
import { getMenuScope } from "@/lib/menu";
import { assertPermission, PermissionError } from "@/lib/permissions";
import { checkoutSchema } from "@/validations/billing";
import { SKIP_ACTION, TICKET_ACTION, isOpenBill, newSince, ticketItems, type TicketMeta } from "@/lib/kitchen/tickets";
import { calculateBillTotals, validatePaymentSum } from "@/lib/billing/calculateTotals";

/**
 * POST /api/billing/checkout
 *
 * Implements spec §19 end-to-end, inside a single Prisma transaction so a
 * failure at any step (e.g. a payment insert) rolls back everything —
 * including inventory deductions and credit ledger updates. Steps below are
 * numbered to match the spec.
 */
type WithStall = {
  stallId?: string | null;
  stall?: { businessId: string } | null;
  category?: { stallId: string | null; stall: { businessId: string } | null } | null;
};
/** The line's stall: the product's own stall (Add / Edit product), else its category's — only this shop's stalls. */
function stallFor(p: WithStall | undefined, businessId: string): string | null {
  if (p?.stallId && p.stall?.businessId === businessId) return p.stallId;
  const c = p?.category;
  return c?.stallId && c.stall?.businessId === businessId ? c.stallId : null;
}

export async function POST(req: Request) {
  try {
    const session = await requireSession();
    assertPermission(session.role, "billing.create");

    const json = await req.json();
    const parsed = checkoutSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid checkout payload", issues: parsed.error.flatten() },
        { status: 400 }
      );
    }
    const input = parsed.data;

    // Idempotency: if this exact offline-originated bill was already synced,
    // return the existing invoice instead of double-billing.
    if (input.clientId) {
      const existing = await prisma.offlineTransaction.findUnique({
        where: { clientId: input.clientId },
        select: { invoiceId: true },
      });
      if (existing?.invoiceId) {
        const invoice = await prisma.invoice.findUnique({ where: { id: existing.invoiceId } });
        return NextResponse.json({ invoice, deduped: true });
      }
    }

    // SPEED: all read-only lookups run BEFORE the transaction and in parallel (one round-trip
    // instead of three), so the locked transaction is as short as possible.
    const productIds = input.items.map((i) => i.productId);
    const menuIds = (await getMenuScope(session.businessId)).ids; // cached
    const [products, customer] = await Promise.all([
      prisma.product.findMany({
        where: { id: { in: productIds }, businessId: { in: menuIds } },
        include: { stall: { select: { businessId: true } }, category: { select: { stallId: true, stall: { select: { businessId: true } } } } },
      }),
      input.customerId
        ? prisma.customer.findFirst({ where: { id: input.customerId, businessId: session.businessId } })
        : Promise.resolve(null),
    ]);
    if (products.length !== new Set(productIds).size) {
      return NextResponse.json({ error: "One or more products were not found" }, { status: 422 });
    }
    if (input.customerId && !customer) {
      return NextResponse.json({ error: "Customer not found" }, { status: 422 });
    }
    // "Other" items (+ button): price typed at the counter, optional name ("Extra chutney") and stall.
    // A bill can have several of them, so each becomes its own line under a per-line key (productId~index).
    const productsById = new Map<string, (typeof products)[number]>(products.map((p) => [p.id, p]));
    const wantsStall = input.items.some((i) => i.stallId);
    const activeStalls = wantsStall
      ? new Set((await prisma.stall.findMany({ where: { businessId: session.businessId, isActive: true }, select: { id: true } })).map((s) => s.id))
      : new Set<string>();
    const items: typeof input.items = [];
    for (const [idx, item] of input.items.entries()) {
      const p = productsById.get(item.productId)!;
      if (!p.openPrice) {
        items.push(item);
        continue;
      }
      if (!item.price) return NextResponse.json({ error: "Enter the amount for Other." }, { status: 422 });
      const key = `${p.id}~${idx}`;
      const name = item.name?.trim();
      const ownStall = item.stallId && activeStalls.has(item.stallId) ? item.stallId : null;
      productsById.set(key, {
        ...p,
        id: key,
        name: name || p.name,
        sellingPrice: new Prisma.Decimal(item.price),
        ...(ownStall ? { stallId: ownStall, stall: { businessId: session.businessId } } : {}),
      });
      items.push({ ...item, productId: key });
    }
    /** Real product id of a line (strips the per-line key of "Other" items). */
    const realId = (id: string) => id.split("~")[0];
    const bill = { ...input, items };

    // Paying an open bill (eat first, pay later): its food already went to the kitchen.
    const openBill = input.heldBillId
      ? await prisma.heldBill.findFirst({ where: { id: input.heldBillId, businessId: session.businessId }, select: { cartJson: true } })
      : null;
    const openCart = openBill && isOpenBill(openBill.cartJson) ? openBill.cartJson : null;

    const result = await prisma.$transaction(async (tx) => {

      // Stock check before committing to anything.
      // No stock check: Billo sells by plate and doesn't block bills on stock counts.

      // Reserve the next invoice number AND read business settings in one round-trip.
      const business = await tx.business.update({
        where: { id: session.businessId },
        data: { invoiceCounter: { increment: 1 } },
      });

      // 2–5. Recalculate prices, discounts, GST, final total — server-authoritative.
      const totals = calculateBillTotals(bill, productsById, business);

      // Validate payments sum to the computed grand total (handles split payments).
      const paymentCheck = validatePaymentSum(input.payments, totals.grandTotal);
      if (!paymentCheck.valid) {
        throw new BillingError(
          `Payments (₹${paymentCheck.paid}) do not match bill total (₹${totals.grandTotal})`
        );
      }

      const hasCredit = input.payments.some((p) => p.method === "CREDIT");

      // 6. Create order (status COMPLETED — held bills never reach checkout).
      const order = await tx.order.create({
        data: {
          businessId: session.businessId,
          staffId: session.staffId,
          customerId: input.customerId,
          type: input.orderType,
          status: "COMPLETED",
          billDiscountType: input.billDiscount?.type,
          billDiscountValue: input.billDiscount?.value,
          items: {
            create: items.map((i) => ({
              productId: realId(i.productId),
              quantity: i.quantity,
              unitPrice: productsById.get(i.productId)!.sellingPrice,
              discountType: i.discount?.type,
              discountValue: i.discount?.value,
            })),
          },
        },
      });

      const invoiceNumber = `${business.invoicePrefix}-${String(business.invoiceCounter).padStart(6, "0")}`;

      // 7–8. Create invoice + invoice items (snapshotted, immutable).
      const invoice = await tx.invoice.create({
        data: {
          businessId: session.businessId,
          invoiceNumber,
          orderId: order.id,
          staffId: session.staffId,
          subtotal: totals.subtotal,
          discountTotal: totals.discountTotal,
          cgstTotal: totals.cgstTotal,
          sgstTotal: totals.sgstTotal,
          igstTotal: totals.igstTotal,
          grandTotal: totals.grandTotal,
          status: hasCredit && paymentCheck.paid < totals.grandTotal ? "PARTIALLY_PAID" : "PAID",
          items: {
            create: totals.lines.map((l) => ({
              productId: realId(l.productId),
              productName: l.productName,
              quantity: l.quantity,
              unitPrice: l.unitPrice,
              discount: l.lineDiscount,
              gstPercent: l.gstPercent,
              lineTotal: l.lineTotal,
              // Stalls: remember which counter sold this line (only this shop's own stalls).
              stallId: stallFor(productsById.get(l.productId), session.businessId),
            })),
          },
        },
      });

      // 9. Create payment(s) — one row per split-payment method.
      await tx.payment.createMany({
        data: input.payments.filter((p) => p.amount > 0).map((p) => ({
          invoiceId: invoice.id,
          staffId: session.staffId,
          method: p.method,
          amount: p.amount,
          reference: p.reference,
        })),
      });

      // 10. Products that still have stock tracking on: take the sold quantity out of stock.
      for (const item of items) {
        const product = productsById.get(item.productId)!;
        if (!product.trackInventory || product.openPrice) continue;
        await tx.product.update({ where: { id: realId(product.id) }, data: { currentStock: { decrement: item.quantity } } });
      }

      // 12. Update customer credit ledger if any portion was paid on Credit.
      const creditAmount = input.payments
        .filter((p) => p.method === "CREDIT")
        .reduce((sum, p) => sum + p.amount, 0);
      if (creditAmount > 0 && customer) {
        const updated = await tx.customer.update({
          where: { id: customer.id },
          data: { outstandingBalance: { increment: creditAmount } },
          select: { outstandingBalance: true },
        });
        const newBalance = Number(updated.outstandingBalance);
        await tx.customerLedger.create({
          data: {
            businessId: session.businessId,
            customerId: customer.id,
            type: "CREDIT_SALE",
            amount: creditAmount,
            balanceAfter: newBalance,
            invoiceId: invoice.id,
          },
        });
      }

      // If this checkout resumed a held bill, remove the hold.
      if (input.heldBillId) {
        await tx.heldBill.deleteMany({
          where: { id: input.heldBillId, businessId: session.businessId },
        });
      }
      if (openCart) {
        // Keep this bill off the kitchen screen (it was cooked from the open bill)…
        await tx.auditLog.create({ data: { businessId: session.businessId, staffId: session.staffId, action: SKIP_ACTION, entity: "Invoice", entityId: invoice.id } });
        // …but items added after the last "Send to Kitchen" still go to the kitchen now.
        const add = newSince(input.items, openCart.sentQty ?? {});
        if (add.length) {
          const meta: TicketMeta = { table: openCart.table, items: await ticketItems(tx, menuIds, add), extra: true, status: "NEW", statusAt: null };
          await tx.auditLog.create({ data: { businessId: session.businessId, staffId: session.staffId, action: TICKET_ACTION, entity: "HeldBill", entityId: input.heldBillId!, metadata: meta } });
        }
      }

      // 16. Mark offline-origin sync record as synced, if applicable.
      if (input.clientId) {
        await tx.offlineTransaction.upsert({
          where: { clientId: input.clientId },
          create: {
            businessId: session.businessId,
            clientId: input.clientId,
            payload: json,
            status: "SYNCED",
            invoiceId: invoice.id,
            syncedAt: new Date(),
          },
          update: { status: "SYNCED", invoiceId: invoice.id, syncedAt: new Date() },
        });
      }

      // First bill of a brand-new shop: the app asks once "Save only or Connect printer?".
      return { invoice, invoiceNumber, totals, firstBill: business.invoiceCounter === 1 };
    }, { maxWait: 10_000, timeout: 30_000 }); // remote DBs (Neon/Supabase) need more than the 5s default

    // After the bill is saved: token number + audit log together, on separate connections.
    const [tokenNumberRaw] = await Promise.all([
      prisma.invoice.count({
        where: { businessId: session.businessId, createdAt: { gte: dayStart(result.invoice.createdAt), lte: result.invoice.createdAt } },
      }),
      prisma.auditLog
        .create({
          data: {
            businessId: session.businessId,
            staffId: session.staffId,
            action: "BILL_CREATED",
            entity: "Invoice",
            entityId: result.invoice.id,
            metadata: { invoiceNumber: result.invoiceNumber, grandTotal: result.totals.grandTotal },
          },
        })
        .catch((e) => console.error("[checkout] audit log", e)),
    ]);
    const result2 = { ...result, tokenNumber: tokenNumberRaw };

    // 15. Printable invoice is generated client-side (see lib/printing) from
    // this response payload — no server-side rendering needed for receipts.
    // Daily token for the kitchen slip + payment split for the printed bill.
    const tokenNumber = result2.tokenNumber;
    const payments = input.payments.map((p) => ({ method: p.method, amount: p.amount }));
    return NextResponse.json({ invoice: { ...result.invoice, tokenNumber, payments, firstBill: result.firstBill }, totals: { ...result.totals, lines: result.totals.lines.map((l) => ({ ...l, productId: realId(l.productId) })) } });
  } catch (err) {
    if (err instanceof UnauthenticatedError) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }
    if (err instanceof PermissionError) {
      return NextResponse.json({ error: "Not permitted" }, { status: 403 });
    }
    if (err instanceof BillingError) {
      return NextResponse.json({ error: err.message }, { status: 422 });
    }
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      // Never leak raw DB errors to the client — spec §22.
      console.error("Checkout DB error:", err.code, err.message);
      // The short code (e.g. P2002) helps us find the cause without showing DB details.
      return NextResponse.json(
        { error: `Unable to save the bill (code ${err.code}). Please try again.`, code: err.code },
        { status: 500 }
      );
    }
    console.error("Checkout error:", err);
    // Not a normal bill problem → likely the database is down. Tell the team (rate-limited).
    if (/connect|timeout|terminated|tenant|ENOTFOUND|ECONN/i.test(String((err as Error)?.message ?? ""))) {
      await alertDbDown(err, "saving a bill").catch(() => {});
    }
    const name = (err as Error)?.name && (err as Error).name !== "Error" ? (err as Error).name : "E500";
    return NextResponse.json(
      { error: `Unable to save the bill (code ${name}). Please try again.`, code: name },
      { status: 500 }
    );
  }
}

class BillingError extends Error {}
