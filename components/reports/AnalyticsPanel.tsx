"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, LineChart, Line } from "recharts";
import { Lock, Sparkles, TrendingUp, TrendingDown, Clock, CalendarDays, Users, Loader2 } from "lucide-react";
import { formatINR } from "@/lib/utils";

interface Data {
  from: string; to: string;
  summary: { sales: number; bills: number; avgBill: number; discount: number; salesChange: number | null; billsChange: number | null; avgChange: number | null; peakHour: number | null; bestDay: { date: string; sales: number } | null };
  hourly: { hour: number; sales: number; bills: number }[];
  weekday: { day: number; avgSales: number; bills: number }[];
  daily: { date: string; sales: number; bills: number; avg: number }[];
  topItems: { name: string; qty: number; sales: number }[];
  slowItems: { name: string; qty: number; sales: number }[];
  payments: { method: string; amount: number }[];
  orderTypes: { DINE_IN: { sales: number; bills: number }; TAKEAWAY: { sales: number; bills: number } };
  customers: { known: number; repeat: number };
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const hourLabel = (h: number) => `${h % 12 || 12}${h < 12 ? "am" : "pm"}`;
const istDay = (offset: number) => new Date(Date.now() + 330 * 60_000 - offset * 86_400_000).toISOString().slice(0, 10);
const RANGES = [
  { key: "7", label: "Last 7 days", from: () => istDay(6) },
  { key: "30", label: "Last 30 days", from: () => istDay(29) },
  { key: "90", label: "Last 3 months", from: () => istDay(89) },
];
const short = (n: number) => (n >= 100000 ? `${(n / 100000).toFixed(1)}L` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(Math.round(n)));

function Change({ v }: { v: number | null }) {
  if (v === null) return <span className="text-xs text-muted">no earlier data</span>;
  return (
    <span className={`flex items-center gap-1 text-xs font-bold ${v >= 0 ? "text-success" : "text-danger"}`}>
      {v >= 0 ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
      {v >= 0 ? "+" : ""}
      {v}% vs before
    </span>
  );
}

/** Pro plan analytics: when, what and how your shop sells. */
export function AnalyticsPanel({ enabled }: { enabled: boolean }) {
  const [range, setRange] = useState("30");
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const r = RANGES.find((x) => x.key === range)!;
    const t = setTimeout(() => {
      setData(null);
      fetch(`/api/reports/analytics?from=${r.from()}&to=${istDay(0)}`, { cache: "no-store" })
        .then(async (res) => {
          const d = await res.json();
          if (!res.ok) throw new Error(d.error ?? "Unable to load analytics");
          if (!cancelled) { setData(d); setError(null); }
        })
        .catch((e) => !cancelled && setError((e as Error).message));
    }, 0);
    return () => { cancelled = true; clearTimeout(t); };
  }, [enabled, range]);

  if (!enabled) {
    return (
      <section className="card relative overflow-hidden p-4">
        <h2 className="flex items-center gap-2 text-lg font-bold text-ink"><Sparkles className="h-5 w-5 text-brand" /> Advanced analytics</h2>
        <div className="pointer-events-none mt-3 grid grid-cols-3 gap-2 opacity-40 blur-[2px]" aria-hidden>
          {[60, 85, 40, 95, 70, 55, 80, 30, 65].map((h, i) => <div key={i} className="flex h-24 items-end rounded-xl bg-paper p-2"><div className="w-full rounded bg-brand" style={{ height: `${h}%` }} /></div>)}
        </div>
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-surface/70 p-6 text-center">
          <Lock className="h-8 w-8 text-brand" />
          <p className="mt-2 font-extrabold text-ink">Peak hours, best days, top &amp; slow items, repeat customers</p>
          <p className="mt-1 text-sm text-muted">Know when to keep more staff and which items to push.</p>
          <Link href="/subscription?plan=pro" className="mt-3 rounded-xl bg-brand px-4 py-2 font-bold text-white">Unlock with Pro</Link>
        </div>
      </section>
    );
  }

  const s = data?.summary;
  const maxType = data ? Math.max(1, data.orderTypes.DINE_IN.sales + data.orderTypes.TAKEAWAY.sales) : 1;
  const payTotal = data ? Math.max(1, data.payments.reduce((a, p) => a + p.amount, 0)) : 1;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-bold text-ink"><Sparkles className="h-5 w-5 text-brand" /> Advanced analytics</h2>
        <div className="flex gap-1 rounded-xl border border-border bg-surface p-1">
          {RANGES.map((r) => (
            <button key={r.key} type="button" onClick={() => setRange(r.key)} className={`rounded-lg px-3 py-1.5 text-sm font-bold ${range === r.key ? "bg-brand text-white" : "text-ink-soft"}`}>{r.label}</button>
          ))}
        </div>
      </div>

      {error && <p className="card p-4 text-sm text-danger">{error}</p>}
      {!data && !error && <div className="card flex justify-center p-10"><Loader2 className="h-6 w-6 animate-spin text-brand" /></div>}

      {data && s && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="card p-4"><p className="text-xs font-semibold uppercase text-muted">Sales</p><p className="text-2xl font-extrabold tabular">{formatINR(s.sales)}</p><Change v={s.salesChange} /></div>
            <div className="card p-4"><p className="text-xs font-semibold uppercase text-muted">Bills</p><p className="text-2xl font-extrabold tabular">{s.bills}</p><Change v={s.billsChange} /></div>
            <div className="card p-4"><p className="text-xs font-semibold uppercase text-muted">Average bill</p><p className="text-2xl font-extrabold tabular">{formatINR(s.avgBill)}</p><Change v={s.avgChange} /></div>
            <div className="card p-4"><p className="text-xs font-semibold uppercase text-muted">Peak hour</p><p className="flex items-center gap-1 text-2xl font-extrabold"><Clock className="h-5 w-5 text-brand" />{s.peakHour === null ? "—" : `${hourLabel(s.peakHour)}–${hourLabel((s.peakHour + 1) % 24)}`}</p>
              {s.bestDay && <p className="flex items-center gap-1 text-xs text-muted"><CalendarDays className="h-3.5 w-3.5" /> Best day {new Date(s.bestDay.date).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} · {formatINR(s.bestDay.sales)}</p>}</div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="card p-4">
              <p className="font-bold text-ink">Sales by hour</p>
              <p className="text-xs text-muted">Keep more staff in your busy hours</p>
              <div className="mt-2 h-56"><ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.hourly}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="hour" tickFormatter={hourLabel} fontSize={11} interval={1} /><YAxis tickFormatter={short} fontSize={11} width={40} />
                  <Tooltip formatter={(v) => formatINR(Number(v))} labelFormatter={(h) => hourLabel(Number(h))} /><Bar dataKey="sales" fill="var(--brand)" radius={[4, 4, 0, 0]} /></BarChart>
              </ResponsiveContainer></div>
            </div>
            <div className="card p-4">
              <p className="font-bold text-ink">Average sales by day of week</p>
              <p className="text-xs text-muted">Plan stock and offers for slow days</p>
              <div className="mt-2 h-56"><ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.weekday.map((w) => ({ ...w, label: DAYS[w.day] }))}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="label" fontSize={11} /><YAxis tickFormatter={short} fontSize={11} width={40} />
                  <Tooltip formatter={(v) => formatINR(Number(v))} /><Bar dataKey="avgSales" fill="var(--accent-dark)" radius={[4, 4, 0, 0]} /></BarChart>
              </ResponsiveContainer></div>
            </div>
          </div>

          <div className="card p-4">
            <p className="font-bold text-ink">Daily sales and average bill</p>
            <div className="mt-2 h-56"><ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.daily}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="date" tickFormatter={(d) => String(d).slice(8)} fontSize={11} /><YAxis yAxisId="l" tickFormatter={short} fontSize={11} width={40} /><YAxis yAxisId="r" orientation="right" tickFormatter={short} fontSize={11} width={36} />
                <Tooltip formatter={(v, n) => [formatINR(Number(v)), n === "sales" ? "Sales" : "Avg bill"]} /><Line yAxisId="l" type="monotone" dataKey="sales" stroke="var(--brand)" strokeWidth={2.5} dot={false} /><Line yAxisId="r" type="monotone" dataKey="avg" stroke="var(--accent-dark)" strokeWidth={2} dot={false} /></LineChart>
            </ResponsiveContainer></div>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <div className="card p-4">
              <p className="font-bold text-ink">Top items</p>
              <ol className="mt-2 space-y-1.5">
                {data.topItems.map((i, n) => (
                  <li key={i.name} className="flex items-center justify-between gap-2 text-sm"><span className="truncate"><b className="text-muted">{n + 1}.</b> {i.name}</span><span className="shrink-0 tabular"><b>{formatINR(i.sales)}</b> <span className="text-muted">· {Math.round(i.qty)}</span></span></li>
                ))}
                {data.topItems.length === 0 && <li className="text-sm text-muted">No sales yet</li>}
              </ol>
            </div>
            <div className="card p-4">
              <p className="font-bold text-ink">Slow items</p>
              <p className="text-xs text-muted">Sold least — check price, photo or remove</p>
              <ol className="mt-2 space-y-1.5">{data.slowItems.map((i) => <li key={i.name} className="flex justify-between gap-2 text-sm"><span className="truncate">{i.name}</span><span className="shrink-0 tabular text-muted">{Math.round(i.qty)} sold</span></li>)}</ol>
            </div>
            <div className="card space-y-3 p-4">
              <div>
                <p className="font-bold text-ink">Payment mix</p>
                {data.payments.map((p) => (
                  <div key={p.method} className="mt-1.5"><div className="flex justify-between text-sm"><span>{p.method}</span><b className="tabular">{Math.round((p.amount / payTotal) * 100)}%</b></div>
                    <div className="h-2 rounded-full bg-paper"><div className="h-full rounded-full bg-brand" style={{ width: `${(p.amount / payTotal) * 100}%` }} /></div></div>
                ))}
              </div>
              <div>
                <p className="font-bold text-ink">Dine-in vs Parcel</p>
                <div className="mt-1.5 flex h-3 overflow-hidden rounded-full bg-paper">
                  <div className="bg-brand" style={{ width: `${(data.orderTypes.DINE_IN.sales / maxType) * 100}%` }} />
                  <div className="bg-accent" style={{ width: `${(data.orderTypes.TAKEAWAY.sales / maxType) * 100}%` }} />
                </div>
                <p className="mt-1 text-xs text-muted">Dine-in {data.orderTypes.DINE_IN.bills} bills · Parcel {data.orderTypes.TAKEAWAY.bills} bills</p>
              </div>
              <p className="flex items-center gap-2 text-sm"><Users className="h-4 w-4 text-brand" /> <span><b>{data.customers.repeat}</b> of {data.customers.known} named customers came back 2+ times</span></p>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
