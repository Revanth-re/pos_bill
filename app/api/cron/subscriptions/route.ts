import { SUBSCRIPTIONS_ON } from "@/lib/subscription/flag";
import { NextResponse } from "next/server";
import { runSubscriptionLifecycle } from "@/lib/subscription/lifecycle";

/** Daily (vercel.json). Vercel sends "Authorization: Bearer $CRON_SECRET". */
export async function GET(req: Request) {
  if (!SUBSCRIPTIONS_ON) return Response.json({ skipped: "subscriptions are switched off" });
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await runSubscriptionLifecycle();
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    console.error("[cron subscriptions]", err);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
