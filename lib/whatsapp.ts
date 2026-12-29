import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Official WhatsApp (Meta Cloud API) — server only.
 * Render → Environment:
 *   WHATSAPP_PHONE_NUMBER_ID   (Meta → WhatsApp → API Setup)
 *   WHATSAPP_ACCESS_TOKEN      (permanent token of a System User)
 *   WHATSAPP_APP_SECRET        (Meta → App settings → Basic → App secret)
 *   WHATSAPP_VERIFY_TOKEN      (any long random text; the same text goes into Meta → Webhooks)
 *   NEXT_PUBLIC_WHATSAPP_NUMBER  Billo's WhatsApp number, e.g. 917981146746
 * Never put these in code or chat.
 */
const GRAPH = process.env.WHATSAPP_API_BASE || "https://graph.facebook.com/v21.0"; // override only for local testing

export function whatsappConfigured(): boolean {
  return Boolean(process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_APP_SECRET && whatsappNumber());
}

/** Billo's own WhatsApp number (digits only), the one people message for a reset code. */
export function whatsappNumber(): string {
  return (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER ?? "").replace(/\D/g, "");
}

/** The words people send; anything containing "BILLO RESET" works. */
export const RESET_WORDS = "BILLO RESET";
export function isResetMessage(text: string): boolean {
  return /billo\s*reset/i.test(text) || /^\s*reset\s*$/i.test(text);
}

/** wa.me link that opens WhatsApp with the reset message typed. */
export function resetChatLink(): string | null {
  const n = whatsappNumber();
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(`${RESET_WORDS} - please send my Billo password reset code`)}` : null;
}

/** Checks Meta's X-Hub-Signature-256 header against the raw body (so nobody can fake messages). */
export function validSignature(rawBody: string, header: string | null): boolean {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret || !header?.startsWith("sha256=")) return false;
  const want = Buffer.from(createHmac("sha256", secret).update(rawBody, "utf8").digest("hex"));
  const got = Buffer.from(header.slice(7));
  return want.length === got.length && timingSafeEqual(want, got);
}

/** WhatsApp sender id ("919876543210") → "+919876543210" (Indian mobiles only). */
export function senderToPhone(from: string): string | null {
  const d = (from || "").replace(/\D/g, "");
  return d.length === 12 && d.startsWith("91") ? `+${d}` : null;
}

/** Free-form reply. Allowed (and free) because the person messaged Billo first (24-hour window). */
export async function sendWhatsAppText(to: string, body: string): Promise<boolean> {
  if (!whatsappConfigured()) return false;
  const res = await fetch(`${GRAPH}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to: to.replace(/\D/g, ""), type: "text", text: { preview_url: false, body } }),
  }).catch(() => null);
  if (!res?.ok) console.error("WhatsApp send failed:", res?.status, (await res?.text().catch(() => ""))?.slice(0, 300));
  return Boolean(res?.ok);
}
