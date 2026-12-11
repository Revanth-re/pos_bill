import type { Prisma } from "@prisma/client";

/**
 * "Eat first, pay later" (only when the kitchen screen is on).
 * Food is sent to the kitchen from an OPEN bill (a held bill with `kitchen: true`) before payment.
 * Each send makes one kitchen ticket, saved as an audit-log row (action KITCHEN_TICKET,
 * entityId = the open bill) — same no-schema-change approach as the kitchen status markers.
 * When the open bill is paid, its invoice gets a KITCHEN_SKIP marker so it doesn't reach the kitchen twice.
 */
export const TICKET_ACTION = "KITCHEN_TICKET";
export const SKIP_ACTION = "KITCHEN_SKIP";

export type TicketItem = { name: string; qty: number };
export type TicketMeta = {
  table: string;
  items: TicketItem[];
  extra: boolean;
  status: "NEW" | "COOKING" | "READY" | "SERVED";
  statusAt: string | null;
  cancelled?: boolean;
};

type Line = { productId: string; quantity: number; name?: string; price?: number };

/** One key per cart line: "Other" lines (typed price) are told apart by name + price. */
export const lineKey = (l: Line) => (l.price ? `${l.productId}|${l.name ?? ""}|${l.price}` : l.productId);

/** qty per line key (lines with the same key are added up). */
export function qtyMap(lines: Line[]): Record<string, number> {
  const m: Record<string, number> = {};
  for (const l of lines) m[lineKey(l)] = (m[lineKey(l)] ?? 0) + l.quantity;
  return m;
}

/** What is new since the last send: lines whose qty went up (only the increase goes to the kitchen). */
export function newSince(lines: Line[], sent: Record<string, number>): { line: Line; qty: number }[] {
  const now = qtyMap(lines);
  const seen = new Set<string>();
  const out: { line: Line; qty: number }[] = [];
  for (const l of lines) {
    const k = lineKey(l);
    if (seen.has(k)) continue;
    seen.add(k);
    const add = (now[k] ?? 0) - (sent[k] ?? 0);
    if (add > 0) out.push({ line: l, qty: Math.round(add * 1000) / 1000 });
  }
  return out;
}

/** Ticket items with product names from the DB (typed "Other" lines keep their own name). */
export async function ticketItems(
  tx: Prisma.TransactionClient,
  menuBusinessIds: string[],
  add: { line: Line; qty: number }[]
): Promise<TicketItem[]> {
  const ids = [...new Set(add.map((a) => a.line.productId))];
  const products = await tx.product.findMany({ where: { id: { in: ids }, businessId: { in: menuBusinessIds } }, select: { id: true, name: true } });
  const names = new Map(products.map((p) => [p.id, p.name]));
  return add.map((a) => ({ name: (a.line.price && a.line.name) || names.get(a.line.productId) || "Item", qty: a.qty }));
}

export type OpenBillCart = { kitchen: true; table: string; sentQty: Record<string, number> };
export function isOpenBill(cart: unknown): cart is OpenBillCart {
  return !!cart && typeof cart === "object" && (cart as { kitchen?: unknown }).kitchen === true;
}
