import { istDayStart } from "@/lib/time";

/** Dashboard periods. All days are India-time days. */
export const RANGES = ["today", "yesterday", "7d", "30d", "3m", "6m", "custom"] as const;
export type RangeKey = (typeof RANGES)[number];

export const RANGE_LABEL: Record<RangeKey, string> = {
  today: "Today",
  yesterday: "Yesterday",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "3m": "Last 3 months",
  "6m": "Last 6 months",
  custom: "Custom dates",
};

const DAY = 86_400_000;
const MAX_DAYS = 366;

export interface DashRange {
  key: RangeKey;
  /** Start (inclusive) and end (exclusive) of the period. */
  from: Date;
  to: Date;
  /** The same-length period just before (for "vs previous"). */
  prevFrom: Date;
  prevTo: Date;
  days: number;
  /** YYYY-MM-DD (India) — for the custom date boxes. */
  fromStr: string;
  toStr: string;
}

/** Date → "YYYY-MM-DD" of its India-time day. */
export function istDateStr(d: Date): string {
  return new Date(d.getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
}
/** "YYYY-MM-DD" → midnight India time, or null if it isn't a real date. */
function parseIstDate(s: string | undefined): Date | null {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const t = Date.parse(`${s}T00:00:00+05:30`);
  return Number.isFinite(t) ? new Date(t) : null;
}

export function parseRange(sp: { range?: string; from?: string; to?: string }, now: Date = new Date()): DashRange {
  const today = istDayStart(now);
  const tomorrow = new Date(today.getTime() + DAY);
  const key: RangeKey = (RANGES as readonly string[]).includes(sp.range ?? "") ? (sp.range as RangeKey) : "today";

  let from = today;
  let to = tomorrow;
  if (key === "yesterday") {
    from = new Date(today.getTime() - DAY);
    to = today;
  } else if (key === "7d") from = new Date(today.getTime() - 6 * DAY);
  else if (key === "30d") from = new Date(today.getTime() - 29 * DAY);
  else if (key === "3m" || key === "6m") {
    // Same date 3 / 6 months ago (India calendar).
    const [y, m, d] = istDateStr(today).split("-").map(Number);
    const back = key === "3m" ? 3 : 6;
    const dt = new Date(Date.UTC(y, m - 1 - back, d));
    from = parseIstDate(dt.toISOString().slice(0, 10)) ?? new Date(today.getTime() - back * 30 * DAY);
  } else if (key === "custom") {
    let a = parseIstDate(sp.from) ?? today;
    let b = parseIstDate(sp.to) ?? today;
    if (a > b) [a, b] = [b, a];
    if (b > today) b = today;
    if (a > today) a = today;
    // Not more than one year at a time (keeps the dashboard fast).
    if ((b.getTime() - a.getTime()) / DAY > MAX_DAYS - 1) a = new Date(b.getTime() - (MAX_DAYS - 1) * DAY);
    from = a;
    to = new Date(b.getTime() + DAY);
  }
  const span = to.getTime() - from.getTime();
  const days = Math.max(1, Math.round(span / DAY));
  return {
    key,
    from,
    to,
    prevFrom: new Date(from.getTime() - span),
    prevTo: from,
    days,
    fromStr: istDateStr(from),
    toStr: istDateStr(new Date(to.getTime() - DAY)),
  };
}
