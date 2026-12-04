import { SUBSCRIPTIONS_ON, subscriptionsOffResponse } from "@/lib/subscription/flag";
import { NextResponse } from "next/server";
import { listPlans } from "@/lib/subscription/service";
import { annualSaving, FEATURE_LABELS } from "@/lib/subscription/core";

/** Public: active plans for the pricing page. */
export async function GET() {
  if (!SUBSCRIPTIONS_ON) return subscriptionsOffResponse();
  try {
    const plans = await listPlans();
    return NextResponse.json(
      { plans: plans.map((p) => ({ ...p, annualSaving: annualSaving(p) })), featureLabels: FEATURE_LABELS },
      { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } }
    );
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Unable to load plans." }, { status: 500 });
  }
}
