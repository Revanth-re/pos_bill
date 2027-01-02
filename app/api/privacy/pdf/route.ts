import { prisma } from "@/lib/db/prisma";
import { requireSession, UnauthenticatedError } from "@/lib/auth";
import { getAcceptance } from "@/lib/legal/privacyAcceptance";
import { renderPrivacyPdf } from "@/lib/pdf/privacyPdf";
import { overLimit, MINUTE } from "@/lib/security/rateLimit";

export const runtime = "nodejs";

/** GET /api/privacy/pdf — the Billo data privacy policy PDF for this shop, with the acknowledgement. */
export async function GET() {
  try {
    const session = await requireSession();
    if (await overLimit(`privacy-pdf:${session.userId}`, 20, 10 * MINUTE)) return new Response("Too many downloads. Try again in a few minutes.", { status: 429 });
    const [user, business, acc] = await Promise.all([
      prisma.user.findUnique({ where: { id: session.userId }, select: { name: true, phone: true } }),
      prisma.business.findUnique({ where: { id: session.businessId }, select: { id: true, name: true } }),
      getAcceptance(session.businessId, session.staffId),
    ]);
    const pdf = await renderPrivacyPdf({
      shopName: business?.name ?? "",
      shopId: business?.id ?? session.businessId,
      ownerName: user?.name ?? session.name,
      role: session.role,
      mobile: user?.phone ?? "",
      acceptedAt: acc?.at ?? null,
      acceptedPhone: acc?.phone ?? "",
      now: new Date(),
    });
    const slug = (business?.name ?? "shop").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 40) || "shop";
    return new Response(Buffer.from(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="Billo-Privacy-Policy-${slug}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    if (err instanceof UnauthenticatedError) return new Response("Not authenticated", { status: 401 });
    console.error(err);
    return new Response("Couldn't make the PDF. Please try again.", { status: 500 });
  }
}
