import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { requireBilloAdmin } from "@/lib/subscription/adminGuard";
import { UnauthenticatedError } from "@/lib/auth";
import { PermissionError } from "@/lib/permissions";
import { decideResetRequest, listResetRequests } from "@/lib/auth/resetRequests";
import { shownEmail } from "@/lib/auth/identity";

export const dynamic = "force-dynamic";

function fail(err: unknown) {
  if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (err instanceof PermissionError) return NextResponse.json({ error: "Not found" }, { status: 404 });
  console.error(err);
  return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
}

/** GET — open password reset requests (Billo team only). */
export async function GET() {
  try {
    await requireBilloAdmin();
    const reqs = await listResetRequests();
    const users = await prisma.user.findMany({
      where: { id: { in: reqs.map((r) => r.userId) } },
      select: { id: true, name: true, email: true, phone: true, staff: { where: { status: "ACTIVE" }, take: 1, select: { role: true, business: { select: { id: true, name: true } } } } },
    });
    const byId = new Map(users.map((u) => [u.id, u]));
    return NextResponse.json({
      requests: reqs
        .filter((r) => byId.has(r.userId))
        .map((r) => {
          const u = byId.get(r.userId)!;
          return {
            rid: r.rid,
            requestedAt: r.requestedAt,
            name: u.name,
            phone: u.phone,
            email: shownEmail(u.email),
            shop: u.staff[0]?.business.name ?? "",
            shopId: u.staff[0]?.business.id ?? "",
            role: u.staff[0]?.role ?? "",
          };
        }),
    });
  } catch (err) {
    return fail(err);
  }
}

/** POST { rid, approve } — approve or reject a request. */
export async function POST(req: Request) {
  try {
    const session = await requireBilloAdmin();
    const parsed = z.object({ rid: z.string().uuid(), approve: z.boolean() }).safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });
    const userId = await decideResetRequest(parsed.data.rid, parsed.data.approve);
    if (!userId) return NextResponse.json({ error: "This request expired or was already handled." }, { status: 404 });
    const staff = await prisma.staff.findFirst({ where: { userId }, select: { businessId: true } });
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
    if (staff) {
      await prisma.auditLog.create({
        data: {
          businessId: staff.businessId,
          action: "SUPPORT_NOTE",
          entity: "Support",
          metadata: { kind: "PASSWORD", text: `Password reset ${parsed.data.approve ? "approved" : "rejected"} for ${user?.name ?? "user"}`, by: session.name },
        },
      });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return fail(err);
  }
}
