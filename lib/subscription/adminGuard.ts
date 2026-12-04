import { requireSession } from "@/lib/auth";
import { isBilloAdmin } from "@/lib/admin";
import { PermissionError } from "@/lib/permissions";

/** Billo team only (ADMIN_EMAILS). Shop owners can never reach admin operations. */
export async function requireBilloAdmin() {
  const session = await requireSession();
  if (!isBilloAdmin(session.email)) throw new PermissionError("settings.manage");
  return session;
}
