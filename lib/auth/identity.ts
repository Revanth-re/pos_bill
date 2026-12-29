import { normalizeIndianMobile } from "@/lib/phone";

/**
 * Login with a mobile number OR an email.
 *
 * People who sign up with only a mobile number still need a value in User.email (it is
 * required + unique in the database). We store an internal address that is never shown
 * and never emailed: "m9876543210@phone.getbillo.in".
 */
const PHONE_EMAIL_DOMAIN = "@phone.getbillo.in";

export type LoginId = { kind: "phone"; phone: string } | { kind: "email"; email: string };

/** "98765 43210", "+91 98765-43210", "owner@shop.com" → what the person typed. null if neither. */
export function parseLoginId(input: string | null | undefined): LoginId | null {
  const raw = (input ?? "").trim();
  if (!raw) return null;
  if (raw.includes("@")) {
    const email = raw.toLowerCase();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? { kind: "email", email } : null;
  }
  const phone = normalizeIndianMobile(raw);
  return phone ? { kind: "phone", phone } : null;
}

/** Internal email for a mobile-only account. */
export function phoneEmail(phone: string): string {
  return `m${phone.replace(/\D/g, "").slice(-10)}${PHONE_EMAIL_DOMAIN}`;
}

/** True for the internal address (no real mailbox behind it). */
export function isPhoneEmail(email: string | null | undefined): boolean {
  return !!email && email.toLowerCase().endsWith(PHONE_EMAIL_DOMAIN);
}

/** The email to show on screen ("" for mobile-only accounts). */
export function shownEmail(email: string | null | undefined): string {
  return email && !isPhoneEmail(email) ? email : "";
}

/** "murugan@gmail.com" → "mu*****@gmail.com" */
export function maskEmail(email: string): string {
  const [user, domain] = email.split("@");
  if (!domain) return email;
  const keep = user.length <= 2 ? user.slice(0, 1) : user.slice(0, 2);
  return `${keep}${"*".repeat(Math.max(3, user.length - keep.length))}@${domain}`;
}

/** "+919876543210" → "98xxxxx210" */
export function maskPhone(phone: string): string {
  const d = phone.replace(/\D/g, "").slice(-10);
  return d.length === 10 ? `${d.slice(0, 2)}xxxxx${d.slice(7)}` : phone;
}

/** Key used for wrong-password lockout and reset codes, so phone and email logins share one counter per account. */
export function loginKey(id: LoginId): string {
  return id.kind === "phone" ? id.phone : id.email;
}
