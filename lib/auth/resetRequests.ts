import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db/prisma";

/**
 * Password reset by Billo-team approval (no email / WhatsApp setup needed):
 *   1. Owner asks on Forgot password → a request appears in Admin → Users.
 *   2. Billo team taps Approve (after a quick WhatsApp / call check if they want).
 *   3. The owner's waiting screen moves on to "Set new password" by itself.
 * Stored in verification_tokens (no schema change):
 *   pw-req:<userId>      token = <rid>     (open request, 30 min)
 *   pw-req-ok:<rid>      token = <userId>  (approved)
 *   pw-req-no:<rid>      token = <userId>  (rejected)
 * The rid is a random id only the requesting browser knows.
 */
const REQ_TTL_MS = 30 * 60 * 1000;
const reqId = (userId: string) => `pw-req:${userId}`;

export async function createResetRequest(userId: string): Promise<string> {
  const rid = randomUUID();
  await prisma.verificationToken.deleteMany({ where: { identifier: reqId(userId) } });
  await prisma.verificationToken.create({ data: { identifier: reqId(userId), token: rid, expires: new Date(Date.now() + REQ_TTL_MS) } });
  return rid;
}

/**
 * Unknown number: a request that looks the same to the screen (keeps "waiting") but is never
 * listed for admins, so nobody can test which numbers have Billo accounts.
 */
export async function createGhostRequest(): Promise<string> {
  const rid = randomUUID();
  await prisma.verificationToken.create({ data: { identifier: reqId(`ghost-${rid}`), token: rid, expires: new Date(Date.now() + REQ_TTL_MS) } });
  return rid;
}

export interface OpenRequest {
  rid: string;
  userId: string;
  requestedAt: Date;
  expires: Date;
}

/** Open (not yet decided) requests, newest first. Admin only. */
export async function listResetRequests(): Promise<OpenRequest[]> {
  const rows = await prisma.verificationToken.findMany({
    where: { identifier: { startsWith: "pw-req:" }, NOT: { identifier: { startsWith: "pw-req:ghost-" } }, expires: { gt: new Date() } },
    orderBy: { expires: "desc" },
    take: 50,
  });
  return rows.map((r) => ({ rid: r.token, userId: r.identifier.slice("pw-req:".length), expires: r.expires, requestedAt: new Date(r.expires.getTime() - REQ_TTL_MS) }));
}

/** Approve or reject. Returns the user id, or null if the request is gone/expired. */
export async function decideResetRequest(rid: string, approve: boolean): Promise<string | null> {
  const row = await prisma.verificationToken.findFirst({ where: { identifier: { startsWith: "pw-req:" }, token: rid, expires: { gt: new Date() } } });
  if (!row) return null;
  const userId = row.identifier.slice("pw-req:".length);
  await prisma.verificationToken.deleteMany({ where: { identifier: row.identifier } });
  await prisma.verificationToken.create({
    data: { identifier: `${approve ? "pw-req-ok" : "pw-req-no"}:${rid}`, token: userId, expires: new Date(Date.now() + REQ_TTL_MS) },
  });
  return userId;
}

export type RequestStatus = { status: "pending" } | { status: "rejected" } | { status: "expired" } | { status: "approved"; userId: string };

/** What the waiting screen sees. "approved" is given once (the approval is used up). */
export async function takeRequestStatus(rid: string): Promise<RequestStatus> {
  const now = new Date();
  const ok = await prisma.verificationToken.findFirst({ where: { identifier: `pw-req-ok:${rid}`, expires: { gt: now } } });
  if (ok) {
    await prisma.verificationToken.deleteMany({ where: { identifier: ok.identifier } });
    return { status: "approved", userId: ok.token };
  }
  if (await prisma.verificationToken.findFirst({ where: { identifier: `pw-req-no:${rid}`, expires: { gt: now } } })) return { status: "rejected" };
  if (await prisma.verificationToken.findFirst({ where: { identifier: { startsWith: "pw-req:" }, token: rid, expires: { gt: now } } })) return { status: "pending" };
  return { status: "expired" };
}
