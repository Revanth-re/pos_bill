import { NextResponse } from "next/server";
import { parseLoginId, phoneEmail } from "@/lib/auth/identity";
import { checkPlanLimit, PlanRestrictionError, planErrorResponse } from "@/lib/subscription/service";
import { ensureKitchenRole } from "@/lib/db/ensureKitchenRole";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { requireSession, UnauthenticatedError } from "@/lib/auth";
import { assertPermission, PermissionError } from "@/lib/permissions";

export async function GET() {
  try {
    const session = await requireSession();
    assertPermission(session.role, "staff.manage");

    const staff = await prisma.staff.findMany({
      where: { businessId: session.businessId },
      include: {
        user: { select: { name: true, email: true } },
        _count: { select: { invoices: true } },
      },
      orderBy: { createdAt: "asc" },
    });

    return NextResponse.json({ staff });
  } catch (err) {
    if (err instanceof PlanRestrictionError) return planErrorResponse(err);
    if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    if (err instanceof PermissionError) return NextResponse.json({ error: "Not permitted" }, { status: 403 });
    console.error(err);
    return NextResponse.json({ error: "Unable to load staff." }, { status: 500 });
  }
}

const staffSchema = z.object({
  name: z.string().min(1).max(80),
  // Mobile number or email — what this staff member will log in with.
  email: z.string().trim().min(1).max(120),
  password: z.string().min(6).max(72),
  role: z.enum(["OWNER", "MANAGER", "CASHIER", "KITCHEN"]),
});

export async function POST(req: Request) {
  try {
    const session = await requireSession();
    assertPermission(session.role, "staff.manage");

    if (parsed0Role(await req.clone().json().catch(() => null)) !== "OWNER") await checkPlanLimit(session.businessId, "maxStaff");
    const parsed = staffSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid staff details", issues: parsed.error.flatten() }, { status: 400 });
    }

    // One mobile number / email = one login, not used anywhere else in Billo.
    const loginId = parseLoginId(parsed.data.email);
    if (!loginId) return NextResponse.json({ error: "Enter a 10-digit mobile number or a valid email." }, { status: 400 });
    const email = loginId.kind === "email" ? loginId.email : phoneEmail(loginId.phone);
    const phone = loginId.kind === "phone" ? loginId.phone : null;
    const existingUser = await prisma.user.findFirst({
      where: { OR: [{ email: { equals: email, mode: "insensitive" } }, ...(phone ? [{ phone }] : [])] },
      select: { id: true },
    });
    if (existingUser) {
      return NextResponse.json(
        { error: `This ${phone ? "mobile number" : "email"} already has a Billo login. Please use a different one for this staff member.` },
        { status: 409 }
      );
    }

    if (parsed.data.role === "KITCHEN") {
      const biz = await prisma.business.findUnique({ where: { id: session.businessId }, select: { kitchenEnabled: true } });
      if (!biz?.kitchenEnabled) return NextResponse.json({ error: "Turn on the Kitchen screen in Settings first to add kitchen staff." }, { status: 400 });
      await ensureKitchenRole();
    }
    const passwordHash = await bcrypt.hash(parsed.data.password, 10);

    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { name: parsed.data.name, email, phone, passwordHash },
      });

      const staff = await tx.staff.create({
        data: { businessId: session.businessId, userId: user.id, role: parsed.data.role },
        include: { user: { select: { name: true, email: true } } },
      });
      // Show the mobile number (not the internal address) for mobile logins.
      if (phone) staff.user.email = phone.replace(/^\+91/, "");

      await tx.auditLog.create({
        data: {
          businessId: session.businessId,
          staffId: session.staffId,
          action: "STAFF_ADDED",
          entity: "Staff",
          entityId: staff.id,
          metadata: { role: parsed.data.role, login: phone ?? email },
        },
      });

      return staff;
    });

    return NextResponse.json({ staff: result }, { status: 201 });
  } catch (err) {
    if (err instanceof PlanRestrictionError) return planErrorResponse(err);
    if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    if (err instanceof PermissionError) return NextResponse.json({ error: "Not permitted" }, { status: 403 });
    if ((err as { code?: string })?.code === "P2002") {
      return NextResponse.json({ error: "This email already has a Billo account. Please use a different email for this staff member." }, { status: 409 });
    }
    console.error(err);
    const msg = String((err as Error)?.message ?? "");
    if (/KITCHEN|StaffRole|invalid input value for enum/i.test(msg)) {
      return NextResponse.json(
        { error: "Kitchen role isn't set up yet. Run: npx prisma generate, then npx prisma migrate deploy, and restart the app." },
        { status: 500 }
      );
    }
    return NextResponse.json({ error: "Unable to add the staff member." }, { status: 500 });
  }
}

/** Owners added as staff don't count toward the staff-login limit. */
function parsed0Role(body: unknown): string | undefined {
  return (body as { role?: string } | null)?.role;
}
