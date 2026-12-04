import { SUBSCRIPTIONS_ON, subscriptionsOffResponse } from "@/lib/subscription/flag";
import { NextResponse } from "next/server";
import { getPlan } from "@/lib/subscription/service";
import { annualSaving } from "@/lib/subscription/core";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!SUBSCRIPTIONS_ON) return subscriptionsOffResponse();
  const { id } = await params;
  const plan = await getPlan(id).catch(() => null);
  if (!plan || !plan.isActive) return NextResponse.json({ error: "Plan not found" }, { status: 404 });
  return NextResponse.json({ plan: { ...plan, annualSaving: annualSaving(plan) } });
}
