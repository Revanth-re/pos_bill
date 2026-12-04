import { prisma } from "@/lib/db/prisma";
import { NO_STALL, type StallLite } from "./split";

/** Stalls setup of a shop: on/off and its active stalls (in order). */
export async function getStalls(businessId: string): Promise<{ enabled: boolean; stalls: StallLite[]; all: StallLite[] }> {
  const [biz, rows] = await Promise.all([
    prisma.business.findUnique({ where: { id: businessId }, select: { stallsEnabled: true } }),
    prisma.stall.findMany({ where: { businessId }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true, name: true, color: true, isActive: true } }),
  ]);
  const all = rows.map(({ id, name, color }) => ({ id, name, color }));
  return { enabled: Boolean(biz?.stallsEnabled), stalls: rows.filter((r) => r.isActive).map(({ id, name, color }) => ({ id, name, color })), all };
}

/** `?stall=` from a request, checked against the shop's stalls. null = all stalls together. */
export function parseStall(param: string | null, stalls: StallLite[]): string | null {
  if (!param || param === "all") return null;
  if (param === NO_STALL) return NO_STALL;
  return stalls.some((s) => s.id === param) ? param : null;
}

/** File-name safe stall name for downloads. */
export function stallSlug(stallId: string | null, stalls: StallLite[]): string {
  if (!stallId) return "";
  const name = stallId === NO_STALL ? "not-set" : stalls.find((s) => s.id === stallId)?.name ?? "stall";
  return "-" + name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
