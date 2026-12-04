import { describe, expect, it } from "vitest";
import {
  addCycle, classifyChange, downgradeImpact, effectivePlan, hasFeature, isSubscriptionLive, nextPeriod,
  reminderDue, suggestPlan, withinLimit, historyStartFor, planHint, type PlanLike, type SubLike,
} from "@/lib/subscription/core";

const F = (on: string[]) => Object.fromEntries(["billing", "gst_billing", "expenses", "advanced_reports", "multi_branch"].map((k) => [k, on.includes(k)]));
const free: PlanLike = { id: "f", slug: "free", name: "Free", monthlyPrice: 0, annualPrice: 0, features: F(["billing"]), limits: { maxProducts: 50, maxStaff: 0, maxBranches: 1 }, isFallback: true, displayOrder: 0 };
const starter: PlanLike = { id: "s", slug: "starter", name: "Starter", monthlyPrice: 99, annualPrice: 999, features: F(["billing", "gst_billing"]), limits: { maxProducts: 500, maxStaff: 0, maxBranches: 1 }, displayOrder: 1 };
const pro: PlanLike = { id: "p", slug: "pro", name: "Pro", monthlyPrice: 199, annualPrice: 1999, features: F(["billing", "gst_billing", "expenses", "advanced_reports"]), limits: { maxProducts: null, maxStaff: 3, maxBranches: 1 }, displayOrder: 2 };
const business: PlanLike = { id: "b", slug: "business", name: "Business", monthlyPrice: 399, annualPrice: 3999, features: F(["billing", "gst_billing", "expenses", "advanced_reports", "multi_branch"]), limits: { maxProducts: null, maxStaff: 10, maxBranches: 3 }, displayOrder: 3 };
const plans = [free, starter, pro, business];
const now = new Date("2026-12-03T10:00:00Z");
const sub = (p: Partial<SubLike>): SubLike => ({ planId: "p", status: "ACTIVE", billingCycle: "MONTHLY", endDate: new Date("2027-01-03T10:00:00Z"), trialEndDate: null, ...p });

describe("effective plan", () => {
  it("1. a new shop without a subscription is on Free", () => {
    expect(effectivePlan(null, plans, now).slug).toBe("free");
  });
  it("12. an active paid subscription gives its plan", () => {
    expect(effectivePlan(sub({}), plans, now).slug).toBe("pro");
  });
  it("14. an expired paid plan falls back to Free", () => {
    expect(effectivePlan(sub({ endDate: new Date("2026-12-01T00:00:00Z") }), plans, now).slug).toBe("free");
  });
  it("15. a cancelled plan keeps access until its end date", () => {
    const s = sub({ status: "CANCELLED" });
    expect(isSubscriptionLive(s, now)).toBe(true);
    expect(effectivePlan(s, plans, new Date("2027-01-04T00:00:00Z")).slug).toBe("free");
  });
  it("existing shops' 3-month Business trial works until the trial end", () => {
    const t = sub({ planId: "b", status: "TRIAL", billingCycle: null, trialEndDate: new Date("2027-03-02T18:30:00Z"), endDate: new Date("2027-03-02T18:30:00Z") });
    expect(effectivePlan(t, plans, now).slug).toBe("business");
    expect(effectivePlan(t, plans, new Date("2027-03-03T00:00:00Z")).slug).toBe("free");
  });
  it("EXPIRED / PENDING statuses never give paid access", () => {
    expect(isSubscriptionLive(sub({ status: "EXPIRED" }), now)).toBe(false);
    expect(isSubscriptionLive(sub({ status: "PENDING" }), now)).toBe(false);
  });
});

describe("limits and features", () => {
  it("3. Free shop with 50 products cannot add the 51st", () => {
    expect(withinLimit(free, "maxProducts", 49)).toBe(true);
    expect(withinLimit(free, "maxProducts", 50)).toBe(false);
    expect(suggestPlan(plans, { limit: "maxProducts", usage: 50 })?.slug).toBe("starter");
  });
  it("4. Starter has GST billing, but not advanced reports", () => {
    expect(hasFeature(starter, "gst_billing")).toBe(true);
    expect(hasFeature(starter, "advanced_reports")).toBe(false);
    expect(suggestPlan(plans, { feature: "advanced_reports" })?.slug).toBe("pro");
  });
  it("5. Pro allows 3 staff, blocks the 4th and suggests Business", () => {
    expect(withinLimit(pro, "maxStaff", 2)).toBe(true);
    expect(withinLimit(pro, "maxStaff", 3)).toBe(false);
    expect(suggestPlan(plans, { limit: "maxStaff", usage: 3 })?.slug).toBe("business");
  });
  it("6. Business allows 3 branches and has no bigger plan for a 4th", () => {
    expect(withinLimit(business, "maxBranches", 2)).toBe(true);
    expect(withinLimit(business, "maxBranches", 3)).toBe(false);
    expect(suggestPlan(plans, { limit: "maxBranches", usage: 3 })).toBeNull();
  });
  it("null limit means unlimited", () => {
    expect(withinLimit(pro, "maxProducts", 1_000_000)).toBe(true);
  });
  it("20. plans are data: changing a limit changes the rule with no code change", () => {
    const edited = { ...free, limits: { ...free.limits, maxProducts: 80 } };
    expect(withinLimit(edited, "maxProducts", 60)).toBe(true);
  });
});

describe("upgrades, renewals and downgrades", () => {
  it("7-9. moving up is an UPGRADE", () => {
    expect(classifyChange(free, true, starter)).toBe("NEW");
    expect(classifyChange(starter, true, pro)).toBe("UPGRADE");
    expect(classifyChange(pro, true, business)).toBe("UPGRADE");
  });
  it("same plan is a RENEW and extends from the current end date", () => {
    expect(classifyChange(pro, true, pro)).toBe("RENEW");
    const end = new Date("2027-01-03T10:00:00Z");
    expect(nextPeriod("RENEW", "MONTHLY", end, now).end.toISOString()).toBe("2027-02-03T10:00:00.000Z");
  });
  it("upgrade starts today", () => {
    expect(nextPeriod("UPGRADE", "ANNUAL", new Date("2027-01-03T10:00:00Z"), now).end.toISOString()).toBe("2027-12-03T10:00:00.000Z");
  });
  it("10. downgrade lists lost features and over-limit usage, without deleting anything", () => {
    expect(classifyChange(business, true, pro)).toBe("DOWNGRADE");
    const impact = downgradeImpact(business, pro, { maxProducts: 300, maxStaff: 6, maxBranches: 2 });
    expect(impact.lostFeatures).toEqual(["multi_branch"]);
    expect(impact.overLimits.map((o) => o.key)).toEqual(["maxStaff", "maxBranches"]);
  });
  it("month end dates are clamped (31 Jan + 1 month = 28 Feb)", () => {
    expect(addCycle(new Date("2027-01-31T05:00:00Z"), "MONTHLY").toISOString()).toBe("2027-02-28T05:00:00.000Z");
  });
});

describe("expiry reminders", () => {
  const end = new Date("2026-12-10T10:00:00Z");
  it("sends 7, 3 and 0 day reminders once each", () => {
    expect(reminderDue(end, null, now)).toBe(7);
    expect(reminderDue(end, 7, now)).toBeNull();
    expect(reminderDue(end, 7, new Date("2026-12-07T10:00:00Z"))).toBe(3);
    expect(reminderDue(end, 3, new Date("2026-12-10T09:00:00Z"))).toBe(0);
    expect(reminderDue(end, 0, new Date("2026-12-10T09:00:00Z"))).toBeNull();
  });
  it("no reminder when far away", () => {
    expect(reminderDue(new Date("2027-02-01T00:00:00Z"), null, now)).toBeNull();
  });
});

describe("plans v2: stalls, history, hints", () => {
  const free = { limits: { maxProducts: 10, maxStaff: 0, maxStalls: 0, historyDays: 7 } };
  const starter = { limits: { maxProducts: 50, maxStaff: 2, maxStalls: 3, historyDays: 90 } };
  const pro = { limits: { maxProducts: null, maxStaff: 10, maxStalls: null, historyDays: null } };
  it("Free has no stalls, Starter 3, Pro unlimited", () => {
    expect(withinLimit(free, "maxStalls", 0)).toBe(false);
    expect(withinLimit(starter, "maxStalls", 2)).toBe(true);
    expect(withinLimit(starter, "maxStalls", 3)).toBe(false);
    expect(withinLimit(pro, "maxStalls", 50)).toBe(true);
  });
  it("history start: Free = 7 India days incl. today, Pro = no limit", () => {
    const now = new Date("2026-12-04T10:00:00Z"); // 3:30 pm IST, 4 Dec
    expect(historyStartFor(free, now)?.toISOString()).toBe("2026-11-27T18:30:00.000Z"); // 28 Nov 00:00 IST
    expect(historyStartFor(pro, now)).toBeNull();
  });
  it("one-line plan hint", () => {
    expect(planHint(starter)).toBe("50 products · 3 stalls · 2 staff logins");
    expect(planHint(pro)).toBe("Unlimited products · unlimited stalls · 10 staff logins");
    expect(planHint(free)).toBe("10 products");
  });
});
