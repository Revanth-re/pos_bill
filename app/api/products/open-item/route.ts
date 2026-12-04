import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { requireSession, UnauthenticatedError } from "@/lib/auth";
import { assertPermission, PermissionError } from "@/lib/permissions";

/**
 * GET /api/products/open-item — the shop's hidden "Other" item for the ₹ Other button
 * (price typed at billing time). Created on first use; never shown in product lists.
 */
export async function GET() {
  try {
    const session = await requireSession();
    assertPermission(session.role, "billing.create");
    let item = await prisma.product.findFirst({ where: { businessId: session.businessId, openPrice: true }, orderBy: { createdAt: "asc" } });
    if (!item) {
      item = await prisma.product.create({
        data: { businessId: session.businessId, name: "Other", openPrice: true, sellingPrice: 1, gstPercent: 0, trackInventory: false, unit: "pc" },
      });
    } else if (item.status !== "ACTIVE") {
      item = await prisma.product.update({ where: { id: item.id }, data: { status: "ACTIVE" } });
    }
    return NextResponse.json({ product: { id: item.id, name: item.name, gstPercent: Number(item.gstPercent), unit: item.unit } });
  } catch (err) {
    if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    if (err instanceof PermissionError) return NextResponse.json({ error: "Not permitted" }, { status: 403 });
    console.error(err);
    return NextResponse.json({ error: "Unable to load." }, { status: 500 });
  }
}
