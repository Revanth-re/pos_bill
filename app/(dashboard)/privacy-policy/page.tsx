import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getAcceptance } from "@/lib/legal/privacyAcceptance";
import { POLICY_EFFECTIVE, POLICY_SECTIONS, POLICY_VERSION, ackText } from "@/lib/legal/privacyPolicy";
import { PrivacyActions } from "./PrivacyActions";

export const dynamic = "force-dynamic";

/** More → Privacy & data policy: read, accept once, download the PDF. */
export default async function PrivacyPolicyPage() {
  const session = await requireSession();
  const [user, business, acc] = await Promise.all([
    prisma.user.findUnique({ where: { id: session.userId }, select: { name: true, phone: true } }),
    prisma.business.findUnique({ where: { id: session.businessId }, select: { name: true } }),
    getAcceptance(session.businessId, session.staffId),
  ]);
  const name = user?.name ?? session.name;
  const shop = business?.name ?? "";
  return (
    <div className="mx-auto w-full max-w-2xl space-y-4 p-4">
      <div>
        <h1 className="text-2xl font-extrabold text-ink">Privacy &amp; data policy</h1>
        <p className="text-sm text-muted">Version {POLICY_VERSION} · Effective {POLICY_EFFECTIVE}</p>
      </div>
      <article className="space-y-4 rounded-2xl border border-border bg-surface p-5 shadow-sm">
        <h2 className="text-lg font-extrabold text-ink">Billo Data Privacy Policy</h2>
        {POLICY_SECTIONS.map((s, i) => (
          <section key={s.title}>
            <h3 className="font-bold text-brand">
              {i + 1}. {s.title}
            </h3>
            <p className="mt-1 text-sm leading-relaxed text-ink-soft">{s.text}</p>
          </section>
        ))}
      </article>
      <PrivacyActions
        ack={ackText(name, shop)}
        accepted={acc ? { at: acc.at.toISOString(), name: acc.name || name, phone: acc.phone } : null}
      />
    </div>
  );
}
