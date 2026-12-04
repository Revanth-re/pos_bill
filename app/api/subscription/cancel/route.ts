import { SUBSCRIPTIONS_ON, subscriptionsOffResponse } from "@/lib/subscription/flag";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { cancelSubscription } from "@/lib/subscription/billing";
import { subscriptionError, assertOwner } from "@/lib/subscription/http";

const schema = z.object({ reason: z.string().max(300).optional() });

/** Cancel: the plan stays until its end date, then the shop moves to Free. */
export async function POST(req: Request) {
  if (!SUBSCRIPTIONS_ON) return subscriptionsOffResponse();
  try {
    const session = await requireSession();
    assertOwner(session.role);
    const parsed = schema.safeParse(await req.json().catch(() => ({})));
    const res = await cancelSubscription({ businessId: session.businessId, actorEmail: session.email, reason: parsed.success ? parsed.data.reason : undefined });
    return NextResponse.json({ ok: true, accessUntil: res.accessUntil });
  } catch (err) {
    return subscriptionError(err, "Unable to cancel the subscription.");
  }
}
