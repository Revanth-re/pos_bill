import { SUBSCRIPTIONS_ON } from "@/lib/subscription/flag";
import { trPhrase } from "@/lib/i18n/phrases";
import type { LanguageCode } from "@/lib/i18n/translations";
import Link from "next/link";
import { Crown, Activity, ChefHat, Store, HandCoins, ShoppingBag, Clock, Trophy, Users, Wallet, Utensils, BarChart3, Lock, UserCog, Settings, User, Printer, Percent, Star, FileText, Languages, MonitorSmartphone, LayoutGrid, ShieldCheck } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { getStalls } from "@/lib/stalls/server";
import { normalizeTopItems, allTopIds } from "@/lib/pos/topItems";
import { normalizeGridLook } from "@/lib/pos/gridLook";
import { normalizeFormat, TEMPLATES } from "@/lib/printing/billFormat";
import { LANGUAGES } from "@/lib/i18n/translations";
import { requireSession } from "@/lib/auth";
import { can, type Permission } from "@/lib/permissions";
import { isBilloAdmin } from "@/lib/admin";
import { getShellBusiness } from "@/lib/data/business";
import { getAcceptance } from "@/lib/legal/privacyAcceptance";

type Item = { href: string; label: string; icon: typeof Users; permission?: Permission; status?: string; tone?: "ok" | "warn" | "plain" };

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
      { href: "/settings", label: "All settings", icon: Settings, permission: "settings.manage" },
      { href: "/profile", label: "Profile", icon: User },
      { href: "/privacy-policy", label: "Privacy & data policy", icon: ShieldCheck },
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
  if (can(session.role, "settings.manage")) {
    const shop = await shopSettingsGroup(session.businessId, lang);
    const at = groups.findIndex((g) => g.title === "Team & shop");
    groups.splice(at === -1 ? groups.length : at, 0, shop);
  }
  // Privacy card: "Accepted" once this login accepted the current policy.
  const accepted = await getAcceptance(session.businessId, session.staffId).catch(() => null);
  for (const g of groups)
    g.items = g.items.map((it) => (it.href === "/privacy-policy" ? { ...it, status: trPhrase(accepted ? "Accepted" : "Please read", lang), tone: accepted ? "ok" : "warn" } : it));
  if (isBilloAdmin(session.email)) groups.unshift({ title: "Billo team", items: [{ href: "/admin", label: "Admin panel", icon: Activity }] });

  return (
    <div className="mx-auto w-full max-w-2xl p-4">
      <h1 className="mb-1 text-2xl font-extrabold text-ink">{trPhrase("More", lang)}</h1>
      {groups.map((g) => (
        <section key={g.title} style={{ marginTop: 14 }}>
          <h2 className="text-xs font-extrabold uppercase tracking-wide text-muted" style={{ marginBottom: 8 }}>{trPhrase(g.title, lang)}</h2>
          <ul className="grid grid-cols-3 sm:grid-cols-4" style={{ gap: 8 }}>
            {g.items.map(({ href, label, icon: Icon, status, tone }) => (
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
                  {status && (
                    <span
                      className="truncate"
                      style={{ maxWidth: "100%", fontSize: 10.5, fontWeight: 700, borderRadius: 6, padding: "1px 6px", ...(tone === "warn" ? { background: "#FEE4E2", color: "#B42318" } : tone === "ok" ? { background: "var(--brand-soft)", color: "var(--brand)" } : { background: "#F1F3F3", color: "var(--ink-soft)" }) }}
                    >
                      {status}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** Owner / manager only: each setting as its own card, with a one-line status. */
async function shopSettingsGroup(businessId: string, lang: LanguageCode): Promise<{ title: string; items: Item[] }> {
  const tr = (x: string, v?: Record<string, string | number>) => {
    let out = trPhrase(x, lang);
    for (const [k, val] of Object.entries(v ?? {})) out = out.replace(`{${k}}`, String(val));
    return out;
  };
  const [biz, printer, stalls] = await Promise.all([
    prisma.business.findUnique({ where: { id: businessId }, select: { gstEnabled: true, cgstPercent: true, sgstPercent: true, kitchenEnabled: true, language: true } }),
    prisma.printer.findFirst({ where: { businessId, isDefault: true }, select: { bluetoothDeviceName: true, type: true, config: true } }),
    getStalls(businessId),
  ]);
  const cfg = (printer?.config ?? null) as { topItems?: unknown; billFormat?: unknown; gridLook?: unknown } | null;
  const topCount = allTopIds(normalizeTopItems(cfg?.topItems)).length;
  const tpl = normalizeFormat(cfg?.billFormat).template;
  const gst = biz?.gstEnabled ? Number(biz.cgstPercent) + Number(biz.sgstPercent) : 0;
  const s = (key: string) => `/settings?only=${key}`;
  return {
    title: "Shop settings",
    items: [
      printer?.bluetoothDeviceName
        ? { href: s("printer"), label: "Printer", icon: Printer, status: tr("Connected"), tone: "ok" }
        : { href: s("printer"), label: "Printer", icon: Printer, status: tr("Not connected"), tone: "warn" },
      { href: s("gst"), label: "GST & tax", icon: Percent, status: biz?.gstEnabled ? `GST ${+gst.toFixed(2)}%` : tr("GST off"), tone: biz?.gstEnabled ? "ok" : "plain" },
      { href: s("top-items"), label: "Top items", icon: Star, status: topCount ? tr("{n} picked", { n: topCount }) : tr("Not set"), tone: topCount ? "ok" : "plain" },
      { href: s("billing-look"), label: "Billing screen look", icon: LayoutGrid, status: normalizeGridLook(cfg?.gridLook) === "names" ? tr("Names only") : tr("Letters"), tone: "plain" },
      { href: s("bill-format"), label: "Bill format", icon: FileText, status: tr(TEMPLATES.find((t) => t.id === tpl)?.name ?? "Classic"), tone: "plain" },
      { href: s("stalls"), label: "Stalls", icon: Store, status: stalls.enabled ? tr("{n} stalls", { n: stalls.stalls.length }) : tr("Off"), tone: "plain" },
      { href: s("kitchen"), label: "Kitchen screen", icon: MonitorSmartphone, status: biz?.kitchenEnabled ? tr("On") : tr("Off"), tone: "plain" },
      { href: s("language"), label: "Language", icon: Languages, status: LANGUAGES.find((l) => l.code === biz?.language)?.label ?? "English", tone: "plain" },
    ],
  };
}
