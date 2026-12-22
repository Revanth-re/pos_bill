import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireSession, UnauthenticatedError } from "@/lib/auth";
import { assertPermission, PermissionError } from "@/lib/permissions";
import { normalizeGridLook } from "@/lib/pos/gridLook";

// Grid view tile look lives in the default printer's existing `config` JSON — no schema change.

export async function GET() {
  try {
    const session = await requireSession();
    const printer = await prisma.printer.findFirst({ where: { businessId: session.businessId, isDefault: true }, select: { config: true } });
    const config = (printer?.config ?? {}) as unknown as { gridLook?: unknown };
    return NextResponse.json({ gridLook: normalizeGridLook(config.gridLook) });
  } catch (err) {
    if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    console.error(err);
    return NextResponse.json({ error: "Unable to load." }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const session = await requireSession();
    assertPermission(session.role, "settings.manage");
    const body = (await req.json().catch(() => ({}))) as { gridLook?: unknown };
    const gridLook = normalizeGridLook(body.gridLook);
    const existing = await prisma.printer.findFirst({ where: { businessId: session.businessId, isDefault: true } });
    const config = { ...((existing?.config ?? {}) as unknown as Record<string, unknown>), gridLook } as unknown as Prisma.InputJsonValue;
    if (existing) {
      await prisma.printer.update({ where: { id: existing.id }, data: { config } });
    } else {
      await prisma.printer.create({ data: { businessId: session.businessId, name: "Default Printer", type: "THERMAL_58MM", isDefault: true, config } });
    }
    return NextResponse.json({ gridLook });
  } catch (err) {
    if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    if (err instanceof PermissionError) return NextResponse.json({ error: "Only the owner can change this." }, { status: 403 });
    console.error(err);
    return NextResponse.json({ error: "Unable to save." }, { status: 500 });
  }
}
