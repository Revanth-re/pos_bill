import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { requireSession, UnauthenticatedError } from "@/lib/auth";
import { POLICY_VERSION } from "@/lib/legal/privacyPolicy";
import { getAcceptance } from "@/lib/legal/privacyAcceptance";

/** POST /api/privacy/accept — "I accept" on More → Privacy & data policy (saved once per policy version). */
export async function POST() {
  try {
    const session = await requireSession();
    const already = await getAcceptance(session.businessId, session.staffId);
    if (already) return NextResponse.json({ ok: true, at: already.at });
    const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { name: true, phone: true } });
    const row = await prisma.auditLog.create({
      data: {
        businessId: session.businessId,
        staffId: session.staffId,
        action: "PRIVACY_ACCEPTED",
        entity: "Policy",
        entityId: POLICY_VERSION,
        metadata: { version: POLICY_VERSION, name: user?.name ?? session.name, phone: user?.phone ?? "", role: session.role },
      },
      select: { createdAt: true },
    });
    return NextResponse.json({ ok: true, at: row.createdAt });
  } catch (err) {
    if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    console.error(err);
    return NextResponse.json({ error: "Couldn't save. Please try again." }, { status: 500 });
  }
}
