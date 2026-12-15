"use client";

import { Banknote, Smartphone } from "lucide-react";
import { useTr } from "@/lib/i18n/useTr";

/** Big one-tap pay button: saves the bill with the full amount on this method and prints it. */
export function PayButton({ method, busy, onPay, size = "sm" }: { method: "CASH" | "UPI"; busy?: boolean; onPay: (m: "CASH" | "UPI") => void; size?: "sm" | "lg" }) {
  const tr = useTr();
  const Icon = method === "CASH" ? Banknote : Smartphone;
  const cash = method === "CASH";
  return (
    <button
      type="button"
      onClick={() => onPay(method)}
      disabled={busy}
      className={`flex shrink-0 flex-col items-center justify-center rounded-xl font-extrabold transition-transform active:scale-95 disabled:opacity-60 ${size === "lg" ? "min-h-14 flex-1 flex-row gap-2 text-base" : "min-h-14 gap-0.5 text-sm"}`}
      style={{ ...(size === "lg" ? {} : { width: 64, minHeight: 56 }), background: cash ? "var(--accent)" : size === "lg" ? "var(--brand)" : "#ffffff", color: !cash && size === "lg" ? "#ffffff" : "var(--brand-deep)", boxShadow: size === "lg" ? "0 2px 0 rgba(0,0,0,.08)" : undefined, border: undefined }}
    >
      <Icon className={size === "lg" ? "h-5 w-5" : "h-5 w-5"} />
      {tr(cash ? "Cash" : "UPI")}
    </button>
  );
}
