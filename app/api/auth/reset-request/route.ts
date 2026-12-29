import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { takeRequestStatus } from "@/lib/auth/resetRequests";
import { createResetTicket } from "@/lib/auth/security";

export const dynamic = "force-dynamic";

/**
 * GET /api/auth/reset-request?rid=… — the waiting screen asks every few seconds.
 * Once the Billo team approves: { status: "approved", ticket, key } → "Set new password".
 */
export async function GET(req: Request) {
  const rid = new URL(req.url).searchParams.get("rid") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(rid)) return NextResponse.json({ status: "expired" });
  try {
    const s = await takeRequestStatus(rid);
    if (s.status !== "approved") return NextResponse.json({ status: s.status });
    const user = await prisma.user.findUnique({ where: { id: s.userId }, select: { id: true, email: true } });
    if (!user) return NextResponse.json({ status: "expired" });
    return NextResponse.json({ status: "approved", ticket: await createResetTicket(user.email), key: user.id });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ status: "pending" });
  }
}
