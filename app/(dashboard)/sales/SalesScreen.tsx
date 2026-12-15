"use client";

import { useEffect, useState } from "react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { formatINR, cn } from "@/lib/utils";
import { Skeleton, SkeletonList } from "@/components/ui/Skeleton";
import { useT } from "@/lib/i18n/LanguageProvider";
import { useSalesCache, salesKey } from "@/stores/salesCache";
import { useStalls } from "@/lib/stalls/client";
import { useTr } from "@/lib/i18n/useTr";
import { FileText, FileSpreadsheet, Loader2, CalendarDays, X } from "lucide-react";
import { downloadFile } from "@/components/reports/download";

type RangeKey = "today" | "yesterday" | "week" | "month" | "lastMonth" | "m3" | "m6" | "year" | "custom";

/** India-time "YYYY-MM-DD" helpers (the phone may be on another time zone). */
const IST_MS = 330 * 60_000;
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const istToday = () => new Date(Date.now() + IST_MS); // a UTC Date whose UTC fields are India's date
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);
/** Same day n months back (clamped to the month's last day), as a UTC-fields date. */
function monthsBack(d: Date, n: number) {
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() - n;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d.getUTCDate(), last)));
}

/** From / to dates (India time) for a range. Week starts Monday; months are calendar months. */
function rangeDates(r: RangeKey, custom: { from: string; to: string }): [string, string] {
  const t = istToday();
  const today = ymd(t);
  switch (r) {
    case "today":
      return [today, today];
    case "yesterday": {
      const y = ymd(addDays(t, -1));
      return [y, y];
    }
    case "week":
      return [ymd(addDays(t, -((t.getUTCDay() + 6) % 7))), today];
    case "month":
      return [ymd(new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 1))), today];
    case "lastMonth":
      return [ymd(new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - 1, 1))), ymd(new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 0)))];
    case "m3":
      return [ymd(addDays(monthsBack(t, 3), 1)), today];
    case "m6":
      return [ymd(addDays(monthsBack(t, 6), 1)), today];
    case "year":
      return [`${t.getUTCFullYear()}-01-01`, today];
    case "custom":
      return [custom.from, custom.to];
  }
}

/** "1 Dec – 15 Dec 2026" */
function prettyRange(from: string, to: string) {
  const f = (v: string, year: boolean) =>
    new Date(`${v}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" });
  if (from === to) return f(from, true);
  return `${f(from, from.slice(0, 4) !== to.slice(0, 4))} – ${f(to, true)}`;
}

export function SalesScreen() {
  const t = useT();
  const tr = useTr();
  const [range, setRange] = useState<RangeKey>("today");
  const [custom, setCustom] = useState(() => {
    const t = ymd(istToday());
    return { from: t, to: t };
  });
  const [customOpen, setCustomOpen] = useState(false);
  // Stalls: All stalls / one stall
  const stallsCfg = useStalls();
  const stallsOn = stallsCfg.enabled && stallsCfg.stalls.length > 0;
  const [stall, setStall] = useState<string | null>(null);
  const activeStall = stallsOn ? stall : null;
  const [from, to] = rangeDates(range, custom);
  const data = useSalesCache((s) => s.byRange[salesKey(from, to, activeStall)]?.data ?? null);
  const loading = useSalesCache((s) => s.loading);
  const ensure = useSalesCache((s) => s.ensure);

  const RANGE_LABEL: Record<RangeKey, string> = {
    today: t("sales.today"),
    yesterday: t("sales.yesterday"),
    week: t("sales.thisWeek"),
    month: t("sales.thisMonth"),
    lastMonth: tr("Last month"),
    m3: tr("Last 3 months"),
    m6: tr("Last 6 months"),
    year: tr("This year"),
    custom: tr("Custom"),
  };
  const PAYMENT_LABEL: Record<string, string> = {
    CASH: t("payment.cash"),
    UPI: t("payment.upi"),
    CARD: t("payment.card"),
    CREDIT: t("payment.credit"),
  };

  useEffect(() => {
    void ensure(from, to, { stall: activeStall });
  }, [from, to, ensure, activeStall]);

  const showBoot = !data && loading;

  return (
    <div className="mx-auto w-full max-w-7xl space-y-4 p-4 lg:p-6">
      <div>
        <h1 className="text-2xl font-extrabold text-ink">{t("sales.title")}</h1>
        <p className="text-sm text-muted">{t("sales.subtitle")}</p>
      </div>

      <div>
        {/* Sideways-scrolling period chips (Custom opens a From / To picker). */}
        <div className="flex w-full gap-1 overflow-x-auto rounded-xl border border-border bg-surface p-1" style={{ scrollbarWidth: "none" }}>
          {(Object.keys(RANGE_LABEL) as RangeKey[]).map((r) => (
            <button
              key={r}
              onClick={() => (r === "custom" ? setCustomOpen(true) : setRange(r))}
              className={cn(
                "flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-4 text-sm font-semibold transition-all duration-150",
                range === r ? "bg-brand text-white shadow-sm" : "text-ink-soft hover:text-ink"
              )}
            >
              {r === "custom" && <CalendarDays className="h-4 w-4" />}
              {RANGE_LABEL[r]}
            </button>
          ))}
        </div>
        <p className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-muted">
          <CalendarDays className="h-4 w-4" /> {prettyRange(from, to)}
          {range === "custom" && (
            <button type="button" onClick={() => setCustomOpen(true)} className="font-bold text-brand" style={{ marginLeft: 6 }}>
              {tr("Change")}
            </button>
          )}
        </p>
      </div>

      {customOpen && (
        <CustomRangeSheet
          initial={range === "custom" ? custom : { from, to }}
          onClose={() => setCustomOpen(false)}
          onApply={(v) => {
            setCustom(v);
            setRange("custom");
            setCustomOpen(false);
          }}
        />
      )}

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

      <QuickDownloads from={from} to={to} stall={activeStall} stallName={stallsCfg.stalls.find((x) => x.id === activeStall)?.name ?? null} stallsOn={stallsOn} />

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

          {(() => {
            // Long periods: one bar per month instead of hundreds of thin day bars.
            const byMonth = data.dailySeries.length > 62 || (new Date(to).getTime() - new Date(from).getTime()) / 86_400_000 > 62;
            const series = byMonth
              ? Object.values(
                  data.dailySeries.reduce<Record<string, { date: string; sales: number }>>((acc, d) => {
                    const k = d.date.slice(0, 7);
                    acc[k] = { date: k, sales: (acc[k]?.sales ?? 0) + d.sales };
                    return acc;
                  }, {})
                ).sort((a, b) => a.date.localeCompare(b.date))
              : data.dailySeries;
            const fmt = (d: string) =>
              byMonth ? new Date(`${d}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "short", timeZone: "UTC" }) : d.slice(8) + "/" + d.slice(5, 7);
            return series.length > 1 ? (
            <div className="border border-border bg-surface rounded-2xl shadow-sm p-4">
              <p className="mb-2 text-sm font-bold text-ink-soft">{t("sales.trend")}</p>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={series}>
                  <CartesianGrid vertical={false} stroke="var(--border)" />
                  <XAxis dataKey="date" tick={{ fontSize: 12 }} tickFormatter={fmt} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip formatter={(v) => formatINR(Number(v ?? 0))} labelFormatter={(d) => fmt(String(d))} />
                  <Bar dataKey="sales" fill="var(--brand)" radius={[6, 6, 0, 0]} maxBarSize={48} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            ) : null;
          })()}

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

/** PDF / Excel of what's on screen: the chosen dates and the chosen stall (or all stalls). */
function QuickDownloads({ from, to, stall, stallName, stallsOn }: { from: string; to: string; stall: string | null; stallName: string | null; stallsOn: boolean }) {
  const tr = useTr();
  const [busy, setBusy] = useState<"pdf" | "xls" | null>(null);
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

/** Custom period: labelled From / To dates (an empty Android date box shows nothing, so labels matter). */
function CustomRangeSheet({ initial, onApply, onClose }: { initial: { from: string; to: string }; onApply: (v: { from: string; to: string }) => void; onClose: () => void }) {
  const tr = useTr();
  const today = ymd(istToday());
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const bad = !from || !to || from > to;
  const box: React.CSSProperties = { width: "100%", minHeight: 48, borderRadius: 12, border: "1.5px solid var(--border)", padding: "0 12px", fontSize: 16, background: "var(--surface)", color: "var(--ink)" };
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/40 sm:items-center sm:justify-center" onClick={onClose}>
      <div className="w-full rounded-t-3xl bg-surface shadow-lg sm:max-w-sm sm:rounded-2xl" onClick={(e) => e.stopPropagation()} style={{ padding: 18 }}>
        <div className="flex items-center" style={{ gap: 8 }}>
          <CalendarDays className="h-5 w-5 text-brand" />
          <p className="text-lg font-extrabold text-ink" style={{ flex: 1 }}>{tr("Custom dates")}</p>
          <button type="button" onClick={onClose} aria-label={tr("Close")} className="rounded-full p-2 hover:bg-paper">
            <X className="h-5 w-5" />
          </button>
        </div>
        <label className="block text-sm font-bold text-ink-soft" style={{ marginTop: 14 }}>
          {tr("From date")}
          <input type="date" value={from} max={today} onChange={(e) => setFrom(e.target.value)} style={{ ...box, marginTop: 6 }} />
        </label>
        <label className="block text-sm font-bold text-ink-soft" style={{ marginTop: 12 }}>
          {tr("To date")}
          <input type="date" value={to} max={today} onChange={(e) => setTo(e.target.value)} style={{ ...box, marginTop: 6 }} />
        </label>
        {from > to && <p className="text-sm font-semibold text-danger" style={{ marginTop: 8 }}>{tr("From date must be before To date")}</p>}
        <button
          type="button"
          disabled={bad}
          onClick={() => onApply({ from, to })}
          className="w-full rounded-xl bg-brand font-extrabold text-white disabled:opacity-50"
          style={{ marginTop: 16, minHeight: 50 }}
        >
          {tr("Show sales")}
        </button>
      </div>
    </div>
  );
}
