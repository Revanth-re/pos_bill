import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { StaffScreen } from "./StaffScreen";
import { shownEmail } from "@/lib/auth/identity";

export default async function StaffPage() {
  const session = await requireSession();

  const biz = await prisma.business.findUnique({ where: { id: session.businessId }, select: { kitchenEnabled: true } });
  const staff = await prisma.staff.findMany({
    where: { businessId: session.businessId },
    include: { user: { select: { name: true, email: true, phone: true } }, _count: { select: { invoices: true } } },
    orderBy: { createdAt: "asc" },
  });

  return (
    <StaffScreen
      currentStaffId={session.staffId}
      kitchenEnabled={biz?.kitchenEnabled ?? false}
      initialStaff={staff.map((s) => ({
        id: s.id,
        name: s.user.name,
        // What they log in with: email, or the mobile number for mobile-only logins.
        email: shownEmail(s.user.email) || (s.user.phone ? s.user.phone.replace(/^\+91/, "") : ""),
        role: s.role,
        status: s.status,
        billCount: s._count.invoices,
      }))}
    />
  );
}
