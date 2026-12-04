import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { requireBilloAdmin } from "@/lib/subscription/adminGuard";
import { planInputSchema } from "@/lib/subscription/planInput";
import { subscriptionError } from "@/lib/subscription/http";

/** Edit price / limits / features / visibility. Existing paid periods keep what was paid. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireBilloAdmin();
    const { id } = await params;
    const parsed = planInputSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid plan" }, { status: 400 });
    const plan = await prisma.subscriptionPlan.findUnique({ where: { id } });
    if (!plan) return NextResponse.json({ error: "Plan not found" }, { status: 404 });
    if (plan.isFallback && !parsed.data.isActive) return NextResponse.json({ error: "The Free (fallback) plan can't be disabled." }, { status: 400 });
    if (plan.isFallback && (parsed.data.monthlyPrice > 0 || parsed.data.annualPrice > 0)) return NextResponse.json({ error: "The fallback plan must stay ₹0." }, { status: 400 });
    if (parsed.data.slug !== plan.slug) {
      const clash = await prisma.subscriptionPlan.findUnique({ where: { slug: parsed.data.slug } });
      if (clash) return NextResponse.json({ error: "Another plan already uses this short name." }, { status: 409 });
    }
    const updated = await prisma.$transaction(async (tx) => {
      if (parsed.data.isPopular) await tx.subscriptionPlan.updateMany({ where: { id: { not: id } }, data: { isPopular: false } });
      return tx.subscriptionPlan.update({ where: { id }, data: parsed.data });
    });
    console.info("[admin] plan updated", updated.slug, "by", session.email);
    return NextResponse.json({ plan: updated });
  } catch (err) {
    return subscriptionError(err, "Unable to save the plan.");
  }
}
