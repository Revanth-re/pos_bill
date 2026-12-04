import { SUBSCRIPTIONS_ON } from "./flag";
import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@prisma/client";
import {
  effectivePlan, hasFeature, historyStartFor, isSubscriptionLive, limitOf, suggestPlan, withinLimit,
  FEATURE_LABELS, LIMIT_LABELS, type LimitKey, type PlanLike, type SubLike, type Cycle,
} from "./core";

/** DB plan → plain object used by the rules. */
export type Plan = PlanLike & { description: string | null; highlights: string[]; isActive: boolean; isPopular: boolean; currency: string };

function toPlan(p: {
  id: string; slug: string; name: string; description: string | null; monthlyPrice: number; annualPrice: number;
  currency: string; features: Prisma.JsonValue; limits: Prisma.JsonValue; highlights: string[]; isActive: boolean;
  isPopular: boolean; isFallback: boolean; displayOrder: number;
}): Plan {
  return {
    ...p,
    features: (p.features ?? {}) as Record<string, boolean>,
    limits: (p.limits ?? {}) as Record<string, number | null>,
  };
}

export async function listPlans(opts: { includeInactive?: boolean } = {}): Promise<Plan[]> {
  const rows = await prisma.subscriptionPlan.findMany({
    where: opts.includeInactive ? {} : { isActive: true },
    orderBy: [{ displayOrder: "asc" }, { monthlyPrice: "asc" }],
  });
  return rows.map(toPlan);
}

export async function getPlan(idOrSlug: string): Promise<Plan | null> {
  const row = await prisma.subscriptionPlan.findFirst({ where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] } });
  return row ? toPlan(row) : null;
}

/**
 * Subscriptions belong to the owner's MAIN business, so extra outlets share the same plan.
 * Main business = the oldest business where the oldest owner of this business is an OWNER.
 */
export async function accountBusinessId(businessId: string): Promise<string> {
  const owner = await prisma.staff.findFirst({
    where: { businessId, role: "OWNER" },
    orderBy: { createdAt: "asc" },
    select: { userId: true },
  });
  if (!owner) return businessId;
  const first = await prisma.staff.findFirst({
    where: { userId: owner.userId, role: "OWNER" },
    orderBy: { business: { createdAt: "asc" } },
    select: { businessId: true },
  });
  return first?.businessId ?? businessId;
}

export interface Entitlements {
  accountBusinessId: string;
  plan: Plan;
  /** The paid / trial plan on record even if it has ended (for "renew" messages). */
  subscribedPlan: Plan | null;
  status: string;
  live: boolean;
  billingCycle: Cycle | null;
  startDate: string | null;
  endDate: string | null;
  trialEndDate: string | null;
  cancelledAt: string | null;
  pendingPlan: { slug: string; name: string } | null;
  features: Record<string, boolean>;
  limits: Record<string, number | null | undefined>;
}

export async function getEntitlements(businessId: string): Promise<Entitlements> {
  if (!SUBSCRIPTIONS_ON) return allAccess(businessId);
  const accountId = await accountBusinessId(businessId);
  const [plans, sub] = await Promise.all([
    listPlans({ includeInactive: true }),
    prisma.businessSubscription.findUnique({ where: { businessId: accountId }, include: { pendingPlan: { select: { slug: true, name: true } } } }),
  ]);
  const subLike: SubLike | null = sub
    ? { planId: sub.planId, status: sub.status, billingCycle: sub.billingCycle, endDate: sub.endDate, trialEndDate: sub.trialEndDate }
    : null;
  const plan = effectivePlan(subLike, plans);
  const live = isSubscriptionLive(subLike);
  return {
    accountBusinessId: accountId,
    plan,
    subscribedPlan: sub ? plans.find((p) => p.id === sub.planId) ?? null : null,
    status: sub ? (live ? sub.status : sub.status === "TRIAL" || sub.status === "ACTIVE" || sub.status === "CANCELLED" ? "EXPIRED" : sub.status) : "ACTIVE",
    live,
    billingCycle: sub?.billingCycle ?? null,
    startDate: sub?.startDate.toISOString() ?? null,
    endDate: sub?.endDate?.toISOString() ?? null,
    trialEndDate: sub?.trialEndDate?.toISOString() ?? null,
    cancelledAt: sub?.cancelledAt?.toISOString() ?? null,
    pendingPlan: sub?.pendingPlan ?? null,
    features: plan.features,
    limits: plan.limits,
  };
}

/** Plans switched off: every shop gets every feature with no limits (the top plan, all features on). */
async function allAccess(businessId: string): Promise<Entitlements> {
  const plans = await listPlans({ includeInactive: true });
  const top = [...plans].filter((p) => !p.isFallback).sort((a, b) => b.monthlyPrice - a.monthlyPrice)[0] ?? plans[0];
  const features: Record<string, boolean> = {};
  for (const p of plans) for (const k of Object.keys(p.features ?? {})) features[k] = true;
  for (const k of Object.keys(FEATURE_LABELS)) features[k] = true;
  const limits = { maxProducts: null, maxStaff: null, maxBranches: null, maxStalls: null, historyDays: null };
  const plan = { ...top, features, limits } as Plan;
  return {
    accountBusinessId: businessId, plan, subscribedPlan: null, status: "ACTIVE", live: true, billingCycle: null,
    startDate: null, endDate: null, trialEndDate: null, cancelledAt: null, pendingPlan: null, features, limits,
  };
}

/** Current usage numbers for the limits. Staff = active non-owner logins of this shop. */
export async function getUsage(businessId: string): Promise<Record<LimitKey, number>> {
  const owner = await prisma.staff.findFirst({ where: { businessId, role: "OWNER" }, orderBy: { createdAt: "asc" }, select: { userId: true } });
  const [products, staff, branches, stalls] = await Promise.all([
    prisma.product.count({ where: { businessId, status: "ACTIVE", openPrice: false } }),
    prisma.staff.count({ where: { businessId, status: "ACTIVE", role: { not: "OWNER" } } }),
    owner ? prisma.staff.count({ where: { userId: owner.userId, role: "OWNER", status: "ACTIVE" } }) : Promise.resolve(1),
    prisma.stall.count({ where: { businessId, isActive: true } }),
  ]);
  return { maxProducts: products, maxStaff: staff, maxBranches: branches, maxStalls: stalls };
}

/** Thrown by the gates below; routes turn it into a 403 with code UPGRADE_REQUIRED. */
export class PlanRestrictionError extends Error {
  constructor(
    message: string,
    public detail: { feature?: string; limit?: LimitKey; max?: number | null; usage?: number; currentPlan: string; suggestedPlan: { slug: string; name: string; monthlyPrice: number } | null }
  ) {
    super(message);
    this.name = "PlanRestrictionError";
  }
}

function suggestionFor(plans: Plan[], need: Parameters<typeof suggestPlan>[1]) {
  const s = suggestPlan(plans.filter((p) => p.isActive), need);
  return s ? { slug: s.slug, name: s.name, monthlyPrice: s.monthlyPrice } : null;
}

/**
 * Oldest date this shop's plan shows (bills, sales, reports). null = all history.
 * Free = last 7 days, Starter = last 90 days, Pro = everything.
 */
export async function historyStart(businessId: string): Promise<Date | null> {
  if (!SUBSCRIPTIONS_ON) return null;
  return historyStartFor((await getEntitlements(businessId)).plan);
}

/** `from` moved forward to what the plan allows (never earlier than the history start). */
export async function clampToHistory(businessId: string, from: Date): Promise<Date> {
  const start = await historyStart(businessId);
  return start && from < start ? start : from;
}

/** Backend check: throws PlanRestrictionError when the plan does not include this feature. */
export async function checkFeatureAccess(businessId: string, featureKey: string): Promise<void> {
  if (!SUBSCRIPTIONS_ON) return;
  const ent = await getEntitlements(businessId);
  if (hasFeature(ent.plan, featureKey)) return;
  const plans = await listPlans();
  const label = FEATURE_LABELS[featureKey] ?? featureKey;
  const suggested = suggestionFor(plans, { feature: featureKey });
  throw new PlanRestrictionError(
    `${label} is not included in your ${ent.plan.name} plan.${suggested ? ` Upgrade to ${suggested.name} to use it.` : ""}`,
    { feature: featureKey, currentPlan: ent.plan.name, suggestedPlan: suggested }
  );
}

/** Backend check before adding ONE more item counted by `limitKey`. */
export async function checkPlanLimit(businessId: string, limitKey: LimitKey, currentUsage?: number): Promise<void> {
  if (!SUBSCRIPTIONS_ON) return;
  const ent = await getEntitlements(businessId);
  const usage = currentUsage ?? (await getUsage(businessId))[limitKey];
  if (withinLimit(ent.plan, limitKey, usage)) return;
  const max = limitOf(ent.plan, limitKey);
  const plans = await listPlans();
  const suggested = suggestionFor(plans, { limit: limitKey, usage });
  const what = LIMIT_LABELS[limitKey];
  const msg =
    max === 0
      ? `Your ${ent.plan.name} plan does not include ${what}.`
      : `You've reached the ${max}-${what.replace(/s$/, "")} limit on your ${ent.plan.name} plan.`;
  throw new PlanRestrictionError(
    `${msg}${suggested ? ` Upgrade to ${suggested.name} to add more.` : " Please contact Billo support to raise this limit."}`,
    { limit: limitKey, max, usage, currentPlan: ent.plan.name, suggestedPlan: suggested }
  );
}

export function planErrorResponse(err: PlanRestrictionError) {
  return Response.json({ error: err.message, code: "UPGRADE_REQUIRED", ...err.detail }, { status: 403 });
}

export async function logSubscriptionEvent(
  db: Prisma.TransactionClient | typeof prisma,
  data: { businessId: string; type: string; fromPlan?: string | null; toPlan?: string | null; fromStatus?: string | null; toStatus?: string | null; reason?: string | null; actorEmail?: string | null; metadata?: Prisma.InputJsonValue }
) {
  await db.subscriptionEvent.create({ data });
}

/** In-app notification for the shop (shows in the bell). */
export async function notifyShop(businessId: string, title: string, message: string) {
  await prisma.notification
    .create({ data: { businessId, type: "SUBSCRIPTION", title, message, actionLabel: "View plan", actionUrl: "/subscription" } })
    .catch(() => undefined);
}
