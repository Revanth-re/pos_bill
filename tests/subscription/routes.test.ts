import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const activate = vi.fn(async () => ({ already: false, businessId: "shopA" }));
const failed = vi.fn(async () => {});
vi.mock("@/lib/subscription/billing", async (orig) => ({ ...(await orig<object>()), activatePaidOrder: activate, markOrderFailed: failed }));
let session = { userId: "uB", staffId: "s2", businessId: "shopB", role: "OWNER", name: "B", email: "b@shop.in" };
vi.mock("@/lib/auth", () => ({
  requireSession: async () => session,
  UnauthenticatedError: class extends Error {},
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    subscriptionPayment: { findUnique: async () => ({ businessId: "shopA" }) },
    staff: { findFirst: async ({ where }: { where: { businessId?: string } }) => (where.businessId ? { userId: where.businessId === "shopA" ? "uA" : "uB", businessId: where.businessId } : null) },
  },
}));

process.env.RAZORPAY_WEBHOOK_SECRET = "whsec";
process.env.RAZORPAY_KEY_SECRET = "keysec";
const webhook = await import("@/app/api/payments/webhook/route");
const verify = await import("@/app/api/payments/verify/route");

const signed = (body: object) => {
  const raw = JSON.stringify(body);
  return new Request("http://x/api/payments/webhook", { method: "POST", body: raw, headers: { "x-razorpay-signature": createHmac("sha256", "whsec").update(raw).digest("hex") } });
};

beforeEach(() => {
  activate.mockClear();
  failed.mockClear();
  session = { userId: "uB", staffId: "s2", businessId: "shopB", role: "OWNER", name: "B", email: "b@shop.in" };
});

describe("webhook", () => {
  it("rejects a bad signature", async () => {
    const res = await webhook.POST(new Request("http://x", { method: "POST", body: "{}", headers: { "x-razorpay-signature": "nope" } }));
    expect(res.status).toBe(400);
    expect(activate).not.toHaveBeenCalled();
  });
  it("activates on payment.captured and records payment.failed", async () => {
    const ok = await webhook.POST(signed({ event: "payment.captured", payload: { payment: { entity: { id: "pay_1", order_id: "order_1", method: "upi" } } } }));
    expect(ok.status).toBe(200);
    expect(activate).toHaveBeenCalledWith(expect.objectContaining({ orderId: "order_1", paymentId: "pay_1", source: "webhook" }));
    await webhook.POST(signed({ event: "payment.failed", payload: { payment: { entity: { id: "pay_2", order_id: "order_2", error_description: "declined" } } } }));
    expect(failed).toHaveBeenCalledWith("order_2", "declined");
  });
});

describe("verify", () => {
  const body = (sig: string) => new Request("http://x", { method: "POST", body: JSON.stringify({ razorpay_order_id: "order_1", razorpay_payment_id: "pay_1", razorpay_signature: sig }) });
  const goodSig = createHmac("sha256", "keysec").update("order_1|pay_1").digest("hex");

  it("17. another shop's owner cannot confirm this shop's order", async () => {
    const res = await verify.POST(body(goodSig));
    expect(res.status).toBe(404);
    expect(activate).not.toHaveBeenCalled();
  });
  it("16. a cashier cannot confirm payments", async () => {
    session = { ...session, businessId: "shopA", userId: "uA", role: "CASHIER" };
    const res = await verify.POST(body(goodSig));
    expect(res.status).toBe(403);
  });
  it("rejects a forged signature even for the right shop", async () => {
    session = { ...session, businessId: "shopA", userId: "uA" };
    const res = await verify.POST(body("a".repeat(64)));
    expect(res.status).toBe(400);
    expect(activate).not.toHaveBeenCalled();
  });
  it("activates with a valid signature for the right shop", async () => {
    session = { ...session, businessId: "shopA", userId: "uA" };
    const res = await verify.POST(body(goodSig));
    expect(res.status).toBe(200);
    expect(activate).toHaveBeenCalledTimes(1);
  });
});
