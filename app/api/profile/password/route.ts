import { NextResponse } from "next/server";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db/prisma";
import { requireSession, UnauthenticatedError } from "@/lib/auth";
import { clearFailedLogins } from "@/lib/auth/security";
import { isPhoneEmail } from "@/lib/auth/identity";
import { overLimit, HOUR } from "@/lib/security/rateLimit";

const schema = z.object({
  current: z.string().min(1).max(100),
  password: z.string().min(6, "New password must be at least 6 characters").max(72),
});

/**
 * PATCH /api/profile/password { current, password } — anyone logged in (owner, manager,
 * cashier, kitchen) changes their own password. Needs the current password.
 * Returns the login id (mobile number or email) so the app can sign in again with the
 * new password (other phones logged in with the old password are signed out).
 */
export async function PATCH(req: Request) {
  try {
    const session = await requireSession();
    if (await overLimit(`pw-change:${session.userId}`, 10, HOUR)) {
      return NextResponse.json({ error: "Too many tries. Please wait an hour." }, { status: 429 });
    }
    const parsed = schema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Check the passwords." }, { status: 400 });
    const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { id: true, email: true, phone: true, passwordHash: true } });
    if (!user?.passwordHash) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    if (!(await bcrypt.compare(parsed.data.current, user.passwordHash))) {
      return NextResponse.json({ error: "Current password is wrong." }, { status: 400 });
    }
    if (parsed.data.current === parsed.data.password) {
      return NextResponse.json({ error: "New password must be different from the current one." }, { status: 400 });
    }
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(parsed.data.password, 10) } });
    await clearFailedLogins(user.email);
    if (user.phone) await clearFailedLogins(user.phone);
    await prisma.auditLog
      .create({ data: { businessId: session.businessId, staffId: session.staffId, action: "PASSWORD_CHANGED", entity: "Staff", entityId: session.staffId } })
      .catch(() => undefined);
    const loginId = user.phone ? user.phone.replace(/^\+91/, "") : isPhoneEmail(user.email) ? "" : user.email;
    return NextResponse.json({ ok: true, loginId });
  } catch (err) {
    if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    console.error(err);
    return NextResponse.json({ error: "Couldn't change the password. Please try again." }, { status: 500 });
  }
}
