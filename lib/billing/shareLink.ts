import { createHmac, timingSafeEqual } from "crypto";

// Public bill link: /b/<invoiceId><16 hex signature>. The signature is made
// with AUTH_SECRET, so nobody can guess another shop's bill link.
const SIG_LEN = 16;

function sig(invoiceId: string) {
  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not set");
  return createHmac("sha256", secret).update(`bill:${invoiceId}`).digest("hex").slice(0, SIG_LEN);
}

export function billShareCode(invoiceId: string) {
  return `${invoiceId}${sig(invoiceId)}`;
}

/** Returns the invoice id if the code is real, otherwise null. */
export function readBillShareCode(code: string): string | null {
  if (!/^[a-z0-9]{20,60}$/.test(code)) return null;
  const id = code.slice(0, -SIG_LEN);
  const given = Buffer.from(code.slice(-SIG_LEN));
  const want = Buffer.from(sig(id));
  return given.length === want.length && timingSafeEqual(given, want) ? id : null;
}
