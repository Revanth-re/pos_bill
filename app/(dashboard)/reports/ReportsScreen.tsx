"use client";

import { useEffect, useState } from "react";
import { formatINR, cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/Skeleton";
import { ReportDownloads } from "@/components/reports/ReportDownloads";
import { AnalyticsPanel } from "@/components/reports/AnalyticsPanel";

type RangeKey = "today" | "week" | "month";

interface Profit {
  sales: number;
  expenses: number;
  netProfit: number;
  profitMargin: number;
}

export function ReportsScreen({ canViewProfit, isOwner = false, features = { pdf: false, export: false, backup: false, analytics: false } }: { canViewProfit: boolean; isOwner?: boolean; features?: { pdf: boolean; export: boolean; backup: boolean; analytics: boolean } }) {
  const [range, setRange] = useState<RangeKey>("today");
  const [data, setData] = useState<Profit | null>(null);
  const [loading, setLoading] = useState(canViewProfit);

  useEffect(() => {
    if (!canViewProfit) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/reports/profit?range=${range}`);
        const d = await res.json();
        if (!cancelled) setData(d);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [range, canViewProfit]);

  if (!canViewProfit) {
    return (
      <div className="p-4 lg:p-6">
        <h1 className="text-2xl font-extrabold text-ink mb-4">Reports</h1>
        <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm text-base text-muted">
          Profit reports are visible to owners only. See Sales for order and revenue breakdowns.
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 p-4 lg:p-6">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,26rem)_1fr]">
      <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-extrabold text-ink">Reports</h1>
        <p className="text-sm text-muted">Sales, cost of goods, and profit</p>
      </div>

      <div className="flex gap-2">
        {(["today", "week", "month"] as RangeKey[]).map((r) => (
          <button
            key={r}
            onClick={() => setRange(r)}
            className={cn(
              "touch-target rounded-xl border px-4 text-sm font-bold",
              range === r ? "border-brand bg-brand-soft text-brand-dark" : "border-border text-ink-soft"
            )}
          >
            {r === "today" ? "Today" : r === "week" ? "This Week" : "This Month"}
          </button>
        ))}
      </div>

      {loading || !data ? (
        <div className="space-y-2">
          <Skeleton className="h-8" />
          <Skeleton className="h-8" />
          <Skeleton className="h-8" />
          <Skeleton className="h-10" />
        </div>
      ) : (
        <div className="rounded-2xl border border-border bg-surface p-4 shadow-sm space-y-3">
          <Row label="Sales" value={formatINR(data.sales)} />
          <Row label="Expenses" value={`-${formatINR(data.expenses)}`} muted />
          <div className="border-t border-border pt-2">
            <Row
              label="Profit"
              value={formatINR(data.netProfit)}
              bold
              tone={data.netProfit >= 0 ? "success" : "danger"}
            />
          </div>
          <div className="flex items-center justify-between pt-1">
            <span className="text-sm text-muted">Profit Margin</span>
            <span className="text-sm font-bold tabular">{data.profitMargin.toFixed(1)}%</span>
          </div>
        </div>
      )}

      <p className="text-sm text-muted">
        Profit = Sales − Expenses. Add your daily costs (gas, groceries, salaries) in Expenses to see the real profit.
      </p>
      </div>
      <ReportDownloads canPdf={features.pdf} canExport={features.export} canBackup={features.backup} isOwner={isOwner} />
      </div>
      <AnalyticsPanel enabled={features.analytics} />
    </div>
  );
}

function Row({
  label,
  value,
  bold,
  muted,
  tone,
}: {
  label: string;
  value: string;
  bold?: boolean;
  muted?: boolean;
  tone?: "success" | "danger";
}) {
  return (
    <div className={cn("flex items-center justify-between", bold && "text-lg font-extrabold")}>
      <span className={cn("text-sm", muted ? "text-muted" : "text-ink-soft")}>{label}</span>
      <span className={cn("tabular", tone === "success" && "text-success", tone === "danger" && "text-danger")}>
        {value}
      </span>
    </div>
  );
}
