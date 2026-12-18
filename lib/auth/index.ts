import NextAuth from "next-auth";
import { authConfig } from "./config";
import { liveStaffCheck } from "./liveCheck";

export const { handlers, auth, signIn, signOut, unstable_update } = NextAuth(authConfig);

/**
 * Convenience helper for server code (API routes, server actions): returns
 * the authenticated session's business context or throws. Centralizing this
 * means every mutation route gets businessId/staffId/role from the server
 * session, never from the request body — the client can't spoof its role.
 */
export async function requireSession() {
  const session = await auth();
  const user = session?.user as
    | { id?: string; staffId?: string; businessId?: string; role?: string; name?: string; email?: string }
    | undefined;

  if (!session || !user?.staffId || !user?.businessId || !user?.role) {
    throw new UnauthenticatedError();
  }
  // Disabled staff, changed roles and reset passwords take effect right away (not after 30 days).
  const live = await liveStaffCheck(user.staffId, user.id ?? "", user.businessId, (user as { pwv?: string }).pwv);
  if (!live.ok) throw new UnauthenticatedError();

  return {
    userId: user.id ?? "",
    staffId: user.staffId,
    businessId: user.businessId,
    role: live.role,
    name: user.name ?? "",
    email: user.email ?? "",
  };
}

export class UnauthenticatedError extends Error {
  constructor() {
    super("Not authenticated");
    this.name = "UnauthenticatedError";
  }
}
