import type { Metadata } from "next";
import { Pricing, Faq, CtaBand } from "@/components/marketing/Sections";
import { PageHero } from "@/components/marketing/PageHero";
import { JsonLd, faqLd, breadcrumbLd } from "@/components/marketing/JsonLd";
import { FAQS } from "@/lib/marketing/site";
import { SUBSCRIPTIONS_ON } from "@/lib/subscription/flag";

export const metadata: Metadata = SUBSCRIPTIONS_ON
  ? {
      title: "Billo Pricing – Free Plan + Plans from ₹99/month",
      description: "Billo pricing: Free plan forever, Starter ₹99/month, Pro ₹199/month, Business ₹399/month. 2 months free on annual plans. Free setup at your shop.",
      alternates: { canonical: "/pricing" },
      openGraph: { url: "/pricing", title: "Billo pricing – free plan + simple paid plans", images: ["/og-billo.png"] },
    }
  : {
      title: "Billo Pricing – Free Billing App with Free Setup",
      description: "Billo is free: unlimited bills, Bluetooth thermal printing, tokens, udhaari, staff and reports. Free printer and menu setup at your shop.",
      alternates: { canonical: "/pricing" },
      openGraph: { url: "/pricing", title: "Billo pricing – free, with free setup", images: ["/og-billo.png"] },
    };

const PRICE_FAQ = SUBSCRIPTIONS_ON ? [
  FAQS[1],
  { q: "Is there a free plan?", a: "Yes. The Free plan is free forever — billing, token printing and up to 50 products with one owner login. Upgrade any time for more products, staff logins, GST billing, reports or branches." },
  { q: "Can I cancel any time?", a: "Yes. Cancel from My plan in the app. You keep your paid features until the end of the period you paid for, then move to the Free plan. Your bills and data are never deleted." },
  { q: "Is setup free too?", a: "Yes. We set up the billing machine — your Bluetooth printer and the Billo app — load your menu with photos, train your staff and give you a live demo, free." },
  { q: "I don't have a printer. What do I do?", a: "Tell us when you book. We'll suggest a printer that works with Billo and set it up for you." },
  FAQS[2],
] : [
  FAQS[1],
  { q: "Is there any limit on bills?", a: "No. Make unlimited bills and print as many as you need — free." },
  { q: "Is setup free too?", a: "Yes. We set up the billing machine — your Bluetooth printer and the Billo app — load your menu with photos, train your staff and give you a live demo, free." },
  { q: "I don't have a printer. What do I do?", a: "Tell us when you book. We'll suggest a printer that works with Billo and set it up for you." },
  FAQS[2],
];

export default function PricingPage() {
  return (
    <>
      <JsonLd data={[faqLd(PRICE_FAQ), breadcrumbLd([{ name: "Home", path: "/" }, { name: "Pricing", path: "/pricing" }])]} />
      <PageHero crumbs={[{ name: "Pricing", href: "/pricing" }]} eyebrow="Simple pricing" title={SUBSCRIPTIONS_ON ? "Start free. Upgrade when your shop grows." : "Billo is free."} text={SUBSCRIPTIONS_ON ? "Free plan forever, simple monthly or annual plans, and free setup of your printer and app at your counter." : "Unlimited bills, printing, udhaari, staff and reports — and free setup of your printer and app at your counter."} />
      <section className="container-x py-14"><Pricing /></section>
      <section className="bg-white py-16"><div className="container-x"><h2 className="mb-8 text-center text-3xl font-extrabold">Questions about pricing</h2><Faq items={PRICE_FAQ} /></div></section>
      <CtaBand title={SUBSCRIPTIONS_ON ? "Not sure which plan fits?" : "Want us to set it up for you?"} text="Message us on WhatsApp — we'll suggest the right setup for your shop in 2 minutes." />
    </>
  );
}
