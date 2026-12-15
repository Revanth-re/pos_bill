import { SUBSCRIPTIONS_ON } from "@/lib/subscription/flag";
import { trPhrase } from "@/lib/i18n/phrases";
import type { LanguageCode } from "@/lib/i18n/translations";
import Link from "next/link";
import { Crown, Activity, ChefHat, Store, HandCoins, ShoppingBag, Clock, Trophy, Users, Wallet, Utensils, BarChart3, Lock, UserCog, Settings, User} from "lucide-react";
import { requireSession } from "@/lib/auth";
import { can, type Permission } from "@/lib/permissions";
import { isBilloAdmin } from "@/lib/admin";
import { getShellBusiness } from "@/lib/data/business";

type Item = { href: string; label: string; icon: typeof Users; permission?: Permission };

/** Grouped so owners find things fast: daily work first, then menu & customers, then team & shop. */
const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: "Every day",
    items: [
      { href: "/kitchen", label: "Kitchen", icon: ChefHat },
      { href: "/udhaari", label: "Udhaari", icon: HandCoins, permission: "customers.view" },
      { href: "/expenses", label: "Expenses", icon: Wallet, permission: "expenses.view" },
      { href: "/day-closing", label: "Day closing", icon: Lock, permission: "dayClosing.perform" },
      { href: "/shifts", label: "Cashier shift", icon: Clock, permission: "shift.manage" },
      { href: "/reports", label: "Reports", icon: BarChart3, permission: "reports.view" },
    ],
  },
  {
    title: "Menu & customers",
    items: [
      { href: "/products", label: "Products", icon: ShoppingBag, permission: "products.view" },
      { href: "/customers", label: "Customers", icon: Users, permission: "customers.view" },
      { href: "/tiffin", label: "Tiffin plans", icon: Utensils, permission: "tiffin.manage" },
    ],
  },
  {
    title: "Team & shop",
    items: [
      { href: "/staff", label: "Staff", icon: UserCog, permission: "staff.manage" },
      { href: "/performance", label: "Staff score", icon: Trophy, permission: "reports.view" },
      { href: "/outlets", label: "Outlets", icon: Store },
      { href: "/settings", label: "Settings", icon: Settings, permission: "settings.manage" },
      { href: "/profile", label: "Profile", icon: User },
      { href: "/subscription", label: "My plan", icon: Crown, permission: "settings.manage" },
    ],
  },
];

export default async function MorePage() {
  const session = await requireSession();
  const biz = await getShellBusiness(session.businessId);
  const lang = (biz?.language ?? "en") as LanguageCode;
  const show = (item: Item) =>
    (!item.permission || can(session.role, item.permission)) && (biz?.kitchenEnabled || item.href !== "/kitchen") && (SUBSCRIPTIONS_ON || item.href !== "/subscription");
  const groups = GROUPS.map((g) => ({ ...g, items: g.items.filter(show) })).filter((g) => g.items.length > 0);
  // Billo team only (ADMIN_EMAILS): usage of every shop on Billo.
  if (isBilloAdmin(session.email)) groups.unshift({ title: "Billo team", items: [{ href: "/admin", label: "Admin panel", icon: Activity }] });

  return (
    <div className="mx-auto w-full max-w-2xl p-4">
      <h1 className="mb-1 text-2xl font-extrabold text-ink">{trPhrase("More", lang)}</h1>
      {groups.map((g) => (
        <section key={g.title} style={{ marginTop: 14 }}>
          <h2 className="text-xs font-extrabold uppercase tracking-wide text-muted" style={{ marginBottom: 8 }}>{trPhrase(g.title, lang)}</h2>
          <ul className="grid grid-cols-3 sm:grid-cols-4" style={{ gap: 8 }}>
            {g.items.map(({ href, label, icon: Icon }) => (
              <li key={href}>
                <Link
                  href={href}
                  className="flex h-full flex-col items-center justify-center rounded-2xl border border-border bg-surface text-center shadow-sm transition-colors hover:bg-paper active:scale-[.97]"
                  style={{ gap: 6, padding: "12px 6px", minHeight: 92 }}
                >
                  <span className="flex items-center justify-center rounded-xl bg-brand-soft" style={{ width: 40, height: 40 }}>
                    <Icon className="h-5 w-5 text-brand" />
                  </span>
                  <span className="font-bold leading-tight text-ink" style={{ fontSize: 13 }}>{trPhrase(label, lang)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
