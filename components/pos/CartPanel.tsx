"use client";

import { useState } from "react";
import { Minus, Plus, Trash2, Percent, Tag, Save, UserPlus, User, X, ChefHat, MoreHorizontal, PauseCircle, CreditCard, BookOpen } from "lucide-react";
import { CustomerPickerSheet } from "./CustomerPickerSheet";
import { PayButton } from "./PayButton";
import { useCartStore } from "@/stores/cartStore";
import { cartTotals } from "@/lib/billing/clientTotals";
import { formatINR, cn } from "@/lib/utils";
import { Button } from "@/components/ui/Button";
import { useT } from "@/lib/i18n/LanguageProvider";
import { useTr } from "@/lib/i18n/useTr";

export function CartPanel({
  onPay,
  onSaveOnly,
  onCheckout,
  onHold,
  onUdhaari,
  onKitchen,
  printing,
}: {
  onPay: (method: "CASH" | "UPI") => void;
  onSaveOnly?: () => void;
  onCheckout: () => void;
  onHold: () => void;
  onUdhaari?: () => void;
  /** Kitchen screen on: "Send to Kitchen" (eat first, pay later). */
  onKitchen?: () => void;
  printing?: boolean;
}) {
  const tr = useTr();
  const lines = useCartStore((s) => s.lines);
  const incrementLine = useCartStore((s) => s.incrementLine);
  const decrementLine = useCartStore((s) => s.decrementLine);
  const removeLine = useCartStore((s) => s.removeLine);
  const setLineDiscount = useCartStore((s) => s.setLineDiscount);
  const billDiscount = useCartStore((s) => s.billDiscount);
  const setBillDiscount = useCartStore((s) => s.setBillDiscount);
  const customerName = useCartStore((s) => s.customerName);
  const customerPhone = useCartStore((s) => s.customerPhone);
  const setCustomer = useCartStore((s) => s.setCustomer);
  const [pickCustomer, setPickCustomer] = useState(false);
  const orderType = useCartStore((s) => s.orderType);
  const setOrderType = useCartStore((s) => s.setOrderType);
  const table = useCartStore((s) => s.table);

  const t = useT();

  const [discountingLineId, setDiscountingLineId] = useState<string | null>(null);
  /** Line whose small action row (item discount / remove) is open — tap the item name. */
  const [openLineId, setOpenLineId] = useState<string | null>(null);
  const [discountOpen, setDiscountOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  // Same maths as the saved bill: item discounts + BILL discount (was missing before) + GST settings.
  const totals = cartTotals(lines, billDiscount);
  const estimatedTotal = totals.grandTotal;
  const itemCount = lines.reduce((sum, l) => sum + l.quantity, 0);

  return (
    // Short screens: the item list keeps room for ~3 items and the whole cart scrolls (never a 0-height list).
    <div className="flex h-full flex-col bg-surface" style={{ overflowY: "auto" }}>
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <h2 className="font-bold text-ink">{t("pos.cart")} {itemCount > 0 && `(${itemCount})`}</h2>
        <div className="flex rounded-xl border border-border bg-paper p-0.5 text-xs font-semibold">
          {(["DINE_IN", "TAKEAWAY"] as const).map((ot) => (
            <button
              key={ot}
              onClick={() => setOrderType(ot)}
              className={cn(
                "min-h-9 rounded-lg px-3 py-1.5 transition-all duration-150",
                orderType === ot ? "bg-brand text-white shadow-sm" : "text-ink-soft hover:text-ink"
              )}
            >
              {ot === "TAKEAWAY" ? t("pos.takeaway") : t("pos.dineIn")}
            </button>
          ))}
        </div>
      </div>

      {table && (
        <div className="flex items-center gap-2 border-b border-border px-4 py-2" style={{ background: "#FFFBEB" }}>
          <ChefHat className="h-4 w-4" style={{ color: "#8a6d00" }} />
          <span className="text-sm font-bold text-ink">{/^\d+$/.test(table) ? tr("Table {n}", { n: table }) : table}</span>
          <span className="text-xs font-semibold" style={{ color: "#8a6d00" }}>{tr("Open bill · not paid")}</span>
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-4 py-2" style={{ minHeight: lines.length > 0 ? Math.min(lines.length, 3) * 84 + 16 : 160 }}>
        {lines.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-muted py-12">
            <p className="text-base font-semibold text-ink">Cart is empty</p>
            <p className="text-sm">Tap a product to add it</p>
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {lines.map((line) => {
              const base = line.product.sellingPrice * line.quantity;
              const discountAmount = !line.discount
                ? 0
                : line.discount.type === "PERCENT"
                ? (base * line.discount.value) / 100
                : Math.min(line.discount.value, base);

              return (
                <li key={line.product.id} className="py-2.5">
                  {/* One row: name + price each · − qty + · line total. Tap the name for item discount / remove. */}
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <button
                      type="button"
                      onClick={() => setOpenLineId(openLineId === line.product.id ? null : line.product.id)}
                      className="text-left"
                      style={{ flex: 1, minWidth: 0 }}
                      aria-expanded={openLineId === line.product.id}
                    >
                      <span className="block truncate text-[15px] font-bold text-ink">{line.product.name}</span>
                      <span className="block text-xs text-muted tabular">
                        {tr("{price} each", { price: formatINR(line.product.sellingPrice) })}
                        {discountAmount > 0 && <span className="text-success"> · -{formatINR(discountAmount)}</span>}
                      </span>
                    </button>
                    <div className="flex items-center rounded-xl border border-border bg-paper" style={{ flexShrink: 0 }}>
                      <button
                        onClick={() => decrementLine(line.product.id)}
                        className="flex items-center justify-center rounded-xl text-brand-dark active:scale-95"
                        style={{ width: 40, height: 40 }}
                        aria-label={tr("Decrease quantity")}
                      >
                        <Minus className="h-4 w-4" strokeWidth={2.75} />
                      </button>
                      <span className="text-center text-base font-extrabold tabular" style={{ minWidth: 24 }}>{line.quantity}</span>
                      <button
                        onClick={() => incrementLine(line.product.id)}
                        className="flex items-center justify-center rounded-xl text-brand-dark active:scale-95"
                        style={{ width: 40, height: 40 }}
                        aria-label={tr("Increase quantity")}
                      >
                        <Plus className="h-4 w-4" strokeWidth={2.75} />
                      </button>
                    </div>
                    <p className="text-[15px] font-extrabold text-ink tabular" style={{ flexShrink: 0, minWidth: 58, textAlign: "right" }}>
                      {formatINR(base - discountAmount)}
                    </p>
                  </div>

                  {openLineId === line.product.id && (
                    <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                      <button
                        onClick={() => setDiscountingLineId(discountingLineId === line.product.id ? null : line.product.id)}
                        className="flex items-center gap-1.5 rounded-lg border border-border bg-surface text-xs font-bold text-ink-soft"
                        style={{ padding: "7px 10px" }}
                      >
                        <Tag className="h-3.5 w-3.5" /> {tr("Item discount")}
                      </button>
                      <button
                        onClick={() => {
                          removeLine(line.product.id);
                          setOpenLineId(null);
                        }}
                        className="flex items-center gap-1.5 rounded-lg border border-border bg-surface text-xs font-bold text-danger"
                        style={{ padding: "7px 10px" }}
                      >
                        <Trash2 className="h-3.5 w-3.5" /> {tr("Remove item")}
                      </button>
                    </div>
                  )}

                  {discountingLineId === line.product.id && (
                    <LineDiscountEditor
                      value={line.discount}
                      onChange={(d) => {
                        setLineDiscount(line.product.id, d);
                        setDiscountingLineId(null);
                        setOpenLineId(null);
                      }}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {lines.length > 0 && (
        <div className="border-t border-border p-4 space-y-3">
          {/* Customer + bill discount: two small buttons */}
          <div style={{ display: "flex", gap: 8 }}>
            <div className="rounded-xl border border-dashed border-border bg-surface" style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", minHeight: 44 }}>
              <button onClick={() => setPickCustomer(true)} className="flex items-center gap-1.5 text-left" style={{ flex: 1, minWidth: 0, padding: "0 10px", minHeight: 44 }}>
                {customerName ? <User className="h-4 w-4 text-brand" style={{ flexShrink: 0 }} /> : <UserPlus className="h-4 w-4 text-muted" style={{ flexShrink: 0 }} />}
                <span className={cn("truncate text-sm font-bold", customerName ? "text-ink" : "text-ink-soft")}>{customerName || tr("Customer")}</span>
              </button>
              {customerName && (
                <button onClick={() => setCustomer(undefined, undefined)} aria-label={tr("Remove customer")} className="rounded-full p-2 text-muted">
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <button
              onClick={() => setDiscountOpen((o) => !o)}
              className={cn("flex items-center gap-1.5 rounded-xl border border-dashed bg-surface text-sm font-bold", billDiscount ? "border-brand text-brand" : "border-border text-ink-soft")}
              style={{ flex: 1, minWidth: 0, padding: "0 10px", minHeight: 44 }}
            >
              <Percent className="h-4 w-4" style={{ flexShrink: 0 }} />
              <span className="truncate">
                {billDiscount ? (billDiscount.type === "PERCENT" ? tr("{n}% off", { n: billDiscount.value }) : tr("{amount} off", { amount: formatINR(billDiscount.value) })) : tr("Discount")}
              </span>
            </button>
          </div>
          {customerPhone && customerName && <p className="-mt-1 text-xs text-muted">{customerPhone}</p>}
          <CustomerPickerSheet
            open={pickCustomer}
            onClose={() => setPickCustomer(false)}
            onSelect={(id, name, phone) => {
              setCustomer(id, name, phone);
              setPickCustomer(false);
            }}
          />
          {discountOpen && (
            <BillDiscountEditor
              value={billDiscount}
              onChange={(d) => {
                setBillDiscount(d);
                setDiscountOpen(false);
              }}
            />
          )}

          <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
            <span className="text-sm font-bold text-ink-soft">{t("pos.total")}</span>
            <span className="tabular font-extrabold text-ink" style={{ fontSize: 28, lineHeight: 1.1 }}>{formatINR(estimatedTotal).replace(/\.00$/, "")}</span>
          </div>
          {totals.discountTotal > 0 && (
            <p className="-mt-2 text-right text-xs font-semibold text-success tabular">{tr("Discount −{amount} applied", { amount: formatINR(totals.discountTotal) })}</p>
          )}

          {/* One tap = bill saved + printed */}
          <div className="flex gap-2">
            <PayButton method="CASH" size="lg" busy={printing} onPay={onPay} />
            <PayButton method="UPI" size="lg" busy={printing} onPay={onPay} />
          </div>

          <div style={{ display: "flex", gap: 8 }}>
            {onKitchen ? (
              <button
                type="button"
                onClick={onKitchen}
                disabled={printing}
                className="flex items-center justify-center gap-2 rounded-xl text-sm font-extrabold active:scale-[.98] disabled:opacity-60"
                style={{ flex: 1, minHeight: 42, background: "var(--brand-soft)", color: "var(--brand-deep)", border: "1.5px solid var(--brand)" }}
              >
                <ChefHat className="h-5 w-5" />
                {table ? tr("Send new items") : tr("Kitchen · pay later")}
              </button>
            ) : (
              <button
                type="button"
                onClick={onHold}
                className="flex items-center justify-center gap-2 rounded-xl text-sm font-extrabold active:scale-[.98]"
                style={{ flex: 1, minHeight: 42, background: "var(--brand-soft)", color: "var(--brand-deep)" }}
              >
                <PauseCircle className="h-5 w-5" /> {t("pos.holdBill")}
              </button>
            )}
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              className="flex items-center justify-center gap-2 rounded-xl text-sm font-extrabold active:scale-[.98]"
              style={{ flex: 1, minHeight: 42, background: "var(--brand-soft)", color: "var(--brand-deep)" }}
            >
              <MoreHorizontal className="h-5 w-5" /> {tr("More options")}
            </button>
          </div>
        </div>
      )}

      {moreOpen && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/40 sm:items-center sm:justify-center" onClick={() => setMoreOpen(false)}>
          <div className="w-full rounded-t-3xl bg-surface shadow-lg sm:max-w-sm sm:rounded-2xl" style={{ padding: 16 }} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center" style={{ marginBottom: 10 }}>
              <p className="text-lg font-extrabold text-ink" style={{ flex: 1 }}>{tr("More options")}</p>
              <button onClick={() => setMoreOpen(false)} aria-label={tr("Close")} className="rounded-full p-2">
                <X className="h-5 w-5" />
              </button>
            </div>
            {(() => {
              const row = (icon: React.ReactNode, label: string, sub: string, on: () => void, disabled?: boolean) => (
                <button
                  key={label}
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    setMoreOpen(false);
                    on();
                  }}
                  className="flex w-full items-center gap-3 rounded-xl border border-border bg-surface text-left disabled:opacity-50"
                  style={{ padding: "12px 14px", marginTop: 8 }}
                >
                  <span className="bg-brand-soft text-brand" style={{ width: 38, height: 38, borderRadius: 12, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    {icon}
                  </span>
                  <span style={{ flex: 1 }}>
                    <span className="block text-[15px] font-bold text-ink">{label}</span>
                    <span className="block text-xs text-muted">{sub}</span>
                  </span>
                </button>
              );
              return (
                <>
                  {onKitchen && row(<PauseCircle className="h-5 w-5" />, t("pos.holdBill"), tr("Keep this bill and start a new one"), onHold)}
                  {onSaveOnly && row(<Save className="h-5 w-5" />, tr("Save only"), tr("Save the bill without printing"), onSaveOnly, printing)}
                  {onUdhaari && row(<BookOpen className="h-5 w-5" />, tr("Udhaari"), tr("Customer pays later (credit)"), onUdhaari, printing)}
                  {row(<CreditCard className="h-5 w-5" />, tr("Card, split or other"), tr("Card, part cash / part UPI, udhaari"), onCheckout)}
                </>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}

function LineDiscountEditor({
  value,
  onChange,
}: {
  value?: { type: "PERCENT" | "FIXED"; value: number };
  onChange: (d?: { type: "PERCENT" | "FIXED"; value: number }) => void;
}) {
  const tr = useTr();
  const [type, setType] = useState<"PERCENT" | "FIXED">(value?.type ?? "PERCENT");
  const [amount, setAmount] = useState(value?.value?.toString() ?? "");

  return (
    <div className="mt-2 flex items-center gap-2 rounded-xl border border-border bg-paper p-2">
      <button
        onClick={() => setType(type === "PERCENT" ? "FIXED" : "PERCENT")}
        className="touch-target flex items-center gap-1 rounded-xl border border-border bg-surface px-2 text-xs font-semibold"
      >
        {type === "PERCENT" ? <Percent className="h-3 w-3" /> : "₹"}
        {type === "PERCENT" ? "%" : tr("Fixed")}
      </button>
      <input
        type="number"
        inputMode="decimal"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        placeholder="0"
        className="w-20 rounded-xl border border-border bg-surface px-2 py-2 focus:border-brand focus:outline-none text-sm tabular"
      />
      <Button
        size="sm"
        onClick={() => {
          const n = parseFloat(amount);
          onChange(n > 0 ? { type, value: type === "PERCENT" ? Math.min(n, 100) : n } : undefined);
        }}
      >
        Apply
      </Button>
    </div>
  );
}

function BillDiscountEditor({
  value,
  onChange,
}: {
  value?: { type: "PERCENT" | "FIXED"; value: number };
  onChange: (d?: { type: "PERCENT" | "FIXED"; value: number }) => void;
}) {
  const tr = useTr();
  const [type, setType] = useState<"PERCENT" | "FIXED">(value?.type ?? "PERCENT");
  const [amount, setAmount] = useState(value?.value?.toString() ?? "");
  return (
    <div className="flex items-center gap-2 rounded-xl border border-border bg-paper p-2">
      <span className="text-xs font-bold text-ink-soft">{tr("Bill discount")}</span>
      <button onClick={() => setType(type === "PERCENT" ? "FIXED" : "PERCENT")} className="touch-target rounded-xl border border-border bg-surface px-2 text-xs font-semibold">
        {type === "PERCENT" ? "%" : `₹ ${tr("Fixed")}`}
      </button>
      <input
        type="number"
        inputMode="decimal"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        placeholder="0"
        className="w-20 rounded-xl border border-border bg-surface px-2 py-2 focus:border-brand focus:outline-none text-sm tabular"
      />
      <Button
        size="sm"
        onClick={() => {
          const n = parseFloat(amount);
          onChange(n > 0 ? { type, value: type === "PERCENT" ? Math.min(n, 100) : n } : undefined);
        }}
      >
        {tr("Apply")}
      </Button>
      {value && (
        <button onClick={() => onChange(undefined)} className="text-xs font-bold text-danger" style={{ marginLeft: "auto" }}>
          {tr("Remove")}
        </button>
      )}
    </div>
  );
}
