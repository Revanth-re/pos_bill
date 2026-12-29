import { NextResponse } from "next/server";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db/prisma";
import { requireSession, UnauthenticatedError } from "@/lib/auth";
import { isPhoneEmail } from "@/lib/auth/identity";

const schema = z.object({ email: z.string().trim().toLowerCase().email().max(120), password: z.string().min(1).max(100) });

/**
 * PATCH /api/profile/email { email, password } — add an email to a mobile-only account,
 * so "Forgot password" can send a code there. Needs the current password.
 * Changing an existing email is not offered here (support does it).
 */
export async function PATCH(req: Request) {
  try {
    const session = await requireSession();
    const parsed = schema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ error: "Enter a valid email." }, { status: 400 });
    const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { id: true, email: true, passwordHash: true } });
    if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    if (!isPhoneEmail(user.email)) return NextResponse.json({ error: "Your account already has an email." }, { status: 400 });
    if (!user.passwordHash || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) {
      return NextResponse.json({ error: "Wrong password." }, { status: 400 });
    }
    if (isPhoneEmail(parsed.data.email)) return NextResponse.json({ error: "Enter a valid email." }, { status: 400 });
    const taken = await prisma.user.findFirst({ where: { email: { equals: parsed.data.email, mode: "insensitive" } }, select: { id: true } });
    if (taken) return NextResponse.json({ error: "This email is already used by another Billo login." }, { status: 409 });
    await prisma.user.update({ where: { id: user.id }, data: { email: parsed.data.email } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    console.error(err);
    return NextResponse.json({ error: "Couldn't save. Please try again." }, { status: 500 });
  }
}
