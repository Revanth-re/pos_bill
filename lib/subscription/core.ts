/**
 * Pure subscription rules (no database) — easy to unit test.
 * Prices are in rupees on plans, in paise on payments.
 */

export type Cycle = "MONTHLY" | "ANNUAL";
export type SubStatus = "TRIAL" | "ACTIVE" | "PENDING" | "PAST_DUE" | "CANCELLED" | "EXPIRED";

export interface PlanLimits {
  maxProducts?: number | null;
  maxStaff?: number | null;
  maxBranches?: number | null;
  /** Stalls (separate counters) the shop can run. 0 = not in this plan. */
  maxStalls?: number | null;
  /** How many days of old bills / sales the shop can see. null = all. */
  historyDays?: number | null;
  [key: string]: number | null | undefined;
}
export type PlanFeatures = Record<string, boolean>;

export interface PlanLike {
  id: string;
  slug: string;
  name: string;
  monthlyPrice: number;
  annualPrice: number;
  features: PlanFeatures;
  limits: PlanLimits;
  isFallback?: boolean;
  displayOrder?: number;
}

export interface SubLike {
  planId: string;
  status: SubStatus;
  billingCycle: Cycle | null;
  endDate: Date | null;
  trialEndDate: Date | null;
}

export type LimitKey = "maxProducts" | "maxStaff" | "maxBranches" | "maxStalls";

export const FEATURE_LABELS: Record<string, string> = {
  billing: "Billing",
  thermal_printing: "Thermal printing",
  basic_reports: "Basic sales report",
  customers: "Udhaari khata (customers)",
  gst_billing: "GST billing",
  pdf_invoices: "PDF sales report & PDF bills",
  cloud_backup: "Full data backup download",
  expenses: "Expense tracking",
  advanced_reports: "Staff performance & advanced reports",
  export_reports: "Excel report downloads",
  analytics: "Advanced analytics (peak hours, top items)",
  multi_branch: "Multi-branch management",
  priority_support: "Priority support",
  kitchen_screen: "Kitchen screen",
  tiffin_plans: "Tiffin plans",
  remove_branding: "Remove “Made with Billo”",
};

export const LIMIT_LABELS: Record<LimitKey, string> = {
  maxProducts: "products",
  maxStaff: "staff accounts",
  maxBranches: "branches",
  maxStalls: "stalls",
};

/** Days of history this plan shows (null = everything). */
export function historyDaysOf(plan: Pick<PlanLike, "limits">): number | null {
  const v = plan.limits?.historyDays;
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null;
}

/** Earliest date the plan lets the shop see, as the start of that India day. null = no limit. */
export function historyStartFor(plan: Pick<PlanLike, "limits">, now = new Date()): Date | null {
  const days = historyDaysOf(plan);
  if (!days) return null;
  const istMidnight = Math.floor((now.getTime() + 330 * 60_000) / 86_400_000) * 86_400_000 - 330 * 60_000;
  return new Date(istMidnight - (days - 1) * 86_400_000);
}

/** Is this subscription giving its plan right now? (Cancelled keeps access until the paid period ends.) */
export function isSubscriptionLive(sub: SubLike | null | undefined, now = new Date()): boolean {
  if (!sub) return false;
  if (sub.status === "TRIAL") {
    const end = sub.trialEndDate ?? sub.endDate;
    return !end || end > now;
  }
  if (sub.status === "ACTIVE" || sub.status === "CANCELLED" || sub.status === "PAST_DUE") {
    return !sub.endDate || sub.endDate > now;
  }
  return false;
}

/** The plan the shop really has now — paid plan while live, otherwise the fallback (Free). */
export function effectivePlan<P extends PlanLike>(sub: SubLike | null | undefined, plans: P[], now = new Date()): P {
  const fallback = plans.find((p) => p.isFallback) ?? [...plans].sort((a, b) => a.monthlyPrice - b.monthlyPrice)[0];
  if (!sub || !isSubscriptionLive(sub, now)) return fallback;
  return plans.find((p) => p.id === sub.planId) ?? fallback;
}

export function hasFeature(plan: Pick<PlanLike, "features">, key: string): boolean {
  return plan.features?.[key] === true;
}

/** null / undefined limit = unlimited. */
export function limitOf(plan: Pick<PlanLike, "limits">, key: LimitKey): number | null {
  const v = plan.limits?.[key];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** Can the shop add one more? (usage = how many it has now) */
export function withinLimit(plan: Pick<PlanLike, "limits">, key: LimitKey, usage: number): boolean {
  const max = limitOf(plan, key);
  return max === null || usage < max;
}

export function priceFor(plan: Pick<PlanLike, "monthlyPrice" | "annualPrice">, cycle: Cycle): number {
  return cycle === "ANNUAL" ? plan.annualPrice : plan.monthlyPrice;
}

export function annualSaving(plan: Pick<PlanLike, "monthlyPrice" | "annualPrice">): number {
  return Math.max(0, plan.monthlyPrice * 12 - plan.annualPrice);
}

/** Adds one billing period (calendar month / year, clamped for short months). */
export function addCycle(from: Date, cycle: Cycle): Date {
  const d = new Date(from.getTime());
  const day = d.getUTCDate();
  if (cycle === "ANNUAL") d.setUTCFullYear(d.getUTCFullYear() + 1);
  else d.setUTCMonth(d.getUTCMonth() + 1, 1);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d;
}

/** Plans are compared by their order on the pricing page (then monthly price). */
export function rank(plan: Pick<PlanLike, "displayOrder" | "monthlyPrice">): number {
  return (plan.displayOrder ?? 0) * 1_000_000 + plan.monthlyPrice;
}

export type ChangeKind = "NEW" | "RENEW" | "UPGRADE" | "DOWNGRADE";

/** What paying for `target` means for a shop currently on `current`. */
export function classifyChange(current: PlanLike, currentLive: boolean, target: PlanLike): ChangeKind {
  if (!currentLive || current.isFallback) return "NEW";
  if (current.id === target.id) return "RENEW";
  return rank(target) > rank(current) ? "UPGRADE" : "DOWNGRADE";
}

/**
 * New period after a verified payment.
 * - RENEW (same plan): extend from the current end date so no paid days are lost.
 * - NEW / UPGRADE: start today. (No proration: Razorpay orders here are one-time payments.)
 */
export function nextPeriod(kind: ChangeKind, cycle: Cycle, currentEnd: Date | null, now = new Date()): { start: Date; end: Date } {
  const base = kind === "RENEW" && currentEnd && currentEnd > now ? currentEnd : now;
  return { start: now, end: addCycle(base, cycle) };
}

/** Which expiry reminder (7 / 3 / 0 days) is due, if any, and not sent yet. */
export function reminderDue(endDate: Date | null, lastSent: number | null, now = new Date()): number | null {
  if (!endDate) return null;
  // Whole calendar days in India time, so "today" means the same date for the shop owner.
  const istDay = (d: Date) => Math.floor((d.getTime() + 330 * 60_000) / 86_400_000);
  const days = istDay(endDate) - istDay(now);
  for (const mark of [0, 3, 7]) {
    if (days <= mark && days >= (mark === 0 ? -1 : 0)) {
      if (lastSent === null || lastSent > mark) return mark;
      return null;
    }
  }
  return null;
}

/** Things that will stop working / are over the limit when moving to a smaller plan. */
export function downgradeImpact(from: PlanLike, to: PlanLike, usage: Partial<Record<LimitKey, number>>) {
  const lostFeatures = Object.keys(FEATURE_LABELS).filter((k) => hasFeature(from, k) && !hasFeature(to, k));
  const overLimits = (Object.keys(LIMIT_LABELS) as LimitKey[])
    .map((k) => ({ key: k, max: limitOf(to, k), usage: usage[k] ?? 0 }))
    .filter((x) => x.max !== null && x.usage > (x.max as number));
  return { lostFeatures, overLimits };
}

/** Cheapest active plan that gives this feature / room for one more. */
export function suggestPlan<P extends PlanLike>(plans: P[], need: { feature?: string; limit?: LimitKey; usage?: number }): P | null {
  const sorted = [...plans].sort((a, b) => rank(a) - rank(b));
  return (
    sorted.find((p) => {
      if (need.feature && !hasFeature(p, need.feature)) return false;
      if (need.limit && !withinLimit(p, need.limit, need.usage ?? 0)) return false;
      return !p.isFallback;
    }) ?? null
  );
}

/** One short line for a plan: "50 products · 3 stalls · 2 staff". */
export function planHint(plan: Pick<PlanLike, "limits">): string {
  const n = (k: string, one: string, many: string, unlimited: string) => {
    const v = plan.limits?.[k];
    if (v === null || v === undefined) return unlimited;
    if (v === 0) return "";
    return `${v} ${v === 1 ? one : many}`;
  };
  return [n("maxProducts", "product", "products", "Unlimited products"), n("maxStalls", "stall", "stalls", "unlimited stalls"), n("maxStaff", "staff login", "staff logins", "unlimited staff")]
    .filter(Boolean)
    .join(" · ");
}
