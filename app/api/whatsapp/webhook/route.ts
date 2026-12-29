import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { createResetOtp } from "@/lib/auth/security";
import { findAccounts } from "@/lib/auth/findAccount";
import { isResetMessage, senderToPhone, sendWhatsAppText, validSignature } from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

/**
 * Meta WhatsApp webhook.
 * GET  — Meta checks the link once (hub.verify_token must equal WHATSAPP_VERIFY_TOKEN).
 * POST — incoming messages. "BILLO RESET" from a number that has a Billo account →
 *        Billo replies in the same chat with a 6-digit code (10 minutes, one use).
 *        The sender's number is proven by WhatsApp itself, so only the real owner gets the code.
 */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const want = process.env.WHATSAPP_VERIFY_TOKEN;
  if (want && u.searchParams.get("hub.mode") === "subscribe" && u.searchParams.get("hub.verify_token") === want) {
    return new Response(u.searchParams.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new Response("Forbidden", { status: 403 });
}

type WaMessage = { id?: string; from?: string; type?: string; text?: { body?: string }; button?: { text?: string } };

export async function POST(req: Request) {
  const raw = await req.text();
  if (!validSignature(raw, req.headers.get("x-hub-signature-256"))) return new Response("Bad signature", { status: 401 });

  let payload: { entry?: { changes?: { value?: { messages?: WaMessage[] } }[] }[] } = {};
  try {
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ ok: true });
  }
  const messages = (payload.entry ?? []).flatMap((e) => (e.changes ?? []).flatMap((c) => c.value?.messages ?? []));
  for (const m of messages) {
    try {
      await handle(m);
    } catch (e) {
      console.error("WhatsApp webhook error:", e);
    }
  }
  // Always 200 quickly, or Meta keeps re-sending.
  return NextResponse.json({ ok: true });
}

async function handle(m: WaMessage) {
  const text = m.text?.body ?? m.button?.text ?? "";
  if (!m.from || !m.id || !isResetMessage(text)) return;

  // Meta can deliver the same message twice: handle each message id once.
  const seenId = `wa-msg:${m.id}`;
  if (await prisma.verificationToken.findFirst({ where: { identifier: seenId } })) return;
  await prisma.verificationToken.create({ data: { identifier: seenId, token: m.id, expires: new Date(Date.now() + 24 * 3600 * 1000) } });

  const phone = senderToPhone(m.from);
  if (!phone) {
    await sendWhatsAppText(m.from, "Billo: password reset works only for Indian mobile numbers (+91). Please contact Billo support.");
    return;
  }
  const users = (await findAccounts({ kind: "phone", phone })).filter((u) => u.staff.length > 0);
  if (users.length === 0) {
    await sendWhatsAppText(m.from, "Billo: there is no Billo account on this WhatsApp number. Send this message from the mobile number you log in with.");
    return;
  }
  const user = users.find((u) => u.staff[0]?.role === "OWNER") ?? users[0];
  const code = await createResetOtp(user.email);
  if (!code) {
    await sendWhatsAppText(m.from, "Billo: too many codes were asked for. Please wait 15 minutes and try again.");
    return;
  }
  const shop = user.staff[0]?.business.name ?? "your shop";
  await sendWhatsAppText(
    m.from,
    `Your Billo password reset code for ${shop} is *${code}*\n\nType it on the Forgot password screen. Valid for 10 minutes.\nDon't share this code with anyone. Billo will never ask for it.`
  );
}
