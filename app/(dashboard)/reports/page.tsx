import { requireSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { getEntitlements } from "@/lib/subscription/service";
import { ReportsScreen } from "./ReportsScreen";

export default async function ReportsPage() {
  const session = await requireSession();
  const ent = await getEntitlements(session.businessId);
  return (
    <ReportsScreen
      canViewProfit={can(session.role, "profit.view")}
      isOwner={session.role === "OWNER"}
      features={{ pdf: Boolean(ent.features.pdf_invoices), export: Boolean(ent.features.export_reports), backup: Boolean(ent.features.cloud_backup), analytics: Boolean(ent.features.analytics) }}
    />
  );
}
