import { CredentialsSignin, type NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db/prisma";
import { edgeAuthConfig } from "./edgeConfig";
import { clearFailedLogins, isLoginLocked, recordFailedLogin } from "./security";
import { passwordFingerprint } from "./liveCheck";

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
      },
      async authorize(credentials) {
        const email = credentials?.email as string | undefined;
        const password = credentials?.password as string | undefined;
        if (!email || !password) return null;

        // 5 wrong passwords in 15 minutes → this email is locked for 15 minutes.
        if (await isLoginLocked(email)) throw new LockedSignin();

        let user;
        try {
          user = await prisma.user.findUnique({
          where: { email: email.toLowerCase().trim() },
          include: {
            staff: {
              where: { status: "ACTIVE" },
              include: { business: true },
            },
          },
        });
        } catch (e) {
          console.error("LOGIN DB ERROR:", e); // shows in Vercel → Logs
          throw e;
        }

        if (!user || !user.passwordHash) {
          await recordFailedLogin(email);
          return null;
        }

        const valid = await bcrypt.compare(password, user.passwordHash);
        if (!valid) {
          await recordFailedLogin(email);
          return null;
        }
        await clearFailedLogins(email);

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
