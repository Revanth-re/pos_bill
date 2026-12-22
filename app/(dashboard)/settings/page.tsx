import { trPhrase } from "@/lib/i18n/phrases";
import type { LanguageCode } from "@/lib/i18n/translations";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { PrinterSettings } from "./PrinterSettings";
import { BusinessSettingsForm } from "@/components/dashboard/BusinessSettingsForm";
import { LanguageSettings } from "@/components/dashboard/LanguageSettings";
import { BluetoothSettings } from "@/components/dashboard/BluetoothSettings";
import { T } from "@/components/i18n/T";
import { BillFormatSettings } from "@/components/dashboard/BillFormatSettings";
import { normalizeFormat } from "@/lib/printing/billFormat";
import { TopItemsSettings } from "@/components/dashboard/TopItemsSettings";
import { GridLookSettings } from "@/components/dashboard/GridLookSettings";
import { normalizeGridLook } from "@/lib/pos/gridLook";
import { normalizeTopItems } from "@/lib/pos/topItems";
import { can } from "@/lib/permissions";
import { KitchenSettings } from "@/components/dashboard/KitchenSettings";
import { StallsSettings } from "@/components/dashboard/StallsSettings";
import { getStalls } from "@/lib/stalls/server";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { SETTING_PAGES, type SettingKey } from "@/lib/settingsPages";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ only?: string }> }) {
  const session = await requireSession();
  // ?only=printer etc. → just that one setting (opened from a card on the More page).
  const onlyRaw = (await searchParams).only;
  const only = SETTING_PAGES.some((x) => x.key === onlyRaw) ? (onlyRaw as SettingKey) : null;
  const shows = (k: SettingKey) => !only || only === k;
  const [business, printer, kitchenStaff, stallsCfg, stallCats, stallProducts] = await Promise.all([
    prisma.business.findUniqueOrThrow({ where: { id: session.businessId } }),
    prisma.printer.findFirst({ where: { businessId: session.businessId, isDefault: true } }),
    prisma.staff.count({ where: { businessId: session.businessId, role: "KITCHEN", status: "ACTIVE" } }),
    getStalls(session.businessId),
    prisma.category.findMany({ where: { businessId: session.businessId }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true, stallId: true } }),
    // Safe if the Prisma client is older than the products.stallId column (run `npx prisma generate`).
    prisma.product
      .groupBy({ by: ["stallId"], where: { businessId: session.businessId, status: "ACTIVE", openPrice: false }, _count: { _all: true } })
      .catch((e) => {
        console.error("Stall product counts failed — run `npx prisma generate` and `npx prisma migrate deploy`.", e?.message);
        return [] as { stallId: string | null; _count: { _all: number } }[];
      }),
  ]);
  const productCounts = Object.fromEntries(stallProducts.filter((g) => g.stallId).map((g) => [g.stallId as string, g._count._all]));
  const unassignedProducts = stallProducts.find((g) => !g.stallId)?._count._all ?? 0;

  const tr = (text: string) => trPhrase(text, business.language as LanguageCode);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 p-4 lg:p-6">
      {only ? (
        <div>
          <Link href="/more" className="inline-flex items-center gap-1 text-sm font-bold text-brand" style={{ minHeight: 36 }}>
            <ChevronLeft className="h-4 w-4" /> {tr("More")}
          </Link>
          <h1 className="text-2xl font-extrabold text-ink">{tr(SETTING_PAGES.find((x) => x.key === only)!.label)}</h1>
        </div>
      ) : (
        <div>
          <h1 className="text-2xl font-extrabold text-ink sm:text-[28px]"><T k="settings.title" /></h1>
          <p className="text-base text-muted">{business.name}</p>
        </div>
      )}

      {shows("gst") && (
      <section className="card p-4 sm:p-5">
        <h2 className="mb-1 text-lg font-bold text-ink"><T k="settings.taxTitle" /></h2>
        <p className="mb-4 text-sm text-muted"><T k="settings.taxSubtitle" /></p>
        <BusinessSettingsForm
          initial={{
            gstEnabled: business.gstEnabled,
            taxInclusive: business.taxInclusive,
            cgstPercent: Number(business.cgstPercent),
            sgstPercent: Number(business.sgstPercent),
            gstin: business.gstin ?? "",
            invoicePrefix: business.invoicePrefix,
          }}
        />
      </section>
      )}

      {shows("billing-look") && (
      <section id="billing-look" className="card p-4 sm:p-5">
        <h2 className="mb-1 text-lg font-bold text-ink">{tr("Grid view tiles")}</h2>
        <p className="mb-4 text-sm text-muted">{tr("How items look on the Billing screen when grid view is on.")}</p>
        <GridLookSettings
          initial={normalizeGridLook((printer?.config as unknown as { gridLook?: unknown } | null)?.gridLook)}
          canEdit={can(session.role, "settings.manage")}
        />
      </section>
      )}

      {shows("top-items") && (
      <section id="top-items" className="card p-4 sm:p-5">
        <h2 className="mb-1 text-lg font-bold text-ink">{tr("Top items")}</h2>
        <p className="mb-4 text-sm text-muted">{tr("Pick the products you sell most. They open first on the Billing screen as big cards — tap and print, no searching.")}</p>
        <TopItemsSettings
          initial={normalizeTopItems((printer?.config as unknown as { topItems?: unknown } | null)?.topItems)}
          canEdit={can(session.role, "settings.manage")}
        />
      </section>
      )}

      {shows("bill-format") && (
      <section id="bill-format" className="card p-4 sm:p-5">
        <h2 className="mb-1 text-lg font-bold text-ink">{tr("Bill format")}</h2>
        <p className="mb-4 text-sm text-muted">{tr("Pick a template, choose what shows on the bill and preview it before printing.")}</p>
        <BillFormatSettings
          initial={normalizeFormat((printer?.config as unknown as { billFormat?: unknown } | null)?.billFormat)}
          businessName={business.name}
          businessAddress={[business.address, business.city, business.phone].filter(Boolean).join(", ") || null}
          gstin={business.gstin}
          canEdit={can(session.role, "settings.manage")}
        />
      </section>
      )}

      {shows("printer") && (
      <section className="card p-4 sm:p-5">
        <h2 className="mb-1 text-lg font-bold text-ink"><T k="settings.bluetoothTitle" /></h2>
        <p className="mb-4 text-sm text-muted">
          <T k="settings.bluetoothSubtitle" />
        </p>
        <BluetoothSettings
          initialDeviceId={printer?.bluetoothDeviceId ?? null}
          initialDeviceName={printer?.bluetoothDeviceName ?? null}
        />
      </section>
      )}

      {shows("printer") && (
      <section className="card p-4 sm:p-5">
        <h2 className="mb-1 text-lg font-bold text-ink"><T k="settings.printerTitle" /></h2>
        <p className="mb-4 text-sm text-muted"><T k="settings.printerSubtitle" /></p>
        <PrinterSettings
          initialType={printer?.type ?? "BROWSER"}
        />
      </section>
      )}

      {shows("stalls") && (
      <section id="stalls" className="card scroll-mt-20 p-4 sm:p-5">
        <h2 className="mb-1 text-lg font-bold text-ink">{tr("Stalls (optional)")}</h2>
        <p className="mb-4 text-sm text-muted">{tr("Run 2 or more counters from one phone — e.g. Fast Food + Juice. See sales, expenses, cash / UPI and reports for each stall.")}</p>
        <StallsSettings initialEnabled={stallsCfg.enabled} initialStalls={stallsCfg.stalls} initialCategories={stallCats} productCounts={productCounts} unassignedProducts={unassignedProducts} canEdit={can(session.role, "settings.manage")} />
      </section>
      )}

      {shows("kitchen") && (
      <section id="kitchen" className="card scroll-mt-20 p-4 sm:p-5">
        <h2 className="mb-1 text-lg font-bold text-ink">{tr("Kitchen screen (optional)")}</h2>
        <p className="mb-4 text-sm text-muted">{tr("Only for shops where the cook should see orders on a phone or tablet. Most small shops can keep this off.")}</p>
        <KitchenSettings initial={business.kitchenEnabled} kitchenStaff={kitchenStaff} canEdit={can(session.role, "settings.manage")} />
      </section>
      )}

      {shows("language") && (
      <section className="card p-4 sm:p-5">
        <h2 className="mb-1 text-lg font-bold text-ink"><T k="settings.languageTitle" /></h2>
        <p className="mb-4 text-sm text-muted"><T k="settings.languageSubtitle" /></p>
        <LanguageSettings initialLanguage={business.language} />
      </section>
      )}
    </div>
  );
}
