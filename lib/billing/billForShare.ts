import { prisma } from "@/lib/db/prisma";
import { getTokenNumber } from "@/lib/billing/token";
import type { PdfBill } from "@/lib/pdf/invoicePdf";

/** Loads one bill in the shape the PDF / public bill page need. */
export async function loadBill(id: string, businessId?: string) {
  const inv = await prisma.invoice.findFirst({
    where: { id, ...(businessId ? { businessId } : {}) },
    include: {
      items: true,
      payments: true,
      staff: { include: { user: { select: { name: true } } } },
      order: { include: { customer: { select: { name: true } } } },
      business: { select: { name: true, address: true, city: true, phone: true, gstin: true } },
    },
  });
  if (!inv) return null;
  const b = inv.business;
  const bill: PdfBill = {
    invoiceNumber: inv.invoiceNumber,
    tokenNumber: await getTokenNumber(inv.businessId, inv.createdAt),
    createdAt: inv.createdAt,
    status: inv.status,
    cashier: inv.staff.user.name,
    orderType: inv.order.type,
    customerName: inv.order.customer?.name ?? null,
    business: { name: b.name, address: [b.address, b.city, b.phone].filter(Boolean).join(", ") || null, gstin: b.gstin },
    items: inv.items.map((i) => ({ name: i.productName, qty: Number(i.quantity), unitPrice: Number(i.unitPrice), total: Number(i.lineTotal) })),
    subtotal: Number(inv.subtotal),
    discountTotal: Number(inv.discountTotal),
    cgstTotal: Number(inv.cgstTotal),
    sgstTotal: Number(inv.sgstTotal),
    igstTotal: Number(inv.igstTotal),
    grandTotal: Number(inv.grandTotal),
    payments: inv.payments.map((p) => ({ method: p.method, amount: Number(p.amount) })),
  };
  return { bill, staffId: inv.staffId, businessId: inv.businessId };
}

export const pdfFileName = (invoiceNumber: string) => `${invoiceNumber.replace(/[^A-Za-z0-9_-]/g, "_")}.pdf`;
