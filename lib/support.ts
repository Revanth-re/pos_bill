import { SITE } from "@/lib/marketing/site";

/**
 * Billo support on WhatsApp (people who forgot their password and have no email).
 * Defaults to Billo's own number; NEXT_PUBLIC_SUPPORT_WHATSAPP (e.g. "919876543210") overrides it.
 */
export function supportWhatsApp(): string {
  return (process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || SITE.phoneRaw || "").replace(/\D/g, "");
}

export function supportResetLink(loginNumber: string, shop?: string): string | null {
  const to = supportWhatsApp();
  if (!to) return null;
  const msg = `Hi Billo, I forgot my password.\nLogin mobile number: ${loginNumber}${shop ? `\nShop: ${shop}` : ""}\nPlease approve my password reset.`;
  return `https://wa.me/${to}?text=${encodeURIComponent(msg)}`;
}
