"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { TrendingDown, TrendingUp, IndianRupee, CalendarDays, ReceiptText, Lightbulb, X } from "lucide-react";
import { useTr } from "@/lib/i18n/useTr";
import { useT } from "@/lib/i18n/LanguageProvider";
import { cn } from "@/lib/utils";
import { ConnectPrinterCard, OnlyWithoutPrinter } from "@/components/printing/ConnectPrinterPrompt";
import { GetStartedCard, ExpenseLine, usePrinterSkipped, type SetupState } from "@/components/dashboard/SetupAndProfit";

interface Insight {
  icon: "down" | "up" | "money" | "calendar";
  title: string;
  message: string;
  actionLabel: string;
  actionUrl: string;
}

export function DashboardText({
  period = { key: "today", label: "Today", from: "", to: "" },
  rangePicker,
  firstName,
  todaySales,
  todayOrders,
  lowStockCount,
  lowStockDanger,
  outstandingCredit,
  activeSubs,
  canViewProfit,
  insights,
  avgBill,
  payments,
  quickInsights = [],
  todayExpenses,
  shopPrinterCard,
  vsYesterday = null,
  topItems = [],
  canBill = false,
  setup = null,
  expense = null,
}: {
  /** Period chosen at the top (Today, Last 7 days …). */
  period?: { key: string; label: string; from: string; to: string };
  rangePicker?: ReactNode;
  firstName: string;
  todaySales: string;
  todayOrders: string;
  lowStockCount: string;
  lowStockDanger: boolean;
  outstandingCredit: string;
  activeSubs: string;
  canViewProfit: boolean;
  insights: Insight[];
  avgBill?: string;
  payments?: { label: string; value: string; share: number }[];
  quickInsights?: string[];
  todayExpenses?: string;
  shopPrinterCard?: ReactNode;
  /** % change vs the same time yesterday (null = no sales yesterday). */
  vsYesterday?: number | null;
  topItems?: { name: string; qty: number }[];
  canBill?: boolean;
  /** Owner / manager only (null for others). */
  setup?: SetupState | null;
  /** Only for staff who can add expenses. */
  expense?: { todayExpenseAmount: number; todaySalesAmount: number; categories: { id: string; name: string }[]; fmt: { sales: string; expenses: string; profit: string } } | null;
}) {
  const t = useT();
  const tr = useTr();
  // One tip at a time; closing it hides tips for the rest of the day.
  const [tipHidden, setTipHidden] = useState(true);
  useEffect(() => {
    const t0 = window.setTimeout(() => {
      try {
        setTipHidden(localStorage.getItem("billo-tip-hidden") === new Date().toDateString());
      } catch {
        setTipHidden(false);
      }
    }, 0);
    return () => window.clearTimeout(t0);
  }, []);
  const closeTip = () => {
    setTipHidden(true);
    try {
      localStorage.setItem("billo-tip-hidden", new Date().toDateString());
    } catch {}
  };
  const { skipped: printerSkipped, skip: skipPrinter } = usePrinterSkipped();
  const setupOpen =
    !!setup && printerSkipped !== null && !(setup.hasProducts && (setup.printerConnected || printerSkipped) && setup.hasExpense);
  const PAY_COLORS = ["#075E63", "#F2D21B", "#5BA8A6", "#C9A900"];
  const isToday = period.key === "today";
  const fmtDay = (s: string) => {
    if (!s) return "";
    const [y, m, d] = s.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
  };
  const dates = period.from && period.from !== period.to ? `${fmtDay(period.from)} – ${fmtDay(period.to)}` : fmtDay(period.from);
  const salesTitle = isToday ? t("dashboard.todaySales") : `${tr("Sales")} · ${tr(period.label)}`;

  return (
    <>
      <h1 className="text-2xl font-extrabold text-ink">
        {t("dashboard.greeting")}, {firstName}
      </h1>

      {rangePicker}

      {/* Today in one card: sales, bills, average, vs yesterday, and how customers paid */}
      <div className="relative overflow-hidden rounded-2xl bg-brand-dark text-white shadow-md" style={{ padding: "16px 18px" }}>
        <p className="text-white/70" style={{ fontSize: 13, fontWeight: 600 }}>
          {salesTitle}
          {!isToday && dates && <span style={{ fontWeight: 500 }}> · {dates}</span>}
        </p>
        <p className="leading-tight tabular text-accent" style={{ fontSize: "clamp(1.7rem, 6vw, 2rem)", fontWeight: 700, letterSpacing: "-0.01em", marginTop: 2 }}>{todaySales.replace(/\.00$/, "")}</p>
        <div className="flex flex-wrap items-center text-white/85" style={{ gap: "4px 12px", marginTop: 4, fontSize: 13 }}>
          <span>
            <b className="tabular" style={{ fontWeight: 700 }}>{todayOrders}</b> {tr("bills")}
          </span>
          {avgBill && (
            <span>
              {tr("avg")} <b className="tabular" style={{ fontWeight: 700 }}>{avgBill.replace(/\.00$/, "")}</b>
            </span>
          )}
          {vsYesterday !== null && (
            <span className="flex items-center gap-1" style={{ color: vsYesterday >= 0 ? "#9BE3C0" : "#FCA5A5" }}>
              {vsYesterday >= 0 ? <TrendingUp className="h-4 w-4" /> : <TrendingDown className="h-4 w-4" />}
              {isToday || period.key === "yesterday"
                ? tr(isToday ? "{n}% vs yesterday" : "{n}% vs day before", { n: `${vsYesterday >= 0 ? "+" : ""}${vsYesterday}` })
                : tr("{n}% vs previous {d} days", { n: `${vsYesterday >= 0 ? "+" : ""}${vsYesterday}`, d: String(daysOf(period.from, period.to)) })}
            </span>
          )}
        </div>
        {payments && payments.length > 0 && (
          <div className="grid grid-cols-4" style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid rgba(255,255,255,.14)" }}>
            {payments.map((p, i) => (
              <div key={p.label} style={{ minWidth: 0, padding: i === 0 ? "0 6px 0 0" : "0 6px 0 8px", borderLeft: i === 0 ? undefined : "1px solid rgba(255,255,255,.14)" }}>
                <p className="flex items-center gap-1 text-white/70" style={{ fontSize: 11 }}>
                  <span style={{ width: 7, height: 7, borderRadius: 9, background: PAY_COLORS[i], flexShrink: 0 }} />
                  {p.label === "Credit" ? tr("Udhaari") : tr(p.label)}
                </p>
                <p className="truncate tabular" style={{ fontSize: 14, fontWeight: 700 }}>{p.value.replace(/\.00$/, "")}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {canBill && (
        <Link
          href="/billing"
          className="flex items-center justify-center gap-2 rounded-2xl text-lg font-extrabold text-ink shadow-sm active:scale-[.98]"
          style={{ minHeight: 56, background: "#F2D21B" }}
        >
          <ReceiptText className="h-5 w-5" /> {tr("New bill")}
        </Link>
      )}

      {setupOpen && setup ? (
        <GetStartedCard state={setup} printerSkipped={!!printerSkipped} onSkipPrinter={skipPrinter} categories={expense?.categories ?? []} showExpense={!!expense} />
      ) : (
        expense &&
        printerSkipped !== null && (
          <ExpenseLine
            periodLabel={isToday ? undefined : tr(period.label)}
            todayExpenseAmount={expense.todayExpenseAmount}
            todaySalesAmount={expense.todaySalesAmount}
            showProfit={canViewProfit}
            categories={expense.categories}
            fmt={expense.fmt}
          />
        )
      )}

      {topItems.length > 0 && (
        <div className="card overflow-hidden" style={{ padding: 0 }}>
          <p className="border-b border-border text-sm font-extrabold text-ink" style={{ padding: "10px 16px" }}>{isToday ? tr("Top items today") : `${tr("Top items")} · ${tr(period.label)}`}</p>
          <ul className="divide-y divide-border">
            {topItems.map((it) => (
              <li key={it.name} className="flex items-center justify-between gap-3" style={{ padding: "10px 16px" }}>
                <span className="truncate font-bold text-ink">{it.name}</span>
                <span className="shrink-0 font-extrabold text-brand tabular">{tr("{n} sold", { n: it.qty })}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {quickInsights.length > 0 && !tipHidden && (
        <div className="flex items-center gap-3 rounded-xl border" style={{ background: "#FFFBEB", borderColor: "#E9D27A", padding: "10px 8px 10px 12px" }}>
          <Lightbulb className="h-5 w-5 shrink-0" style={{ color: "#8a6d00" }} />
          <p className="text-sm font-semibold text-ink" style={{ flex: 1 }}>{quickInsights[0]}</p>
          <button type="button" onClick={closeTip} aria-label={tr("Close")} className="rounded-full p-1.5" style={{ color: "#8a6d00" }}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* While "Get started" is open it already covers the printer — no extra printer cards. */}
      {/* "Buy a printer" card: only for shops that bill without a printer. */}
      {!setupOpen && shopPrinterCard && <OnlyWithoutPrinter>{shopPrinterCard}</OnlyWithoutPrinter>}

      {!setupOpen && <ConnectPrinterCard />}

      <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-3">
        {todayExpenses && !expense && <Kpi label={isToday ? tr("Today's expenses") : `${tr("Expenses")} · ${tr(period.label)}`} value={todayExpenses} />}
        <Kpi label={t("dashboard.outstandingCredit")} value={outstandingCredit} />
        <Kpi label={t("dashboard.activeTiffin")} value={activeSubs} />
      </div>

      {canViewProfit && (
        <Link
          href="/reports"
          className="block rounded-2xl border border-border bg-surface p-4 shadow-sm transition-shadow hover:shadow-md"
        >
          <p className="text-sm font-bold text-ink-soft mb-1">{t("dashboard.profitSnapshot")}</p>
          <p className="text-sm text-muted">{t("dashboard.profitLink")}</p>
        </Link>
      )}

      <div>
        <h2 className="mb-2 text-sm font-bold text-ink-soft">{t("dashboard.businessAlerts")}</h2>
        {insights.length === 0 ? (
          <div className="rounded-2xl border border-border bg-surface p-4 shadow-sm text-sm text-muted">
            {t("dashboard.noAlerts")}
          </div>
        ) : (
          <ul className="space-y-2">
            {insights.map((insight, i) => (
              <li key={i} className="flex items-start gap-3 rounded-2xl border border-border bg-surface p-3 shadow-sm">
                <InsightIcon name={insight.icon} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-ink">{insight.title}</p>
                  <p className="text-xs text-muted">{insight.message}</p>
                </div>
                <Link
                  href={insight.actionUrl}
                  className="shrink-0 rounded-full bg-brand-soft px-3 py-1.5 text-xs font-bold text-brand-dark border border-brand/30 transition-colors hover:bg-brand hover:text-white"
                >
                  {insight.actionLabel}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

/** Days between two YYYY-MM-DD dates, both included. */
function daysOf(from: string, to: string) {
  if (!from || !to) return 1;
  return Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1);
}

function Kpi({ label, value, accent, big }: { label: string; value: string; accent?: "brand" | "danger"; big?: boolean }) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-4 shadow-sm transition-shadow hover:shadow-md">
      <p className="text-xs font-medium text-muted">{label}</p>
      <p
        className={cn(
          "mt-1 font-extrabold tabular",
          big ? "text-[clamp(1.5rem,3.2vw,2rem)] leading-tight" : "text-xl",
          accent === "brand" ? "text-brand" : accent === "danger" ? "text-danger" : "text-ink"
        )}
      >
        {value}
      </p>
    </div>
  );
}

function InsightIcon({ name }: { name: "down" | "up" | "money" | "calendar" }) {
  const Icon = { down: TrendingDown, up: TrendingUp, money: IndianRupee, calendar: CalendarDays }[name] ?? TrendingUp;
  const tone = name === "down" ? "bg-danger-soft text-danger" : name === "up" ? "bg-success-soft text-success" : "bg-brand-soft text-brand";
  return (
    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${tone}`}>
      <Icon className="h-5 w-5" aria-hidden />
    </span>
  );
}
