"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { readPlanCache, writePlanCache, type CachedPlan } from "./planCache";

/**
 * Small, non-blocking reminder for owners: plan ending within 7 days, or expired.
 * Never shown on the billing screen so it can't get in the way of a sale.
 */
export function PlanBanner() {
  const pathname = usePathname();
  const [plan, setPlan] = useState<CachedPlan | null>(null);
  const [expiredPlan, setExpiredPlan] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setPlan(readPlanCache()), 0);
    if (!navigator.onLine) return () => clearTimeout(t);
    fetch("/api/subscription/current", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        const v: CachedPlan = { plan: { slug: d.plan.slug, name: d.plan.name }, status: d.status, endDate: d.endDate, trialEndDate: d.trialEndDate, features: d.features, limits: d.limits, fetchedAt: d.fetchedAt };
        writePlanCache(v);
        setPlan(v);
        setExpiredPlan(!d.live && d.subscribedPlan && !d.subscribedPlan.isFallback ? d.subscribedPlan.name : null);
      })
      .catch(() => {});
    return () => clearTimeout(t);
  }, []);

  if (!plan || pathname?.startsWith("/billing") || pathname?.startsWith("/subscription")) return null;
  if (expiredPlan) {
    return (
      <Link href="/subscription" className="mx-3 mt-2 block rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-800 md:mx-6">
        Your {expiredPlan} plan has ended — you&apos;re on Free now. Your data is safe. <u>Renew</u>
      </Link>
    );
  }
  const end = plan.endDate ? new Date(plan.endDate) : null;
  if (!end || plan.plan.slug === "free") return null;
  const days = Math.ceil((end.getTime() - Date.now()) / 86_400_000);
  if (days > 7 || days < 0) return null;
  return (
    <Link href="/subscription" className="mx-3 mt-2 block rounded-xl bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900 md:mx-6">
      {plan.status === "TRIAL" ? "Your free Business plan" : `Your ${plan.plan.name} plan`} ends {days === 0 ? "today" : `in ${days} day${days === 1 ? "" : "s"}`}. <u>Renew now</u>
    </Link>
  );
}
