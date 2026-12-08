"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { X, Banknote, Smartphone, CreditCard, HandCoins, User, PauseCircle } from "lucide-react";
import { useCartStore, cartItemsPayload } from "@/stores/cartStore";
import { cartTotals } from "@/lib/billing/clientTotals";
import type { BillTotals } from "@/lib/billing/calculateTotals";

export interface CheckoutSuccess {
  invoice?: unknown;
  offline: boolean;
  clientId?: string;
  /** Totals worked out on the phone (used for the printed bill when offline). */
  totals?: BillTotals;
  payments?: { method: string; amount: number }[];
  creditOnly?: boolean;
}
import { formatINR, cn } from "@/lib/utils";
import { Button } from "@/components/ui/Button";
import { submitBill } from "@/lib/billing/submitBill";
import { CustomerPickerSheet } from "./CustomerPickerSheet";
import type { CheckoutInput } from "@/validations/billing";
import { useTr } from "@/lib/i18n/useTr";

type Method = "CASH" | "UPI" | "CARD" | "CREDIT";

const METHODS: { id: Method; label: string; icon: typeof Banknote }[] = [
  { id: "CASH", label: "Cash", icon: Banknote },
  { id: "UPI", label: "UPI", icon: Smartphone },
  { id: "CARD", label: "Card", icon: CreditCard },
  { id: "CREDIT", label: "Credit / Udhaari", icon: HandCoins },
];

export function PaymentSheet({
  open,
  onClose,
  onSuccess,
  onHold,
}: {
  open: boolean;
  onClose: () => void;
  onSuccess: (result: CheckoutSuccess) => void;
  /** Park this bill (with its customer) in Held bills — pay later. */
  onHold?: () => void;
}) {
  const tr = useTr();
  const lines = useCartStore((s) => s.lines);
  const orderType = useCartStore((s) => s.orderType);
  const billDiscount = useCartStore((s) => s.billDiscount);
  const customerId = useCartStore((s) => s.customerId);
  const customerName = useCartStore((s) => s.customerName);
  const setCustomer = useCartStore((s) => s.setCustomer);
  const heldBillId = useCartStore((s) => s.heldBillId);
  const clear = useCartStore((s) => s.clear);

  // Exact total (GST + bill discount), same maths as the server.
  const exact = cartTotals(lines, billDiscount);
  const estimatedTotal = exact.grandTotal;

  const [splits, setSplits] = useState<{ method: Method; amount: string }[]>([
    { method: "CASH", amount: estimatedTotal.toFixed(2) },
  ]);
  // One method = whole bill on it (no amounts to type, no red "Remaining").
  // "Split payment" turns on several methods with amounts.
  const [splitMode, setSplitMode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [customerPickerOpen, setCustomerPickerOpen] = useState(false);
  const submitLock = useRef(false); // blocks a 2nd tap while the bill is saving

  const totalEntered = useMemo(
    () => splits.reduce((sum, s) => sum + (parseFloat(s.amount) || 0), 0),
    [splits]
  );
  const remaining = Math.round((estimatedTotal - totalEntered) * 100) / 100;

  // Fresh start each time the sheet opens: Cash, full amount, no split.
  useEffect(() => {
    if (!open) return;
    setSplitMode(false);
    setError(null);
    setSplits([{ method: "CASH", amount: estimatedTotal.toFixed(2) }]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  // Single method always carries the whole (latest) total.
  useEffect(() => {
    if (!splitMode) setSplits((s) => (s.length === 1 ? [{ method: s[0].method, amount: estimatedTotal.toFixed(2) }] : s));
  }, [estimatedTotal, splitMode]);

  if (!open) return null;

  function setMethodAmount(index: number, amount: string) {
    setSplits((s) => {
      const next = s.map((row, i) => (i === index ? { ...row, amount } : row));
      // Two methods: the other one fills the rest automatically (₹90: Cash 50 → UPI 40).
      if (next.length === 2) {
        const other = 1 - index;
        const rest = Math.max(0, Math.round((estimatedTotal - (parseFloat(amount) || 0)) * 100) / 100);
        next[other] = { ...next[other], amount: rest.toFixed(2) };
      }
      return next;
    });
  }

  function toggleMethod(method: Method) {
    setError(null);
    if (!splitMode) {
      setSplits([{ method, amount: estimatedTotal.toFixed(2) }]);
      if (method === "CREDIT" && !customerId) setCustomerPickerOpen(true);
      return;
    }
    setSplits((s) => {
      const exists = s.find((r) => r.method === method);
      if (exists) return s.filter((r) => r.method !== method);
      const alreadyEntered = s.reduce((sum, r) => sum + (parseFloat(r.amount) || 0), 0);
      const suggested = Math.max(0, estimatedTotal - alreadyEntered);
      return [...s, { method, amount: suggested.toFixed(2) }];
    });
    if (method === "CREDIT" && !customerId) {
      setCustomerPickerOpen(true);
    }
  }

  const needsCustomer = splits.some((s) => s.method === "CREDIT") && !customerId;

  async function handleSubmit() {
    if (submitLock.current) return; // 2nd/3rd tap on slow internet → ignored (only ONE bill)
    if (splits.length === 0) {
      setError(tr("Pick how the customer paid"));
      return;
    }
    if (splitMode && Math.abs(remaining) > 0.01) {
      setError(tr(remaining > 0 ? "{amount} remaining — amounts must match the total." : "{amount} over — amounts must match the total.", { amount: `₹${Math.abs(remaining).toFixed(2)}` }));
      return;
    }
    if (needsCustomer) {
      setCustomerPickerOpen(true);
      return;
    }
    submitLock.current = true;
    setSubmitting(true);
    setError(null);

    const payload: Omit<CheckoutInput, "clientId"> = {
      orderType,
      items: cartItemsPayload(lines),
      billDiscount,
      customerId,
      payments: splitMode
        ? splits.map((s) => ({ method: s.method, amount: parseFloat(s.amount) || 0 }))
        : [{ method: splits[0].method, amount: estimatedTotal }],
      heldBillId,
    };

    const result = await submitBill(payload).finally(() => {
      submitLock.current = false;
    });

    setSubmitting(false);
    if (result.error) {
      setError(result.error);
      return;
    }

    clear();
    // Udhaari = every rupee actually paid is on credit (ignore ₹0 rows left over from switching methods).
    const paid = splitMode ? splits.filter((s) => (parseFloat(s.amount) || 0) > 0) : [{ method: splits[0].method, amount: String(estimatedTotal) }];
    onSuccess({
      invoice: result.invoice,
      offline: result.offline,
      clientId: result.clientId,
      totals: exact,
      payments: paid.map((s) => ({ method: s.method, amount: parseFloat(s.amount) || 0 })),
      creditOnly: paid.length > 0 && paid.every((s) => s.method === "CREDIT"),
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center sm:justify-center bg-black/40 backdrop-blur-[2px]">
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-border bg-surface shadow-lg max-h-[92dvh] flex flex-col toast-enter">
        <div className="flex items-center justify-between border-b border-border p-4">
          <h2 className="text-lg font-bold text-ink">{tr("Payment")}</h2>
          <button onClick={onClose} className="touch-target rounded-full p-2 hover:bg-paper" aria-label={tr("Close")}>
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div className="border border-accent-dark/30 bg-accent-soft px-4 py-3 text-center rounded-xl">
            <p className="text-sm font-medium text-ink-soft">Amount due</p>
            <p className="text-3xl font-extrabold text-ink tabular">{formatINR(estimatedTotal)}</p>
          </div>

          <div
            role="button"
            tabIndex={0}
            onClick={() => setCustomerPickerOpen(true)}
            onKeyDown={(e) => e.key === "Enter" && setCustomerPickerOpen(true)}
            className="flex w-full cursor-pointer items-center gap-3 rounded-2xl border border-border bg-surface p-3 shadow-sm text-left touch-target hover:border-brand/40"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center border border-border bg-paper text-ink-soft">
              <User className="h-4 w-4" />
            </div>
            <div className="flex-1">
              <p className="text-sm font-semibold text-ink-soft">{tr("Customer")}</p>
              <p className="font-bold text-ink">{customerName || tr("None — tap to select or add")}</p>
            </div>
            {customerId && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setCustomer(undefined, undefined);
                }}
                className="text-sm font-semibold text-danger"
              >
                {tr("Clear")}
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            {METHODS.map(({ id, label, icon: Icon }) => {
              const active = splits.some((s) => s.method === id);
              return (
                <button
                  key={id}
                  onClick={() => toggleMethod(id)}
                  className={cn(
                    "touch-target flex flex-col items-center justify-center gap-1 rounded-xl border p-3 text-sm font-bold transition-colors",
                    active
                      ? "border-brand bg-brand-soft text-brand-dark"
                      : "border-border text-ink-soft hover:border-brand/40"
                  )}
                >
                  <Icon className="h-5 w-5" />
                  {tr(label)}
                </button>
              );
            })}
          </div>

          {!splitMode ? (
            <button
              onClick={() => {
                setSplitMode(true);
                setError(null);
              }}
              className="w-full rounded-xl border border-dashed border-border text-sm font-semibold text-brand hover:border-brand"
              style={{ minHeight: 44 }}
            >
              {tr("Split payment (e.g. part Cash, part UPI)")}
            </button>
          ) : (
            <div className="space-y-2">
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <p className="text-sm font-bold text-ink-soft">{tr("Split payment amounts")}</p>
                <button
                  onClick={() => {
                    setSplitMode(false);
                    setSplits((s) => [{ method: s[0]?.method ?? "CASH", amount: estimatedTotal.toFixed(2) }]);
                    setError(null);
                  }}
                  className="text-sm font-semibold text-muted hover:text-ink"
                >
                  {tr("Cancel split")}
                </button>
              </div>
              {splits.map((row, i) => (
                <div key={row.method} className="flex items-center justify-between gap-3">
                  <span className="w-32 text-sm font-semibold text-ink">
                    {tr(METHODS.find((m) => m.id === row.method)?.label ?? "")}
                  </span>
                  <input
                    type="number"
                    inputMode="decimal"
                    value={row.amount}
                    onChange={(e) => setMethodAmount(i, e.target.value)}
                    className="flex-1 rounded-xl border border-border px-3 py-3 text-right text-base tabular"
                  />
                </div>
              ))}
              {splits.length > 1 && (
                <div
                  className={cn(
                    "flex items-center justify-between text-sm font-bold pt-1",
                    Math.abs(remaining) < 0.01 ? "text-success" : "text-danger"
                  )}
                >
                  <span>{Math.abs(remaining) < 0.01 ? tr("Fully paid") : remaining > 0 ? tr("Remaining") : tr("Over by")}</span>
                  <span className="tabular">{formatINR(Math.abs(remaining))}</span>
                </div>
              )}
              {splits.length === 1 && <p className="text-xs text-muted">{tr("Tap one more method above to split.")}</p>}
            </div>
          )}

          {needsCustomer && (
            <p className="border border-danger bg-danger-soft px-3 py-2 text-sm font-medium text-danger rounded-xl">
              {tr("Select a customer before charging to credit.")}
            </p>
          )}

          {error && (
            <p className="border border-danger bg-danger-soft px-3 py-2 text-sm font-medium text-danger rounded-xl">{error}</p>
          )}
        </div>

        <div className="border-t border-border p-4" style={{ display: "flex", gap: 10 }}>
          {onHold && (
            <Button variant="secondary" size="lg" disabled={submitting} onClick={onHold} aria-label={tr("Hold this bill")}>
              <span className="inline-flex items-center gap-1.5">
                <PauseCircle className="h-5 w-5" /> {tr("Hold")}
              </span>
            </Button>
          )}
          <Button className="flex-1" size="lg" disabled={submitting} onClick={handleSubmit}>
            {submitting ? tr("Processing…") : tr("Confirm {amount}", { amount: formatINR(estimatedTotal) })}
          </Button>
        </div>
      </div>

      <CustomerPickerSheet
        open={customerPickerOpen}
        onClose={() => setCustomerPickerOpen(false)}
        onSelect={(id, name, phone) => {
          setCustomer(id, name, phone);
          setCustomerPickerOpen(false);
        }}
      />
    </div>
  );
}
