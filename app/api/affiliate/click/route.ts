import { NextResponse } from "next/server";
import { overLimit, clientIp, HOUR } from "@/lib/security/rateLimit";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { auth } from "@/lib/auth";
import { PRINTERS } from "@/lib/marketing/printers";

/** POST /api/affiliate/click — counts a tap on "Check price on Amazon". Never blocks the link. */
const Body = z.object({
  slug: z.string().max(80),
  store: z.enum(["amazon"]),
  src: z.enum(["web", "app"]),
});

export async function POST(req: Request) {
  try {
    if (/bot|crawl|spider|preview/i.test(req.headers.get("user-agent") ?? "")) {
      return new NextResponse(null, { status: 204 });
    }
    // Max 30 counted clicks per hour from one internet address (stops fake click spam).
    if (await overLimit(`aff:${clientIp(req)}`, 30, HOUR)) return new NextResponse(null, { status: 204 });
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success || !PRINTERS.some((p) => p.slug === parsed.data.slug)) {
      return NextResponse.json({ error: "Invalid" }, { status: 400 });
    }

    const session = await auth().catch(() => null);
    const user = session?.user as { staffId?: string; businessId?: string; role?: string } | undefined;
    const businessId = session && user?.staffId && user?.businessId && user?.role ? user.businessId : null;

    await prisma.affiliateClick.create({
      data: {
        printerSlug: parsed.data.slug,
        store: parsed.data.store,
        src: parsed.data.src,
        businessId,
      },
    });
    return new NextResponse(null, { status: 204 });
  } catch (e) {
    console.error("[affiliate click]", e);
    return new NextResponse(null, { status: 204 });
  }
}
