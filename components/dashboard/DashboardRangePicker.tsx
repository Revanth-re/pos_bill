"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, Loader2 } from "lucide-react";
import { useTr } from "@/lib/i18n/useTr";
import { RANGES, RANGE_LABEL, type RangeKey } from "@/lib/dashboard/range";

/**
 * Dashboard period chips: Today · Yesterday · Last 7 days · Last 30 days · Last 3 months ·
 * Last 6 months · Custom dates (from – to). The choice lives in the address (?range=7d), so
 * Back / refresh keep it.
 */
export function DashboardRangePicker({ current, from, to, today }: { current: RangeKey; from: string; to: string; /** YYYY-MM-DD, India */ today: string }) {
  const tr = useTr();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [showCustom, setShowCustom] = useState(current === "custom");
  const [a, setA] = useState(from);
  const [b, setB] = useState(to);
  const [picked, setPicked] = useState<RangeKey>(current);
  const todayStr = today;
  // The chosen chip can be off-screen on small phones (e.g. "Last 6 months") → scroll it into view.
  const rowRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = rowRef.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (el && rowRef.current) rowRef.current.scrollLeft = Math.max(0, el.offsetLeft - 16);
  }, [current]);

  const go = (key: RangeKey) => {
    setPicked(key);
    if (key === "custom") {
      setShowCustom(true);
      return;
    }
    setShowCustom(false);
    start(() => router.push(key === "today" ? "/dashboard" : `/dashboard?range=${key}`, { scroll: false }));
  };
  const applyCustom = () => {
    if (!a || !b) return;
    start(() => router.push(`/dashboard?range=custom&from=${a}&to=${b}`, { scroll: false }));
  };

  return (
    <div>
      <div ref={rowRef} style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 2, alignItems: "center", scrollbarWidth: "none" }}>
        {RANGES.map((k) => {
          const on = picked === k;
          return (
            <button
              key={k}
              type="button"
              onClick={() => go(k)}
              aria-pressed={on}
              className={on ? "bg-brand text-white" : "bg-surface text-ink-soft"}
              style={{
                flexShrink: 0,
                height: 36,
                padding: "0 14px",
                borderRadius: 999,
                fontSize: 13,
                fontWeight: 700,
                border: on ? "1px solid var(--brand, #075E63)" : "1px solid var(--border, #E5E7E7)",
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                whiteSpace: "nowrap",
              }}
            >
              {k === "custom" && <CalendarDays className="h-4 w-4" aria-hidden />}
              {tr(RANGE_LABEL[k])}
            </button>
          );
        })}
        {pending && <Loader2 className="h-5 w-5 shrink-0 animate-spin text-brand" aria-label={tr("Loading…")} />}
      </div>

      {showCustom && (
        <div className="bg-surface border border-border" style={{ marginTop: 10, borderRadius: 14, padding: 12, display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
          <label style={{ flex: "1 1 130px", minWidth: 0 }}>
            <span className="block text-xs font-semibold text-ink-soft" style={{ marginBottom: 4 }}>{tr("From")}</span>
            <input type="date" className="field" value={a} max={b || todayStr} onChange={(e) => setA(e.target.value)} />
          </label>
          <label style={{ flex: "1 1 130px", minWidth: 0 }}>
            <span className="block text-xs font-semibold text-ink-soft" style={{ marginBottom: 4 }}>{tr("To")}</span>
            <input type="date" className="field" value={b} min={a} max={todayStr} onChange={(e) => setB(e.target.value)} />
          </label>
          <button type="button" onClick={applyCustom} disabled={!a || !b || pending} className="bg-brand text-white" style={{ height: 46, padding: "0 18px", borderRadius: 12, fontWeight: 800, flex: "0 0 auto" }}>
            {tr("Apply")}
          </button>
        </div>
      )}
    </div>
  );
}
