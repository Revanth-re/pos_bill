"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Package, Printer, Wallet } from "lucide-react";
import { useTr } from "@/lib/i18n/useTr";
import { useStalls } from "@/lib/stalls/client";
import { AddExpenseSheet } from "@/app/(dashboard)/expenses/ExpensesScreen";

export type SetupState = { hasProducts: boolean; printerConnected: boolean; hasExpense: boolean };

const SKIP_KEY = "billo-setup-printer-skipped";

/** True once the shop owner tapped "Skip" on the printer step (saved on this phone). */
export function usePrinterSkipped() {
  const [skipped, setSkipped] = useState<boolean | null>(null);
  useEffect(() => {
    const t = window.setTimeout(() => {
      try {
        setSkipped(localStorage.getItem(SKIP_KEY) === "1");
      } catch {
        setSkipped(false);
      }
    }, 0);
    return () => window.clearTimeout(t);
  }, []);
  const skip = () => {
    try {
      localStorage.setItem(SKIP_KEY, "1");
    } catch {}
    setSkipped(true);
  };
  return { skipped, skip };
}

function ExpenseSheet({ categories, onClose }: { categories: { id: string; name: string }[]; onClose: () => void }) {
  const router = useRouter();
  const stalls = useStalls();
  return (
    <AddExpenseSheet
      categories={categories}
      stalls={stalls.enabled ? stalls.stalls : []}
      defaultStall=""
      onClose={onClose}
      onCreated={() => {
        onClose();
        router.refresh();
      }}
    />
  );
}

const iconBox = (done: boolean): React.CSSProperties => ({
  width: 34,
  height: 34,
  borderRadius: 10,
  flexShrink: 0,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  background: done ? "#DFF5E7" : "var(--brand-soft)",
  color: done ? "#1A7F45" : "var(--brand)",
});
const smallBtn: React.CSSProperties = { display: "flex", alignItems: "center", height: 32, padding: "0 12px", borderRadius: 9, fontSize: 12.5, fontWeight: 800, flexShrink: 0 };

/** New shops: one small "Get started" card — products, printer, first expense. Hides when all 3 are done. */
export function GetStartedCard({ state, printerSkipped, onSkipPrinter, categories, showExpense }: { state: SetupState; printerSkipped: boolean; onSkipPrinter: () => void; categories: { id: string; name: string }[]; showExpense: boolean }) {
  const tr = useTr();
  const [sheet, setSheet] = useState(false);
  const steps = [
    { key: "p", icon: Package, title: tr("Add your products"), sub: tr("Your menu with prices"), done: state.hasProducts, action: <Link href="/products" className="bg-brand text-white" style={smallBtn}>{tr("Add")}</Link> },
    {
      key: "r",
      icon: Printer,
      title: tr("Connect printer"),
      sub: tr("Or skip, send bills on WhatsApp"),
      done: state.printerConnected || printerSkipped,
      action: (
        <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <button type="button" onClick={onSkipPrinter} className="text-muted" style={{ ...smallBtn, padding: "0 6px", fontWeight: 700 }}>{tr("Skip")}</button>
          <Link href="/settings?only=printer" className="bg-brand text-white" style={smallBtn}>{tr("Connect")}</Link>
        </span>
      ),
    },
    { key: "e", icon: Wallet, title: tr("Add today's expense"), sub: tr("See your real profit"), done: state.hasExpense, action: <button type="button" onClick={() => setSheet(true)} className="bg-brand text-white" style={smallBtn}>{tr("Add")}</button> },
  ].filter((s) => s.key !== "e" || showExpense);
  const doneCount = steps.filter((s) => s.done).length;
  return (
    <div className="bg-surface" style={{ border: "1.5px solid var(--brand)", borderRadius: 16, padding: "10px 14px 4px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <p className="font-extrabold text-ink" style={{ fontSize: 14 }}>{tr("Get started")}</p>
        <p className="font-extrabold text-brand" style={{ fontSize: 12 }}>{tr("{n} of {total} done", { n: doneCount, total: steps.length })}</p>
      </div>
      <div style={{ height: 5, borderRadius: 9, background: "#EEF1F1", margin: "7px 0 2px" }}>
        <div className="bg-brand" style={{ height: 5, borderRadius: 9, width: `${(doneCount / steps.length) * 100}%` }} />
      </div>
      {steps.map((s, i) => {
        const Icon = s.done ? Check : s.icon;
        return (
          <div key={s.key} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 0", borderTop: i ? "1px solid #EEF1F1" : undefined }}>
            <span style={iconBox(s.done)}><Icon className="h-4 w-4" strokeWidth={s.done ? 3 : 2} /></span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span className="block font-bold" style={{ fontSize: 13.5, color: s.done ? "#8A9696" : "var(--ink)", textDecoration: s.done ? "line-through" : undefined }}>{s.title}</span>
              {!s.done && <span className="block text-muted" style={{ fontSize: 11.5 }}>{s.sub}</span>}
            </span>
            {s.done ? (
              <span className="flex items-center gap-1 font-extrabold" style={{ color: "#1A7F45", fontSize: 12 }}><Check className="h-3.5 w-3.5" strokeWidth={3} /> {tr("Done")}</span>
            ) : (
              s.action
            )}
          </div>
        );
      })}
      {sheet && <ExpenseSheet categories={categories} onClose={() => setSheet(false)} />}
    </div>
  );
}

/** Old shops: one slim line. No expense today → "See real profit + Add". After adding → today's profit. */
export function ExpenseLine({ todayExpenseAmount, todaySalesAmount, showProfit, categories, fmt, periodLabel }: { todayExpenseAmount: number; todaySalesAmount: number; showProfit: boolean; categories: { id: string; name: string }[]; fmt: { sales: string; expenses: string; profit: string }; /** e.g. "Last 7 days" (undefined = today) */ periodLabel?: string }) {
  const tr = useTr();
  const [sheet, setSheet] = useState(false);
  const none = todayExpenseAmount <= 0;
  const profit = todaySalesAmount - todayExpenseAmount;
  return (
    <>
      {none ? (
        <div className="bg-brand-soft" style={{ display: "flex", alignItems: "center", gap: 10, borderRadius: 14, padding: "8px 8px 8px 10px" }}>
          <span className="bg-brand text-white" style={{ ...iconBox(false), background: "var(--brand)", color: "#fff" }}><Wallet className="h-4 w-4" /></span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span className="block font-extrabold text-ink" style={{ fontSize: 14 }}>{tr("See real profit")}</span>
            <span className="block truncate text-ink-soft" style={{ fontSize: 12 }}>{periodLabel ? `${tr("No expenses added")} · ${periodLabel}` : tr("Add today's milk, gas, vegetables")}</span>
          </span>
          <button type="button" onClick={() => setSheet(true)} className="bg-brand text-white" style={{ ...smallBtn, height: 36 }}>+ {tr("Add")}</button>
        </div>
      ) : (
        <div className="bg-surface border border-border" style={{ display: "flex", alignItems: "center", gap: 10, borderRadius: 14, padding: "8px 8px 8px 14px" }}>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span className="block text-muted" style={{ fontSize: 12 }}>
              {periodLabel ? `${showProfit ? tr("Profit") : tr("Expenses")} · ${periodLabel}` : showProfit ? tr("Today's profit") : tr("Today's expenses")}
            </span>
            <span style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
              <span className="tabular" style={{ fontSize: 19, fontWeight: 800, color: showProfit ? (profit < 0 ? "#B42318" : "#1A7F45") : "var(--ink)" }}>{showProfit ? fmt.profit : fmt.expenses}</span>
              {showProfit && <span className="tabular text-muted" style={{ fontSize: 11.5 }}>{tr("{sales} − {spent} spent", { sales: fmt.sales, spent: fmt.expenses })}</span>}
            </span>
          </span>
          <button type="button" onClick={() => setSheet(true)} className="bg-brand-soft text-brand" style={{ ...smallBtn, height: 36 }}>+ {tr("Add")}</button>
        </div>
      )}
      {sheet && <ExpenseSheet categories={categories} onClose={() => setSheet(false)} />}
    </>
  );
}
