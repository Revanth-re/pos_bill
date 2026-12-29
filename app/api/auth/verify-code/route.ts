import { NextResponse } from "next/server";
import { z } from "zod";
import { createResetTicket, verifyResetOtp } from "@/lib/auth/security";
import { parseLoginId } from "@/lib/auth/identity";
import { findAccounts } from "@/lib/auth/findAccount";

const schema = z.object({ id: z.string().max(120), otp: z.string().regex(/^\d{6}$/, "Enter the 6-digit code") });

/**
 * POST /api/auth/verify-code { id, otp } → { ticket }
 * Step 2 of Forgot password: checks the 6-digit code. If right, returns a one-time ticket
 * (10 minutes) for step 3 "Set your new password". Wrong codes are limited (5 tries).
 */
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Check the code." }, { status: 400 });
  const id = parseLoginId(parsed.data.id);
  if (!id) return NextResponse.json({ error: "Enter your 10-digit mobile number (or your email)." }, { status: 400 });
  try {
    const users = await findAccounts(id);
    let result: "ok" | "wrong" | "expired" | "too-many" = "expired";
    for (const u of users) {
      const r = await verifyResetOtp(u.email, parsed.data.otp);
      if (r === "ok") return NextResponse.json({ ticket: await createResetTicket(u.email), key: u.id });
      if (r !== "expired") result = r;
    }
    if (result === "too-many") return NextResponse.json({ error: "Too many wrong codes. Ask for a new code." }, { status: 429 });
    return NextResponse.json({ error: result === "wrong" ? "Wrong code. Please check and try again." : "This code has expired. Ask for a new code." }, { status: 400 });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Couldn't check the code. Please try again." }, { status: 500 });
  }
}
