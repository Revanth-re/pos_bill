"use client";

import { useEffect, useState } from "react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { formatINR, cn } from "@/lib/utils";
import { Skeleton, SkeletonList } from "@/components/ui/Skeleton";
import { useT } from "@/lib/i18n/LanguageProvider";
import { useSalesCache, salesKey } from "@/stores/salesCache";
import { useStalls } from "@/lib/stalls/client";
import { useTr } from "@/lib/i18n/useTr";
import { FileText, FileSpreadsheet, Loader2 } from "lucide-react";
import { downloadFile } from "@/components/reports/download";

type RangeKey = "today" | "yesterday" | "week" | "month";

export function SalesScreen() {
  const t = useT();
  const tr = useTr();
  const [range, setRange] = useState<RangeKey>("today");
  // Stalls: All stalls / one stall
  const stallsCfg = useStalls();
  const stallsOn = stallsCfg.enabled && stallsCfg.stalls.length > 0;
  const [stall, setStall] = useState<string | null>(null);
  const activeStall = stallsOn ? stall : null;
  const data = useSalesCache((s) => s.byRange[salesKey(range, activeStall)]?.data ?? null);
  const loading = useSalesCache((s) => s.loading);
  const ensure = useSalesCache((s) => s.ensure);

  const RANGE_LABEL: Record<RangeKey, string> = {
    today: t("sales.today"),
    yesterday: t("sales.yesterday"),
    week: t("sales.thisWeek"),
    month: t("sales.thisMonth"),
  };
  const PAYMENT_LABEL: Record<string, string> = {
    CASH: t("payment.cash"),
    UPI: t("payment.upi"),
    CARD: t("payment.card"),
    CREDIT: t("payment.credit"),
  };

  useEffect(() => {
    void ensure(range, { stall: activeStall });
  }, [range, ensure, activeStall]);

  const showBoot = !data && loading;

  return (
    <div className="mx-auto w-full max-w-7xl space-y-4 p-4 lg:p-6">
      <div>
        <h1 className="text-2xl font-extrabold text-ink">{t("sales.title")}</h1>
        <p className="text-sm text-muted">{t("sales.subtitle")}</p>
      </div>

      <div className="flex w-full gap-1 overflow-x-auto rounded-xl border border-border bg-surface p-1 sm:w-fit">
        {(Object.keys(RANGE_LABEL) as RangeKey[]).map((r) => (
          <button
            key={r}
            onClick={() => setRange(r)}
            className={cn(
              "min-h-11 rounded-lg px-4 text-sm font-semibold transition-all duration-150",
              range === r ? "bg-brand text-white shadow-sm" : "text-ink-soft hover:text-ink"
            )}
          >
            {RANGE_LABEL[r]}
          </button>
        ))}
      </div>

      {stallsOn && (
        <div className="flex w-full gap-1 overflow-x-auto rounded-xl border border-border bg-surface p-1 sm:w-fit">
          {[{ id: null as string | null, name: tr("All stalls"), color: "" }, ...stallsCfg.stalls].map((st) => (
            <button
              key={st.id ?? "all"}
              onClick={() => setStall(st.id)}
              className={cn(
                "flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-4 text-sm font-semibold transition-all duration-150",
                activeStall === st.id ? "bg-ink text-white shadow-sm" : "text-ink-soft hover:text-ink"
              )}
            >
              {st.color && <span className="h-2.5 w-2.5 rounded-full" style={{ background: st.color }} />}
              {st.name}
            </button>
          ))}
        </div>
      )}

      <QuickDownloads range={range} stall={activeStall} stallName={stallsCfg.stalls.find((x) => x.id === activeStall)?.name ?? null} stallsOn={stallsOn} />

      {showBoot || !data ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-3">
            <Skeleton className="h-20" />
            <Skeleton className="h-20" />
            <Skeleton className="h-20" />
          </div>
          <Skeleton className="h-56" />
          <SkeletonList count={4} />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-3">
            <div className="border border-border bg-surface rounded-2xl shadow-sm p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">{t("sales.sales")}</p>
              <p className="mt-1 text-[clamp(1.25rem,3vw,1.75rem)] font-extrabold leading-tight text-ink tabular">{formatINR(data.totalSales)}</p>
            </div>
            <div className="border border-border bg-surface rounded-2xl shadow-sm p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">{t("sales.orders")}</p>
              <p className="mt-1 text-[clamp(1.25rem,3vw,1.75rem)] font-extrabold leading-tight text-ink tabular">{data.totalOrders}</p>
            </div>
            <div className="border border-border bg-surface rounded-2xl shadow-sm p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">{t("sales.avgOrder")}</p>
              <p className="mt-1 text-[clamp(1.25rem,3vw,1.75rem)] font-extrabold leading-tight text-ink tabular">{formatINR(data.avgOrderValue)}</p>
            </div>
          </div>

          {stallsOn && !activeStall && (data.byStall?.length ?? 0) > 0 && <StallCards rows={data.byStall!} total={data.totalSales} onPick={setStall} />}
          {stallsOn && activeStall && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(() => {
                const r = data.byStall?.find((x) => x.id === activeStall);
                const cells = [
                  [tr("Cash"), r?.cash ?? 0],
                  [tr("UPI"), r?.upi ?? 0],
                  [tr("Expenses"), data.expensesTotal ?? 0],
                  [tr("Sales − Expenses"), data.totalSales - (data.expensesTotal ?? 0)],
                ] as const;
                return cells.map(([l, v]) => (
                  <div key={l} className="rounded-2xl border border-border bg-surface p-3 shadow-sm">
                    <p className="text-xs font-semibold text-muted">{l}</p>
                    <p className="mt-0.5 text-lg font-extrabold tabular text-ink">{formatINR(v)}</p>
                  </div>
                ));
              })()}
            </div>
          )}

          {data.dailySeries.length > 1 && (
            <div className="border border-border bg-surface rounded-2xl shadow-sm p-4">
              <p className="mb-2 text-sm font-bold text-ink-soft">{t("sales.trend")}</p>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={data.dailySeries}>
                  <CartesianGrid vertical={false} stroke="var(--border)" />
                  <XAxis dataKey="date" tick={{ fontSize: 12 }} tickFormatter={(d) => d.slice(5)} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip formatter={(v) => formatINR(Number(v ?? 0))} />
                  <Bar dataKey="sales" fill="var(--brand)" radius={[6, 6, 0, 0]} maxBarSize={48} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          <div className="border border-border bg-surface rounded-2xl shadow-sm">
            <p className="border-b border-border px-4 py-3 text-sm font-bold text-ink">{t("sales.topProducts")}</p>
            {data.byProduct.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-muted">{t("sales.noSales")}</p>
            ) : (
              <ul className="divide-y divide-border">
                {data.byProduct.slice(0, 10).map((p) => (
                  <li key={p.name} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div>
                      <p className="font-bold text-ink">{p.name}</p>
                      <p className="text-sm text-muted tabular">
                        {p.quantity} {t("sales.sold")}
                      </p>
                    </div>
                    <p className="font-bold text-brand tabular">{formatINR(p.revenue)}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="border border-border bg-surface rounded-2xl shadow-sm">
              <p className="border-b border-border px-4 py-3 text-sm font-bold text-ink">
                {t("sales.paymentBreakdown")}
              </p>
              {data.byPayment.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-muted">{t("sales.noPayments")}</p>
              ) : (
                <ul className="divide-y divide-border">
                  {data.byPayment.map((p) => (
                    <li key={p.method} className="flex items-center justify-between gap-3 px-4 py-3">
                      <p className="font-bold text-ink">{PAYMENT_LABEL[p.method] ?? p.method}</p>
                      <p className="font-bold tabular">{formatINR(p.amount)}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="border border-border bg-surface rounded-2xl shadow-sm">
              <p className="border-b border-border px-4 py-3 text-sm font-bold text-ink">{t("sales.cashierWise")}</p>
              {data.byCashier.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-muted">{t("sales.noSalesYet")}</p>
              ) : (
                <ul className="divide-y divide-border">
                  {data.byCashier.map((c) => (
                    <li key={c.name} className="flex items-center justify-between gap-3 px-4 py-3">
                      <div>
                        <p className="font-bold text-ink">{c.name}</p>
                        <p className="text-sm text-muted tabular">
                          {c.bills} {t("sales.bills")}
                        </p>
                      </div>
                      <p className="font-bold tabular">{formatINR(c.sales)}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/** All stalls: one coloured card per stall with its share, bills and cash / UPI — tap to open that stall. */
function StallCards({ rows, total, onPick }: { rows: NonNullable<import("@/stores/salesCache").SalesReportData["byStall"]>; total: number; onPick: (id: string) => void }) {
  const tr = useTr();
  return (
    <div className="space-y-3">
      <div className="flex h-3 overflow-hidden rounded-full bg-border">
        {rows.map((r) => (
          <div key={r.id} style={{ width: `${total ? (r.sales / total) * 100 : 0}%`, background: r.color }} />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-3">
        {rows.map((r) => (
          <button key={r.id} type="button" onClick={() => r.id !== "none" && onPick(r.id)} className="rounded-2xl p-4 text-left text-white shadow-sm transition-transform active:scale-[0.99]" style={{ background: r.color }}>
            <p className="text-sm font-bold opacity-90">{r.name}</p>
            <p className="text-2xl font-extrabold tabular">{formatINR(r.sales)}</p>
            <p className="text-xs opacity-90">
              {tr("{n} bills", { n: r.bills })} · {total ? Math.round((r.sales / total) * 100) : 0}%
            </p>
            <div className="mt-2 grid grid-cols-3 gap-1 rounded-xl bg-white/15 p-2 text-xs font-semibold">
              <span>{tr("Cash")}<br /><b className="text-sm tabular">{formatINR(r.cash).replace(/\.00$/, "")}</b></span>
              <span>{tr("UPI")}<br /><b className="text-sm tabular">{formatINR(r.upi).replace(/\.00$/, "")}</b></span>
              <span>{tr("Expenses")}<br /><b className="text-sm tabular">{formatINR(r.expenses).replace(/\.00$/, "")}</b></span>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

/** India-time date (YYYY-MM-DD), `daysAgo` days before today. */
function istDate(daysAgo = 0) {
  return new Date(Date.now() + 330 * 60_000 - daysAgo * 86_400_000).toISOString().slice(0, 10);
}

/** PDF / Excel of what's on screen: the chosen dates and the chosen stall (or all stalls). */
function QuickDownloads({ range, stall, stallName, stallsOn }: { range: RangeKey; stall: string | null; stallName: string | null; stallsOn: boolean }) {
  const tr = useTr();
  const [busy, setBusy] = useState<"pdf" | "xls" | null>(null);
  const [from, to] =
    range === "today" ? [istDate(), istDate()] : range === "yesterday" ? [istDate(1), istDate(1)] : range === "week" ? [istDate(7), istDate()] : [istDate(30), istDate()];
  const q = `from=${from}&to=${to}${stall ? `&stall=${encodeURIComponent(stall)}` : ""}`;
  // Excel: one stall → its day-wise sales, cash/UPI and expenses; all stalls → one row per stall.
  const xlsType = stallsOn && !stall ? "stalls" : "daily";
  async function go(kind: "pdf" | "xls") {
    setBusy(kind);
    if (kind === "pdf") await downloadFile(`/api/export/report-pdf?${q}`, "billo-sales-report.pdf");
    else await downloadFile(`/api/export?type=${xlsType}&${q}`, `billo-${xlsType}.csv`);
    setBusy(null);
  }
  const btn = "flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border-2 px-3 text-sm font-extrabold active:scale-95 disabled:opacity-60 sm:flex-none";
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface p-3 shadow-sm">
      <p className="w-full text-sm font-bold text-ink sm:w-auto sm:flex-1">
        {stallsOn ? tr("Download report — {name}", { name: stallName ?? tr("All stalls") }) : tr("Download report")}
      </p>
      <button type="button" onClick={() => go("pdf")} disabled={!!busy} className={btn} style={{ borderColor: "#DC2626", color: "#B91C1C", background: "#FEF2F2" }}>
        {busy === "pdf" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />} PDF
      </button>
      <button type="button" onClick={() => go("xls")} disabled={!!busy} className={btn} style={{ borderColor: "#16A34A", color: "#15803D", background: "#F0FDF4" }}>
        {busy === "xls" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />} Excel
      </button>
    </div>
  );
}
