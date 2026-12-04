import { SUBSCRIPTIONS_ON, subscriptionsOffResponse } from "@/lib/subscription/flag";
import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { getEntitlements, getUsage, listPlans } from "@/lib/subscription/service";
import { razorpayConfigured } from "@/lib/subscription/razorpay";
import { subscriptionError } from "@/lib/subscription/http";

/** The shop's real plan, status, dates and usage — never dummy data. */
export async function GET() {
  if (!SUBSCRIPTIONS_ON) return subscriptionsOffResponse();
  try {
    const session = await requireSession();
    const [ent, usage, plans] = await Promise.all([getEntitlements(session.businessId), getUsage(session.businessId), listPlans()]);
    return NextResponse.json(
      { ...ent, usage, plans, isOwner: session.role === "OWNER", paymentsEnabled: razorpayConfigured(), fetchedAt: new Date().toISOString() },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return subscriptionError(err, "Unable to load your plan.");
  }
}
