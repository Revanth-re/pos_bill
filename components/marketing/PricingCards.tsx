"use client";

import { useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";

export interface PublicPlan {
  slug: string; name: string; description: string | null; monthlyPrice: number; annualPrice: number; highlights: string[]; isPopular: boolean; isFallback: boolean;
}

const inr = (n: number) => "₹" + n.toLocaleString("en-IN");

/** Monthly / Annual toggle + plan cards. Prices come from the database (admin-editable). */
export function PricingCards({ plans, currentSlug }: { plans: PublicPlan[]; currentSlug?: string | null }) {
  const [annual, setAnnual] = useState(false);
  return (
    <div>
      <div className="mx-auto mb-8 flex w-full max-w-sm rounded-full border border-border bg-white p-1 text-sm font-bold">
        <button type="button" onClick={() => setAnnual(false)} className={`flex-1 rounded-full px-4 py-2 ${!annual ? "bg-brand text-white" : "text-ink-soft"}`}>Monthly</button>
        <button type="button" onClick={() => setAnnual(true)} className={`flex-1 rounded-full px-4 py-2 ${annual ? "bg-brand text-white" : "text-ink-soft"}`}>
          Annual <span className="ml-1 rounded-full bg-accent px-2 py-0.5 text-[11px] text-brand-deep">2 months free</span>
        </button>
      </div>
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {plans.map((p) => {
          const price = annual ? p.annualPrice : p.monthlyPrice;
          const save = p.monthlyPrice * 12 - p.annualPrice;
          const isCur = currentSlug === p.slug;
          const cta = p.isFallback ? "Get Started" : `Choose ${p.name}`;
          const href = p.isFallback ? "/register" : `/subscription?plan=${p.slug}`;
          return (
            <div key={p.slug} className={`relative flex flex-col rounded-3xl border bg-white p-6 shadow-sm ${p.isPopular ? "border-2 border-brand shadow-lg" : "border-border"}`}>
              {p.isPopular && <span className="absolute -top-3 right-5 rounded-full bg-accent px-3 py-1 text-xs font-extrabold text-brand-deep">★ Recommended</span>}
              <div className="flex items-center justify-between">
                <h3 className="text-xl font-extrabold text-ink">{p.name}</h3>
                {isCur && <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-bold text-brand-dark">Your plan</span>}
              </div>
              {p.description && <p className="mt-1 text-sm text-muted">{p.description}</p>}
              <p className="mt-4">
                <span className="text-4xl font-extrabold text-ink">{inr(price)}</span>
                <span className="text-muted">{p.isFallback ? " forever" : annual ? " /year" : " /month"}</span>
              </p>
              <p className="h-5 text-sm font-bold text-brand">{!p.isFallback && annual && save > 0 ? `Save ${inr(save)} a year` : !p.isFallback && !annual ? `or ${inr(p.annualPrice)}/year` : ""}</p>
              <ul className="mt-4 flex-1 space-y-2">
                {p.highlights.map((h) => (
                  <li key={h} className="flex gap-2 text-[15px] text-ink-soft"><Check className="mt-0.5 h-5 w-5 shrink-0 text-success" />{h}</li>
                ))}
              </ul>
              <Link href={href} className={`btn mt-6 w-full justify-center ${p.isPopular ? "btn-primary" : "btn-ghost"}`}>{isCur ? "Current plan" : cta}</Link>
            </div>
          );
        })}
      </div>
      <p className="mt-6 text-center text-sm text-muted">Prices include all features listed. Pay by UPI, card or net banking via Razorpay. Free setup at your counter on every plan.</p>
    </div>
  );
}
