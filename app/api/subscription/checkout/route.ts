import { SUBSCRIPTIONS_ON, subscriptionsOffResponse } from "@/lib/subscription/flag";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { startCheckout } from "@/lib/subscription/billing";
import { subscriptionError, assertOwner } from "@/lib/subscription/http";

const schema = z.object({ plan: z.string().min(1).max(40), cycle: z.enum(["MONTHLY", "ANNUAL"]) });

/** Creates a Razorpay order for NEW / RENEW / UPGRADE. Used for upgrade and renew too. */
export async function POST(req: Request) {
  if (!SUBSCRIPTIONS_ON) return subscriptionsOffResponse();
  try {
    const session = await requireSession();
    assertOwner(session.role);
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Choose a plan and billing cycle." }, { status: 400 });
    const order = await startCheckout({ businessId: session.businessId, planSlug: parsed.data.plan, cycle: parsed.data.cycle, email: session.email });
    return NextResponse.json(order);
  } catch (err) {
    return subscriptionError(err, "Unable to start the payment. Please try again.");
  }
}
