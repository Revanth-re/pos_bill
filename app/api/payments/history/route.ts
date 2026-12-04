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
    const payments = await prisma.subscriptionPayment.findMany({
      where: { businessId: accountId },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, gatewayOrderId: true, gatewayPaymentId: true, amount: true, currency: true, status: true, paymentMethod: true, billingCycle: true, paidAt: true, createdAt: true, receiptNumber: true, failureReason: true, plan: { select: { name: true } } },
    });
    return NextResponse.json({ payments });
  } catch (err) {
    return subscriptionError(err, "Unable to load payments.");
  }
}
