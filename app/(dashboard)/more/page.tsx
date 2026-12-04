import { SUBSCRIPTIONS_ON } from "@/lib/subscription/flag";
import { trPhrase } from "@/lib/i18n/phrases";
import type { LanguageCode } from "@/lib/i18n/translations";
import Link from "next/link";
import { Crown, Activity, ChefHat, Store, HandCoins, ShoppingBag, Clock, Trophy, Users, Wallet, Utensils, BarChart3, Lock, UserCog, Settings, User, ChevronRight } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { can, type Permission } from "@/lib/permissions";
import { isBilloAdmin } from "@/lib/admin";
import { getShellBusiness } from "@/lib/data/business";

const ITEMS: { href: string; label: string; icon: typeof Users; permission?: Permission }[] = [
  { href: "/subscription", label: "My plan (Subscription)", icon: Crown, permission: "settings.manage" },
  { href: "/kitchen", label: "Kitchen display (chef screen)", icon: ChefHat },
  { href: "/profile", label: "Profile", icon: User },
  { href: "/outlets", label: "Outlets (all your shops)", icon: Store },
  { href: "/udhaari", label: "Udhaari (credit khata)", icon: HandCoins, permission: "customers.view" },
  { href: "/shifts", label: "Cashier Shift", icon: Clock, permission: "shift.manage" },
  { href: "/performance", label: "Staff Performance", icon: Trophy, permission: "reports.view" },
  { href: "/products", label: "Products", icon: ShoppingBag, permission: "products.view" },
  { href: "/customers", label: "Customers", icon: Users, permission: "customers.view" },
  { href: "/expenses", label: "Expenses", icon: Wallet, permission: "expenses.view" },
  { href: "/tiffin", label: "Tiffin / Meal Subscriptions", icon: Utensils, permission: "tiffin.manage" },
  { href: "/reports", label: "Reports", icon: BarChart3, permission: "reports.view" },
  { href: "/day-closing", label: "Day Closing", icon: Lock, permission: "dayClosing.perform" },
  { href: "/staff", label: "Staff", icon: UserCog, permission: "staff.manage" },
  { href: "/settings", label: "Settings", icon: Settings, permission: "settings.manage" },
];

export default async function MorePage() {
  const session = await requireSession();
  const biz = await getShellBusiness(session.businessId);
  const lang = (biz?.language ?? "en") as LanguageCode;
  const visible = ITEMS.filter((item) => (!item.permission || can(session.role, item.permission)) && (biz?.kitchenEnabled || item.href !== "/kitchen") && (SUBSCRIPTIONS_ON || item.href !== "/subscription"));
  // Billo team only (ADMIN_EMAILS): usage of every shop on Billo.
  if (isBilloAdmin(session.email)) visible.unshift({ href: "/admin", label: "Admin panel (Billo team)", icon: Activity });

  return (
    <div className="mx-auto w-full max-w-2xl p-4">
      <h1 className="mb-4 text-2xl font-extrabold text-ink">{trPhrase("More", lang)}</h1>
      <ul className="rounded-2xl border border-border bg-surface divide-y divide-border shadow-sm overflow-hidden">
        {visible.map(({ href, label, icon: Icon }) => (
          <li key={href}>
            <Link href={href} className="flex items-center gap-3 p-4 touch-target transition-colors hover:bg-paper">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft"><Icon className="h-5 w-5 text-brand" /></span>
              <span className="flex-1 font-bold text-ink">{trPhrase(label, lang)}</span>
              <ChevronRight className="h-5 w-5 text-muted shrink-0" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
