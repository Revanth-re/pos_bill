import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { requireSession, UnauthenticatedError } from "@/lib/auth";
import { assertPermission, PermissionError } from "@/lib/permissions";
import { getStalls } from "@/lib/stalls/server";
import { STALL_COLORS } from "@/lib/stalls/split";


function fail(err: unknown, msg: string) {
  if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (err instanceof PermissionError) return NextResponse.json({ error: "Only the owner can change stalls." }, { status: 403 });
  console.error(err);
  return NextResponse.json({ error: msg }, { status: 500 });
}

/** GET /api/stalls — on/off, the shop's stalls and which category belongs to which stall. */
export async function GET() {
  try {
    const session = await requireSession();
    const [{ enabled, stalls }, categories] = await Promise.all([
      getStalls(session.businessId),
      prisma.category.findMany({ where: { businessId: session.businessId }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true, stallId: true } }),
    ]);
    return NextResponse.json({ enabled, stalls, categories });
  } catch (err) {
    return fail(err, "Unable to load stalls.");
  }
}

const createSchema = z.object({ name: z.string().trim().min(1, "Enter a stall name").max(40), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional() });

/** POST /api/stalls — add a stall. */
export async function POST(req: Request) {
  try {
    const session = await requireSession();
    assertPermission(session.role, "settings.manage");
    const parsed = createSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid stall" }, { status: 400 });
    const count = await prisma.stall.count({ where: { businessId: session.businessId, isActive: true } });
    if (count >= 10) return NextResponse.json({ error: "Up to 10 stalls per shop." }, { status: 400 });
    const dupe = await prisma.stall.findFirst({ where: { businessId: session.businessId, isActive: true, name: { equals: parsed.data.name, mode: "insensitive" } } });
    if (dupe) return NextResponse.json({ error: "A stall with this name already exists." }, { status: 409 });
    const stall = await prisma.stall.create({
      data: { businessId: session.businessId, name: parsed.data.name, color: parsed.data.color ?? STALL_COLORS[count % STALL_COLORS.length], sortOrder: count },
      select: { id: true, name: true, color: true },
    });
    return NextResponse.json({ stall });
  } catch (err) {
    return fail(err, "Unable to add the stall.");
  }
}

const settingsSchema = z.object({ enabled: z.boolean() });

/** PUT /api/stalls — turn the Stalls feature on or off for this shop. */
export async function PUT(req: Request) {
  try {
    const session = await requireSession();
    assertPermission(session.role, "settings.manage");
    const parsed = settingsSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    await prisma.business.update({ where: { id: session.businessId }, data: { stallsEnabled: parsed.data.enabled } });
    return NextResponse.json({ enabled: parsed.data.enabled });
  } catch (err) {
    return fail(err, "Unable to save.");
  }
}
