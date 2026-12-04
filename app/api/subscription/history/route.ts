import { SUBSCRIPTIONS_ON, subscriptionsOffResponse } from "@/lib/subscription/flag";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { requireSession } from "@/lib/auth";
import { accountBusinessId } from "@/lib/subscription/service";
import { subscriptionError, assertOwner } from "@/lib/subscription/http";

export async function GET() {
  if (!SUBSCRIPTIONS_ON) return subscriptionsOffResponse();
  try {
    const session = await requireSession();
    assertOwner(session.role);
    const accountId = await accountBusinessId(session.businessId);
    const events = await prisma.subscriptionEvent.findMany({ where: { businessId: accountId }, orderBy: { createdAt: "desc" }, take: 50 });
    return NextResponse.json({ events });
  } catch (err) {
    return subscriptionError(err, "Unable to load plan history.");
  }
}
