"use client";

import { SupportButton } from "./SupportButton";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChefHat, Store,
  LayoutDashboard,
  Receipt,
  LineChart,
  ShoppingBag,
  Users,
  Wallet,
  Utensils,
  BarChart3,
  UserCog,
  Settings,
  Lock,
  ReceiptText,
  Clock,
  Trophy,
  HandCoins,
  Crown,
  MoreHorizontal,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { can, type Permission } from "@/lib/permissions";
import { useT } from "@/lib/i18n/LanguageProvider";
import type { StaffRole } from "@prisma/client";
import { SUBSCRIPTIONS_ON } from "@/lib/subscription/flag";

const ITEMS: { href: string; labelKey: string; icon: typeof LayoutDashboard; permission?: Permission }[] = [
  { href: "/dashboard", labelKey: "nav.dashboard", icon: LayoutDashboard },
  { href: "/billing", labelKey: "nav.billing", icon: Receipt, permission: "billing.create" },
  { href: "/bills", labelKey: "nav.bills", icon: ReceiptText, permission: "billing.create" },
  { href: "/kitchen", labelKey: "nav.kitchen", icon: ChefHat },
  { href: "/shifts", labelKey: "nav.shifts", icon: Clock, permission: "shift.manage" },
  { href: "/sales", labelKey: "nav.sales", icon: LineChart, permission: "sales.view.own" },
  { href: "/products", labelKey: "nav.products", icon: ShoppingBag, permission: "products.view" },
  { href: "/udhaari", labelKey: "nav.udhaari", icon: HandCoins, permission: "customers.view" },
  { href: "/customers", labelKey: "nav.customers", icon: Users, permission: "customers.view" },
  { href: "/expenses", labelKey: "nav.expenses", icon: Wallet, permission: "expenses.view" },
  { href: "/tiffin", labelKey: "nav.tiffin", icon: Utensils, permission: "tiffin.manage" },
  { href: "/reports", labelKey: "nav.reports", icon: BarChart3, permission: "reports.view" },
  { href: "/performance", labelKey: "nav.performance", icon: Trophy, permission: "reports.view" },
  { href: "/day-closing", labelKey: "nav.dayClosing", icon: Lock, permission: "dayClosing.perform" },
  { href: "/staff", labelKey: "nav.staff", icon: UserCog, permission: "staff.manage" },
  { href: "/outlets", labelKey: "nav.outlets", icon: Store },
  { href: "/subscription", labelKey: "nav.subscription", icon: Crown, permission: "settings.manage" },
  { href: "/settings", labelKey: "nav.settings", icon: Settings, permission: "settings.manage" },
];

/** Tablet (upright) rail: only these, each with its name under the icon. Everything else is under More. */
const RAIL_HREFS = ["/dashboard", "/billing", "/bills", "/kitchen", "/sales", "/products", "/udhaari", "/expenses", "/reports"];

export function Sidebar({ role, businessName, kitchenEnabled = true }: { role: StaffRole; businessName: string; kitchenEnabled?: boolean }) {
  const pathname = usePathname();
  const t = useT();
  const isActive = (href: string) => pathname === href || (href !== "/dashboard" && pathname.startsWith(href));
  const visibleItems = ITEMS.filter((item) => (!item.permission || can(role, item.permission)) && (kitchenEnabled || item.href !== "/kitchen") && (SUBSCRIPTIONS_ON || item.href !== "/subscription"));

  return (
    <aside className="hidden md:flex md:w-[88px] lg:w-64 shrink-0 flex-col sticky top-0 h-screen overflow-y-auto bg-brand-dark text-white">
      <div className="flex flex-col items-center gap-2 px-3 pb-4 pt-5 lg:flex-row lg:justify-between lg:px-5">
        <Link href="/dashboard" aria-label="Billo home" className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white shadow-sm">
            <img src="/brand/billo-icon.png" alt="" className="h-8 w-8 object-contain" />
          </span>
          <img src="/brand/billo-wordmark-light.png" alt="Billo" className="hidden h-7 w-auto lg:block" />
        </Link>
        {/* Small help icon next to the logo */}
        <SupportButton variant="dot" />
      </div>
      <Link
        href="/profile"
        title={businessName}
        className="mx-3 mb-3 flex items-center justify-center gap-3 rounded-xl bg-white/5 p-2 transition-colors duration-200 hover:bg-white/10 lg:justify-start lg:px-3"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent text-sm font-extrabold text-brand-dark">
          {businessName.charAt(0).toUpperCase()}
        </span>
        <span className="hidden min-w-0 lg:block">
          <span className="block truncate text-sm font-semibold text-white">{businessName}</span>
          <span className="block text-xs text-white/60">{role.charAt(0) + role.slice(1).toLowerCase()}</span>
        </span>
      </Link>
      {/* Tablet held upright: short rail with names under the icons + More. */}
      <div className="flex-1 lg:hidden">
      <nav className="no-select" style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, padding: "4px 6px 16px" }}>
        {visibleItems
          .filter((i) => RAIL_HREFS.includes(i.href))
          .map(({ href, labelKey, icon: Icon }) => {
            const active = isActive(href);
            const label = href === "/dashboard" ? t("nav.home") : t(labelKey);
            return (
              <Link
                key={href}
                href={href}
                title={label}
                className={active ? "text-white" : "text-white/75 hover:text-white"}
                style={{ width: 76, borderRadius: 12, padding: "7px 2px 6px", display: "flex", flexDirection: "column", alignItems: "center", gap: 3, background: active ? "rgba(255,255,255,.12)" : undefined }}
              >
                <Icon className={cn("h-5 w-5 shrink-0", active && "text-accent")} />
                <span style={{ fontSize: 10.5, fontWeight: active ? 800 : 600, lineHeight: 1.15, textAlign: "center", overflowWrap: "anywhere" }}>{label}</span>
              </Link>
            );
          })}
        {(() => {
          const moreActive = pathname.startsWith("/more") || visibleItems.some((i) => !RAIL_HREFS.includes(i.href) && isActive(i.href));
          return (
            <>
              <span style={{ width: 48, height: 1, background: "rgba(255,255,255,.15)", margin: "4px 0" }} />
              <Link
                href="/more"
                title={t("nav.more")}
                className={moreActive ? "text-white" : "text-white/75 hover:text-white"}
                style={{ width: 76, borderRadius: 12, padding: "7px 2px 6px", display: "flex", flexDirection: "column", alignItems: "center", gap: 3, background: moreActive ? "rgba(255,255,255,.12)" : undefined }}
              >
                <MoreHorizontal className={cn("h-5 w-5 shrink-0", moreActive && "text-accent")} />
                <span style={{ fontSize: 10.5, fontWeight: moreActive ? 800 : 600 }}>{t("nav.more")}</span>
              </Link>
            </>
          );
        })()}
      </nav>
      </div>
      {/* Laptop / tablet sideways: full list with names. */}
      <nav className="no-select hidden flex-1 space-y-1 px-3 py-4 lg:block">
        {visibleItems.map(({ href, labelKey, icon: Icon }) => {
          const active = isActive(href);
          return (
            <Link
              key={href}
              href={href}
              title={t(labelKey)}
              className={cn(
                "relative flex min-h-11 items-center justify-start gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-200",
                active
                  ? "bg-white/10 text-white before:absolute before:left-0 before:top-2 before:bottom-2 before:w-1 before:rounded-r before:bg-accent"
                  : "text-white/70 hover:bg-white/5 hover:text-white"
              )}
            >
              <Icon className={cn("h-5 w-5 shrink-0", active && "text-accent")} />
              <span className="truncate">{t(labelKey)}</span>
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
