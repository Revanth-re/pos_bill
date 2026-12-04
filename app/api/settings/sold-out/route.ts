import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { requireSession, UnauthenticatedError } from "@/lib/auth";
import { assertPermission, PermissionError } from "@/lib/permissions";
import { normalizeSoldOut } from "@/lib/pos/soldOut";

// "Sold out today" ids live in the default printer's config JSON (next to billFormat / topItems) — no schema change.

export async function GET() {
  try {
    const session = await requireSession();
    const printer = await prisma.printer.findFirst({ where: { businessId: session.businessId, isDefault: true }, select: { config: true } });
    return NextResponse.json({ soldOut: normalizeSoldOut((printer?.config as { soldOut?: unknown } | null)?.soldOut) });
  } catch (err) {
    if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    console.error(err);
    return NextResponse.json({ error: "Unable to load." }, { status: 500 });
  }
}

const body = z.object({ productId: z.string().min(1).max(40), soldOut: z.boolean() });

export async function POST(req: Request) {
  try {
    const session = await requireSession();
    assertPermission(session.role, "billing.create");
    const parsed = body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    const existing = await prisma.printer.findFirst({ where: { businessId: session.businessId, isDefault: true } });
    const cfg = (existing?.config ?? {}) as unknown as Record<string, unknown>;
    const cur = normalizeSoldOut(cfg.soldOut);
    const ids = parsed.data.soldOut ? [...new Set([...cur.ids, parsed.data.productId])] : cur.ids.filter((x) => x !== parsed.data.productId);
    const soldOut = { day: cur.day, ids };
    const config = { ...cfg, soldOut } as unknown as Prisma.InputJsonValue;
    if (existing) await prisma.printer.update({ where: { id: existing.id }, data: { config } });
    else await prisma.printer.create({ data: { businessId: session.businessId, name: "Default Printer", type: "THERMAL_58MM", isDefault: true, config } });
    return NextResponse.json({ soldOut });
  } catch (err) {
    if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    if (err instanceof PermissionError) return NextResponse.json({ error: "Not permitted" }, { status: 403 });
    console.error(err);
    return NextResponse.json({ error: "Unable to save." }, { status: 500 });
  }
}
