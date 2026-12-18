import { randomUUID } from "crypto";
import { prisma } from "@/lib/db/prisma";

/**
 * Simple rate limit shared by all server instances (stored in the VerificationToken table,
 * the same way login lock-outs work). Returns true when this request is OVER the limit.
 * If the database check itself fails we let the request through (never block real shops by accident).
 */
export async function overLimit(key: string, max: number, windowMs: number): Promise<boolean> {
  const identifier = `rl:${key}`;
  try {
    const used = await prisma.verificationToken.count({ where: { identifier, expires: { gt: new Date() } } });
    if (used >= max) return true;
    await prisma.verificationToken.create({ data: { identifier, token: randomUUID(), expires: new Date(Date.now() + windowMs) } });
    // Now and then, clear old rate-limit rows so the table stays small.
    if (Math.random() < 0.02) {
      await prisma.verificationToken.deleteMany({ where: { identifier: { startsWith: "rl:" }, expires: { lt: new Date() } } });
    }
    return false;
  } catch (e) {
    console.error("rate limit check failed", e);
    return false;
  }
}

/** Caller's IP address (Vercel sets these headers; anything else falls back to "unknown"). */
export function clientIp(req: Request): string {
  const real = req.headers.get("x-real-ip");
  if (real) return real.trim().slice(0, 64);
  const fwd = req.headers.get("x-forwarded-for");
  return (fwd?.split(",")[0]?.trim() || "unknown").slice(0, 64);
}

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
