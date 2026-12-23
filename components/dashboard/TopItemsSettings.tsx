"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Check, Plus, Search, X, Star } from "lucide-react";
import { ProductImage } from "@/components/ui/ProductImage";
import { useCatalogStore } from "@/stores/catalogStore";
import { cacheTopItems, type TopCount, type TopItems } from "@/lib/pos/topItems";
import { useStalls } from "@/lib/stalls/client";
import { toast } from "@/stores/toastStore";
import { cn, formatINR } from "@/lib/utils";
import { useTr } from "@/lib/i18n/useTr";

/** Owner picks the products (and order) shown in the Billing screen's "Top" tab. Saves automatically. */
export function TopItemsSettings({ initial, canEdit }: { initial: TopItems; canEdit: boolean }) {
  const tr = useTr();
  const products = useCatalogStore((s) => s.products);
  const ensurePosCatalog = useCatalogStore((s) => s.ensurePosCatalog);
  const [value, setValue] = useState<TopItems>(initial);
  const [saved, setSaved] = useState<TopItems>(initial);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [q, setQ] = useState("");
  const dirty = JSON.stringify(value) !== JSON.stringify(saved);
  // Stalls: each stall gets its own fast-selling list ("" = whole shop).
  const stallsCfg = useStalls();
  const stallsOn = stallsCfg.enabled && stallsCfg.stalls.length > 0;
  const [chosen, setChosen] = useState<string | null>(null);
  const sel = stallsOn ? (chosen !== null && (chosen === "" || stallsCfg.stalls.some((s) => s.id === chosen)) ? chosen : stallsCfg.stalls[0].id) : "";
  const selStall = stallsCfg.stalls.find((s) => s.id === sel) ?? null;
  const listOf = (v: TopItems, id: string) => (id ? v.byStall?.[id] ?? [] : v.productIds);
  const withList = (v: TopItems, id: string, ids: string[]): TopItems => {
    if (!id) return { ...v, productIds: ids };
    const byStall = { ...(v.byStall ?? {}), [id]: ids };
    if (!ids.length) delete byStall[id];
    return { ...v, byStall };
  };
  const stallIdOf = (p: { stallId?: string | null; categoryId?: string | null }) => p.stallId ?? (p.categoryId ? stallsCfg.categoryStall[p.categoryId] ?? null : null);

  useEffect(() => {
    void ensurePosCatalog();
  }, [ensurePosCatalog]);

  // Auto-save shortly after each change.
  useEffect(() => {
    if (!canEdit || !dirty) return;
    const toSave = value;
    const id = window.setTimeout(async () => {
      setSaving(true);
      try {
        const res = await fetch("/api/settings/top-items", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ topItems: toSave }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error ?? tr("Couldn't save top items."));
        cacheTopItems(body.topItems);
        setSaved(toSave);
        setSaveError(false);
      } catch (e) {
        setSaveError(true);
        toast.error(e instanceof Error ? e.message : tr("Couldn't save top items."));
      } finally {
        setSaving(false);
      }
    }, 500);
    return () => window.clearTimeout(id);
  }, [value, dirty, canEdit]);

  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const current = listOf(value, sel);
  const picked = current.slice(0, value.count);
  const full = picked.length >= value.count;
  const available = useMemo(() => {
    const term = q.trim().toLowerCase();
    // A stall's list offers that stall's products first, then products with no stall.
    return products
      .filter((p) => !current.includes(p.id) && (!term || p.name.toLowerCase().includes(term)))
      .filter((p) => !sel || !stallIdOf(p) || stallIdOf(p) === sel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products, current, q, sel, stallsCfg]);

  const setCount = (count: TopCount) =>
    setValue((v) => ({
      count,
      productIds: v.productIds.slice(0, count),
      ...(v.byStall ? { byStall: Object.fromEntries(Object.entries(v.byStall).map(([k, ids]) => [k, ids.slice(0, count)])) } : {}),
    }));
  const add = (id: string) => setValue((v) => (listOf(v, sel).length >= v.count ? v : withList(v, sel, [...listOf(v, sel), id])));
  const remove = (id: string) => setValue((v) => withList(v, sel, listOf(v, sel).filter((x) => x !== id)));
  const move = (i: number, dir: -1 | 1) =>
    setValue((v) => {
      const ids = [...listOf(v, sel)];
      const j = i + dir;
      if (j < 0 || j >= ids.length) return v;
      [ids[i], ids[j]] = [ids[j], ids[i]];
      return withList(v, sel, ids);
    });

  return (
    <div className="space-y-4">
      {/* Stalls: whose fast-selling list */}
      {stallsOn && (
        <div>
          <p className="field-label">{tr("Fast-selling items of")}</p>
          <div className="flex flex-wrap gap-2">
            {[...stallsCfg.stalls, { id: "", name: tr("Whole shop"), color: "" }].map((st) => {
              const on = st.id === sel;
              const n = listOf(value, st.id).length;
              return (
                <button
                  key={st.id || "shop"}
                  type="button"
                  onClick={() => {
                    setChosen(st.id);
                    setQ("");
                  }}
                  className="flex min-h-11 items-center gap-2 rounded-xl border-2 px-3.5 text-sm font-extrabold transition-transform active:scale-95"
                  style={
                    on
                      ? { background: st.color || "var(--color-brand)", borderColor: st.color || "var(--color-brand)", color: "#fff" }
                      : { background: "var(--color-surface)", borderColor: "var(--color-border)", color: "var(--color-ink)" }
                  }
                >
                  {st.color ? <span className="h-2.5 w-2.5 rounded-full" style={{ background: on ? "#fff" : st.color }} /> : <Star className="h-3.5 w-3.5" aria-hidden />}
                  {st.name}
                  <span className="rounded-full px-1.5 text-xs tabular" style={{ background: on ? "rgba(255,255,255,.25)" : "var(--color-paper)" }}>
                    {n}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 text-xs text-muted">
            {selStall
              ? tr("On Billing, tap “{name}” above the top items to see this list.", { name: selStall.name })
              : tr("Shown as “All” on Billing — mix of every stall.")}
          </p>
        </div>
      )}

      {/* How many */}
      <div>
        <p className="field-label">{tr("How many top items")}</p>
        <div className="flex rounded-xl border border-border bg-paper p-1">
          {([4, 6, 12, 24] as const).map((n) => (
            <button
              key={n}
              type="button"
              disabled={!canEdit}
              onClick={() => setCount(n)}
              className={cn(
                "min-h-10 flex-1 rounded-lg text-sm font-semibold transition-all duration-150",
                value.count === n ? "bg-surface text-brand-dark shadow-sm" : "text-muted hover:text-ink"
              )}
            >
              {n}
              {n === 12 && <span className="ml-1 text-xs font-medium text-muted">{tr("(2 pages)")}</span>}
              {n === 24 && <span className="ml-1 text-xs font-medium text-muted">{tr("(Names only)")}</span>}
            </button>
          ))}
        </div>
      </div>

      {/* Picked, in order */}
      <div>
        <div className="flex items-baseline justify-between gap-2">
          <p className="field-label">{tr("Shown on Billing, in this order")}</p>
          <span className="text-xs font-medium text-muted tabular">
            {picked.length} / {value.count}
          </span>
        </div>
        {picked.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border px-3 py-4 text-center text-sm text-muted">
            {selStall ? tr("No top items for {name} yet — add its fastest-selling products below.", { name: selStall.name }) : tr("No top items yet — add your fastest-selling products below.")}
          </p>
        ) : (
          <ol className="overflow-hidden rounded-xl border border-border">
            {picked.map((id, i) => {
              const p = byId.get(id);
              return (
                <li key={id} className="flex min-h-14 items-center gap-2.5 border-b border-border px-2.5 last:border-b-0">
                  <span className="w-5 shrink-0 text-center text-sm font-bold text-muted tabular">{i + 1}</span>
                  <ProductImage src={p?.imageUrl} width={40} height={40} className="h-10 w-10 shrink-0 rounded-lg object-cover" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink">{p?.name ?? tr("Removed product")}</span>
                    {p && <span className="block text-xs text-muted tabular">{formatINR(p.sellingPrice)}</span>}
                  </span>
                  {canEdit && (
                    <span className="flex shrink-0 items-center">
                      <IconBtn label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>
                        <ArrowUp className="h-4 w-4" />
                      </IconBtn>
                      <IconBtn label="Move down" disabled={i === picked.length - 1} onClick={() => move(i, 1)}>
                        <ArrowDown className="h-4 w-4" />
                      </IconBtn>
                      <IconBtn label="Remove" onClick={() => remove(id)}>
                        <X className="h-4 w-4 text-danger" />
                      </IconBtn>
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </div>

      {/* Add */}
      {canEdit && (
        <div>
          <p className="field-label">{full ? tr("All {n} picked — remove one to add another", { n: value.count }) : tr("Add products")}</p>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Search products")} className="field" style={{ paddingLeft: "2.75rem" }} />
          </div>
          <ul className="mt-2 max-h-64 overflow-y-auto rounded-xl border border-border">
            {available.length === 0 ? (
              <li className="px-3 py-4 text-center text-sm text-muted">{products.length ? tr("No more products") : tr("Loading products…")}</li>
            ) : (
              available.map((p) => (
                <li key={p.id} className="border-b border-border last:border-b-0">
                  <button
                    type="button"
                    disabled={full}
                    onClick={() => add(p.id)}
                    className="flex min-h-12 w-full items-center gap-2.5 px-2.5 text-left hover:bg-paper disabled:opacity-40"
                  >
                    <ProductImage src={p.imageUrl} width={36} height={36} className="h-9 w-9 shrink-0 rounded-lg object-cover" />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">{p.name}</span>
                    <span className="shrink-0 text-sm text-muted tabular">{formatINR(p.sellingPrice)}</span>
                    <Plus className="h-4 w-4 shrink-0 text-brand" />
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      )}

      {canEdit ? (
        <p className={cn("flex items-center gap-1.5 text-xs font-medium", saveError && !saving ? "text-danger" : "text-muted")} aria-live="polite">
          {saveError && !saving ? (
            tr("Not saved — check your internet and change again")
          ) : saving || dirty ? (
            tr("Saving…")
          ) : (
            <>
              <Check className="h-3.5 w-3.5 text-success" /> {tr("Saved automatically for all devices")}
            </>
          )}
        </p>
      ) : (
        <p className="text-xs text-muted">{tr("Only the owner can change top items.")}</p>
      )}
    </div>
  );
}

function IconBtn({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  const tr = useTr();
  return (
    <button
      type="button"
      aria-label={tr(label)}
      title={tr(label)}
      disabled={disabled}
      onClick={onClick}
      className="flex h-10 w-9 items-center justify-center rounded-lg text-ink-soft hover:bg-paper disabled:opacity-30"
    >
      {children}
    </button>
  );
}
