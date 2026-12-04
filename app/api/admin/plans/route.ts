import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { requireBilloAdmin } from "@/lib/subscription/adminGuard";
import { planInputSchema } from "@/lib/subscription/planInput";
import { listPlans } from "@/lib/subscription/service";
import { subscriptionError } from "@/lib/subscription/http";

export async function GET() {
  try {
    await requireBilloAdmin();
    return NextResponse.json({ plans: await listPlans({ includeInactive: true }) });
  } catch (err) {
    return subscriptionError(err, "Unable to load plans.");
  }
}

export async function POST(req: Request) {
  try {
    const session = await requireBilloAdmin();
    const parsed = planInputSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid plan" }, { status: 400 });
    const exists = await prisma.subscriptionPlan.findUnique({ where: { slug: parsed.data.slug } });
    if (exists) return NextResponse.json({ error: "A plan with this short name already exists." }, { status: 409 });
    const plan = await prisma.$transaction(async (tx) => {
      if (parsed.data.isPopular) await tx.subscriptionPlan.updateMany({ data: { isPopular: false } });
      return tx.subscriptionPlan.create({ data: parsed.data });
    });
    console.info("[admin] plan created", plan.slug, "by", session.email);
    return NextResponse.json({ plan }, { status: 201 });
  } catch (err) {
    return subscriptionError(err, "Unable to create the plan.");
  }
}
