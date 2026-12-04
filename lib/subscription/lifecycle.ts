import { prisma } from "@/lib/db/prisma";
import { reminderDue } from "./core";
import { logSubscriptionEvent, notifyShop } from "./service";

/**
 * Daily job (Vercel cron → /api/cron/subscriptions):
 * - applies downgrades scheduled for the end of the paid period,
 * - marks ended plans EXPIRED (the shop falls back to Free automatically — no data is deleted),
 * - sends 7 / 3 / 0-day expiry reminders.
 * Access is ALSO computed from dates on every request, so a missed cron run never gives free access.
 */
export async function runSubscriptionLifecycle(now = new Date()) {
  const out = { downgraded: 0, expired: 0, reminders: 0 };
  const fallback = await prisma.subscriptionPlan.findFirst({ where: { isFallback: true } });

  const ended = await prisma.businessSubscription.findMany({
    where: { endDate: { lte: now }, status: { in: ["ACTIVE", "TRIAL", "CANCELLED", "PAST_DUE"] } },
    include: { plan: true, pendingPlan: true },
    take: 500,
  });
  for (const sub of ended) {
    if (sub.plan.isFallback) continue;
    if (sub.pendingPlan) {
      // Scheduled downgrade: a paid smaller plan still needs payment, so it starts as Free until paid
      // (unless the target IS the Free plan).
      const target = sub.pendingPlan.isFallback ? sub.pendingPlan : fallback ?? sub.pendingPlan;
      await prisma.businessSubscription.update({
        where: { id: sub.id },
        data: { planId: target.id, status: "ACTIVE", billingCycle: null, endDate: null, pendingPlanId: null, pendingCycle: null, lastReminderDays: null },
      });
      await logSubscriptionEvent(prisma, { businessId: sub.businessId, type: "DOWNGRADED", fromPlan: sub.plan.slug, toPlan: target.slug, fromStatus: sub.status, toStatus: "ACTIVE", reason: `Scheduled change to ${sub.pendingPlan.name}` });
      await notifyShop(sub.businessId, "Plan changed", sub.pendingPlan.isFallback ? "You are now on the Free plan. All your bills and data are safe." : `Your ${sub.plan.name} plan ended. Pay for ${sub.pendingPlan.name} from the Subscription page to switch on its features.`);
      out.downgraded++;
      continue;
    }
    await prisma.businessSubscription.update({ where: { id: sub.id }, data: { status: "EXPIRED" } });
    await logSubscriptionEvent(prisma, { businessId: sub.businessId, type: "EXPIRED", fromPlan: sub.plan.slug, toPlan: fallback?.slug ?? null, fromStatus: sub.status, toStatus: "EXPIRED" });
    await notifyShop(sub.businessId, "Your plan has expired", `Your ${sub.plan.name} plan ended. You are on the Free plan now — all your bills and data are safe. Renew any time to get the features back.`);
    out.expired++;
  }

  const soon = await prisma.businessSubscription.findMany({
    where: { endDate: { gt: new Date(now.getTime() - 86_400_000), lte: new Date(now.getTime() + 8 * 86_400_000) }, status: { in: ["ACTIVE", "TRIAL"] } },
    include: { plan: true },
    take: 1000,
  });
  for (const sub of soon) {
    if (sub.plan.isFallback) continue;
    const mark = reminderDue(sub.endDate, sub.lastReminderDays, now);
    if (mark === null) continue;
    const when = mark === 0 ? "today" : `in ${mark} days`;
    await notifyShop(sub.businessId, `Plan ends ${when}`, `Your ${sub.plan.name} ${sub.status === "TRIAL" ? "free period" : "plan"} ends ${when}. Renew to keep staff logins, reports and other features.`);
    await prisma.businessSubscription.update({ where: { id: sub.id }, data: { lastReminderDays: mark } });
    out.reminders++;
  }
  return out;
}
