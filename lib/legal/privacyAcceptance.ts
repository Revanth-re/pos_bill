import { prisma } from "@/lib/db/prisma";
import { POLICY_VERSION } from "./privacyPolicy";

export interface Acceptance {
  at: Date;
  name: string;
  phone: string;
  version: string;
}

/** This login's acceptance of the current policy version (null = not accepted yet). */
export async function getAcceptance(businessId: string, staffId: string): Promise<Acceptance | null> {
  const row = await prisma.auditLog.findFirst({
    where: { businessId, staffId, action: "PRIVACY_ACCEPTED" },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true, metadata: true },
  });
  const m = (row?.metadata ?? {}) as { version?: string; name?: string; phone?: string };
  if (!row || m.version !== POLICY_VERSION) return null;
  return { at: row.createdAt, name: m.name ?? "", phone: m.phone ?? "", version: m.version };
}

/** Latest acceptance by anyone in the shop (for the Admin console). */
export async function shopAcceptance(businessId: string): Promise<Acceptance | null> {
  const row = await prisma.auditLog.findFirst({
    where: { businessId, action: "PRIVACY_ACCEPTED" },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true, metadata: true },
  });
  const m = (row?.metadata ?? {}) as { version?: string; name?: string; phone?: string };
  return row ? { at: row.createdAt, name: m.name ?? "", phone: m.phone ?? "", version: m.version ?? "" } : null;
}
