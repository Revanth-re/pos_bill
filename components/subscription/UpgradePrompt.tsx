"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { Lock, X } from "lucide-react";

interface Restriction {
  error: string;
  feature?: string;
  limit?: string;
  max?: number | null;
  usage?: number;
  currentPlan?: string;
  suggestedPlan?: { slug: string; name: string; monthlyPrice: number } | null;
}

let patched = false;
const listeners = new Set<(r: Restriction) => void>();

/** Any API answer "UPGRADE_REQUIRED" (the server's plan check) opens one friendly upgrade sheet. */
function patchFetch() {
  if (patched || typeof window === "undefined") return;
  patched = true;
  const prev = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const res = await prev(input, init);
    if (res.status === 403 && (res.headers.get("content-type") ?? "").includes("application/json")) {
      res
        .clone()
        .json()
        .then((b: Restriction & { code?: string }) => {
          if (b?.code === "UPGRADE_REQUIRED") listeners.forEach((l) => l(b));
        })
        .catch(() => {});
    }
    return res;
  };
}

export function UpgradePrompt() {
  const [r, setR] = useState<Restriction | null>(null);
  useEffect(() => {
    patchFetch();
    const l = (x: Restriction) => setR(x);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  if (!r || typeof document === "undefined") return null;
  const s = r.suggestedPlan;
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/50 sm:items-center" onClick={() => setR(null)} role="dialog" aria-modal="true">
      <div className="w-full max-w-md rounded-t-3xl bg-surface p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100">
            <Lock className="h-6 w-6 text-amber-700" />
          </span>
          <button type="button" aria-label="Close" onClick={() => setR(null)} className="rounded-full p-2 text-muted hover:bg-paper">
            <X className="h-5 w-5" />
          </button>
        </div>
        <h2 className="mt-3 text-xl font-extrabold text-ink">{r.limit ? "Plan limit reached" : "Premium feature"}</h2>
        <p className="mt-1 text-sm text-ink-soft">{r.error}</p>
        {r.limit && typeof r.max === "number" && (
          <p className="mt-2 text-sm font-semibold text-ink">
            Using {r.usage ?? r.max} of {r.max} on {r.currentPlan}. Nothing you already have is removed.
          </p>
        )}
        <div className="mt-5 flex flex-col gap-2">
          <Link href={s ? `/subscription?plan=${s.slug}` : "/subscription"} onClick={() => setR(null)} className="flex min-h-12 w-full items-center justify-center rounded-xl bg-brand px-4 text-base font-bold text-white hover:bg-brand-dark">
            {s ? `See ${s.name} — ₹${s.monthlyPrice}/month` : "See plans"}
          </Link>
          <button type="button" onClick={() => setR(null)} className="py-2 text-sm font-bold text-muted">
            Not now
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
