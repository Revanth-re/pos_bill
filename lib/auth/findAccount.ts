import { prisma } from "@/lib/db/prisma";
import type { LoginId } from "./identity";

/** Accounts matching what someone typed on the login / forgot-password screens (oldest first). */
export async function findAccounts(id: LoginId) {
  return prisma.user.findMany({
    where: id.kind === "email" ? { email: id.email } : { phone: id.phone },
    orderBy: { createdAt: "asc" },
    take: 5,
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      staff: { where: { status: "ACTIVE" }, select: { role: true, business: { select: { name: true } } }, take: 1 },
    },
  });
}
