import { NextResponse } from "next/server";
import { overLimit, clientIp, MINUTE } from "@/lib/security/rateLimit";
import { renderInvoicePdf } from "@/lib/pdf/invoicePdf";
import { loadBill, pdfFileName } from "@/lib/billing/billForShare";
import { readBillShareCode } from "@/lib/billing/shareLink";

export const runtime = "nodejs";

/** Public PDF of a shared bill (link sent to the customer on WhatsApp). */
export async function GET(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params;
  // Making a PDF is heavy: max 30 per 10 minutes from one internet address.
  if (await overLimit(`billpdf:${clientIp(req)}`, 30, 10 * MINUTE)) {
    return NextResponse.json({ error: "Too many downloads. Please try again in a few minutes." }, { status: 429 });
  }
  const id = readBillShareCode(code);
  const found = id ? await loadBill(id) : null;
  if (!found) return NextResponse.json({ error: "Bill not found." }, { status: 404 });
  const pdf = await renderInvoicePdf(found.bill);
  const inline = new URL(req.url).searchParams.get("view") === "1";
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${pdfFileName(found.bill.invoiceNumber)}"`,
      "Cache-Control": "private, max-age=300",
      "X-Robots-Tag": "noindex",
    },
  });
}
