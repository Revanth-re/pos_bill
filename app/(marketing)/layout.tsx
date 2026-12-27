import type { Metadata } from "next";
import "./marketing.css";
import { SITE } from "@/lib/marketing/site";
import { Header } from "@/components/marketing/Header";
import { Footer } from "@/components/marketing/Footer";
import { WhatsAppFab } from "@/components/marketing/WhatsAppFab";
import { InstallPopup } from "@/components/marketing/InstallPopup";
import { JsonLd, organizationLd, websiteLd, softwareLd } from "@/components/marketing/JsonLd";

// Telugu / Hindi fonts load only on the /te and /hi pages (see LangLanding) — not through next/font,
// whose Turbopack loader crashes on these fonts ("next/font/google queries have exactly one entry").

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: {
    default: "Billo – Free Billing Software & Billing App with Free Setup | getbillo.in",
    template: "%s",
  },
  description: SITE.description,
  applicationName: "Billo",
  keywords: [
    "Billo", "getbillo", "free billing software", "free billing app", "get billo", "getbillo.in", "Billo app", "Billo billing", "Billo POS", "Billo restaurant billing",
    "bill", "billing", "billing software", "billing app", "mobile billing", "mobile billing app", "mini billing", "mini billing machine",
    "billing services", "billing machine", "bill printing", "printing bill", "bill print", "bill prints", "printer bill",
    "token print", "token printing", "token printer", "thermal printer", "thermal printer billing", "bluetooth thermal printer",
    "billing printer", "bill printing machine", "printing machine for bills", "receipt printer app",
    "restaurant billing software", "restaurant billing app", "restaurant POS India", "POS software India",
    "billing app for restaurant", "tiffin centre billing app", "hotel billing software", "billing machine for restaurant",
    "Bluetooth thermal printer billing app", "token billing app", "udhaari app", "khata app for restaurant",
    "GST billing software for restaurant", "billing software India", "POS for restaurants India", "hotel billing machine",
  ],
  authors: [{ name: "Billo" }],
  creator: "Billo",
  publisher: "Billo",
  category: "Business software",
  alternates: { canonical: "/", languages: { "en-IN": "/", "hi-IN": "/hi", "te-IN": "/te" } },
  openGraph: {
    type: "website",
    locale: "en_IN",
    url: SITE.url,
    siteName: "Billo",
    title: "Billo – Billing software & mobile billing app | getbillo.in",
    description: SITE.description,
    images: [{ url: "/og-billo.png", width: 1200, height: 630, alt: "Billo – restaurant billing app for India" }],
  },
  twitter: { card: "summary_large_image", title: "Billo – Billing software & mobile billing app | getbillo.in", description: SITE.description, images: ["/og-billo.png"] },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
  formatDetection: { telephone: true, email: true },
  // Google Search Console "HTML tag" verification — set NEXT_PUBLIC_GOOGLE_VERIFICATION in Vercel.
  verification: process.env.NEXT_PUBLIC_GOOGLE_VERIFICATION ? { google: process.env.NEXT_PUBLIC_GOOGLE_VERIFICATION } : undefined,
};

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mkt flex min-h-screen w-full flex-col">
      <JsonLd data={[organizationLd(), websiteLd(), softwareLd()]} />
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2">Skip to content</a>
      <Header />
      <main id="main" className="flex-1">{children}</main>
      <Footer />
      <WhatsAppFab />
      <InstallPopup />
    </div>
  );
}
