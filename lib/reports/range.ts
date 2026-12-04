/** Date helpers for reports/exports. Days are India days (IST), sent as YYYY-MM-DD. */
const IST = 330 * 60_000;
const DAY = 86_400_000;

export function istDateString(d: Date): string {
  return new Date(d.getTime() + IST).toISOString().slice(0, 10);
}

/** [from 00:00 IST, to 23:59:59 IST]; default = this month so far; max 366 days. */
export function parseRange(fromStr: string | null, toStr: string | null, now = new Date()) {
  const ok = (s: string | null) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);
  const today = istDateString(now);
  const to = ok(toStr) ?? today;
  const from = ok(fromStr) ?? today.slice(0, 8) + "01";
  let start = new Date(Date.parse(from + "T00:00:00Z") - IST);
  const end = new Date(Date.parse(to + "T00:00:00Z") - IST + DAY - 1);
  if (end.getTime() - start.getTime() > 366 * DAY) start = new Date(end.getTime() - 366 * DAY + 1);
  if (start > end) return { start: new Date(end.getTime() - DAY + 1), end, from: to, to };
  return { start, end, from: istDateString(start), to };
}

export function istHour(d: Date): number {
  return new Date(d.getTime() + IST).getUTCHours();
}
export function istWeekday(d: Date): number {
  return new Date(d.getTime() + IST).getUTCDay();
}
export function istDateTime(d: Date): string {
  return new Date(d.getTime() + IST).toISOString().replace("T", " ").slice(0, 16);
}
