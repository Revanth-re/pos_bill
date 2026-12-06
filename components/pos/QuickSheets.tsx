"use client";

import { useState } from "react";
import { X, Ban, CheckCircle2 } from "lucide-react";
import { useCartStore, type CartProduct } from "@/stores/cartStore";
import { formatINR, cn } from "@/lib/utils";
import { useTr } from "@/lib/i18n/useTr";

function Sheet({ title, onClose, children }: { title: React.ReactNode; onClose: () => void; children: React.ReactNode }) {
  const tr = useTr();
  return (
    <div className="fixed inset-0 z-[55] flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onClick={onClose}>
      <div
        className="toast-enter w-full rounded-t-3xl bg-surface p-4 shadow-lg sm:max-w-sm sm:rounded-2xl pb-[max(1rem,env(safe-area-inset-bottom))]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="min-w-0 truncate text-lg font-extrabold text-ink">{title}</h2>
          <button type="button" onClick={onClose} className="touch-target -mr-2 rounded-full p-2 hover:bg-paper" aria-label={tr("Close")}>
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Long-press on a tile: type a quantity (15 teas) or mark the item sold out for today. */
export function ItemSheet({
  product,
  soldOut,
  onToggleSoldOut,
  onClose,
}: {
  product: CartProduct;
  soldOut: boolean;
  onToggleSoldOut: (soldOut: boolean) => void;
  onClose: () => void;
}) {
  const tr = useTr();
  const current = useCartStore((s) => s.lines.find((l) => l.product.id === product.id)?.quantity ?? 0);
  const addProduct = useCartStore((s) => s.addProduct);
  const setLineQuantity = useCartStore((s) => s.setLineQuantity);
  const [qty, setQty] = useState(current ? String(current) : "");

  function apply(n: number) {
    if (!Number.isFinite(n) || n < 0) return;
    if (n === 0) setLineQuantity(product.id, 0);
    else if (current) setLineQuantity(product.id, n);
    else {
      addProduct(product);
      if (n !== 1) setLineQuantity(product.id, n);
    }
    onClose();
  }

  return (
    <Sheet title={product.name} onClose={onClose}>
      {!soldOut && (
        <>
          <p className="field-label">{tr("How many?")}</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              apply(Math.floor(Number(qty)));
            }}
            className="flex gap-2"
          >
            <input
              autoFocus
              inputMode="numeric"
              pattern="[0-9]*"
              value={qty}
              onChange={(e) => setQty(e.target.value.replace(/\D/g, "").slice(0, 4))}
              className="field flex-1 text-center text-2xl font-extrabold tabular"
              placeholder="0"
              aria-label={tr("Quantity")}
            />
            <button type="submit" disabled={!qty} className="min-h-12 rounded-xl bg-brand px-5 font-extrabold text-white disabled:opacity-50">
              {tr("Set")}
            </button>
          </form>
          <div className="mt-2 grid grid-cols-4 gap-2">
            {[2, 5, 10, 20].map((n) => (
              <button key={n} type="button" onClick={() => apply(n)} className="min-h-11 rounded-xl border border-border bg-paper text-base font-extrabold tabular text-ink active:scale-95">
                {n}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted">{tr("{price} each", { price: formatINR(product.sellingPrice) })}</p>
        </>
      )}
      <button
        type="button"
        onClick={() => {
          onToggleSoldOut(!soldOut);
          onClose();
        }}
        className={cn(
          "mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border-2 font-extrabold",
          soldOut ? "border-success bg-success-soft text-success" : "border-danger/40 bg-danger-soft text-danger"
        )}
      >
        {soldOut ? <CheckCircle2 className="h-5 w-5" /> : <Ban className="h-5 w-5" />}
        {soldOut ? tr("Available again") : tr("Mark sold out for today")}
      </button>
      {!soldOut && <p className="mt-1.5 text-center text-xs text-muted">{tr("Sold out items turn grey on every phone and come back tomorrow.")}</p>}
    </Sheet>
  );
}

/** Tap on "Biryani" with sizes: big buttons, one tap adds that size. */
export function SizePicker({ group, members, soldOut, onClose }: { group: string; members: CartProduct[]; soldOut: Set<string>; onClose: () => void }) {
  const tr = useTr();
  const addProduct = useCartStore((s) => s.addProduct);
  const lines = useCartStore((s) => s.lines);
  return (
    <Sheet title={group} onClose={onClose}>
      <div className={cn("grid gap-2.5", members.length > 2 ? "grid-cols-2" : "grid-cols-2")}>
        {members.map((m) => {
          const out = soldOut.has(m.id);
          const q = lines.find((l) => l.product.id === m.id)?.quantity ?? 0;
          return (
            <button
              key={m.id}
              type="button"
              disabled={out}
              onClick={() => {
                addProduct(m);
                onClose();
              }}
              className={cn(
                "relative flex min-h-20 flex-col items-center justify-center rounded-2xl border-2 px-2 py-3 transition-transform active:scale-95",
                out ? "border-border bg-paper opacity-50" : "border-brand bg-brand-soft"
              )}
            >
              <span className="text-lg font-extrabold text-ink">{m.sizeLabel || m.name}</span>
              <span className="text-base font-extrabold text-brand tabular">{out ? tr("Sold out") : formatINR(m.sellingPrice)}</span>
              {q > 0 && <span className="absolute right-1.5 top-1.5 rounded-full bg-brand px-1.5 text-xs font-extrabold text-white">{q}</span>}
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}

/** Quick names offered in the + sheet (the shop's own recent names come first). */
const QUICK_NAMES = ["Extra chutney", "Extra rice", "Parcel charge", "Extra egg", "Water bottle"];
const RECENT_KEY = "billo-other-names";

/** Names this phone used for "Other", most used first. */
function recentNames(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "{}") as Record<string, number>;
    return Object.entries(raw)
      .sort((a, b) => b[1] - a[1])
      .map(([n]) => n)
      .slice(0, 8);
  } catch {
    return [];
  }
}
function rememberName(name: string) {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "{}") as Record<string, number>;
    raw[name] = (raw[name] ?? 0) + 1;
    const top = Object.entries(raw).sort((a, b) => b[1] - a[1]).slice(0, 20);
    localStorage.setItem(RECENT_KEY, JSON.stringify(Object.fromEntries(top)));
  } catch {
    /* ignore */
  }
}

export interface OtherItem {
  amount: number;
  name?: string;
  stallId?: string | null;
}

/** + button: something not on the menu — what it is (optional), amount, and (with stalls) which stall. */
export function OtherAmountSheet({
  onAdd,
  onClose,
  busy,
  stalls = [],
  defaultStall = null,
}: {
  onAdd: (item: OtherItem) => void;
  onClose: () => void;
  busy?: boolean;
  stalls?: { id: string; name: string; color: string }[];
  defaultStall?: string | null;
}) {
  const tr = useTr();
  const [amt, setAmt] = useState("");
  const [name, setName] = useState("");
  const [stall, setStall] = useState<string | null>(defaultStall ?? stalls[0]?.id ?? null);
  const [chips] = useState(() => {
    const mine = recentNames();
    return [...mine, ...QUICK_NAMES.filter((q) => !mine.some((m) => m.toLowerCase() === q.toLowerCase()))].slice(0, 8);
  });
  const n = Number(amt);
  const label = name.trim();
  function add(value: number) {
    if (!(value > 0)) return;
    if (label) rememberName(label);
    onAdd({ amount: value, name: label || undefined, stallId: stalls.length ? stall : null });
  }
  return (
    <Sheet title={tr("Add item (not on menu)")} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          add(n);
        }}
      >
        <p className="field-label">{tr("What is it? (optional)")}</p>
        <input
          value={name}
          onChange={(e) => setName(e.target.value.slice(0, 40))}
          className="field"
          placeholder={tr("e.g. Extra chutney")}
          aria-label={tr("What is it? (optional)")}
          enterKeyHint="next"
        />
        <div className="no-scrollbar -mx-1 mt-2 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {chips.map((c) => {
            const on = label.toLowerCase() === c.toLowerCase();
            return (
              <button
                key={c}
                type="button"
                onClick={() => setName(on ? "" : c)}
                className={cn("shrink-0 rounded-full border px-3 py-1.5 text-sm font-bold", on ? "border-brand bg-brand text-white" : "border-border bg-paper text-ink-soft")}
              >
                {tr(c)}
              </button>
            );
          })}
        </div>

        <p className="field-label mt-3">{tr("Amount")}</p>
        <div className="flex items-center gap-2 rounded-2xl border-2 border-brand bg-brand-soft/40 px-4">
          <span className="text-3xl font-extrabold text-brand">₹</span>
          <input
            autoFocus
            inputMode="decimal"
            value={amt}
            onChange={(e) => setAmt(e.target.value.replace(/[^\d.]/g, "").slice(0, 7))}
            className="min-h-16 w-full bg-transparent text-4xl font-extrabold tabular text-ink outline-none"
            style={{ outline: "none", boxShadow: "none", border: 0 }}
            placeholder="0"
            aria-label={tr("Amount")}
          />
        </div>
        <div className="mt-2 grid grid-cols-4 gap-2">
          {[5, 10, 20, 50].map((v) => (
            <button key={v} type="button" onClick={() => add(v)} className="min-h-11 rounded-xl border border-border bg-paper text-base font-extrabold tabular text-ink active:scale-95">
              ₹{v}
            </button>
          ))}
        </div>

        {stalls.length > 0 && (
          <>
            <p className="field-label mt-3">{tr("Stall")}</p>
            <div className="flex flex-wrap gap-2">
              {stalls.map((st) => {
                const on = st.id === stall;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setStall(st.id)}
                    className="flex min-h-10 items-center gap-1.5 rounded-full border-2 px-3 text-sm font-extrabold"
                    style={on ? { background: st.color, borderColor: st.color, color: "#fff" } : { borderColor: "var(--color-border)", color: "var(--color-ink)" }}
                  >
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: on ? "#fff" : st.color }} />
                    {st.name}
                  </button>
                );
              })}
            </div>
          </>
        )}

        <button type="submit" disabled={!(n > 0) || busy} className="mt-4 min-h-12 w-full rounded-xl bg-brand font-extrabold text-white disabled:opacity-50">
          {busy ? tr("Adding…") : n > 0 ? tr("Add {name} · {amount}", { name: label || tr("Other"), amount: formatINR(n) }) : tr("Type an amount")}
        </button>
        <p className="mt-2 text-center text-xs text-muted">{tr("Prints on the bill with this name, and shows in your item-wise reports.")}</p>
      </form>
    </Sheet>
  );
}
