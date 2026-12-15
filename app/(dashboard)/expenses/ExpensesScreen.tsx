"use client";

import { useMemo, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Plus, X, Fuel, Milk, Carrot, Droplet, ShoppingBasket, Users, House, Zap, Ellipsis } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { formatINR, cn } from "@/lib/utils";
import { toast } from "@/stores/toastStore";
import { useTr } from "@/lib/i18n/useTr";
import { useStalls } from "@/lib/stalls/client";

interface ExpenseRow {
  id: string;
  amount: number;
  date: string;
  description: string | null;
  paymentMethod: "CASH" | "UPI" | "CARD" | "CREDIT";
  categoryId: string;
  categoryName: string;
  stallId?: string | null;
}

type RangeFilter = "today" | "week" | "month" | "all";

function isWithin(dateIso: string, range: RangeFilter): boolean {
  if (range === "all") return true;
  const date = new Date(dateIso);
  const now = new Date();
  if (range === "today") {
    return date.toDateString() === now.toDateString();
  }
  const days = range === "week" ? 7 : 30;
  const cutoff = new Date(now);
  cutoff.setDate(cutoff.getDate() - days);
  return date >= cutoff;
}

const expenseSchema = z.object({
  amount: z.coerce.number().positive("Enter an amount greater than 0"),
  categoryId: z.string().min(1, "Choose a category"),
  description: z.string().optional(),
  paymentMethod: z.enum(["CASH", "UPI", "CARD", "CREDIT"]),
});
type ExpenseFormInput = z.input<typeof expenseSchema>;
type ExpenseFormValues = z.output<typeof expenseSchema>;

export function ExpensesScreen({
  initialExpenses,
  categories,
  canManage,
}: {
  initialExpenses: ExpenseRow[];
  categories: { id: string; name: string }[];
  canManage: boolean;
}) {
  const tr = useTr();
  const [expenses, setExpenses] = useState(initialExpenses);
  const [range, setRange] = useState<RangeFilter>("today");
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  // Stalls: filter and tag expenses by stall ("" = all, "none" = whole shop)
  const stallsCfg = useStalls();
  const stallsOn = stallsCfg.enabled && stallsCfg.stalls.length > 0;
  const [stallFilter, setStallFilter] = useState("");

  const filtered = useMemo(
    () =>
      expenses.filter(
        (e) =>
          isWithin(e.date, range) &&
          (!categoryFilter || e.categoryId === categoryFilter) &&
          (!stallsOn || !stallFilter || (stallFilter === "none" ? !e.stallId : e.stallId === stallFilter))
      ),
    [expenses, range, categoryFilter, stallsOn, stallFilter]
  );
  const total = filtered.reduce((sum, e) => sum + e.amount, 0);

  return (
    <div className="mx-auto w-full max-w-7xl space-y-4 p-4 lg:p-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-ink">{tr("Expenses")}</h1>
          <p className="text-sm text-muted">{tr("{n} entries", { n: filtered.length })}</p>
        </div>
        {canManage && (
          <Button onClick={() => setFormOpen(true)}>
            <span className="inline-flex items-center gap-1.5">
              <Plus className="h-4 w-4" /> {tr("Add Expense")}
            </span>
          </Button>
        )}
      </div>

      <div className="rounded-2xl bg-brand-dark p-4 text-white shadow-md">
        <p className="text-sm font-semibold opacity-80">
          {tr(range === "today" ? "Total today" : range === "week" ? "Total this week" : range === "month" ? "Total this month" : "Total (all time)")}
        </p>
        <p className="text-3xl font-extrabold tabular">{formatINR(total)}</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {(["today", "week", "month", "all"] as RangeFilter[]).map((r) => (
          <button
            key={r}
            onClick={() => setRange(r)}
            className={cn(
              "touch-target rounded-xl border px-4 text-sm font-bold",
              range === r ? "border-brand bg-brand-soft text-brand-dark" : "border-border text-ink-soft"
            )}
          >
            {tr(r === "today" ? "Today" : r === "week" ? "This Week" : r === "month" ? "This Month" : "All")}
          </button>
        ))}
        <select
          value={categoryFilter ?? ""}
          onChange={(e) => setCategoryFilter(e.target.value || null)}
          className="touch-target rounded-xl border border-border bg-surface px-3 text-sm font-semibold"
        >
          <option value="">{tr("All categories")}</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        {stallsOn && (
          <select value={stallFilter} onChange={(e) => setStallFilter(e.target.value)} className="touch-target rounded-xl border border-border bg-surface px-3 text-sm font-semibold" aria-label={tr("Stall")}>
            <option value="">{tr("All stalls")}</option>
            {stallsCfg.stalls.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
            <option value="none">{tr("Whole shop")}</option>
          </select>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-border bg-surface p-8 text-center shadow-sm">
          <p className="text-base text-muted mb-3">{tr("No expenses in this range")}</p>
          {canManage && <Button onClick={() => setFormOpen(true)}>{tr("Add Expense")}</Button>}
        </div>
      ) : (
        <ul className="rounded-2xl border border-border bg-surface divide-y divide-border shadow-sm overflow-hidden">
          {filtered.map((e) => (
            <li key={e.id} className="flex items-center justify-between p-3">
              <div>
                <p className="flex items-center gap-2 font-bold text-ink">
                  {e.categoryName}
                  {stallsOn && e.stallId && (() => {
                    const st = stallsCfg.stalls.find((x) => x.id === e.stallId);
                    return st ? <span className="rounded-full px-2 py-0.5 text-[11px] font-extrabold text-white" style={{ background: st.color }}>{st.name}</span> : null;
                  })()}
                </p>
                <p className="text-sm text-muted">
                  {new Date(e.date).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} · {tr(e.paymentMethod === "CASH" ? "Cash" : e.paymentMethod === "CARD" ? "Card" : e.paymentMethod === "CREDIT" ? "Credit" : "UPI")}
                  {e.description ? ` · ${e.description}` : ""}
                </p>
              </div>
              <p className="text-lg font-bold text-danger tabular">-{formatINR(e.amount)}</p>
            </li>
          ))}
        </ul>
      )}

      {formOpen && (
        <AddExpenseSheet
          categories={categories}
          stalls={stallsOn ? stallsCfg.stalls : []}
          defaultStall={stallFilter && stallFilter !== "none" ? stallFilter : ""}
          onClose={() => setFormOpen(false)}
          onCreated={(row) => {
            setExpenses((prev) => [row, ...prev]);
            setFormOpen(false);
          }}
        />
      )}
    </div>
  );
}

/** One-tap expense types. `match` = existing category names it maps to; missing ones are created on save. */
const QUICK = [
  { key: "Gas", icon: Fuel, match: ["gas", "cylinder"] },
  { key: "Milk", icon: Milk, match: ["milk", "dairy"] },
  { key: "Vegetables", icon: Carrot, match: ["vegetables", "vegetable", "veggies"] },
  { key: "Oil", icon: Droplet, match: ["oil"] },
  { key: "Groceries", icon: ShoppingBasket, match: ["groceries", "grocery", "raw materials", "raw material"] },
  { key: "Salary", icon: Users, match: ["salary", "salaries", "wages"] },
  { key: "Rent", icon: House, match: ["rent"] },
  { key: "Current bill", icon: Zap, match: ["electricity", "current bill", "power"] },
] as const;

export function AddExpenseSheet({
  categories,
  stalls,
  defaultStall,
  onClose,
  onCreated,
}: {
  categories: { id: string; name: string }[];
  stalls: { id: string; name: string; color: string }[];
  defaultStall: string;
  onClose: () => void;
  onCreated: (row: ExpenseRow) => void;
}) {
  const tr = useTr();
  const [stallId, setStallId] = useState(defaultStall);
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [quick, setQuick] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const {
    register,
    control,
    handleSubmit,
    setValue,
    setFocus,
    formState: { errors },
  } = useForm<ExpenseFormInput, unknown, ExpenseFormValues>({
    resolver: zodResolver(expenseSchema),
    defaultValues: { paymentMethod: "CASH" },
  });

  const findCat = (q: (typeof QUICK)[number]) => categories.find((c) => (q.match as readonly string[]).includes(c.name.trim().toLowerCase()));
  function pickQuick(q: (typeof QUICK)[number]) {
    setQuick(q.key);
    setShowAll(false);
    // Existing category id, or a placeholder that is created on save.
    setValue("categoryId", findCat(q)?.id ?? `new:${q.key}`, { shouldValidate: true });
    setTimeout(() => setFocus("amount"), 0);
  }

  async function onSubmit(values: ExpenseFormValues) {
    setSubmitting(true);
    setServerError(null);
    let categoryId = values.categoryId;
    if (categoryId.startsWith("new:")) {
      const made = await fetch("/api/expenses/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: categoryId.slice(4) }),
      }).catch(() => null);
      const mb = made?.ok ? await made.json().catch(() => null) : null;
      if (!mb?.category?.id) {
        setSubmitting(false);
        setServerError(tr("Unable to save the expense."));
        return;
      }
      categoryId = mb.category.id;
    }
    const res = await fetch("/api/expenses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...values, categoryId, stallId: stallId || null }),
    });
    setSubmitting(false);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setServerError(body.error ?? tr("Unable to save the expense."));
      return;
    }
    const body = await res.json();
    toast.success(tr("Expense saved"));
    onCreated({
      id: body.expense.id,
      amount: Number(body.expense.amount),
      date: body.expense.date,
      description: body.expense.description,
      paymentMethod: body.expense.paymentMethod,
      categoryId: body.expense.categoryId,
      categoryName: body.expense.category.name,
      stallId: body.expense.stallId ?? null,
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center sm:justify-center bg-black/40 backdrop-blur-[2px]">
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-border bg-surface shadow-lg max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between border-b border-border p-4">
          <h2 className="text-lg font-bold text-ink">{tr("Add Expense")}</h2>
          <button onClick={onClose} className="touch-target rounded-full p-2 hover:bg-paper">
            <X className="h-5 w-5" />
          </button>
        </div>
        <form onSubmit={handleSubmit(onSubmit)} className="flex-1 overflow-y-auto p-4 space-y-4">
          <div>
            <label className="field-label">{tr("What did you pay for?")}</label>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
              {[...QUICK, { key: "__more", icon: Ellipsis, match: [] as string[] }].map((q) => {
                const more = q.key === "__more";
                const on = more ? showAll : quick === q.key;
                const Icon = q.icon;
                return (
                  <button
                    key={q.key}
                    type="button"
                    onClick={() => {
                      if (more) {
                        setShowAll(true);
                        setQuick(null);
                        setValue("categoryId", "", { shouldValidate: false });
                      } else pickQuick(q as (typeof QUICK)[number]);
                    }}
                    aria-pressed={on}
                    className={cn("rounded-xl border-2 font-bold", on ? "border-brand bg-brand-soft text-brand-dark" : "border-border bg-surface text-ink-soft")}
                    style={{ minHeight: 68, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 5, fontSize: 13, padding: "8px 4px" }}
                  >
                    <Icon style={{ width: 22, height: 22 }} />
                    {more ? tr("Other") : tr(q.key)}
                  </button>
                );
              })}
            </div>
            {showAll && (
              <select {...register("categoryId")} className="field mt-2" autoFocus>
                <option value="">{tr("Choose a category")}</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
            {errors.categoryId && <p className="mt-1 text-sm text-danger">{tr("Pick what you paid for")}</p>}
          </div>

          <div>
            <label className="field-label">{tr("Amount (₹)")}</label>
            <input type="number" inputMode="decimal" step="0.01" {...register("amount")} className="field" placeholder="0" style={{ fontSize: 24, fontWeight: 800 }} />
            {errors.amount && <p className="mt-1 text-sm text-danger">{tr(errors.amount.message ?? "")}</p>}
          </div>

          {stalls.length > 0 && (
            <div>
              <label className="field-label">{tr("Stall")}</label>
              <div className="flex flex-wrap gap-2">
                {[{ id: "", name: tr("Whole shop"), color: "" }, ...stalls].map((s) => (
                  <button
                    key={s.id || "shop"}
                    type="button"
                    onClick={() => setStallId(s.id)}
                    className={cn("touch-target flex items-center gap-1.5 rounded-xl border-2 px-3 text-sm font-bold", stallId === s.id ? "border-brand bg-brand-soft text-brand-dark" : "border-border text-ink-soft")}
                  >
                    {s.color && <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />}
                    {s.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="field-label">{tr("Paid by")}</label>
            <Controller
              name="paymentMethod"
              control={control}
              render={({ field }) => (
                <div className="grid grid-cols-4 gap-2">
                  {(["CASH", "UPI", "CARD", "CREDIT"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => field.onChange(m)}
                      className={cn(
                        "touch-target rounded-xl border px-1 text-sm font-bold",
                        field.value === m ? "border-brand bg-brand-soft text-brand-dark" : "border-border text-ink-soft"
                      )}
                    >
                      {tr(m === "CASH" ? "Cash" : m === "UPI" ? "UPI" : m === "CARD" ? "Card" : "Credit")}
                    </button>
                  ))}
                </div>
              )}
            />
          </div>

          <div>
            <label className="field-label">{tr("Description (optional)")}</label>
            <input {...register("description")} className="field" placeholder={tr("e.g. Gas cylinder refill")} />
          </div>

          {serverError && (
            <p className="border border-danger bg-danger-soft px-3 py-2 text-sm font-medium text-danger rounded-xl">{serverError}</p>
          )}

          <Button type="submit" className="w-full" size="lg" disabled={submitting}>
            {submitting ? tr("Saving…") : tr("Save Expense")}
          </Button>
        </form>
      </div>
    </div>
  );
}
