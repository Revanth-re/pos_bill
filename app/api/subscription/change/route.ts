import { SUBSCRIPTIONS_ON, subscriptionsOffResponse } from "@/lib/subscription/flag";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { scheduleDowngrade } from "@/lib/subscription/billing";
import { subscriptionError, assertOwner } from "@/lib/subscription/http";

const schema = z.object({ plan: z.string().min(1).max(40), cycle: z.enum(["MONTHLY", "ANNUAL"]).default("MONTHLY") });

/** Downgrade: takes effect when the current paid period ends. Nothing is deleted. */
export async function POST(req: Request) {
  if (!SUBSCRIPTIONS_ON) return subscriptionsOffResponse();
  try {
    const session = await requireSession();
    assertOwner(session.role);
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Choose a plan." }, { status: 400 });
    const res = await scheduleDowngrade({ businessId: session.businessId, planSlug: parsed.data.plan, cycle: parsed.data.cycle, actorEmail: session.email });
    return NextResponse.json({ ok: true, effective: res.effective });
  } catch (err) {
    return subscriptionError(err, "Unable to change the plan.");
  }
}
