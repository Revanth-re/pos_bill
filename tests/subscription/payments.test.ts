/**
 * Payment → subscription flow with an in-memory database and a fake Razorpay.
 * Covers: DB price is used, duplicate webhooks/verify activate once, failed payments never activate,
 * renew extends, downgrades wait for the period end, expiry falls back to Free.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown> & { id: string };
const db = {
  plans: [] as Row[], subs: [] as Row[], pays: [] as Row[], events: [] as Row[], notes: [] as Row[],
  staff: [] as Row[], businesses: [] as Row[],
};
let seq = 0;
const id = (p: string) => `${p}_${++seq}`;
const match = (r: Row, where: Record<string, unknown> = {}): boolean =>
  Object.entries(where).every(([k, v]) => {
    if (k === "OR") return (v as Record<string, unknown>[]).some((w) => match(r, w));
    if (v && typeof v === "object" && !(v instanceof Date)) {
      const o = v as Record<string, unknown>;
      if ("not" in o) return r[k] !== o.not;
      if ("in" in o) return (o.in as unknown[]).includes(r[k]);
      if ("lte" in o) return r[k] instanceof Date && (r[k] as Date) <= (o.lte as Date);
      return true;
    }
    return r[k] === v;
  });
const withPlan = (r: Row | undefined, inc?: Record<string, unknown>) =>
  r && inc ? { ...r, ...(inc.plan ? { plan: db.plans.find((p) => p.id === r.planId) } : {}), ...(inc.pendingPlan ? { pendingPlan: db.plans.find((p) => p.id === r.pendingPlanId) ?? null } : {}) } : r ?? null;

const client = {
  subscriptionPlan: {
    findMany: async ({ where }: { where?: Record<string, unknown> } = {}) => db.plans.filter((p) => match(p, where)),
    findFirst: async ({ where }: { where: Record<string, unknown> }) => db.plans.find((p) => match(p, where)) ?? null,
  },
  businessSubscription: {
    findUnique: async ({ where, include }: { where: Record<string, unknown>; include?: Record<string, unknown> }) => withPlan(db.subs.find((s) => match(s, where)), include),
    findMany: async ({ where, include }: { where: Record<string, unknown>; include?: Record<string, unknown> }) => db.subs.filter((s) => match(s, where)).map((s) => withPlan(s, include)),
    update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => Object.assign(db.subs.find((s) => s.id === where.id)!, data),
    create: async ({ data }: { data: Record<string, unknown> }) => { const r: Row = { startDate: new Date(), ...data, id: id("sub") }; db.subs.push(r); return r; },
  },
  subscriptionPayment: {
    findUnique: async ({ where, include }: { where: Record<string, unknown>; include?: Record<string, unknown> }) => withPlan(db.pays.find((p) => match(p, where)), include),
    create: async ({ data }: { data: Record<string, unknown> }) => { const r: Row = { status: "CREATED", currency: "INR", ...data, id: id("pay") }; db.pays.push(r); return r; },
    update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => Object.assign(db.pays.find((p) => p.id === where.id)!, data),
    updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => { const rows = db.pays.filter((p) => match(p, where)); rows.forEach((r) => Object.assign(r, data)); return { count: rows.length }; },
  },
  subscriptionEvent: { create: async ({ data }: { data: Record<string, unknown> }) => { db.events.push({ ...data, id: id("evt") }); } },
  notification: { create: async ({ data }: { data: Record<string, unknown> }) => { db.notes.push({ ...data, id: id("n") }); } },
  staff: { findFirst: async ({ where }: { where: Record<string, unknown> }) => db.staff.find((s) => match(s, where)) ?? null },
  business: { findUnique: async ({ where }: { where: { id: string } }) => db.businesses.find((b) => b.id === where.id) ?? null },
  $transaction: async <T,>(fn: (tx: unknown) => Promise<T>) => fn(client),
};
vi.mock("@/lib/db/prisma", () => ({ prisma: client }));

const remote = new Map<string, { id: string; order_id: string; amount: number; currency: string; status: string; method: string }>();
const createOrder = vi.fn(async ({ amountPaise }: { amountPaise: number }) => ({ id: id("order"), amount: amountPaise, currency: "INR", status: "created" }));
vi.mock("@/lib/subscription/razorpay", () => ({
  razorpayConfigured: () => true,
  publicKeyId: () => "rzp_test_key",
  createOrder: (x: { amountPaise: number }) => createOrder(x),
  fetchPayment: async (pid: string) => { const p = remote.get(pid); if (!p) throw new Error("not found"); return p; },
}));

const { startCheckout, activatePaidOrder, markOrderFailed, scheduleDowngrade } = await import("@/lib/subscription/billing");
const { runSubscriptionLifecycle } = await import("@/lib/subscription/lifecycle");
const { getEntitlements } = await import("@/lib/subscription/service");

const plan = (slug: string, monthly: number, annual: number, order: number): Row => ({
  id: `plan_${slug}`, slug, name: slug[0].toUpperCase() + slug.slice(1), description: null, monthlyPrice: monthly, annualPrice: annual, currency: "INR",
  features: { billing: true, advanced_reports: order >= 2 }, limits: { maxProducts: order === 0 ? 50 : null, maxStaff: order >= 2 ? 3 : 0, maxBranches: 1 },
  highlights: [], isActive: true, isPopular: false, isFallback: order === 0, displayOrder: order,
});

beforeEach(() => {
  Object.values(db).forEach((a) => a.splice(0));
  remote.clear();
  createOrder.mockClear();
  db.plans.push(plan("free", 0, 0, 0), plan("starter", 99, 999, 1), plan("pro", 199, 1999, 2), plan("business", 399, 3999, 3));
  db.businesses.push({ id: "shopA", name: "Shop A", phone: "9999999999" }, { id: "shopB", name: "Shop B", phone: null });
  db.staff.push({ id: "st1", businessId: "shopA", userId: "uA", role: "OWNER", createdAt: new Date() }, { id: "st2", businessId: "shopB", userId: "uB", role: "OWNER", createdAt: new Date() });
  db.subs.push({ id: "subA", businessId: "shopA", planId: "plan_free", status: "ACTIVE", billingCycle: null, startDate: new Date(), endDate: null, trialEndDate: null, pendingPlanId: null });
});

async function pay(slug: string, cycle: "MONTHLY" | "ANNUAL" = "MONTHLY", status = "captured") {
  const order = await startCheckout({ businessId: "shopA", planSlug: slug, cycle, email: "a@shop.in" });
  const pid = id("rzp_pay");
  remote.set(pid, { id: pid, order_id: order.orderId, amount: order.amount, currency: "INR", status, method: "upi" });
  return { order, pid };
}

describe("checkout + activation", () => {
  it("uses the plan price from the database (₹199 → 19900 paise)", async () => {
    const { order } = await pay("pro");
    expect(order.amount).toBe(19900);
    expect(createOrder).toHaveBeenCalledWith(expect.objectContaining({ amountPaise: 19900 }));
  });

  it("11. a created-but-unpaid / failed order never activates the plan", async () => {
    const { order } = await pay("pro");
    await markOrderFailed(order.orderId, "Bank declined");
    expect(db.pays[0].status).toBe("FAILED");
    expect((await getEntitlements("shopA")).plan.slug).toBe("free");
  });

  it("rejects activation when Razorpay says the payment is not captured", async () => {
    const { order, pid } = await pay("pro", "MONTHLY", "failed");
    await expect(activatePaidOrder({ orderId: order.orderId, paymentId: pid, source: "checkout" })).rejects.toThrow(/not complete/);
    expect((await getEntitlements("shopA")).plan.slug).toBe("free");
  });

  it("12-13. verify + duplicate webhooks activate exactly once", async () => {
    const { order, pid } = await pay("pro");
    const a = await activatePaidOrder({ orderId: order.orderId, paymentId: pid, source: "checkout" });
    const b = await activatePaidOrder({ orderId: order.orderId, paymentId: pid, source: "webhook" });
    const c = await activatePaidOrder({ orderId: order.orderId, paymentId: pid, source: "webhook" });
    expect([a.already, b.already, c.already]).toEqual([false, true, true]);
    expect(db.subs).toHaveLength(1);
    expect(db.events.filter((e) => e.type === "ACTIVATED")).toHaveLength(1);
    const ent = await getEntitlements("shopA");
    expect(ent.plan.slug).toBe("pro");
    expect(ent.status).toBe("ACTIVE");
  });

  it("rejects a payment whose amount does not match our order", async () => {
    const { order, pid } = await pay("pro");
    remote.get(pid)!.amount = 100;
    await expect(activatePaidOrder({ orderId: order.orderId, paymentId: pid, source: "webhook" })).rejects.toThrow(/do not match/);
  });

  it("8. upgrade Starter → Pro after payment; renew extends the end date", async () => {
    const s = await pay("starter");
    await activatePaidOrder({ orderId: s.order.orderId, paymentId: s.pid, source: "checkout" });
    const p = await pay("pro");
    await activatePaidOrder({ orderId: p.order.orderId, paymentId: p.pid, source: "checkout" });
    expect(db.events.some((e) => e.type === "UPGRADED")).toBe(true);
    const end1 = (db.subs[0].endDate as Date).getTime();
    const r = await pay("pro");
    await activatePaidOrder({ orderId: r.order.orderId, paymentId: r.pid, source: "checkout" });
    expect((db.subs[0].endDate as Date).getTime()).toBeGreaterThan(end1 + 27 * 86_400_000);
  });

  it("a downgrade can't be bought through checkout — it is scheduled for the period end", async () => {
    const b = await pay("business");
    await activatePaidOrder({ orderId: b.order.orderId, paymentId: b.pid, source: "checkout" });
    await expect(startCheckout({ businessId: "shopA", planSlug: "starter", cycle: "MONTHLY", email: "" })).rejects.toThrow(/smaller plan/);
    await scheduleDowngrade({ businessId: "shopA", planSlug: "free", cycle: "MONTHLY", actorEmail: "a@shop.in" });
    expect((await getEntitlements("shopA")).plan.slug).toBe("business"); // still paid till end
    db.subs[0].endDate = new Date(Date.now() - 1000);
    await runSubscriptionLifecycle();
    expect((await getEntitlements("shopA")).plan.slug).toBe("free");
  });

  it("14. lifecycle marks ended plans EXPIRED and keeps the shop on Free", async () => {
    const p = await pay("pro");
    await activatePaidOrder({ orderId: p.order.orderId, paymentId: p.pid, source: "checkout" });
    db.subs[0].endDate = new Date(Date.now() - 1000);
    const res = await runSubscriptionLifecycle();
    expect(res.expired).toBe(1);
    expect(db.subs[0].status).toBe("EXPIRED");
    expect((await getEntitlements("shopA")).plan.slug).toBe("free");
  });

  it("the Free plan cannot be checked out", async () => {
    await expect(startCheckout({ businessId: "shopA", planSlug: "free", cycle: "MONTHLY", email: "" })).rejects.toThrow(/does not need payment/);
  });

  it("17. a shop's subscription is separate from another shop's", async () => {
    const p = await pay("pro");
    await activatePaidOrder({ orderId: p.order.orderId, paymentId: p.pid, source: "checkout" });
    expect((await getEntitlements("shopB")).plan.slug).toBe("free");
  });
});
