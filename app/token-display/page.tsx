import type { Metadata } from "next";
import { requireSession } from "@/lib/auth";
import { getShellBusiness } from "@/lib/data/business";
import { LanguageProvider } from "@/lib/i18n/LanguageProvider";
import { TokenDisplay } from "./TokenDisplay";

export const metadata: Metadata = { title: "Token screen · Billo", robots: { index: false, follow: false } };

/** Customer-facing TV / tablet screen: "Ready — please collect" tokens and "Preparing" tokens. Needs a logged-in shop. */
export default async function TokenDisplayPage() {
  const session = await requireSession();
  const business = await getShellBusiness(session.businessId);
  return (
    <LanguageProvider initialLanguage={business?.language ?? "en"}>
      <TokenDisplay shopName={business?.name ?? ""} />
    </LanguageProvider>
  );
}
