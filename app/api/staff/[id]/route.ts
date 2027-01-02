import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { requireSession, UnauthenticatedError } from "@/lib/auth";
import { assertPermission, PermissionError } from "@/lib/permissions";
import bcrypt from "bcryptjs";
import { clearFailedLogins } from "@/lib/auth/security";
import { changeLoginMobile, maskedMobile } from "@/lib/auth/changeMobile";
import { ensureKitchenRole } from "@/lib/db/ensureKitchenRole";
import { checkPlanLimit, PlanRestrictionError, planErrorResponse } from "@/lib/subscription/service";

const updateSchema = z.object({
  role: z.enum(["OWNER", "MANAGER", "CASHIER", "KITCHEN"]).optional(),
  status: z.enum(["ACTIVE", "DISABLED"]).optional(),
  /** Owner/manager sets a new password for this staff member (e.g. they forgot it). */
  password: z.string().min(6).max(100).optional(),
  /** Owner/manager changes the mobile number this staff member logs in with. */
  mobile: z.string().min(10).max(20).optional(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession();
    assertPermission(session.role, "staff.manage");
    const { id } = await params;

    const parsed = updateSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: "Invalid update" }, { status: 400 });

    const target = await prisma.staff.findFirst({ where: { id, businessId: session.businessId }, include: { user: { select: { id: true, email: true, phone: true } } } });
    if (!target) return NextResponse.json({ error: "Staff member not found" }, { status: 404 });

    // Login number change: never another owner's (they change it themselves in Profile).
    if (parsed.data.mobile) {
      if (target.role === "OWNER" && target.id !== session.staffId) {
        return NextResponse.json({ error: "Only that owner can change their own number." }, { status: 403 });
      }
      const r = await changeLoginMobile(target.user.id, parsed.data.mobile);
      if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
      await prisma.auditLog.create({
        data: {
          businessId: session.businessId,
          staffId: session.staffId,
          action: "STAFF_MOBILE_CHANGED",
          entity: "Staff",
          entityId: target.id,
          metadata: { from: maskedMobile(target.user.phone), to: maskedMobile(r.phone) },
        },
      });
      if (!parsed.data.role && !parsed.data.status && !parsed.data.password) return NextResponse.json({ ok: true, mobile: r.phone.replace(/^\+91/, "") });
    }

    // Password reset: never another owner's (only your own).
    if (parsed.data.password) {
      if (target.role === "OWNER" && target.id !== session.staffId) {
        return NextResponse.json({ error: "Only that owner can change their own password." }, { status: 403 });
      }
      await prisma.user.update({ where: { id: target.user.id }, data: { passwordHash: await bcrypt.hash(parsed.data.password, 10) } });
      await clearFailedLogins(target.user.email);
      if (target.user.phone) await clearFailedLogins(target.user.phone);
      await prisma.auditLog.create({
        data: { businessId: session.businessId, staffId: session.staffId, action: "STAFF_PASSWORD_RESET", entity: "Staff", entityId: target.id },
      });
      if (!parsed.data.role && !parsed.data.status) return NextResponse.json({ ok: true });
    }
    if (parsed.data.role === "KITCHEN") {
      const biz = await prisma.business.findUnique({ where: { id: session.businessId }, select: { kitchenEnabled: true } });
      if (!biz?.kitchenEnabled) return NextResponse.json({ error: "Turn on the Kitchen screen in Settings first." }, { status: 400 });
      await ensureKitchenRole();
    }
    const updates = { role: parsed.data.role, status: parsed.data.status };

    // Turning someone into an active (non-owner) staff login uses one staff slot of the plan.
    const nextRole = parsed.data.role ?? target.role;
    const nextStatus = parsed.data.status ?? target.status;
    const countedBefore = target.status === "ACTIVE" && target.role !== "OWNER";
    if (!countedBefore && nextStatus === "ACTIVE" && nextRole !== "OWNER") await checkPlanLimit(session.businessId, "maxStaff");

    // Guard: never allow the business to end up with zero active owners.
    const demotingOwner =
      target.role === "OWNER" && ((parsed.data.role && parsed.data.role !== "OWNER") || parsed.data.status === "DISABLED");
    if (demotingOwner) {
      const activeOwners = await prisma.staff.count({
        where: { businessId: session.businessId, role: "OWNER", status: "ACTIVE" },
      });
      if (activeOwners <= 1) {
        return NextResponse.json({ error: "A business must have at least one active owner." }, { status: 422 });
      }
    }

    const staff = await prisma.staff.update({
      where: { id },
      data: updates,
      include: { user: { select: { name: true, email: true } } },
    });

    return NextResponse.json({ staff });
  } catch (err) {
    if (err instanceof PlanRestrictionError) return planErrorResponse(err);
    if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    if (err instanceof PermissionError) return NextResponse.json({ error: "Not permitted" }, { status: 403 });
    console.error(err);
    return NextResponse.json({ error: "Unable to update the staff member." }, { status: 500 });
  }
}
