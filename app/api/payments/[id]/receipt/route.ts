import { SUBSCRIPTIONS_ON, subscriptionsOffResponse } from "@/lib/subscription/flag";
import { prisma } from "@/lib/db/prisma";
import { requireSession } from "@/lib/auth";
import { accountBusinessId } from "@/lib/subscription/service";
import { isBilloAdmin } from "@/lib/admin";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Printable receipt for a PAID plan payment (Print → Save as PDF). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!SUBSCRIPTIONS_ON) return subscriptionsOffResponse();
  try {
    const session = await requireSession();
    const { id } = await params;
    const pay = await prisma.subscriptionPayment.findUnique({ where: { id }, include: { plan: true, business: true } });
    const allowed = pay && (isBilloAdmin(session.email) || (session.role === "OWNER" && pay.businessId === (await accountBusinessId(session.businessId))));
    if (!pay || !allowed || pay.status !== "PAID") return new Response("Receipt not found", { status: 404 });
    const date = (pay.paidAt ?? pay.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
    const amt = (pay.amount / 100).toLocaleString("en-IN", { style: "currency", currency: "INR" });
    const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Billo receipt ${esc(pay.receiptNumber ?? "")}</title>
<style>body{font-family:system-ui,sans-serif;color:#172020;max-width:560px;margin:32px auto;padding:0 16px}h1{color:#075E63;margin:0}table{width:100%;border-collapse:collapse;margin:20px 0}td{padding:10px 0;border-bottom:1px solid #e5ecea}td:last-child{text-align:right;font-weight:700}.t{font-size:22px}.m{color:#5b6b6b;font-size:13px}button{background:#075E63;color:#fff;border:0;border-radius:10px;padding:12px 18px;font-weight:700}@media print{button{display:none}}</style></head><body>
<h1>Billo</h1><p class="m">Payment receipt · getbillo.in</p>
<table><tr><td>Receipt no.</td><td>${esc(pay.receiptNumber ?? pay.id)}</td></tr><tr><td>Shop</td><td>${esc(pay.business.name)}</td></tr>
<tr><td>Plan</td><td>${esc(pay.plan.name)} (${pay.billingCycle === "ANNUAL" ? "Annual" : "Monthly"})</td></tr><tr><td>Paid on</td><td>${esc(date)}</td></tr>
<tr><td>Method</td><td>${esc((pay.paymentMethod ?? "").toUpperCase() || "Online")}</td></tr><tr><td>Transaction ID</td><td>${esc(pay.gatewayPaymentId ?? "")}</td></tr>
<tr><td class="t">Amount paid</td><td class="t">${esc(amt)}</td></tr></table>
<p class="m">Paid securely via Razorpay. This is a computer-generated receipt.</p><button onclick="print()">Print / Save PDF</button></body></html>`;
    return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store" } });
  } catch {
    return new Response("Please log in to view this receipt.", { status: 401 });
  }
}
