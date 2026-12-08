import type { ReceiptData } from "./types";

const inr = (n: number) => `₹${Number.isInteger(n) ? n : n.toFixed(2)}`;
const METHOD: Record<string, string> = { CASH: "Cash", UPI: "UPI", CARD: "Card", CREDIT: "Credit" };

/** WhatsApp text of a bill (kept short so the wa.me link stays small). */
export function billMessage(r: ReceiptData, link?: string): string {
  const out: string[] = [`*${r.businessName}*`, `Bill ${r.invoiceNumber}${r.tokenNumber ? ` · Token ${r.tokenNumber}` : ""}`, ""];
  const shown = r.lines.slice(0, 25);
  for (const l of shown) out.push(`${l.name} x${l.qty} – ${inr(l.total)}`);
  if (r.lines.length > shown.length) out.push(`+ ${r.lines.length - shown.length} more items`);
  out.push("");
  if (r.discountTotal > 0) out.push(`Discount – ${inr(r.discountTotal)}`);
  const gst = r.cgstTotal + r.sgstTotal + r.igstTotal;
  if (gst > 0) out.push(`GST – ${inr(gst)}`);
  const paid = r.payments.filter((p) => p.amount > 0).map((p) => METHOD[p.method] ?? p.method);
  out.push(`*Total ${inr(r.grandTotal)}*${paid.length ? ` (Paid by ${paid.join(" + ")})` : ""}`);
  if (link) out.push("", `View / download bill: ${link}`);
  out.push("", "Thank you, visit again!");
  return out.join("\n");
}

/** 10-digit Indian mobile → "91XXXXXXXXXX". Returns null if it doesn't look right. */
export function waNumber(phone: string): string | null {
  const d = phone.replace(/\D/g, "");
  if (d.length === 10 && /^[6-9]/.test(d)) return `91${d}`;
  if (d.length === 12 && d.startsWith("91")) return d;
  if (d.length === 11 && d.startsWith("0")) return `91${d.slice(1)}`;
  return null;
}

export function whatsappUrl(text: string, phone?: string | null) {
  const n = phone ? waNumber(phone) : null;
  return `https://wa.me/${n ?? ""}?text=${encodeURIComponent(text)}`;
}
