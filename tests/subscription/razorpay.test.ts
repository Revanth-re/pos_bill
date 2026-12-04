import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyCheckoutSignature, verifyWebhookSignature } from "@/lib/subscription/razorpay";

describe("Razorpay signatures", () => {
  const secret = "test_secret";
  it("accepts the correct checkout signature and rejects a forged one", () => {
    const sig = createHmac("sha256", secret).update("order_1|pay_1").digest("hex");
    expect(verifyCheckoutSignature("order_1", "pay_1", sig, secret)).toBe(true);
    expect(verifyCheckoutSignature("order_1", "pay_2", sig, secret)).toBe(false);
    expect(verifyCheckoutSignature("order_1", "pay_1", "deadbeef", secret)).toBe(false);
  });
  it("never verifies without a secret", () => {
    expect(verifyCheckoutSignature("order_1", "pay_1", "x", "")).toBe(false);
    expect(verifyWebhookSignature("{}", "x", "")).toBe(false);
  });
  it("checks webhook body signatures", () => {
    const body = JSON.stringify({ event: "payment.captured" });
    const sig = createHmac("sha256", "wh").update(body).digest("hex");
    expect(verifyWebhookSignature(body, sig, "wh")).toBe(true);
    expect(verifyWebhookSignature(body + " ", sig, "wh")).toBe(false);
    expect(verifyWebhookSignature(body, null, "wh")).toBe(false);
  });
});
