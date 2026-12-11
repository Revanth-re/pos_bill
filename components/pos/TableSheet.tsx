"use client";

import { useEffect, useState } from "react";
import { ChefHat, Plus, X } from "lucide-react";
import { useTr } from "@/lib/i18n/useTr";

const COUNT_KEY = "billo-table-count";

/**
 * "Send to Kitchen" → which table? (eat first, pay later).
 * Tables with an open bill are shown in yellow; tapping one asks to open that bill instead.
 * A name works too ("Ravi", "Parcel 2") for shops without table numbers.
 */
export function TableSheet({
  busy,
  onPick,
  onOpenExisting,
  onClose,
}: {
  busy: boolean;
  onPick: (table: string) => void;
  onOpenExisting: (heldBillId: string) => void;
  onClose: () => void;
}) {
  const tr = useTr();
  const [count, setCount] = useState(12);
  const [taken, setTaken] = useState<Map<string, string>>(new Map()); // table (lower) → open bill id
  const [name, setName] = useState("");
  const [ask, setAsk] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => {
      const n = Number(localStorage.getItem(COUNT_KEY));
      if (n >= 4 && n <= 60) setCount(n);
    }, 0);
    fetch("/api/held-bills", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const m = new Map<string, string>();
        for (const b of d?.heldBills ?? []) if (b.cartJson?.kitchen && b.cartJson.table) m.set(String(b.cartJson.table).toLowerCase(), b.id);
        setTaken(m);
      })
      .catch(() => {});
    return () => window.clearTimeout(t);
  }, []);

  const more = () => {
    const n = Math.min(60, count + 4);
    setCount(n);
    localStorage.setItem(COUNT_KEY, String(n));
  };
  const pick = (t: string) => {
    const v = t.trim();
    if (!v || busy) return;
    if (taken.has(v.toLowerCase())) return setAsk(v);
    onPick(v);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/40 backdrop-blur-[2px] sm:items-center sm:justify-center" onClick={onClose}>
      <div className="toast-enter w-full rounded-t-3xl border border-border bg-surface shadow-lg sm:max-w-md sm:rounded-2xl" onClick={(e) => e.stopPropagation()} style={{ maxHeight: "88dvh", display: "flex", flexDirection: "column" }}>
        <div className="flex items-center gap-2 border-b border-border p-4">
          <ChefHat className="h-5 w-5 text-brand" />
          <h2 className="text-lg font-bold text-ink" style={{ flex: 1 }}>{tr("Send to Kitchen")}</h2>
          <button onClick={onClose} className="touch-target rounded-full p-2 hover:bg-paper" aria-label={tr("Close")}>
            <X className="h-5 w-5" />
          </button>
        </div>
        <div style={{ overflowY: "auto", padding: 16 }}>
          <p className="text-xs font-bold uppercase tracking-wide text-muted">{tr("Which table?")}</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 8, marginTop: 10 }}>
            {Array.from({ length: count }, (_, i) => String(i + 1)).map((t) => {
              const used = taken.has(t);
              return (
                <button
                  key={t}
                  type="button"
                  disabled={busy}
                  onClick={() => pick(t)}
                  className="tabular font-extrabold active:scale-95"
                  style={{ height: 52, borderRadius: 12, fontSize: 20, border: `1.5px solid ${used ? "#E0B100" : "#1a1a1a"}`, background: used ? "#FFF4D6" : "#fff", color: "var(--ink)" }}
                  aria-label={used ? tr("Table {n} — open bill", { n: t }) : tr("Table {n}", { n: t })}
                >
                  {t}
                </button>
              );
            })}
            <button type="button" onClick={more} className="text-ink-soft" style={{ height: 52, borderRadius: 12, border: "1.5px dashed #9aa3a0", display: "flex", alignItems: "center", justifyContent: "center" }} aria-label={tr("More tables")}>
              <Plus className="h-5 w-5" />
            </button>
          </div>
          {taken.size > 0 && <p className="text-xs" style={{ color: "#8a6d00", marginTop: 8 }}>{tr("Yellow = already eating (open bill)")}</p>}

          <p className="text-xs font-bold uppercase tracking-wide text-muted" style={{ marginTop: 18 }}>{tr("Or a name")}</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              pick(name);
            }}
            style={{ display: "flex", gap: 8, marginTop: 8 }}
          >
            <input
              value={name}
              onChange={(e) => setName(e.target.value.slice(0, 20))}
              placeholder={tr("e.g. Ravi, Family 2")}
              className="rounded-xl border border-border bg-surface px-3 text-base focus:border-brand focus:outline-none"
              style={{ flex: 1, minWidth: 0, height: 48 }}
            />
            <button type="submit" disabled={!name.trim() || busy} className="rounded-xl bg-brand px-4 font-bold text-white disabled:opacity-50" style={{ height: 48 }}>
              {tr("Send")}
            </button>
          </form>
          <p className="text-xs text-muted" style={{ marginTop: 12, lineHeight: 1.5 }}>{tr("The food goes to the kitchen now. The customer pays after eating — open the bill from Held and tap Cash or UPI.")}</p>
        </div>

        {ask && (
          <div className="border-t border-border p-4" style={{ background: "#FFFBEB" }}>
            <p className="text-sm font-bold text-ink">{tr("Table {n} already has an open bill.", { n: ask })}</p>
            <p className="text-xs text-muted" style={{ marginTop: 2 }}>{tr("Add these items to that bill?")}</p>
            <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
              <button onClick={() => setAsk(null)} className="rounded-xl border border-border bg-surface font-bold" style={{ flex: 1, height: 46 }}>
                {tr("Cancel")}
              </button>
              <button onClick={() => onOpenExisting(taken.get(ask.toLowerCase())!)} className="rounded-xl bg-brand font-bold text-white" style={{ flex: 1.4, height: 46 }}>
                {tr("Add to Table {n}", { n: ask })}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
