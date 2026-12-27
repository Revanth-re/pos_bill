import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { requireSession } from "@/lib/auth";

const schema = z.object({
  ok: z.boolean(),
  ms: z.number().int().min(0).max(600_000),
  retried: z.boolean().optional(),
  error: z.string().max(200).optional(),
  deviceName: z.string().max(100).nullable().optional(),
  bytes: z.number().int().min(0).max(10_000_000).optional(),
  fast: z.boolean().optional(),
});

/**
 * Failed / slow / retried Bluetooth prints, so Billo support can see printer trouble
 * on Admin → Shop. At most one note per shop per minute.
 */
export async function POST(req: Request) {
  try {
    const session = await requireSession();
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ ok: true });
    const recent = await prisma.auditLog.findFirst({
      where: { businessId: session.businessId, action: "PRINT_ISSUE", createdAt: { gte: new Date(Date.now() - 60_000) } },
      select: { id: true },
    });
    if (!recent) {
      await prisma.auditLog.create({
        data: { businessId: session.businessId, staffId: session.staffId, action: "PRINT_ISSUE", entity: "Printer", entityId: parsed.data.deviceName ?? "bluetooth", metadata: parsed.data },
      });
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: true });
  }
}
