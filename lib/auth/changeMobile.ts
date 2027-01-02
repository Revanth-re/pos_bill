import { prisma } from "@/lib/db/prisma";
import { normalizeIndianMobile } from "@/lib/phone";
import { isPhoneEmail, phoneEmail } from "./identity";
import { clearFailedLogins } from "./security";

export type ChangeMobileResult = { ok: true; phone: string } | { ok: false; status: number; error: string };

/**
 * Changes the mobile number someone logs in with. The old number stops working for login.
 * Blocks numbers already used by another Billo login (no duplicate accounts).
 * Mobile-only accounts also get their hidden internal address moved to the new number.
 */
export async function changeLoginMobile(userId: string, rawMobile: string): Promise<ChangeMobileResult> {
  const phone = normalizeIndianMobile(rawMobile);
  if (!phone) return { ok: false, status: 400, error: "Enter a valid 10-digit mobile number." };
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, phone: true } });
  if (!user) return { ok: false, status: 404, error: "Login not found." };
  if (user.phone === phone) return { ok: false, status: 400, error: "That is already the login number." };

  const newEmail = isPhoneEmail(user.email) ? phoneEmail(phone) : user.email;
  const taken = await prisma.user.findFirst({
    where: { id: { not: user.id }, OR: [{ phone }, ...(newEmail !== user.email ? [{ email: newEmail }] : [])] },
    select: { id: true },
  });
  if (taken) return { ok: false, status: 409, error: "This mobile number is already used by another Billo login." };

  await prisma.user.update({ where: { id: user.id }, data: { phone, email: newEmail } });
  // Old lockouts don't follow to the new number.
  if (user.phone) await clearFailedLogins(user.phone);
  await clearFailedLogins(phone);
  return { ok: true, phone };
}

/** "+919876543210" → "98xxxxx210" (for activity notes). */
export const maskedMobile = (p: string | null | undefined) => {
  const d = (p ?? "").replace(/\D/g, "").slice(-10);
  return d.length === 10 ? `${d.slice(0, 2)}xxxxx${d.slice(7)}` : "none";
};
