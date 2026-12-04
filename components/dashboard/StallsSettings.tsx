"use client";

import { useState } from "react";
import { Plus, Trash2, Store } from "lucide-react";
import { Toggle } from "@/components/ui/Toggle";
import { toast } from "@/stores/toastStore";
import { useTr } from "@/lib/i18n/useTr";
import { STALL_COLORS, type StallLite } from "@/lib/stalls/split";
import { loadStalls } from "@/lib/stalls/client";
import { cn } from "@/lib/utils";
import Link from "next/link";

interface Cat {
  id: string;
  name: string;
  stallId: string | null;
}

/**
 * Settings → Stalls: run 2+ counters (Fast Food + Juice…) from one phone. Off by default.
 * Each category is put under a stall; sales, expenses, cash/UPI and reports are then split per stall.
 */
export function StallsSettings({
  initialEnabled,
  initialStalls,
  initialCategories,
  productCounts = {},
  unassignedProducts = 0,
  canEdit,
}: {
  initialEnabled: boolean;
  initialStalls: StallLite[];
  initialCategories: Cat[];
  productCounts?: Record<string, number>;
  unassignedProducts?: number;
  canEdit: boolean;
}) {
  const tr = useTr();
  const [enabled, setEnabled] = useState(initialEnabled);
  const [stalls, setStalls] = useState(initialStalls);
  const [, setCats] = useState(initialCategories);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  async function call(url: string, method: string, body: unknown) {
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error ?? tr("Unable to save"));
    void loadStalls(); // refresh this phone's cache for Billing
    return json;
  }

  async function toggle(next: boolean) {
    setEnabled(next);
    try {
      await call("/api/stalls", "PUT", { enabled: next });
      toast.success(next ? tr("Stalls turned on") : tr("Stalls turned off"));
    } catch (e) {
      setEnabled(!next);
      toast.error((e as Error).message);
    }
  }

  async function add() {
    if (!name.trim()) return;
    setBusy(true);
    try {
      const { stall } = await call("/api/stalls", "POST", { name: name.trim() });
      setStalls((s) => [...s, stall]);
      setName("");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function patch(id: string, data: Partial<StallLite> & { isActive?: boolean }) {
    try {
      await call(`/api/stalls/${id}`, "PATCH", data);
      if (data.isActive === false) {
        setStalls((s) => s.filter((x) => x.id !== id));
        setCats((c) => c.map((x) => (x.stallId === id ? { ...x, stallId: null } : x)));
      } else setStalls((s) => s.map((x) => (x.id === id ? { ...x, ...data } : x)));
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
          <Store className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-bold text-ink">{tr("Use stalls")}</p>
          <p className="text-sm text-muted">
            {enabled ? tr("Sales, expenses, cash / UPI and reports are split per stall.") : tr("Off — the whole shop is one counter.")}
          </p>
        </div>
        <Toggle size="lg" checked={enabled} disabled={!canEdit} onChange={(v) => void toggle(v)} label={tr("Use stalls")} />
      </div>

      {enabled && (
        <>
          <div className="space-y-2">
            {stalls.length === 0 && <p className="rounded-xl bg-paper px-3 py-3 text-sm text-muted">{tr("Add your first stall — e.g. Fast Food, Juice Stall.")}</p>}
            {stalls.map((s) => (
              <div key={s.id} className="rounded-2xl border-2 p-3" style={{ borderColor: s.color + "66", background: s.color + "10" }}>
                <div className="flex items-center gap-2">
                  <span className="h-3.5 w-3.5 shrink-0 rounded-full" style={{ background: s.color }} />
                  <input
                    defaultValue={s.name}
                    disabled={!canEdit}
                    onBlur={(e) => {
                      const v = e.target.value.trim();
                      if (v && v !== s.name) void patch(s.id, { name: v });
                    }}
                    className="min-w-0 flex-1 bg-transparent text-base font-extrabold text-ink outline-none"
                    aria-label={tr("Stall name")}
                  />
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => {
                        if (confirm(tr("Remove this stall? Its categories become “no stall”. Old reports keep its name."))) void patch(s.id, { isActive: false });
                      }}
                      className="touch-target rounded-lg p-2 text-muted hover:text-danger"
                      aria-label={tr("Remove")}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {STALL_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => void patch(s.id, { color: c })}
                      className={cn("h-6 w-6 rounded-full border-2", s.color === c ? "border-ink" : "border-white")}
                      style={{ background: c }}
                      aria-label={tr("Colour")}
                    />
                  ))}
                </div>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-ink-soft">{tr("{n} products", { n: productCounts[s.id] ?? 0 })}</span>
                  <Link href={`/products?new=1`} className="text-sm font-bold" style={{ color: s.color }}>
                    + {tr("Add product")}
                  </Link>
                </div>
              </div>
            ))}
            {canEdit && stalls.length < 10 && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void add();
                }}
                className="flex gap-2"
              >
                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} className="field flex-1" placeholder={tr("New stall name (e.g. Juice Stall)")} />
                <button type="submit" disabled={busy || !name.trim()} className="flex min-h-12 items-center gap-1 rounded-xl bg-brand px-4 font-bold text-white disabled:opacity-50">
                  <Plus className="h-4 w-4" /> {tr("Add")}
                </button>
              </form>
            )}
          </div>

          {stalls.length > 0 && (
            <p className="rounded-xl bg-brand-soft/60 px-3 py-2 text-sm text-brand-deep">
              {tr("Pick the stall when you add or edit a product — like picking its category.")}
              {unassignedProducts > 0 && (
                <span className="mt-1 block font-semibold">
                  {tr("{n} products have no stall yet — open Products → Edit and pick one.", { n: unassignedProducts })}{" "}
                  <Link href="/products" className="underline">{tr("Products")}</Link>
                </span>
              )}
            </p>
          )}
          <p className="text-xs text-muted">{tr("Billing stays the same — one bill can have items from every stall. New bills are split from now on.")}</p>
        </>
      )}
      {!canEdit && <p className="text-xs text-muted">{tr("Only the owner can change stalls.")}</p>}
    </div>
  );
}
