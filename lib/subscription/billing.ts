import { prisma } from "@/lib/db/prisma";
import { addCycle, classifyChange, isSubscriptionLive, nextPeriod, priceFor, rank, type Cycle } from "./core";
import { accountBusinessId, getPlan, listPlans, logSubscriptionEvent, notifyShop } from "./service";
import { createOrder, fetchPayment, publicKeyId, razorpayConfigured } from "./razorpay";

export class CheckoutError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

/**
 * Starts a payment for a plan. Plan and amount always come from the database — never from the browser.
 */
export async function startCheckout(input: { businessId: string; planSlug: string; cycle: Cycle; email: string }) {
  if (!razorpayConfigured()) throw new CheckoutError("Online payment is not set up yet. Please contact Billo support.", 503);
  const accountId = await accountBusinessId(input.businessId);
  const plan = await getPlan(input.planSlug);
  if (!plan || !plan.isActive) throw new CheckoutError("This plan is not available.", 404);
  if (plan.isFallback) throw new CheckoutError("The Free plan does not need payment.");
  const rupees = priceFor(plan, input.cycle);
  if (!Number.isInteger(rupees) || rupees <= 0) throw new CheckoutError("This plan has no price for that billing cycle.");

  const sub = await prisma.businessSubscription.findUnique({ where: { businessId: accountId } });
  const plans = await listPlans({ includeInactive: true });
  const current = plans.find((p) => p.id === sub?.planId) ?? plans.find((p) => p.isFallback)!;
  const live = sub ? isSubscriptionLive(sub) : false;
  const kind = classifyChange(current, live && sub?.status !== "TRIAL", plan);
  if (kind === "DOWNGRADE") throw new CheckoutError("Use “Change plan” to move to a smaller plan — it starts when your current plan ends.");

  const amountPaise = rupees * 100;
  const order = await createOrder({
    amountPaise,
    receipt: `billo_${accountId.slice(-10)}_${Date.now()}`,
    notes: { businessId: accountId, plan: plan.slug, cycle: input.cycle },
  });
  if (order.amount !== amountPaise) throw new CheckoutError("Payment amount mismatch. Please try again.", 502);

  const payment = await prisma.subscriptionPayment.create({
    data: {
      businessId: accountId,
      subscriptionId: sub?.id ?? null,
      planId: plan.id,
      billingCycle: input.cycle,
      amount: amountPaise,
      gatewayOrderId: order.id,
      createdByEmail: input.email || null,
    },
  });
  const business = await prisma.business.findUnique({ where: { id: accountId }, select: { name: true, phone: true } });
  return {
    keyId: publicKeyId(),
    orderId: order.id,
    amount: amountPaise,
    currency: "INR",
    paymentId: payment.id,
    plan: { slug: plan.slug, name: plan.name },
    cycle: input.cycle,
    kind,
    prefill: { name: business?.name ?? "", email: input.email, contact: business?.phone ?? "" },
  };
}

function receiptNo() {
  const d = new Date();
  return `BILLO-${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
}

/**
 * Marks the order PAID and switches the plan — exactly once per order, even if checkout
 * verification and the webhook both arrive (or a webhook is repeated).
 */
export async function activatePaidOrder(input: { orderId: string; paymentId: string; signature?: string | null; method?: string | null; source: "checkout" | "webhook" }) {
  // Double-check with Razorpay itself: right order, right amount, money captured/authorized.
  const remote = await fetchPayment(input.paymentId);
  const pay = await prisma.subscriptionPayment.findUnique({ where: { gatewayOrderId: input.orderId }, include: { plan: true } });
  if (!pay) throw new CheckoutError("Payment not found.", 404);
  if (remote.order_id !== input.orderId || remote.amount !== pay.amount || remote.currency !== pay.currency) {
    throw new CheckoutError("Payment details do not match this order.", 400);
  }
  if (remote.status !== "captured" && remote.status !== "authorized") {
    throw new CheckoutError("Payment is not complete yet.", 409);
  }
  if (pay.status === "PAID") return { already: true, businessId: pay.businessId };

  const result = await prisma.$transaction(async (tx) => {
    // Idempotency: only the first caller flips CREATED/FAILED → PAID.
    const flipped = await tx.subscriptionPayment.updateMany({
      where: { id: pay.id, status: { not: "PAID" } },
      data: {
        status: "PAID",
        gatewayPaymentId: input.paymentId,
        gatewaySignature: input.signature ?? undefined,
        paymentMethod: input.method ?? remote.method ?? null,
        paidAt: new Date(),
        receiptNumber: receiptNo(),
        failureReason: null,
      },
    });
    if (flipped.count === 0) return { already: true as const };

    const sub = await tx.businessSubscription.findUnique({ where: { businessId: pay.businessId }, include: { plan: true } });
    const plans = await tx.subscriptionPlan.findMany();
    const fallback = plans.find((p) => p.isFallback) ?? plans[0];
    const current = sub?.plan ?? fallback;
    const live = sub ? isSubscriptionLive(sub) : false;
    const kind = classifyChange(
      { ...current, features: {}, limits: {} },
      live && sub?.status !== "TRIAL",
      { ...pay.plan, features: {}, limits: {} }
    );
    const now = new Date();
    const { start, end } = nextPeriod(kind, pay.billingCycle, sub?.endDate ?? null, now);
    const data = {
      planId: pay.planId,
      billingCycle: pay.billingCycle,
      status: "ACTIVE" as const,
      startDate: kind === "RENEW" && sub ? sub.startDate : start,
      endDate: end,
      cancelledAt: null,
      autoRenew: false,
      pendingPlanId: null,
      pendingCycle: null,
      lastReminderDays: null,
      trialEndDate: sub?.status === "TRIAL" ? now : sub?.trialEndDate ?? null,
    };
    const saved = sub
      ? await tx.businessSubscription.update({ where: { id: sub.id }, data })
      : await tx.businessSubscription.create({ data: { businessId: pay.businessId, ...data } });
    await tx.subscriptionPayment.update({ where: { id: pay.id }, data: { subscriptionId: saved.id } });
    await logSubscriptionEvent(tx, {
      businessId: pay.businessId,
      type: kind === "RENEW" ? "RENEWED" : kind === "UPGRADE" ? "UPGRADED" : "ACTIVATED",
      fromPlan: current.slug,
      toPlan: pay.plan.slug,
      fromStatus: sub?.status ?? null,
      toStatus: "ACTIVE",
      reason: `Payment ${input.paymentId} (${input.source})`,
      metadata: { orderId: input.orderId, amount: pay.amount, cycle: pay.billingCycle, endDate: end.toISOString() },
    });
    return { already: false as const, kind, plan: pay.plan.name, end };
  });

  if (!result.already) {
    await notifyShop(
      pay.businessId,
      "Payment successful",
      `Your ${result.plan} plan is active until ${result.end.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })}.`
    );
  }
  return { already: result.already, businessId: pay.businessId };
}

export async function markOrderFailed(orderId: string, reason: string | null) {
  const pay = await prisma.subscriptionPayment.findUnique({ where: { gatewayOrderId: orderId } });
  if (!pay || pay.status !== "CREATED") return;
  const n = await prisma.subscriptionPayment.updateMany({ where: { id: pay.id, status: "CREATED" }, data: { status: "FAILED", failureReason: reason?.slice(0, 300) ?? "Payment failed" } });
  if (n.count) {
    await logSubscriptionEvent(prisma, { businessId: pay.businessId, type: "PAYMENT_FAILED", reason: reason ?? null, metadata: { orderId } });
    await notifyShop(pay.businessId, "Payment failed", "Your plan payment did not go through. No money was taken for the plan — please try again.");
  }
}

/** Move to a smaller plan when the current paid period ends (or right away if nothing is paid). */
export async function scheduleDowngrade(input: { businessId: string; planSlug: string; cycle: Cycle; actorEmail: string }) {
  const accountId = await accountBusinessId(input.businessId);
  const target = await getPlan(input.planSlug);
  if (!target || !target.isActive) throw new CheckoutError("This plan is not available.", 404);
  const sub = await prisma.businessSubscription.findUnique({ where: { businessId: accountId }, include: { plan: true } });
  if (!sub) throw new CheckoutError("You are already on the Free plan.");
  if (rank(target) >= rank({ ...sub.plan })) throw new CheckoutError("That is not a smaller plan. Use Upgrade instead.");
  const live = isSubscriptionLive(sub);
  if (!live || sub.plan.isFallback) {
    await prisma.businessSubscription.update({ where: { id: sub.id }, data: { planId: target.id, status: "ACTIVE", billingCycle: null, endDate: null, pendingPlanId: null } });
    await logSubscriptionEvent(prisma, { businessId: accountId, type: "DOWNGRADED", fromPlan: sub.plan.slug, toPlan: target.slug, actorEmail: input.actorEmail });
    return { effective: new Date() };
  }
  await prisma.businessSubscription.update({ where: { id: sub.id }, data: { pendingPlanId: target.id, pendingCycle: target.isFallback ? null : input.cycle } });
  await logSubscriptionEvent(prisma, {
    businessId: accountId, type: "DOWNGRADE_SCHEDULED", fromPlan: sub.plan.slug, toPlan: target.slug, actorEmail: input.actorEmail,
    reason: `Takes effect on ${sub.endDate?.toISOString() ?? "period end"}`,
  });
  await notifyShop(accountId, "Plan change scheduled", `You will move to ${target.name} when your current plan ends. Your data stays safe.`);
  return { effective: sub.endDate ?? new Date() };
}

export async function cancelSubscription(input: { businessId: string; actorEmail: string; reason?: string; byAdmin?: boolean; immediate?: boolean }) {
  const accountId = await accountBusinessId(input.businessId);
  const sub = await prisma.businessSubscription.findUnique({ where: { businessId: accountId }, include: { plan: true } });
  if (!sub || sub.plan.isFallback) throw new CheckoutError("You are on the Free plan — nothing to cancel.");
  const now = new Date();
  await prisma.businessSubscription.update({
    where: { id: sub.id },
    data: input.immediate
      ? { status: "CANCELLED", cancelledAt: now, endDate: now, autoRenew: false, pendingPlanId: null }
      : { status: "CANCELLED", cancelledAt: now, autoRenew: false, pendingPlanId: null },
  });
  await logSubscriptionEvent(prisma, {
    businessId: accountId, type: input.byAdmin ? "ADMIN_CANCEL" : "CANCELLED", fromPlan: sub.plan.slug, fromStatus: sub.status, toStatus: "CANCELLED",
    reason: input.reason ?? null, actorEmail: input.actorEmail, metadata: { immediate: Boolean(input.immediate) },
  });
  await notifyShop(accountId, "Subscription cancelled", input.immediate ? "Your plan has ended. You are now on the Free plan." : "Your plan will not renew. You keep all features until the end date.");
  return { accessUntil: input.immediate ? now : sub.endDate };
}

/** Admin: put a shop on any plan (no payment), with a reason for the audit log. */
export async function adminAssignPlan(input: { businessId: string; planSlug: string; cycle: Cycle | null; days: number | null; lifetime?: boolean; actorEmail: string; reason: string }) {
  const accountId = await accountBusinessId(input.businessId);
  const plan = await getPlan(input.planSlug);
  if (!plan) throw new CheckoutError("Plan not found.", 404);
  const sub = await prisma.businessSubscription.findUnique({ where: { businessId: accountId }, include: { plan: true } });
  const now = new Date();
  // Lifetime = no end date (never expires until an admin changes it).
  const end = plan.isFallback || input.lifetime ? null : input.days ? new Date(now.getTime() + input.days * 86_400_000) : addCycle(now, input.cycle ?? "MONTHLY");
  const data = { planId: plan.id, status: "ACTIVE" as const, billingCycle: plan.isFallback ? null : input.cycle ?? "MONTHLY", startDate: now, endDate: end, cancelledAt: null, pendingPlanId: null, pendingCycle: null, lastReminderDays: null };
  if (sub) await prisma.businessSubscription.update({ where: { id: sub.id }, data });
  else await prisma.businessSubscription.create({ data: { businessId: accountId, ...data } });
  await logSubscriptionEvent(prisma, { businessId: accountId, type: "ADMIN_ASSIGN", fromPlan: sub?.plan.slug ?? null, toPlan: plan.slug, fromStatus: sub?.status ?? null, toStatus: "ACTIVE", reason: input.reason, actorEmail: input.actorEmail, metadata: { endDate: end?.toISOString() ?? null, lifetime: Boolean(input.lifetime) } });
}

export async function adminExtend(input: { businessId: string; days: number; actorEmail: string; reason: string }) {
  const accountId = await accountBusinessId(input.businessId);
  const sub = await prisma.businessSubscription.findUnique({ where: { businessId: accountId }, include: { plan: true } });
  if (!sub || sub.plan.isFallback) throw new CheckoutError("Shop is on the Free plan — assign a plan instead.");
  const now = new Date();
  const base = sub.endDate && sub.endDate > now ? sub.endDate : now;
  const end = new Date(base.getTime() + input.days * 86_400_000);
  await prisma.businessSubscription.update({
    where: { id: sub.id },
    data: { endDate: end, trialEndDate: sub.status === "TRIAL" ? end : sub.trialEndDate, status: sub.status === "EXPIRED" ? "ACTIVE" : sub.status, lastReminderDays: null },
  });
  await logSubscriptionEvent(prisma, { businessId: accountId, type: "ADMIN_EXTEND", fromPlan: sub.plan.slug, toPlan: sub.plan.slug, reason: input.reason, actorEmail: input.actorEmail, metadata: { days: input.days, endDate: end.toISOString() } });
}
