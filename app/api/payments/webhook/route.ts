import { SUBSCRIPTIONS_ON, subscriptionsOffResponse } from "@/lib/subscription/flag";
import { NextResponse } from "next/server";
import { activatePaidOrder, markOrderFailed } from "@/lib/subscription/billing";
import { verifyWebhookSignature } from "@/lib/subscription/razorpay";

/**
 * Razorpay webhook (set in Razorpay Dashboard → Webhooks):
 *   URL: https://getbillo.in/api/payments/webhook
 *   Events: payment.captured, payment.failed, order.paid
 * Signature-checked against RAZORPAY_WEBHOOK_SECRET; safe to receive the same event many times.
 */
export async function POST(req: Request) {
  if (!SUBSCRIPTIONS_ON) return subscriptionsOffResponse();
  const raw = await req.text();
  if (!verifyWebhookSignature(raw, req.headers.get("x-razorpay-signature"))) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }
  let body: { event?: string; payload?: { payment?: { entity?: { id: string; order_id: string; method?: string; error_description?: string } } } };
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Bad payload" }, { status: 400 });
  }
  const p = body.payload?.payment?.entity;
  try {
    if (p?.order_id && (body.event === "payment.captured" || body.event === "order.paid" || body.event === "payment.authorized")) {
      await activatePaidOrder({ orderId: p.order_id, paymentId: p.id, method: p.method ?? null, source: "webhook" });
    } else if (p?.order_id && body.event === "payment.failed") {
      await markOrderFailed(p.order_id, p.error_description ?? null);
    }
  } catch (err) {
    // Unknown order (e.g. another product on the same Razorpay account) → acknowledge so Razorpay stops retrying.
    const msg = (err as Error)?.message ?? "";
    if (/not found|do not match/i.test(msg)) return NextResponse.json({ ok: true, ignored: msg });
    console.error("[razorpay webhook]", err);
    return NextResponse.json({ error: "Retry later" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
