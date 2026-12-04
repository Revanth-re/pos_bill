import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { requireBilloAdmin } from "@/lib/subscription/adminGuard";
import { subscriptionError } from "@/lib/subscription/http";

const schema = z.object({
  text: z.string().trim().min(1, "Write a note").max(1000),
  kind: z.enum(["NOTE", "CALL", "ISSUE", "RESOLVED"]).default("NOTE"),
});

/** POST /api/admin/shops/:id/notes — Billo team support note on a shop (call log, issue, fix). Saved in the shop's activity. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireBilloAdmin();
    const { id } = await params;
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid note" }, { status: 400 });
    const shop = await prisma.business.findUnique({ where: { id }, select: { id: true } });
    if (!shop) return NextResponse.json({ error: "Shop not found" }, { status: 404 });
    const note = await prisma.auditLog.create({
      data: { businessId: id, action: "SUPPORT_NOTE", entity: "Support", metadata: { text: parsed.data.text, kind: parsed.data.kind, by: session.name } },
      select: { id: true, createdAt: true },
    });
    return NextResponse.json({ note });
  } catch (err) {
    return subscriptionError(err, "Unable to save the note.");
  }
}
