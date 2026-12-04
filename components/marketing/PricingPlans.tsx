import { listPlans } from "@/lib/subscription/service";
import { PricingCards, type PublicPlan } from "./PricingCards";

/** Defaults shown only if the database can't be reached (e.g. during a build without DB). */
const FALLBACK: PublicPlan[] = [
  { slug: "free", name: "Free", description: "For small shops getting started", monthlyPrice: 0, annualPrice: 0, highlights: ["Billing + thermal printing", "Up to 50 products", "Sales report", "Customers & udhaari", "1 owner login"], isPopular: false, isFallback: true },
  { slug: "starter", name: "Starter", description: "For growing shops", monthlyPrice: 99, annualPrice: 999, highlights: ["Everything in Free", "Up to 500 products", "GST billing", "Monthly sales report (PDF)", "PDF bills", "Full data backup download"], isPopular: false, isFallback: false },
  { slug: "pro", name: "Pro", description: "For busy restaurants with staff", monthlyPrice: 199, annualPrice: 1999, highlights: ["Everything in Starter", "Unlimited products", "3 staff logins", "Staff performance", "Expenses & profit", "Excel report downloads", "Advanced analytics"], isPopular: true, isFallback: false },
  { slug: "business", name: "Business", description: "For multiple branches", monthlyPrice: 399, annualPrice: 3999, highlights: ["Everything in Pro", "10 staff logins", "Up to 3 branches", "Sales of all branches in one place", "Priority WhatsApp support"], isPopular: false, isFallback: false },
];

export async function PricingPlans() {
  let plans: PublicPlan[] = FALLBACK;
  try {
    const rows = await listPlans();
    if (rows.length) plans = rows.map((p) => ({ slug: p.slug, name: p.name, description: p.description, monthlyPrice: p.monthlyPrice, annualPrice: p.annualPrice, highlights: p.highlights, isPopular: p.isPopular, isFallback: Boolean(p.isFallback) }));
  } catch {
    /* keep defaults */
  }
  return (
    <div id="free">
      <div className="mx-auto mb-8 max-w-2xl text-center">
        <p className="eyebrow">Pricing</p>
        <h2 className="mt-2 text-3xl font-extrabold text-ink sm:text-4xl">Choose the right plan for your business.</h2>
        <p className="mt-3 text-lg text-muted">Start free with billing and printing. Upgrade when you need staff logins, GST, reports or more branches.</p>
      </div>
      <PricingCards plans={plans} />
    </div>
  );
}
