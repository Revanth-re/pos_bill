"use client";

/**
 * Last known plan for this device. Used only for screens/banners while offline —
 * the server always enforces the real plan. Billing never depends on it.
 */
export interface CachedPlan {
  plan: { slug: string; name: string };
  status: string;
  endDate: string | null;
  trialEndDate: string | null;
  features: Record<string, boolean>;
  limits: Record<string, number | null | undefined>;
  fetchedAt: string;
}

const KEY = "billo-plan-v1";
/** After this long without reaching the server, cached paid features are not trusted for hints. */
export const PLAN_CACHE_GRACE_MS = 3 * 24 * 60 * 60 * 1000;

export function readPlanCache(): CachedPlan | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as CachedPlan;
    if (Date.now() - new Date(v.fetchedAt).getTime() > PLAN_CACHE_GRACE_MS) return null;
    return v;
  } catch {
    return null;
  }
}

export function writePlanCache(v: CachedPlan) {
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    /* private mode */
  }
}
