import { NextResponse } from "next/server";
import { z } from "zod";
import { parseLoginId } from "@/lib/auth/identity";
import { findAccounts } from "@/lib/auth/findAccount";
import { overLimit, clientIp, HOUR } from "@/lib/security/rateLimit";

/**
 * POST /api/auth/lookup { id }  (id = mobile number or email)
 * Login step 1: shows which shop this number/email belongs to, so the person knows it's the
 * right account before typing the password. Only the shop name and first name are returned.
 * Limited to 30 lookups per hour per network so nobody can scan numbers.
 */
export async function POST(req: Request) {
  if (await overLimit(`lookup:${clientIp(req)}`, 30, HOUR)) {
    return NextResponse.json({ error: "Too many tries. Please wait a while and try again." }, { status: 429 });
  }
  const body = (await req.json().catch(() => ({}))) as { id?: unknown };
  const parsed = z.string().max(120).safeParse(body.id);
  const id = parsed.success ? parseLoginId(parsed.data) : null;
  if (!id) return NextResponse.json({ error: "Enter your 10-digit mobile number (or your email)." }, { status: 400 });
  try {
    const users = await findAccounts(id);
    const accounts = users
      .filter((u) => u.staff.length > 0)
      .map((u) => ({
        key: u.id,
        shop: u.staff[0].business.name,
        name: (u.name ?? "").split(/\s+/)[0] ?? "",
        role: u.staff[0].role,
      }));
    return NextResponse.json({ accounts });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Server problem. Please try again." }, { status: 500 });
  }
}
