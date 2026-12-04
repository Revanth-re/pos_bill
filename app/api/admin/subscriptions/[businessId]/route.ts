import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { requireBilloAdmin } from "@/lib/subscription/adminGuard";
import { adminAssignPlan, adminExtend, cancelSubscription } from "@/lib/subscription/billing";
import { accountBusinessId } from "@/lib/subscription/service";
import { subscriptionError } from "@/lib/subscription/http";

export async function GET(_req: Request, { params }: { params: Promise<{ businessId: string }> }) {
  try {
    await requireBilloAdmin();
    const accountId = await accountBusinessId((await params).businessId);
    const [payments, events] = await Promise.all([
      prisma.subscriptionPayment.findMany({ where: { businessId: accountId }, orderBy: { createdAt: "desc" }, take: 30, include: { plan: { select: { name: true } } } }),
      prisma.subscriptionEvent.findMany({ where: { businessId: accountId }, orderBy: { createdAt: "desc" }, take: 40 }),
    ]);
    return NextResponse.json({ payments, events });
  } catch (err) {
    return subscriptionError(err, "Unable to load history.");
  }
}

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("assign"), plan: z.string().min(1), cycle: z.enum(["MONTHLY", "ANNUAL"]).nullable(), days: z.number().int().min(1).max(3660).nullable(), lifetime: z.boolean().optional(), reason: z.string().trim().min(3).max(300) }),
  z.object({ action: z.literal("extend"), days: z.number().int().min(1).max(3660), reason: z.string().trim().min(3).max(300) }),
  z.object({ action: z.literal("cancel"), immediate: z.boolean(), reason: z.string().trim().min(3).max(300) }),
]);

/** Manual plan changes by the Billo team — each one is written to the subscription history with who did it and why. */
export async function POST(req: Request, { params }: { params: Promise<{ businessId: string }> }) {
  try {
    const session = await requireBilloAdmin();
    const { businessId } = await params;
    const exists = await prisma.business.findUnique({ where: { id: businessId }, select: { id: true } });
    if (!exists) return NextResponse.json({ error: "Shop not found" }, { status: 404 });
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Fill all fields, including a reason." }, { status: 400 });
    const d = parsed.data;
    if (d.action === "assign") await adminAssignPlan({ businessId, planSlug: d.plan, cycle: d.cycle, days: d.days, lifetime: d.lifetime, actorEmail: session.email, reason: d.reason });
    else if (d.action === "extend") await adminExtend({ businessId, days: d.days, actorEmail: session.email, reason: d.reason });
    else await cancelSubscription({ businessId, actorEmail: session.email, reason: d.reason, byAdmin: true, immediate: d.immediate });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return subscriptionError(err, "Unable to update the subscription.");
  }
}
