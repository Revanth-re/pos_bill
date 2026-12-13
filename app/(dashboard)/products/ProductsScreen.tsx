"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { useForm, Controller, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Plus, X, Search, Pencil, Check, FileSpreadsheet, Trash2 } from "lucide-react";
import { ExcelImportSheet } from "@/components/products/ExcelImportSheet";
import { Button } from "@/components/ui/Button";
import { ImagePicker } from "@/components/dashboard/ImagePicker";
import { ProductImage } from "@/components/ui/ProductImage";
import { Spinner } from "@/components/ui/Spinner";
import { formatINR, cn } from "@/lib/utils";
import { toast } from "@/stores/toastStore";
import { useCatalogStore, type ManagedProduct } from "@/stores/catalogStore";
import { useTr } from "@/lib/i18n/useTr";
import { Toggle } from "@/components/ui/Toggle";
import { useStalls } from "@/lib/stalls/client";

type ProductRow = ManagedProduct;

const productSchema = z.object({
  name: z.string().min(1, "Name is required"),
  categoryId: z.string().optional(),
  sku: z.string().optional(),
  barcode: z.string().optional(),
  unit: z.string().min(1),
  purchasePrice: z.coerce.number().min(0),
  sellingPrice: z.coerce.number().positive("Selling price must be greater than 0"),
  gstPercent: z.coerce.number().min(0).max(28),
  currentStock: z.coerce.number().min(0),
  minStock: z.coerce.number().min(0),
  imageUrl: z.string().nullable().optional(),
  alias: z.string().max(120).optional(),
  sizeGroup: z.string().optional(),
  sizeLabel: z.string().optional(),
});
type ProductFormInput = z.input<typeof productSchema>;
type ProductFormValues = z.infer<typeof productSchema>;

function Thumbnail({ url, size = 44 }: { url: string | null; size?: number }) {
  return (
    <ProductImage
      src={url}
      width={size}
      height={size}
      className="shrink-0 border border-border object-cover"
    />
  );
}

export function ProductsScreen({ canEdit, openNew = false }: { canEdit: boolean; openNew?: boolean }) {
  const tr = useTr();
  const products = useCatalogStore((s) => s.managedProducts);
  const categories = useCatalogStore((s) => s.categories);
  const loading = useCatalogStore((s) => s.loadingManaged);
  const ensureManagedCatalog = useCatalogStore((s) => s.ensureManagedCatalog);
  const upsertManagedProduct = useCatalogStore((s) => s.upsertManagedProduct);
  const removeManagedProduct = useCatalogStore((s) => s.removeManagedProduct);

  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  // Stalls: filter and show the stall of each product
  const stallsCfg = useStalls();
  const stallsOn = stallsCfg.enabled && stallsCfg.stalls.length > 0;
  const [stallFilter, setStallFilter] = useState("");
  const stallOf = (p: ProductRow) => (stallsOn ? stallsCfg.stalls.find((s) => s.id === (p.stallId ?? (p.categoryId ? stallsCfg.categoryStall[p.categoryId] : undefined))) ?? null : null);
  const [formOpen, setFormOpen] = useState(openNew);
  const [importOpen, setImportOpen] = useState(false);
  const [catsOpen, setCatsOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductRow | null>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    if (useCatalogStore.persist.hasHydrated()) {
      setHydrated(true);
      return;
    }
    return useCatalogStore.persist.onFinishHydration(() => setHydrated(true));
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    void ensureManagedCatalog();
  }, [hydrated, ensureManagedCatalog]);

  const filtered = useMemo(() => {
    return products.filter((p) => {
      if (categoryFilter && p.categoryId !== categoryFilter) return false;
      if (stallsOn && stallFilter && (stallFilter === "none" ? !!stallOf(p) : stallOf(p)?.id !== stallFilter)) return false;
      if (query && !p.name.toLowerCase().includes(query.toLowerCase()) && !(p.sku ?? "").toLowerCase().includes(query.toLowerCase()))
        return false;
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products, query, categoryFilter, stallFilter, stallsCfg]);

  async function handleDelete(id: string) {
    if (!confirm(tr("Remove this product from the menu?"))) return;
    const res = await fetch(`/api/products/${id}`, { method: "DELETE" });
    if (res.ok) {
      removeManagedProduct(id);
      toast.success(tr("Product removed"));
    }
  }

  const showBoot = products.length === 0 && (loading || !hydrated);

  return (
    <div className="mx-auto w-full max-w-7xl space-y-4 p-4 lg:p-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-ink">{tr("Products")}</h1>
          <p className="text-sm text-muted">{tr("{n} products", { n: products.length })}</p>
        </div>
        {canEdit && (
          <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
            <Button variant="secondary" onClick={() => setImportOpen(true)} aria-label={tr("Upload from Excel")}>
              <span className="inline-flex items-center gap-1.5">
                <FileSpreadsheet className="h-4 w-4" /> <span className="hidden sm:inline">{tr("Upload from Excel")}</span><span className="sm:hidden">{tr("Excel")}</span>
              </span>
            </Button>
            <Button onClick={() => setFormOpen(true)}>
              <span className="inline-flex items-center gap-1.5">
                <Plus className="h-4 w-4" /> {tr("Add Product")}
              </span>
            </Button>
          </div>
        )}
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="flex flex-1 items-center gap-2 rounded-xl border border-border bg-surface px-3 touch-target transition-shadow focus-within:border-brand focus-within:ring-3 focus-within:ring-brand-soft">
          <Search className="h-5 w-5 text-muted shrink-0" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tr("Search product or SKU…")}
            className="flex-1 bg-transparent py-2.5 text-base outline-none"
          />
        </div>
        <div className="flex gap-2">
          <select
            value={categoryFilter ?? ""}
            onChange={(e) => setCategoryFilter(e.target.value || null)}
            className="touch-target flex-1 rounded-xl border border-border bg-surface px-3 text-base"
          >
            <option value="">{tr("All categories")}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {canEdit && (
            <button
              type="button"
              onClick={() => setCatsOpen(true)}
              className="touch-target shrink-0 rounded-xl border border-border bg-surface px-3 text-sm font-bold text-ink hover:border-brand"
            >
              {tr("Categories")}
            </button>
          )}
        </div>
        {stallsOn && (
          <select value={stallFilter} onChange={(e) => setStallFilter(e.target.value)} className="touch-target rounded-xl border border-border bg-surface px-3 text-base" aria-label={tr("Stall")}>
            <option value="">{tr("All stalls")}</option>
            {stallsCfg.stalls.map((st) => (
              <option key={st.id} value={st.id}>
                {st.name}
              </option>
            ))}
            <option value="none">{tr("No stall")}</option>
          </select>
        )}
      </div>

      {showBoot ? (
        <div className="flex justify-center py-16">
          <Spinner className="h-6 w-6" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-border bg-surface p-8 text-center shadow-sm">
          <p className="text-base text-muted mb-3">{tr("No products yet")}</p>
          {canEdit && (
            <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
              <Button onClick={() => setFormOpen(true)}>{tr("Add Product")}</Button>
              <Button variant="secondary" onClick={() => setImportOpen(true)}>
                <span className="inline-flex items-center gap-1.5"><FileSpreadsheet className="h-4 w-4" /> {tr("Upload from Excel")}</span>
              </Button>
            </div>
          )}
        </div>
      ) : (
        <>
        <ul className="space-y-2 md:hidden">
          {filtered.map((p) => {
            return (
              <li key={p.id} className="card p-3">
                <div className="flex items-center gap-3">
                  <Thumbnail url={p.imageUrl} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold text-ink">
                      {p.name} {p.shared && <SharedTag />}
                    </p>
                    <p className="truncate text-xs text-muted">
                      {stallOf(p) && <StallChip stall={stallOf(p)!} />}
                      {p.categoryName ?? tr("No category")} · GST {p.gstPercent}%
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-extrabold text-ink tabular">{formatINR(p.sellingPrice)}</p>
                    {p.sku && <p className="text-xs text-muted">{p.sku}</p>}
                  </div>
                </div>
                {canEdit && !p.shared && (
                  <div className="mt-3 grid grid-cols-2 gap-2 border-t border-border pt-3">
                    <button onClick={() => setEditingProduct(p)} className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-border text-sm font-semibold text-ink-soft hover:bg-paper">
                      <Pencil className="h-4 w-4" /> {tr("Edit")}
                    </button>
                    <button onClick={() => handleDelete(p.id)} className="flex min-h-11 items-center justify-center rounded-xl border border-danger/30 text-sm font-semibold text-danger hover:bg-danger-soft">
                      {tr("Remove")}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <div className="card hidden overflow-x-auto md:block">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-paper text-left text-xs font-semibold uppercase tracking-wide text-muted">
                <th className="p-3">{tr("Product")}</th>
                <th className="hidden p-3 lg:table-cell">{tr("Category")}</th>
                <th className="p-3 text-right">{tr("Price")}</th>
                <th className="hidden p-3 text-right lg:table-cell">GST</th>
                {canEdit && <th className="p-3" />}
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => {
                return (
                  <tr key={p.id} className="border-b border-border transition-colors last:border-0 hover:bg-brand-soft/30">
                    <td className="p-3">
                      <div className="flex items-center gap-3">
                        <Thumbnail url={p.imageUrl} />
                        <div>
                          <p className="font-bold text-ink">
                            {p.name} {p.shared && <SharedTag />}
                          </p>
                          {p.sku && <p className="text-sm text-muted">{tr("SKU: {sku}", { sku: p.sku })}</p>}
                        </div>
                      </div>
                    </td>
                    <td className="hidden p-3 text-ink-soft lg:table-cell">
                      {stallOf(p) && <StallChip stall={stallOf(p)!} />}
                      {p.categoryName ?? "—"}
                    </td>
                    <td className="p-3 text-right tabular font-bold">{formatINR(p.sellingPrice)}</td>
                    <td className="hidden p-3 text-right tabular text-ink-soft lg:table-cell">{p.gstPercent}%</td>
                    {canEdit && p.shared && <td className="p-3 text-right text-xs text-muted">{tr("Edit in main shop")}</td>}
                    {canEdit && !p.shared && (
                      <td className="p-3 text-right whitespace-nowrap">
                        <button
                          onClick={() => setEditingProduct(p)}
                          className="mr-3 inline-flex items-center gap-1 text-sm font-bold text-ink-soft hover:underline"
                        >
                          <Pencil className="h-3.5 w-3.5" /> {tr("Edit")}
                        </button>
                        <button
                          onClick={() => handleDelete(p.id)}
                          className="text-sm font-bold text-danger hover:underline"
                        >
                          {tr("Remove")}
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        </>
      )}

      {importOpen && (
        <ExcelImportSheet
          onClose={() => setImportOpen(false)}
          existingNames={products.map((p) => p.name)}
          existingCategories={categories.map((c) => c.name)}
        />
      )}
      {formOpen && (
        <AddProductSheet
          categories={categories}
          onClose={() => setFormOpen(false)}
          onCreated={(p) => {
            const latestCats = useCatalogStore.getState().categories;
            upsertManagedProduct({
              id: p.id,
              name: p.name,
              sku: p.sku ?? null,
              barcode: p.barcode ?? null,
              categoryId: p.categoryId ?? null,
              categoryName: latestCats.find((c) => c.id === p.categoryId)?.name ?? null,
              unit: p.unit,
              sellingPrice: p.sellingPrice,
              purchasePrice: p.purchasePrice,
              gstPercent: p.gstPercent,
              currentStock: p.currentStock,
              minStock: p.minStock,
              status: "ACTIVE",
              imageUrl: p.imageUrl ?? null,
              alias: p.alias || null,
              sizeGroup: p.sizeGroup ?? null,
              sizeLabel: p.sizeLabel ?? null,
              stallId: p.stallId ?? null,
            });
            setFormOpen(false);
          }}
        />
      )}

      {editingProduct && (
        <EditProductSheet
          product={editingProduct}
          categories={categories}
          onClose={() => setEditingProduct(null)}
          onSaved={(updated) => {
            upsertManagedProduct({ ...editingProduct, ...updated });
            setEditingProduct(null);
          }}
        />
      )}

      {catsOpen && (
        <ManageCategoriesSheet
          categories={categories}
          products={products}
          onClose={() => setCatsOpen(false)}
          onRemoved={(id) => {
            if (categoryFilter === id) setCategoryFilter(null);
          }}
        />
      )}
    </div>
  );
}

function AddProductSheet({
  categories,
  onClose,
  onCreated,
}: {
  categories: { id: string; name: string }[];
  onClose: () => void;
  onCreated: (p: ProductFormValues & { id: string; stallId?: string | null }) => void;
}) {
  const tr = useTr();
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const {
    register,
    control,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<ProductFormInput, unknown, ProductFormValues>({
    resolver: zodResolver(productSchema),
    defaultValues: { unit: "pc", gstPercent: 5, purchasePrice: 0, currentStock: 0, minStock: 0, imageUrl: null },
  });
  const watchedName = useWatch({ control, name: "name" });
  // Stalls: which stall sells it (remembers the last one picked on this phone)
  const stallsCfg = useStalls();
  const stallsOn = stallsCfg.enabled && stallsCfg.stalls.length > 0;
  const [stallId, setStallId] = useState<string>(() => {
    try {
      return localStorage.getItem("billo-last-stall") ?? "";
    } catch {
      return "";
    }
  });
  const pickStall = (id: string) => {
    setStallId(id);
    try {
      localStorage.setItem("billo-last-stall", id);
    } catch {
      /* ignore */
    }
  };
  const chosenStall = stallsOn && stallsCfg.stalls.some((x) => x.id === stallId) ? stallId : null;
  // Sizes: one product per size (Biryani (Half), Biryani (Full)) shown as ONE tile on Billing.
  const [sizesOn, setSizesOn] = useState(false);
  const [sizes, setSizes] = useState<{ label: string; price: string }[]>([
    { label: "Half", price: "" },
    { label: "Full", price: "" },
  ]);
  const setSize = (i: number, patch: Partial<{ label: string; price: string }>) => {
    const next = sizes.map((x, j) => (j === i ? { ...x, ...patch } : x));
    setSizes(next);
    const first = next.find((x) => Number(x.price) > 0);
    if (first) setValue("sellingPrice", Number(first.price));
  };

  async function onSubmit(values: ProductFormValues) {
    if (sizesOn) return submitSizes(values);
    setSubmitting(true);
    setServerError(null);
    const res = await fetch("/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...values, categoryId: values.categoryId || undefined, imageUrl: values.imageUrl ?? undefined, trackInventory: false, stallId: chosenStall }),
    });
    setSubmitting(false);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setServerError(body.error ?? tr("Unable to save the product."));
      return;
    }
    const body = await res.json();
    toast.success(tr("Product saved"));
    void useCatalogStore.getState().ensurePosCatalog({ force: true });
    onCreated({ ...values, id: body.product.id, stallId: chosenStall });
  }

  async function submitSizes(values: ProductFormValues) {
    const filled = sizes.map((x) => ({ label: x.label.trim(), price: Number(x.price) })).filter((x) => x.label || x.price > 0);
    if (filled.some((x) => !x.label)) {
      setServerError(tr("Give every size a name (e.g. Half, Full)."));
      return;
    }
    if (filled.some((x) => !(x.price > 0))) {
      setServerError(tr("Enter a price for every size."));
      return;
    }
    const rows = filled;
    if (rows.length < 2) {
      setServerError(tr("Add at least 2 sizes with a price."));
      return;
    }
    setSubmitting(true);
    setServerError(null);
    const group = values.name.trim();
    const created: (ProductFormValues & { id: string; stallId?: string | null })[] = [];
    for (const r of rows) {
      const v = { ...values, name: `${group} (${r.label})`, sellingPrice: r.price, sizeGroup: group, sizeLabel: r.label, stallId: chosenStall };
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...v, categoryId: v.categoryId || undefined, imageUrl: v.imageUrl ?? undefined, trackInventory: false }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setServerError(body.error ?? tr("Unable to save the product."));
        break;
      }
      created.push({ ...v, id: (await res.json()).product.id });
    }
    setSubmitting(false);
    if (!created.length) return;
    toast.success(tr("{n} sizes saved", { n: created.length }));
    void useCatalogStore.getState().ensurePosCatalog({ force: true });
    for (const c of created) onCreated(c);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center sm:justify-center bg-black/40 backdrop-blur-[2px]">
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-border bg-surface shadow-lg max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between border-b border-border p-4">
          <h2 className="text-lg font-bold text-ink">{tr("Add Product")}</h2>
          <button onClick={onClose} className="touch-target rounded-full p-2 hover:bg-paper">
            <X className="h-5 w-5" />
          </button>
        </div>
        <form onSubmit={handleSubmit(onSubmit)} className="flex-1 overflow-y-auto p-4 space-y-4">
          <Controller
            name="imageUrl"
            control={control}
            render={({ field }) => <ImagePicker value={field.value ?? null} onChange={field.onChange} productName={watchedName ?? ""} />}
          />

          <Field label="Product name" error={errors.name?.message}>
            <input {...register("name")} className="field" placeholder="Masala Dosa" />
          </Field>
          <Field label="Category">
            <Controller
              name="categoryId"
              control={control}
              render={({ field }) => <CategoryPicker categories={categories} value={field.value ?? ""} onChange={field.onChange} />}
            />
          </Field>
          {stallsOn && <StallPicker stalls={stallsCfg.stalls} value={chosenStall ?? ""} onChange={pickStall} />}

          <label className="flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-paper px-3">
            <span>
              <span className="block text-sm font-bold text-ink">{tr("Has sizes (Half / Full, Small / Large)")}</span>
              <span className="block text-xs text-muted">{tr("One tile on Billing — tap it and pick the size")}</span>
            </span>
            <Toggle checked={sizesOn} onChange={setSizesOn} label={tr("Has sizes")} />
          </label>

          {sizesOn ? (
            <div className="space-y-2">
              {/* Quick picks */}
              <div className="flex flex-wrap gap-2">
                {[
                  ["Half", "Full"],
                  ["Small", "Large"],
                  ["Small", "Medium", "Large"],
                  ["1 pc", "2 pcs"],
                ].map((set) => (
                  <button
                    key={set.join("/")}
                    type="button"
                    onClick={() => setSizes(set.map((label, k) => ({ label, price: sizes[k]?.price ?? "" })))}
                    className="rounded-full border border-border bg-paper px-3 py-1.5 text-xs font-bold text-ink-soft hover:border-brand/40"
                  >
                    {set.join(" / ")}
                  </button>
                ))}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 7.5rem 2.25rem", gap: 8, alignItems: "center" }}>
                <span className="text-xs font-semibold text-muted">{tr("Size")}</span>
                <span className="text-xs font-semibold text-muted">{tr("Price (₹)")}</span>
                <span />
                {sizes.map((x, i) => (
                  <Fragment key={i}>
                    <input
                      value={x.label}
                      onChange={(e) => setSize(i, { label: e.target.value })}
                      className="field"
                      style={{ width: "100%", minWidth: 0 }}
                      placeholder={tr("Size (e.g. Half)")}
                      aria-label={tr("Size")}
                    />
                    <input
                      value={x.price}
                      onChange={(e) => setSize(i, { price: e.target.value.replace(/[^\d.]/g, "") })}
                      inputMode="decimal"
                      className="field"
                      style={{ width: "100%", minWidth: 0 }}
                      placeholder="₹"
                      aria-label={tr("Price (₹)")}
                    />
                    {sizes.length > 2 ? (
                      <button type="button" onClick={() => setSizes(sizes.filter((_, j) => j !== i))} className="flex h-10 w-9 items-center justify-center rounded-xl text-muted hover:text-danger" aria-label={tr("Remove")}>
                        <X className="h-4 w-4" />
                      </button>
                    ) : (
                      <span />
                    )}
                  </Fragment>
                ))}
              </div>
              {sizes.length < 5 && (
                <button type="button" onClick={() => setSizes([...sizes, { label: "", price: "" }])} className="text-sm font-bold text-brand">
                  + {tr("Add size")}
                </button>
              )}
              <Field label="GST %">
                <input type="number" step="0.01" inputMode="decimal" {...register("gstPercent")} className="field" />
              </Field>
            </div>
          ) : (
            <>
              <Field label="SKU / Quantity">
                <input {...register("sku")} className="field" placeholder="e.g. 1 plate, 2 pcs, Half" />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Price (₹)" error={errors.sellingPrice?.message}>
                  <input type="number" step="0.01" inputMode="decimal" {...register("sellingPrice")} className="field" placeholder="60" />
                </Field>
                <Field label="GST %">
                  <input type="number" step="0.01" inputMode="decimal" {...register("gstPercent")} className="field" />
                </Field>
              </div>
            </>
          )}

          {serverError && (
            <p className="border border-danger bg-danger-soft px-3 py-2 text-sm font-medium text-danger rounded-xl">{serverError}</p>
          )}

          <Button type="submit" className="w-full" size="lg" disabled={submitting}>
            {submitting ? tr("Saving…") : tr("Save Product")}
          </Button>
        </form>
      </div>
    </div>
  );
}

function EditProductSheet({
  product,
  categories,
  onClose,
  onSaved,
}: {
  product: ProductRow;
  categories: { id: string; name: string }[];
  onClose: () => void;
  onSaved: (p: ProductRow) => void;
}) {
  const tr = useTr();
  const [name, setName] = useState(product.name);
  const [categoryId, setCategoryId] = useState(product.categoryId ?? "");
  const [sku, setSku] = useState(product.sku ?? "");
  // Billo doesn't count stock (sold by plate) — saving a product always turns old stock tracking off.
  const trackStock = false;
  const [sellingPrice, setSellingPrice] = useState(String(product.sellingPrice));
  const [gstPercent, setGstPercent] = useState(String(product.gstPercent));
  const [imageUrl, setImageUrl] = useState<string | null>(product.imageUrl);
  const [sizeLabel, setSizeLabel] = useState(product.sizeLabel ?? "");
  const stallsCfg = useStalls();
  const stallsOn = stallsCfg.enabled && stallsCfg.stalls.length > 0;
  const [stallId, setStallId] = useState(product.stallId ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit() {
    setSubmitting(true);
    setError(null);
    const res = await fetch(`/api/products/${product.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        categoryId: categoryId || undefined,
        sku: sku || undefined,
        trackInventory: trackStock,
        sellingPrice: parseFloat(sellingPrice) || 0,
        gstPercent: parseFloat(gstPercent) || 0,
        imageUrl: imageUrl ?? undefined,
        ...(stallsOn ? { stallId: stallId || null } : {}),
        ...(product.sizeGroup ? { sizeLabel: sizeLabel.trim() || null } : {}),
      }),
    });
    setSubmitting(false);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body.error ?? tr("Unable to save changes."));
      return;
    }
    toast.success(tr("Product updated"));
    void useCatalogStore.getState().ensurePosCatalog({ force: true }); // Billing screen picks up the change now
    onSaved({
      ...product,
      name,
      categoryId: categoryId || null,
      categoryName: useCatalogStore.getState().categories.find((c) => c.id === categoryId)?.name ?? null,
      sku: sku || null,
      trackInventory: trackStock,
      sellingPrice: parseFloat(sellingPrice) || 0,
      gstPercent: parseFloat(gstPercent) || 0,
      imageUrl,
      alias: product.alias ?? null,
      stallId: stallsOn ? stallId || null : product.stallId ?? null,
      sizeLabel: product.sizeGroup ? sizeLabel.trim() || null : product.sizeLabel ?? null,
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center sm:justify-center bg-black/40 backdrop-blur-[2px]">
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-border bg-surface shadow-lg max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between border-b border-border p-4">
          <h2 className="text-lg font-bold text-ink">{tr("Edit Product")}</h2>
          <button onClick={onClose} className="touch-target rounded-full p-2 hover:bg-paper">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <ImagePicker value={imageUrl} onChange={setImageUrl} productName={name} />

          <Field label="Product name">
            <input value={name} onChange={(e) => setName(e.target.value)} className="field" />
          </Field>
          <Field label="Category">
            <CategoryPicker categories={categories} value={categoryId} onChange={setCategoryId} />
          </Field>
          {stallsOn && <StallPicker stalls={stallsCfg.stalls} value={stallId} onChange={setStallId} />}

          {product.sizeGroup ? (
            <Field label="Size">
              <input value={sizeLabel} onChange={(e) => setSizeLabel(e.target.value)} className="field" placeholder="Half" />
              <p className="mt-1 text-xs text-muted">{tr("Part of “{group}” — shown as one tile with its other sizes.", { group: product.sizeGroup })}</p>
            </Field>
          ) : (
            <Field label="SKU / Quantity">
              <input value={sku} onChange={(e) => setSku(e.target.value)} className="field" placeholder="e.g. 1 plate, 2 pcs, Half" />
            </Field>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Price (₹)">
              <input type="number" step="0.01" inputMode="decimal" value={sellingPrice} onChange={(e) => setSellingPrice(e.target.value)} className="field" />
            </Field>
            <Field label="GST %">
              <input type="number" step="0.01" inputMode="decimal" value={gstPercent} onChange={(e) => setGstPercent(e.target.value)} className="field" />
            </Field>
          </div>

          {error && (
            <p className="rounded-xl border border-danger/30 bg-danger-soft px-3 py-2 text-sm font-medium text-danger">{error}</p>
          )}

          <Button className="w-full" size="lg" onClick={handleSubmit} loading={submitting}>
            {tr("Save Changes")}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Item from the owner's main shop menu — shows in every outlet; edit it in the main shop. */
function SharedTag() {
  const tr = useTr();
  return <span className="ml-1 inline-block rounded-full bg-brand-soft px-2 py-0.5 align-middle text-[11px] font-semibold text-brand-dark">{tr("Main menu")}</span>;
}

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  const tr = useTr();
  return (
    <div>
      <label className="field-label">{tr(label)}</label>
      {children}
      {error && <p className="mt-1 text-sm text-danger">{tr(error)}</p>}
    </div>
  );
}

/** Stalls feature: pick which stall sells this product (like picking a category). */
function StallPicker({ stalls, value, onChange }: { stalls: { id: string; name: string; color: string }[]; value: string; onChange: (id: string) => void }) {
  const tr = useTr();
  return (
    <div>
      <p className="field-label">{tr("Stall")}</p>
      <div className="flex flex-wrap gap-2">
        {stalls.map((st) => {
          const on = value === st.id;
          return (
            <button
              key={st.id}
              type="button"
              onClick={() => onChange(on ? "" : st.id)}
              className="flex min-h-11 items-center gap-1.5 rounded-xl border-2 px-3.5 text-sm font-extrabold transition-colors"
              style={on ? { background: st.color, borderColor: st.color, color: "#fff" } : { background: "#fff", borderColor: "var(--border)", color: "var(--ink)" }}
            >
              {on ? <Check className="h-4 w-4" /> : <span className="h-2.5 w-2.5 rounded-full" style={{ background: st.color }} />}
              {st.name}
            </button>
          );
        })}
      </div>
      {!value && <p className="mt-1 text-xs text-muted">{tr("Pick the stall that sells this item — its sales go to that stall.")}</p>}
    </div>
  );
}

function StallChip({ stall }: { stall: { name: string; color: string } }) {
  return (
    <span className="mr-1.5 inline-block rounded-full px-1.5 py-px align-middle text-[10.5px] font-extrabold text-white" style={{ background: stall.color }}>
      {stall.name}
    </span>
  );
}

async function postNewCategory(rawName: string): Promise<{ id: string; name: string } | null> {
  const res = await fetch("/api/categories", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: rawName.trim() }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.category) {
    throw new Error(body.error || "Unable to save the category.");
  }
  const cat = { id: String(body.category.id), name: String(body.category.name) };
  useCatalogStore.getState().addCategory(cat);
  void useCatalogStore.getState().ensurePosCatalog({ force: true });
  return cat;
}

/** Category select with an inline "+ New" button so shops can create custom categories on the fly. */
function CategoryPicker({
  categories,
  value,
  onChange,
}: {
  categories: { id: string; name: string }[];
  value: string;
  onChange: (id: string) => void;
}) {
  const tr = useTr();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);

  async function createCategory() {
    const trimmed = name.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    try {
      const cat = await postNewCategory(trimmed);
      if (cat) {
        onChange(cat.id);
        setName("");
        setAdding(false);
        toast.success(tr("Category added"));
      }
    } catch (e) {
      toast.error(e instanceof Error ? tr(e.message) : tr("No internet. Please try again."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <select value={value} onChange={(e) => onChange(e.target.value)} className="field flex-1">
          <option value="">{tr("No category")}</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        {!adding && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="touch-target shrink-0 rounded-xl border border-border bg-paper px-3 text-sm font-bold text-brand hover:border-brand"
          >
            {tr("+ New")}
          </button>
        )}
      </div>
      {adding && (
        <div className="flex gap-2">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void createCategory();
              }
            }}
            maxLength={60}
            placeholder={tr("New category name")}
            className="field flex-1"
            autoFocus
          />
          <Button type="button" size="sm" loading={saving} disabled={!name.trim()} onClick={() => void createCategory()}>
            {tr("Add")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setAdding(false);
              setName("");
            }}
          >
            {tr("Cancel")}
          </Button>
        </div>
      )}
    </div>
  );
}

/** Sheet to add, rename, or remove categories (including unused default categories). */
function ManageCategoriesSheet({
  categories,
  products,
  onClose,
  onRemoved,
}: {
  categories: { id: string; name: string }[];
  products: ProductRow[];
  onClose: () => void;
  onRemoved: (id: string) => void;
}) {
  const tr = useTr();
  const renameCategory = useCatalogStore((s) => s.renameCategory);
  const removeCategory = useCatalogStore((s) => s.removeCategory);
  const [newName, setNewName] = useState("");
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const countByCat = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of products) if (p.categoryId) m.set(p.categoryId, (m.get(p.categoryId) ?? 0) + 1);
    return m;
  }, [products]);

  async function handleAdd() {
    const trimmed = newName.trim();
    if (!trimmed || adding) return;
    setAdding(true);
    try {
      await postNewCategory(trimmed);
      setNewName("");
      toast.success(tr("Category added"));
    } catch (e) {
      toast.error(e instanceof Error ? tr(e.message) : tr("No internet. Please try again."));
    } finally {
      setAdding(false);
    }
  }

  async function handleRename(id: string) {
    const trimmed = editName.trim();
    if (!trimmed || busyId) return;
    setBusyId(id);
    try {
      const res = await fetch(`/api/categories/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.category) {
        toast.error(body.error ?? tr("Unable to rename the category."));
        return;
      }
      renameCategory(id, body.category.name);
      void useCatalogStore.getState().ensurePosCatalog({ force: true });
      setEditingId(null);
      toast.success(tr("Category renamed"));
    } catch {
      toast.error(tr("No internet. Please try again."));
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(c: { id: string; name: string }) {
    const count = countByCat.get(c.id) ?? 0;
    if (count > 0 && !confirm(tr('Remove category "{name}"? Its {n} products will stay without a category.', { name: c.name, n: count }))) {
      return;
    }
    setBusyId(c.id);
    try {
      const res = await fetch(`/api/categories/${c.id}`, { method: "DELETE" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(body.error ?? tr("Unable to remove the category."));
        return;
      }
      removeCategory(c.id);
      onRemoved(c.id);
      void useCatalogStore.getState().ensurePosCatalog({ force: true });
      toast.success(tr("Category removed"));
    } catch {
      toast.error(tr("No internet. Please try again."));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center sm:justify-center bg-black/40 backdrop-blur-[2px]">
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-border bg-surface shadow-lg max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between border-b border-border p-4">
          <h2 className="text-lg font-bold text-ink">{tr("Manage categories")}</h2>
          <button onClick={onClose} aria-label={tr("Close")} className="touch-target rounded-full p-2 hover:bg-paper">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          <div className="flex gap-2">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleAdd();
                }
              }}
              maxLength={60}
              placeholder={tr("New category name")}
              className="field flex-1"
            />
            <Button type="button" loading={adding} disabled={!newName.trim()} onClick={() => void handleAdd()}>
              {tr("Add")}
            </Button>
          </div>

          <p className="text-xs text-muted">{tr("Empty categories are hidden automatically on the Billing screen.")}</p>

          {categories.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">{tr("No categories yet")}</p>
          ) : (
            <ul className="divide-y divide-border rounded-xl border border-border">
              {categories.map((c) => {
                const count = countByCat.get(c.id) ?? 0;
                const isEditing = editingId === c.id;
                const busy = busyId === c.id;
                return (
                  <li key={c.id} className="flex items-center gap-2 px-3 py-2.5">
                    {isEditing ? (
                      <>
                        <input
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void handleRename(c.id);
                            }
                          }}
                          maxLength={60}
                          className="field flex-1"
                          autoFocus
                        />
                        <Button type="button" size="sm" loading={busy} disabled={!editName.trim()} onClick={() => void handleRename(c.id)}>
                          {tr("Save")}
                        </Button>
                        <Button type="button" variant="ghost" size="sm" onClick={() => setEditingId(null)}>
                          {tr("Cancel")}
                        </Button>
                      </>
                    ) : (
                      <>
                        <div className="flex-1 min-w-0">
                          <p className="truncate font-semibold text-ink">{c.name}</p>
                          <p className="text-xs text-muted">{tr("{n} items", { n: count })}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(c.id);
                            setEditName(c.name);
                          }}
                          aria-label={tr("Rename")}
                          className="touch-target rounded-lg p-2 text-muted hover:bg-paper hover:text-brand"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDelete(c)}
                          aria-label={tr("Remove")}
                          className="touch-target rounded-lg p-2 text-muted hover:bg-danger-soft hover:text-danger disabled:opacity-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
