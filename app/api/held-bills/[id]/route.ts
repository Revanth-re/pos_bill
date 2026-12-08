import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { requireSession, UnauthenticatedError } from "@/lib/auth";
import { assertPermission, PermissionError } from "@/lib/permissions";
import { holdBillSchema } from "@/validations/billing";

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession();
    const { id } = await params;

    await prisma.heldBill.deleteMany({
      where: { id, businessId: session.businessId },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof UnauthenticatedError) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }
    console.error(err);
    return NextResponse.json({ error: "Unable to delete the held bill." }, { status: 500 });
  }
}

// PUT /api/held-bills/:id — save changes to a held bill that was resumed and held
// again (same bill stays in the list, no duplicate copy).
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession();
    assertPermission(session.role, "billing.create");
    const { id } = await params;
    const parsed = holdBillSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: "Invalid hold-bill payload" }, { status: 400 });
    const res = await prisma.heldBill.updateMany({
      where: { id, businessId: session.businessId },
      data: { cartJson: parsed.data, label: parsed.data.label ?? undefined },
    });
    if (res.count === 0) return NextResponse.json({ error: "Held bill not found" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    if (err instanceof PermissionError) return NextResponse.json({ error: "Not permitted" }, { status: 403 });
    console.error(err);
    return NextResponse.json({ error: "Unable to hold the bill." }, { status: 500 });
  }
}
