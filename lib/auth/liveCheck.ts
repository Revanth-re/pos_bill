import { createHash } from "crypto";
import { prisma } from "@/lib/db/prisma";

/**
 * Logins are JWTs that last up to 30 days. Without a live check, a staff member who was disabled,
 * whose role changed, or whose password was reset would keep their old access until the token expired.
 * requireSession() calls this so every request uses the CURRENT status and role from the database.
 */

/** Short fingerprint of the password hash. Stored in the login token; changes when the password changes. */
export function passwordFingerprint(passwordHash: string | null | undefined): string {
  return passwordHash ? createHash("sha256").update(passwordHash).digest("hex").slice(0, 16) : "";
}

type Live = { ok: true; role: "OWNER" | "MANAGER" | "CASHIER" | "KITCHEN" } | { ok: false };
const cache = new Map<string, { at: number; live: Live }>();
const TTL_MS = 120_000; // 2 min cache per server instance keeps this cheap (disabled staff are out within 2 min)

export async function liveStaffCheck(staffId: string, userId: string, businessId: string, pwv?: string): Promise<Live> {
  const key = `${staffId}|${userId}|${businessId}|${pwv ?? ""}`;
  const hit = cache.get(key);
  const now = Date.now();
  if (hit && now - hit.at < TTL_MS) return hit.live;

  const staff = await prisma.staff.findUnique({
    where: { id: staffId },
    select: { status: true, role: true, userId: true, businessId: true, user: { select: { passwordHash: true } } },
  });
  let live: Live = { ok: false };
  if (staff && staff.status === "ACTIVE" && staff.userId === userId && staff.businessId === businessId) {
    // Old logins (made before this check existed) have no fingerprint — they stay valid.
    const pwOk = !pwv || pwv === passwordFingerprint(staff.user.passwordHash);
    if (pwOk) live = { ok: true, role: staff.role };
  }
  if (cache.size > 5000) cache.clear();
  cache.set(key, { at: now, live });
  return live;
}
