/**
 * Stalls: splitting bills between counters of one shop.
 * Each bill line belongs to a stall (saved at billing time). A bill's total, discount, taxes and
 * payments are shared between stalls in proportion to their lines — so a ₹90 noodles + ₹80 juice bill
 * paid by UPI gives Fast Food ₹90 UPI and Juice ₹80 UPI, and every stall's numbers add up to the shop's.
 */

export const NO_STALL = "none";

/** Colours for new stalls, in order. */
export const STALL_COLORS = ["#E8590C", "#7C3AED", "#0EA5E9", "#16A34A", "#DB2777", "#CA8A04"];

export interface StallLite {
  id: string;
  name: string;
  color: string;
}

type Num = number | string | { toString(): string };
const n = (v: Num | null | undefined) => Number(v ?? 0);

export interface SplittableInvoice {
  grandTotal: Num;
  items: { lineTotal: Num; stallId: string | null }[];
  payments?: { method: string; amount: Num }[];
}

/** Share (0–1) of this bill that belongs to `stallId` (NO_STALL = lines without a stall). */
export function stallShare(inv: SplittableInvoice, stallId: string): number {
  const total = inv.items.reduce((a, i) => a + n(i.lineTotal), 0);
  const mine = inv.items.filter((i) => (i.stallId ?? NO_STALL) === stallId);
  if (!mine.length) return 0;
  if (total <= 0) return mine.length / inv.items.length;
  return mine.reduce((a, i) => a + n(i.lineTotal), 0) / total;
}

const MONEY_KEYS = ["grandTotal", "subtotal", "discountTotal", "cgstTotal", "sgstTotal", "igstTotal"] as const;

/**
 * Only this stall's part of each bill: totals and payments scaled to its share, items filtered.
 * Bills with nothing from the stall are dropped. Returns plain numbers in the money fields.
 */
export function forStall<T extends SplittableInvoice>(invoices: T[], stallId: string | null): T[] {
  if (!stallId) return invoices;
  const out: T[] = [];
  for (const inv of invoices) {
    const share = stallShare(inv, stallId);
    if (share <= 0) continue;
    const copy = { ...inv } as Record<string, unknown>;
    for (const k of MONEY_KEYS) if (k in copy) copy[k] = round2(n(copy[k] as Num) * share);
    copy.items = inv.items.filter((i) => (i.stallId ?? NO_STALL) === stallId);
    if (inv.payments) copy.payments = inv.payments.map((p) => ({ ...p, amount: round2(n(p.amount) * share) }));
    out.push(copy as T);
  }
  return out;
}

export interface StallTotals {
  id: string;
  name: string;
  color: string;
  sales: number;
  bills: number;
  cash: number;
  upi: number;
  card: number;
  credit: number;
  expenses: number;
}

/** Sales, bills and cash/UPI/card/credit per stall (+ "Not set" for lines without a stall, if any). */
export function totalsByStall(
  invoices: SplittableInvoice[],
  stalls: StallLite[],
  expenses: { amount: Num; stallId: string | null }[] = []
): StallTotals[] {
  const rows = new Map<string, StallTotals>();
  const row = (id: string) => {
    let r = rows.get(id);
    if (!r) {
      const s = stalls.find((x) => x.id === id);
      r = { id, name: s?.name ?? (id === NO_STALL ? "Not set" : "Old stall"), color: s?.color ?? "#94a3b8", sales: 0, bills: 0, cash: 0, upi: 0, card: 0, credit: 0, expenses: 0 };
      rows.set(id, r);
    }
    return r;
  };
  for (const s of stalls) row(s.id);
  for (const inv of invoices) {
    const ids = new Set(inv.items.map((i) => i.stallId ?? NO_STALL));
    for (const id of ids) {
      const share = stallShare(inv, id);
      const r = row(id);
      r.bills += 1;
      r.sales += n(inv.grandTotal) * share;
      for (const p of inv.payments ?? []) {
        const a = n(p.amount) * share;
        if (p.method === "CASH") r.cash += a;
        else if (p.method === "UPI") r.upi += a;
        else if (p.method === "CARD") r.card += a;
        else r.credit += a;
      }
    }
  }
  for (const e of expenses) row(e.stallId ?? NO_STALL).expenses += n(e.amount);
  return [...rows.values()]
    .filter((r) => r.id !== NO_STALL || r.sales > 0 || r.expenses > 0)
    .map((r) => ({ ...r, sales: round2(r.sales), cash: round2(r.cash), upi: round2(r.upi), card: round2(r.card), credit: round2(r.credit), expenses: round2(r.expenses) }));
}

/** Expense filter for a stall (NO_STALL = expenses for the whole shop). */
export function expenseStallWhere(stallId: string | null) {
  if (!stallId) return {};
  return { stallId: stallId === NO_STALL ? null : stallId };
}

function round2(v: number) {
  return Math.round(v * 100) / 100;
}
