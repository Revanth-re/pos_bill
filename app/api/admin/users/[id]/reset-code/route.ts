import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { requireBilloAdmin } from "@/lib/subscription/adminGuard";
import { UnauthenticatedError } from "@/lib/auth";
import { PermissionError } from "@/lib/permissions";
import { createResetOtp } from "@/lib/auth/security";

/**
 * POST /api/admin/users/:id/reset-code — Billo team only.
 * For owners who forgot their password and have no email: they WhatsApp support from their
 * login number, the team checks the number matches, makes a code here (valid 30 min) and
 * sends it back. The person types it on Forgot password → I have a code.
 */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireBilloAdmin();
    const { id } = await params;
    const user = await prisma.user.findUnique({ where: { id }, select: { id: true, email: true, name: true, phone: true } });
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });
    const code = await createResetOtp(user.email, 30 * 60 * 1000);
    if (!code) return NextResponse.json({ error: "3 codes were made in the last 15 minutes. Wait a bit." }, { status: 429 });
    const staff = await prisma.staff.findFirst({ where: { userId: user.id }, select: { businessId: true } });
    if (staff) {
      await prisma.auditLog.create({
        data: { businessId: staff.businessId, action: "SUPPORT_NOTE", entity: "Support", metadata: { kind: "PASSWORD", text: `Reset code made for ${user.name}`, by: session.name } },
      });
    }
    return NextResponse.json({ code, minutes: 30, phone: user.phone });
  } catch (err) {
    if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    if (err instanceof PermissionError) return NextResponse.json({ error: "Not found" }, { status: 404 });
    console.error(err);
    return NextResponse.json({ error: "Couldn't make a code." }, { status: 500 });
  }
}
