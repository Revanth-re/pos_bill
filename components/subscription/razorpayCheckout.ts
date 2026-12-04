"use client";

/** Loads Razorpay Checkout and opens it for an order created by /api/subscription/checkout. */
type RazorpayHandlerResponse = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
type RazorpayCtor = new (opts: Record<string, unknown>) => { open(): void; on(ev: string, cb: (r: { error?: { description?: string } }) => void): void };

let loading: Promise<void> | null = null;
function loadScript(): Promise<void> {
  if (typeof window !== "undefined" && (window as unknown as { Razorpay?: unknown }).Razorpay) return Promise.resolve();
  if (loading) return loading;
  loading = new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      loading = null;
      reject(new Error("Could not load the payment window. Check your internet and try again."));
    };
    document.body.appendChild(s);
  });
  return loading;
}

export interface CheckoutOrder {
  keyId: string;
  orderId: string;
  amount: number;
  currency: string;
  plan: { slug: string; name: string };
  cycle: "MONTHLY" | "ANNUAL";
  prefill: { name: string; email: string; contact: string };
}

/** Resolves "paid" only after OUR server verified the payment; "dismissed" / throws otherwise. */
export async function payWithRazorpay(order: CheckoutOrder): Promise<"paid" | "dismissed"> {
  await loadScript();
  const Razorpay = (window as unknown as { Razorpay: RazorpayCtor }).Razorpay;
  return new Promise((resolve, reject) => {
    let settled = false;
    const rz = new Razorpay({
      key: order.keyId,
      order_id: order.orderId,
      amount: order.amount,
      currency: order.currency,
      name: "Billo",
      description: `${order.plan.name} plan · ${order.cycle === "ANNUAL" ? "Annual" : "Monthly"}`,
      prefill: order.prefill,
      theme: { color: "#075E63" },
      handler: async (r: RazorpayHandlerResponse) => {
        try {
          const res = await fetch("/api/payments/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(r) });
          const body = await res.json().catch(() => ({}));
          settled = true;
          if (!res.ok) reject(new Error(body.error ?? "We couldn't confirm the payment yet. It will update automatically in a few minutes."));
          else resolve("paid");
        } catch {
          settled = true;
          reject(new Error("Payment done, but confirmation is pending. It will update automatically in a few minutes."));
        }
      },
      modal: {
        ondismiss: () => {
          if (settled) return;
          settled = true;
          fetch("/api/payments/failed", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orderId: order.orderId, reason: "Checkout closed" }) }).catch(() => {});
          resolve("dismissed");
        },
      },
    });
    rz.on("payment.failed", (r) => {
      fetch("/api/payments/failed", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orderId: order.orderId, reason: r.error?.description ?? "Payment failed" }) }).catch(() => {});
    });
    rz.open();
  });
}
