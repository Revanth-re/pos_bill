import { NextResponse } from "next/server";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db/prisma";
import { clearFailedLogins, consumeResetTicket } from "@/lib/auth/security";
import { loginKey, parseLoginId } from "@/lib/auth/identity";

const schema = z.object({
  id: z.string().max(120),
  key: z.string().max(60),
  ticket: z.string().uuid(),
  password: z.string().min(6, "At least 6 characters").max(100),
});

/**
 * POST /api/auth/reset-password { id, key, ticket, password }
 * Step 3 of Forgot password: sets the new password. Needs the one-time ticket from
 * /api/auth/verify-code (given only after the right 6-digit code).
 */
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Check the details." }, { status: 400 });
  const id = parseLoginId(parsed.data.id);
  if (!id) return NextResponse.json({ error: "Start again from Forgot password." }, { status: 400 });
  try {
    const user = await prisma.user.findUnique({ where: { id: parsed.data.key }, select: { id: true, email: true, phone: true } });
    const matches = user && (id.kind === "email" ? user.email === id.email : user.phone === id.phone);
    if (!user || !matches || !(await consumeResetTicket(user.email, parsed.data.ticket))) {
      return NextResponse.json({ error: "This step expired. Please start again from Forgot password." }, { status: 400 });
    }
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(parsed.data.password, 10) } });
    await clearFailedLogins(loginKey(id));
    await clearFailedLogins(user.email);
    if (user.phone) await clearFailedLogins(user.phone);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Couldn't change the password. Please try again." }, { status: 500 });
  }
}
