import { NextResponse } from "next/server";
import { z } from "zod";
import { createResetOtp, emailConfigured, sendResetEmail } from "@/lib/auth/security";
import { isPhoneEmail, maskEmail, parseLoginId } from "@/lib/auth/identity";
import { findAccounts } from "@/lib/auth/findAccount";
import { overLimit, clientIp, HOUR } from "@/lib/security/rateLimit";
import { resetChatLink, whatsappConfigured } from "@/lib/whatsapp";
import { createGhostRequest, createResetRequest } from "@/lib/auth/resetRequests";

/**
 * POST /api/auth/forgot-password { id }   (id = mobile number or email; old clients send { email })
 *
 * - WhatsApp is set up and they typed a mobile number → they message Billo's WhatsApp and
 *   get the code back automatically (see /api/whatsapp/webhook). Works for owners and staff.
 * - Account has a real email → a 6-digit code goes there; we answer with the email partly hidden
 *   ("mu*****@gmail.com") so they know where to look.
 * - Staff (cashier / kitchen) → their shop owner resets it from More → Staff.
 * - Otherwise → a reset request shows in Admin → Users. The Billo team taps Approve and the
 *   owner's waiting screen moves on to "Set new password" by itself.
 */
export async function POST(req: Request) {
  if (await overLimit(`forgot:${clientIp(req)}`, 10, HOUR)) {
    return NextResponse.json({ error: "Too many tries. Please wait an hour, or contact Billo support." }, { status: 429 });
  }
  const body = (await req.json().catch(() => ({}))) as { id?: unknown; email?: unknown };
  const parsed = z.string().max(120).safeParse(body.id ?? body.email);
  const id = parsed.success ? parseLoginId(parsed.data) : null;
  if (!id) return NextResponse.json({ error: "Enter your 10-digit mobile number (or your email)." }, { status: 400 });

  try {
    // Mobile number + official WhatsApp on → automatic code on WhatsApp (same answer for unknown
    // numbers, so nobody can test which numbers have accounts; the WhatsApp reply says so).
    if (id.kind === "phone" && whatsappConfigured()) return NextResponse.json({ ok: true, via: "whatsapp", link: resetChatLink() });

    const users = await findAccounts(id);
    const user = users.find((u) => u.staff.length > 0) ?? users[0];
    // Nothing found: same answer as a real request (it just never gets approved), so nobody can
    // test which numbers have accounts.
    if (!user) return NextResponse.json({ ok: true, via: "support", rid: await createGhostRequest() });

    const role = user.staff[0]?.role ?? "OWNER";
    if (role !== "OWNER") return NextResponse.json({ ok: true, via: "owner" });

    if (!isPhoneEmail(user.email) && emailConfigured()) {
      const otp = await createResetOtp(user.email);
      if (!otp) return NextResponse.json({ error: "Too many codes sent. Please wait 15 minutes." }, { status: 429 });
      const sent = await sendResetEmail(user.email, otp);
      if (sent) return NextResponse.json({ ok: true, via: "email", to: maskEmail(user.email) });
    }
    // No email / WhatsApp: the request goes to Admin → Users; the screen waits for Approve.
    return NextResponse.json({ ok: true, via: "support", rid: await createResetRequest(user.id) });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Couldn't send the code. Please try again." }, { status: 500 });
  }
}
