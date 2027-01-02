import { NextResponse } from "next/server";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db/prisma";
import { requireSession, UnauthenticatedError } from "@/lib/auth";
import { changeLoginMobile, maskedMobile } from "@/lib/auth/changeMobile";
import { overLimit, HOUR } from "@/lib/security/rateLimit";

const schema = z.object({ mobile: z.string().min(10).max(20), password: z.string().min(1).max(100) });

/** PATCH /api/profile/mobile { mobile, password } — change your own login number (needs your password). */
export async function PATCH(req: Request) {
  try {
    const session = await requireSession();
    if (await overLimit(`mobile-change:${session.userId}`, 5, HOUR)) {
      return NextResponse.json({ error: "Too many tries. Please wait an hour." }, { status: 429 });
    }
    const parsed = schema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ error: "Enter the new number and your password." }, { status: 400 });
    const me = await prisma.user.findUnique({ where: { id: session.userId }, select: { passwordHash: true, phone: true } });
    if (!me?.passwordHash || !(await bcrypt.compare(parsed.data.password, me.passwordHash))) {
      return NextResponse.json({ error: "Current password is wrong." }, { status: 400 });
    }
    const r = await changeLoginMobile(session.userId, parsed.data.mobile);
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
    await prisma.auditLog
      .create({
        data: {
          businessId: session.businessId,
          staffId: session.staffId,
          action: "MOBILE_CHANGED",
          entity: "Staff",
          entityId: session.staffId,
          metadata: { from: maskedMobile(me.phone), to: maskedMobile(r.phone) },
        },
      })
      .catch(() => undefined);
    return NextResponse.json({ ok: true, mobile: r.phone.replace(/^\+91/, "") });
  } catch (err) {
    if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    console.error(err);
    return NextResponse.json({ error: "Couldn't change the number. Please try again." }, { status: 500 });
  }
}
