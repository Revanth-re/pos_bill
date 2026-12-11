"use client";

import { getCachedOpenItem } from "@/lib/pos/quickBill";

import { useEffect, useState } from "react";
import { X, Trash2, User, Clock, ChefHat } from "lucide-react";
import { toast } from "@/stores/toastStore";
import { formatINR } from "@/lib/utils";
import { Button } from "@/components/ui/Button";
import { useCartStore, type CartLine, type CartProduct } from "@/stores/cartStore";
import { useTr } from "@/lib/i18n/useTr";

interface HeldBillRow {
  id: string;
  label: string | null;
  createdAt: string;
  cartJson: {
    items: { productId: string; quantity: number; discount?: { type: "PERCENT" | "FIXED"; value: number }; price?: number; name?: string; stallId?: string }[];
    orderType: "DINE_IN" | "TAKEAWAY";
    billDiscount?: { type: "PERCENT" | "FIXED"; value: number } | null;
    customerId?: string | null;
    customerName?: string | null;
    customerPhone?: string | null;
    /** Open bill: sent to the kitchen, customer pays after eating. */
    kitchen?: boolean;
    table?: string;
  };
  staff: { user: { name: string } };
}

/** Products already loaded on the POS screen — used to hydrate a held
 * bill's cartJson (which only stores productId/qty) back into full CartLines. */
export function HeldBillsSheet({
  open,
  onClose,
  productsById,
}: {
  open: boolean;
  onClose: () => void;
  productsById: Map<string, { id: string; name: string; sellingPrice: number; gstPercent: number; unit: string; currentStock: number; trackInventory: boolean; imageUrl: string | null }>;
}) {
  const tr = useTr();
  const [bills, setBills] = useState<HeldBillRow[]>([]);
  const [loading, setLoading] = useState(false);
  const loadHeldBill = useCartStore((s) => s.loadHeldBill);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [now, setNow] = useState(0);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const res = await fetch("/api/held-bills");
        const d = await res.json();
        if (!cancelled) {
          setNow(Date.now());
          setBills(d.heldBills ?? []);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open]);

  if (!open) return null;

  // Two taps to delete, so a held bill is never removed by mistake.
  async function handleDelete(id: string) {
    if (confirmId !== id) {
      setConfirmId(id);
      return;
    }
    setConfirmId(null);
    const res = await fetch(`/api/held-bills/${id}`, { method: "DELETE" }).catch(() => null);
    if (res?.ok) setBills((b) => b.filter((row) => row.id !== id));
    else { const msg = (await res?.json().catch(() => null))?.error; toast.error(msg ? tr(msg) : tr("Could not delete. Check internet and try again.")); }
  }

  function handleResume(bill: HeldBillRow) {
    const lines: CartLine[] = [];
    for (const [idx, i] of bill.cartJson.items.entries()) {
      // "Other" (₹ typed amount) isn't in the menu list — rebuild it from the saved price.
      const open = getCachedOpenItem();
      const base = productsById.get(i.productId) ?? (i.price && open?.id === i.productId ? open : undefined);
      if (!base) continue;
      // An "Other" line keeps its own name / stall and gets its own line key again.
      const product = i.price
        ? { ...base, id: `${base.id}~h${idx}`, name: i.name || base.name, sellingPrice: i.price, openPrice: true, stallId: i.stallId ?? (base as CartProduct).stallId ?? null }
        : base;
      lines.push({ product, quantity: i.quantity, discount: i.discount });
    }
    loadHeldBill(bill.id, lines, bill.cartJson.orderType);
    const c = bill.cartJson;
    useCartStore.setState({
      billDiscount: c.billDiscount ?? undefined,
      customerId: c.customerId ?? undefined,
      customerName: c.customerName ?? undefined,
      customerPhone: c.customerPhone ?? undefined,
      table: c.kitchen ? c.table : undefined,
    });
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center sm:justify-center bg-black/40 backdrop-blur-[2px]">
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-border bg-surface shadow-lg max-h-[85dvh] flex flex-col toast-enter">
        <div className="flex items-center justify-between border-b border-border p-4">
          <h2 className="text-lg font-bold text-ink">{bills.some((b) => b.cartJson.kitchen) ? tr("Held & open bills") : tr("Held Bills")}</h2>
          <button onClick={onClose} className="touch-target rounded-full p-2 hover:bg-paper">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4">
          {loading && <p className="text-sm text-muted">{tr("Loading…")}</p>}
          {!loading && bills.length === 0 && (
            <div className="py-10 text-center text-muted">
              <p className="text-sm">{tr("No held bills")}</p>
            </div>
          )}
          <ul className="space-y-2">
            {[...bills].sort((a, b) => Number(!!b.cartJson.kitchen) - Number(!!a.cartJson.kitchen)).map((bill) => {
              const total = bill.cartJson.items.reduce((sum, i) => {
                const p = productsById.get(i.productId);
                return sum + (i.price ? i.price * i.quantity : p ? p.sellingPrice * i.quantity : 0);
              }, 0);
              return (
                <li key={bill.id} className="rounded-xl border border-border p-3" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                  <div style={{ minWidth: 0 }}>
                    <p className="text-sm font-bold text-ink" style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      {bill.cartJson.kitchen ? (
                        <span className="tabular" style={{ background: "var(--brand)", color: "#fff", borderRadius: 8, padding: "2px 8px", fontSize: 13, fontWeight: 800, flexShrink: 0 }}>
                          {/^\d+$/.test(bill.cartJson.table ?? "") ? tr("Table {n}", { n: bill.cartJson.table ?? "" }) : bill.cartJson.table}
                        </span>
                      ) : bill.cartJson.customerName ? (
                        <User className="h-4 w-4 text-brand" style={{ flexShrink: 0 }} />
                      ) : null}
                      <span className="truncate">{bill.cartJson.kitchen ? bill.cartJson.customerName || "" : bill.cartJson.customerName || bill.label || `${tr("Bill")} · ${bill.staff.user.name}`}</span>
                    </p>
                    <p className="text-xs text-muted tabular">
                      {tr("{n} items", { n: bill.cartJson.items.length })} · {formatINR(total)}
                    </p>
                    <p className="text-xs text-muted" style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 2 }}>
                      {bill.cartJson.kitchen ? <ChefHat className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                      {bill.cartJson.kitchen
                        ? tr("Sent to kitchen · eating {n} min", { n: Math.max(0, Math.floor((now - new Date(bill.createdAt).getTime()) / 60000)) })
                        : tr("Held {time}", { time: heldTime(bill.createdAt) })}
                    </p>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                    <Button size="sm" onClick={() => handleResume(bill)}>
                      {bill.cartJson.kitchen ? tr("Open") : tr("Resume")}
                    </Button>
                    <button
                      onClick={() => handleDelete(bill.id)}
                      className={confirmId === bill.id ? "rounded-lg bg-danger px-2.5 py-2 text-xs font-bold text-white" : "touch-target rounded-lg p-2 text-muted hover:bg-danger-soft hover:text-danger"}
                      aria-label={tr("Delete held bill")}
                    >
                      {confirmId === bill.id ? tr("Delete?") : <Trash2 className="h-4 w-4" />}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
}

/** "3:15 pm" today, otherwise "08 Dec, 3:15 pm". */
function heldTime(iso: string) {
  const d = new Date(iso);
  const time = d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}, ${time}`;
}
