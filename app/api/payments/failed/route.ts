import { SUBSCRIPTIONS_ON, subscriptionsOffResponse } from "@/lib/subscription/flag";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { requireSession } from "@/lib/auth";
import { accountBusinessId } from "@/lib/subscription/service";
import { subscriptionError } from "@/lib/subscription/http";

const schema = z.object({ orderId: z.string().min(5).max(64), reason: z.string().max(300).optional() });

/**
 * Checkout closed or failed in the browser. Only records the reason on our CREATED order —
 * it can never mark anything PAID, and the webhook still wins if money was actually captured.
 */
export async function POST(req: Request) {
  if (!SUBSCRIPTIONS_ON) return subscriptionsOffResponse();
  try {
    const session = await requireSession();
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ ok: true });
    const accountId = await accountBusinessId(session.businessId);
    await prisma.subscriptionPayment.updateMany({
      where: { gatewayOrderId: parsed.data.orderId, businessId: accountId, status: "CREATED" },
      data: { failureReason: parsed.data.reason ?? "Checkout closed" },
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return subscriptionError(err, "Unable to update the payment.");
  }
}
