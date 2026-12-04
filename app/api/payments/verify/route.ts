import { SUBSCRIPTIONS_ON, subscriptionsOffResponse } from "@/lib/subscription/flag";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { requireSession } from "@/lib/auth";
import { activatePaidOrder, CheckoutError } from "@/lib/subscription/billing";
import { verifyCheckoutSignature } from "@/lib/subscription/razorpay";
import { accountBusinessId } from "@/lib/subscription/service";
import { subscriptionError, assertOwner } from "@/lib/subscription/http";

const schema = z.object({
  razorpay_order_id: z.string().min(5).max(64),
  razorpay_payment_id: z.string().min(5).max(64),
  razorpay_signature: z.string().min(10).max(256),
});

/** Called after Razorpay checkout. The plan switches ONLY if the signature and Razorpay's own record agree. */
export async function POST(req: Request) {
  if (!SUBSCRIPTIONS_ON) return subscriptionsOffResponse();
  try {
    const session = await requireSession();
    assertOwner(session.role);
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Invalid payment response." }, { status: 400 });
    const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = parsed.data;

    const pay = await prisma.subscriptionPayment.findUnique({ where: { gatewayOrderId: orderId }, select: { businessId: true } });
    if (!pay || pay.businessId !== (await accountBusinessId(session.businessId))) {
      return NextResponse.json({ error: "Payment not found." }, { status: 404 });
    }
    if (!verifyCheckoutSignature(orderId, paymentId, signature)) {
      throw new CheckoutError("Payment verification failed. If money was deducted, it will be confirmed automatically or refunded by Razorpay.", 400);
    }
    const res = await activatePaidOrder({ orderId, paymentId, signature, source: "checkout" });
    return NextResponse.json({ ok: true, already: res.already });
  } catch (err) {
    return subscriptionError(err, "Unable to confirm the payment. We'll confirm it automatically in a few minutes.");
  }
}
