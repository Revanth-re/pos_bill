import { CredentialsSignin, type NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db/prisma";
import { edgeAuthConfig } from "./edgeConfig";
import { clearFailedLogins, isLoginLocked, recordFailedLogin } from "./security";
import { passwordFingerprint } from "./liveCheck";
import { loginKey, parseLoginId } from "./identity";

/** Shown as "Too many wrong attempts" on the login screen. */
class LockedSignin extends CredentialsSignin {
  code = "locked";
}

/**
 * Full Auth.js config for Node.js contexts only (the NextAuth API route,
 * server components, server actions). Extends edgeAuthConfig with the
 * Credentials provider, which imports Prisma — this file must NEVER be
 * imported from proxy.ts (middleware runs on the Edge runtime and can't
 * load the `pg` driver Prisma depends on). See lib/auth/edgeConfig.ts.
 *
 * We use email + password rather than OAuth because most small Indian
 * food-business owners won't have a Google Workspace account tied to the
 * shop — email/phone + password (or a staff PIN) is the realistic login
 * for a cashier on a shared tablet.
 *
 * On successful login we attach the active Staff row (business + role) to
 * the session so every server action can authorize without another query.
 */
export const authConfig: NextAuthConfig = {
  ...edgeAuthConfig,
  providers: [
    Credentials({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        pick: { label: "Account", type: "text" },
      },
      async authorize(credentials) {
        // The "email" field holds whatever was typed: a mobile number or an email.
        const typed = credentials?.email as string | undefined;
        const password = credentials?.password as string | undefined;
        if (!typed || !password) return null;
        const id = parseLoginId(typed);
        if (!id) return null;
        const key = loginKey(id);

        // 5 wrong passwords in 15 minutes → this number/email is locked for 15 minutes.
        if (await isLoginLocked(key)) throw new LockedSignin();

        const include = { staff: { where: { status: "ACTIVE" as const }, include: { business: true } } };
        let candidates;
        try {
          candidates =
            id.kind === "email"
              ? await prisma.user.findMany({ where: { email: id.email }, include, take: 1 })
              : // A number normally belongs to one login; if an old account shares it, try each (owners first).
                await prisma.user.findMany({ where: { phone: id.phone }, include, orderBy: { createdAt: "asc" }, take: 5 });
        } catch (e) {
          console.error("LOGIN DB ERROR:", e);
          throw e;
        }

        // The shop they chose on the login screen (only matters if one number has two accounts).
        const pick = typeof credentials?.pick === "string" ? credentials.pick : "";
        if (pick && candidates.some((c) => c.id === pick)) candidates = candidates.filter((c) => c.id === pick);

        let user: (typeof candidates)[number] | undefined;
        for (const c of candidates) {
          if (!c.passwordHash || c.staff.length === 0) continue;
          if (await bcrypt.compare(password, c.passwordHash)) {
            user = c;
            break;
          }
        }
        if (!user || !user.passwordHash) {
          await recordFailedLogin(key);
          return null;
        }
        await clearFailedLogins(key);

        const activeStaff = user.staff[0];
        if (!activeStaff) return null; // no active business membership

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          staffId: activeStaff.id,
          businessId: activeStaff.businessId,
          businessName: activeStaff.business.name,
          role: activeStaff.role,
          pwv: passwordFingerprint(user.passwordHash),
        };
      },
    }),
  ],
};
