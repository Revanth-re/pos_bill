"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "next/navigation";
import { Check, Crown, Loader2, Minus, X } from "lucide-react";
import { toast } from "@/stores/toastStore";
import {
  FEATURE_LABELS, LIMIT_LABELS, annualSaving, classifyChange, downgradeImpact, hasFeature, limitOf, priceFor,
  type Cycle, type LimitKey, type PlanLike,
} from "@/lib/subscription/core";
import { payWithRazorpay, type CheckoutOrder } from "@/components/subscription/razorpayCheckout";
import { writePlanCache } from "@/components/subscription/planCache";

type Plan = PlanLike & { description: string | null; highlights: string[]; isPopular: boolean };
interface Current {
  plan: Plan;
  subscribedPlan: Plan | null;
  status: string;
  live: boolean;
  billingCycle: Cycle | null;
  startDate: string | null;
  endDate: string | null;
  trialEndDate: string | null;
  cancelledAt: string | null;
  pendingPlan: { slug: string; name: string } | null;
  features: Record<string, boolean>;
  limits: Record<string, number | null>;
  usage: Record<LimitKey, number>;
  plans: Plan[];
  isOwner: boolean;
  paymentsEnabled: boolean;
  fetchedAt: string;
}
interface PaymentRow {
  id: string; gatewayOrderId: string; gatewayPaymentId: string | null; amount: number; status: "CREATED" | "PAID" | "FAILED";
  paymentMethod: string | null; billingCycle: Cycle; paidAt: string | null; createdAt: string; receiptNumber: string | null; failureReason: string | null; plan: { name: string };
}

const rupees = (n: number) => "₹" + n.toLocaleString("en-IN");
const fmtDate = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "—");
const STATUS: Record<string, { label: string; cls: string }> = {
  ACTIVE: { label: "Active", cls: "bg-green-100 text-green-800" },
  TRIAL: { label: "Free trial", cls: "bg-sky-100 text-sky-800" },
  CANCELLED: { label: "Cancelled", cls: "bg-amber-100 text-amber-900" },
  EXPIRED: { label: "Expired", cls: "bg-red-100 text-red-800" },
  PAST_DUE: { label: "Payment due", cls: "bg-red-100 text-red-800" },
  PENDING: { label: "Pending", cls: "bg-amber-100 text-amber-900" },
};

export function SubscriptionScreen() {
  const params = useSearchParams();
  const [data, setData] = useState<Current | null>(null);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [cycle, setCycle] = useState<Cycle>("MONTHLY");
  const [picked, setPicked] = useState<Plan | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/subscription/current", { cache: "no-store" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "Unable to load your plan.");
      setData(d);
      setError(null);
      writePlanCache({ plan: { slug: d.plan.slug, name: d.plan.name }, status: d.status, endDate: d.endDate, trialEndDate: d.trialEndDate, features: d.features, limits: d.limits, fetchedAt: d.fetchedAt });
      if (d.isOwner) {
        const p = await fetch("/api/payments/history", { cache: "no-store" }).then((x) => (x.ok ? x.json() : { payments: [] }));
        setPayments(p.payments ?? []);
      }
      return d as Current;
    } catch (e) {
      setError(navigator.onLine ? (e as Error).message : "You're offline. Your plan will show when the internet is back — billing keeps working.");
      return null;
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      load().then((d) => {
        const want = params.get("plan");
        if (d && want) {
          const p = d.plans.find((x) => x.slug === want);
          if (p) setPicked(p);
        }
      });
    }, 0);
    return () => clearTimeout(t);
  }, [load, params]);

  const ordered = useMemo(() => [...(data?.plans ?? [])].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0)), [data]);

  if (error && !data) return <div className="mx-auto max-w-3xl p-4"><div className="card p-6 text-center text-ink-soft">{error}</div></div>;
  if (!data) return <div className="flex justify-center p-10"><Loader2 className="h-6 w-6 animate-spin text-brand" /></div>;

  const cur = data.plan;
  const paidLive = data.live && data.status !== "TRIAL" && !cur.isFallback;
  const st = STATUS[data.status] ?? STATUS.ACTIVE;
  const shownPrice = data.billingCycle ? priceFor(cur, data.billingCycle) : 0;

  async function startPay(plan: Plan) {
    setBusy(true);
    try {
      const r = await fetch("/api/subscription/checkout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan: plan.slug, cycle }) });
      const order = (await r.json()) as CheckoutOrder & { error?: string };
      if (!r.ok) throw new Error(order.error ?? "Unable to start the payment.");
      const res = await payWithRazorpay(order);
      if (res === "paid") {
        toast.success(`Payment successful — ${plan.name} is active.`);
        setPicked(null);
      } else toast.info("Payment cancelled. You were not charged.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
      load();
    }
  }

  async function scheduleChange(plan: Plan) {
    setBusy(true);
    try {
      const r = await fetch("/api/subscription/change", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan: plan.slug, cycle }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "Unable to change the plan.");
      toast.success(`Done. You'll move to ${plan.name} on ${fmtDate(d.effective)}.`);
      setPicked(null);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
      load();
    }
  }

  async function cancel() {
    setBusy(true);
    try {
      const r = await fetch("/api/subscription/cancel", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "Unable to cancel.");
      toast.success(`Cancelled. You keep ${cur.name} until ${fmtDate(d.accessUntil)}.`);
      setConfirmCancel(false);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
      load();
    }
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-extrabold text-ink">My plan</h1>
        <p className="text-sm text-muted">Your Billo subscription, usage and payments.</p>
      </div>

      {/* Current plan */}
      <section className="rounded-3xl p-5 text-white shadow-lg" style={{ backgroundColor: "#0b3b3e", color: "#fff" }}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold tracking-wider text-white/70">CURRENT PLAN</span>
          <span className={`rounded-full px-3 py-1 text-xs font-extrabold ${st.cls}`}>{st.label}</span>
        </div>
        <p className="mt-2 flex items-center gap-2 text-3xl font-extrabold"><Crown className="h-7 w-7 text-accent" />{cur.name}</p>
        <p className="mt-1 text-white/85">
          {cur.isFallback ? "₹0 · free forever" : data.status === "TRIAL" ? "Free until " + fmtDate(data.trialEndDate ?? data.endDate) : `${rupees(shownPrice)} / ${data.billingCycle === "ANNUAL" ? "year" : "month"} · ${data.billingCycle === "ANNUAL" ? "Annual" : "Monthly"}`}
        </p>
        {!cur.isFallback && (
          <div className="mt-4 grid grid-cols-2 gap-3 text-xs text-white/70">
            <div>Started<br /><b className="text-sm text-white">{fmtDate(data.startDate)}</b></div>
            <div>{data.status === "CANCELLED" ? "Access until" : data.status === "TRIAL" ? "Trial ends" : "Renews on"}<br /><b className="text-sm text-white">{fmtDate(data.endDate)}</b></div>
          </div>
        )}
        {data.pendingPlan && <p className="mt-3 rounded-xl bg-white/10 px-3 py-2 text-sm">Moving to <b>{data.pendingPlan.name}</b> on {fmtDate(data.endDate)}.</p>}
        {!data.live && data.subscribedPlan && !data.subscribedPlan.isFallback && (
          <p className="mt-3 rounded-xl bg-white/10 px-3 py-2 text-sm">Your {data.subscribedPlan.name} plan ended. All your bills and data are safe — renew to get its features back.</p>
        )}
      </section>

      {/* Usage */}
      <section className="card p-4">
        <h2 className="font-bold text-ink">Usage</h2>
        <div className="mt-3 space-y-3">
          {(Object.keys(LIMIT_LABELS) as LimitKey[]).map((k) => {
            const max = limitOf(cur, k);
            const used = data.usage[k] ?? 0;
            const pct = max === null ? Math.min(100, used ? 15 : 0) : max === 0 ? 100 : Math.min(100, Math.round((used / max) * 100));
            const full = max !== null && used >= max;
            return (
              <div key={k}>
                <div className="flex justify-between text-sm"><span className="capitalize text-ink-soft">{LIMIT_LABELS[k]}</span><b className="text-ink">{used} / {max === null ? "Unlimited" : max}</b></div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-paper"><div className={`h-full rounded-full ${full ? "bg-amber-500" : "bg-brand"}`} style={{ width: `${pct}%` }} /></div>
              </div>
            );
          })}
        </div>
        <div className="mt-4 grid grid-cols-1 gap-1 sm:grid-cols-2">
          {Object.keys(FEATURE_LABELS).map((f) => (
            <p key={f} className={`flex items-center gap-2 text-sm ${hasFeature(cur, f) ? "text-ink" : "text-muted"}`}>
              {hasFeature(cur, f) ? <Check className="h-4 w-4 text-brand" /> : <Minus className="h-4 w-4" />} {FEATURE_LABELS[f]}
            </p>
          ))}
        </div>
      </section>

      {!data.isOwner ? (
        <p className="card p-4 text-sm text-ink-soft">Only the shop owner can change the plan.</p>
      ) : (
        <>
          {/* Plans */}
          <section>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-ink">Change plan</h2>
              <div className="flex rounded-full border border-border bg-surface p-1 text-sm font-bold">
                {(["MONTHLY", "ANNUAL"] as Cycle[]).map((c) => (
                  <button key={c} type="button" onClick={() => setCycle(c)} className={`rounded-full px-4 py-1.5 ${cycle === c ? "bg-brand text-white" : "text-ink-soft"}`}>
                    {c === "MONTHLY" ? "Monthly" : "Annual · save more"}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {ordered.map((p) => {
                const isCur = p.id === cur.id;
                const kind = classifyChange(cur, paidLive, p);
                const price = priceFor(p, cycle);
                const label = p.isFallback ? (isCur ? "Current plan" : "Move to Free") : isCur && paidLive ? "Renew" : kind === "UPGRADE" || kind === "NEW" ? `Choose ${p.name}` : isCur ? "Renew" : `Switch to ${p.name}`;
                const disabled = isCur && (p.isFallback || !paidLive) && !(isCur && data.status === "TRIAL");
                return (
                  <div key={p.id} className={`relative flex flex-col rounded-2xl border bg-surface p-4 ${p.isPopular ? "border-2 border-brand" : "border-border"}`}>
                    {p.isPopular && <span className="absolute -top-2.5 right-3 rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-extrabold text-ink">★ MOST POPULAR</span>}
                    <div className="flex items-center justify-between"><b className="text-ink">{p.name}</b>{isCur && <span className="rounded-full bg-paper px-2 py-0.5 text-[11px] font-bold">Your plan</span>}</div>
                    <p className="mt-1"><b className="text-2xl text-ink">{rupees(price)}</b><span className="text-sm text-muted">{p.isFallback ? " forever" : cycle === "ANNUAL" ? "/year" : "/month"}</span></p>
                    {cycle === "ANNUAL" && annualSaving(p) > 0 && <p className="text-xs font-bold text-brand">Save {rupees(annualSaving(p))} a year</p>}
                    <ul className="mt-2 flex-1 space-y-1">
                      {p.highlights.map((h) => <li key={h} className="flex gap-1.5 text-sm text-ink-soft"><Check className="mt-0.5 h-4 w-4 shrink-0 text-brand" />{h}</li>)}
                    </ul>
                    <button type="button" disabled={disabled || busy} onClick={() => setPicked(p)}
                      className={`mt-3 min-h-11 rounded-xl text-sm font-bold disabled:opacity-50 ${p.isPopular && !isCur ? "bg-brand text-white" : "border-2 border-brand text-brand"}`}>
                      {data.status === "TRIAL" && isCur ? "Keep after trial" : label}
                    </button>
                  </div>
                );
              })}
            </div>
            {!data.paymentsEnabled && <p className="mt-2 text-sm text-amber-800">Online payment is being set up. Please contact Billo on WhatsApp to upgrade.</p>}
          </section>

          {!cur.isFallback && data.live && data.status !== "CANCELLED" && data.status !== "TRIAL" && (
            <button type="button" onClick={() => setConfirmCancel(true)} className="text-sm font-bold text-red-700">Cancel subscription</button>
          )}

          {/* Payments */}
          <section className="card p-4">
            <h2 className="font-bold text-ink">Payment history</h2>
            {payments.length === 0 ? (
              <p className="mt-2 text-sm text-muted">No payments yet.</p>
            ) : (
              <div className="mt-2 overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-sm">
                  <thead className="text-xs text-muted"><tr><th className="py-2">Transaction ID</th><th>Plan</th><th>Amount</th><th>Date</th><th>Method</th><th>Status</th><th>Receipt</th></tr></thead>
                  <tbody>
                    {payments.map((p) => (
                      <tr key={p.id} className="border-t border-border">
                        <td className="py-2 font-mono text-xs">{p.gatewayPaymentId ?? p.gatewayOrderId}</td>
                        <td>{p.plan.name} · {p.billingCycle === "ANNUAL" ? "Annual" : "Monthly"}</td>
                        <td className="font-bold">{rupees(p.amount / 100)}</td>
                        <td>{fmtDate(p.paidAt ?? p.createdAt)}</td>
                        <td className="uppercase">{p.paymentMethod ?? "—"}</td>
                        <td><span className={`rounded-full px-2 py-0.5 text-xs font-bold ${p.status === "PAID" ? "bg-green-100 text-green-800" : p.status === "FAILED" ? "bg-red-100 text-red-800" : "bg-paper text-muted"}`} title={p.failureReason ?? ""}>{p.status === "PAID" ? "Paid" : p.status === "FAILED" ? "Failed" : "Not completed"}</span></td>
                        <td>{p.status === "PAID" ? <a className="font-bold text-brand" href={`/api/payments/${p.id}/receipt`} target="_blank" rel="noopener">View</a> : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {picked && (
        <ConfirmSheet
          current={cur}
          paidLive={paidLive}
          target={picked}
          cycle={cycle}
          setCycle={setCycle}
          usage={data.usage}
          endDate={data.endDate}
          busy={busy}
          paymentsEnabled={data.paymentsEnabled}
          onClose={() => setPicked(null)}
          onPay={() => startPay(picked)}
          onSchedule={() => scheduleChange(picked)}
        />
      )}
      {confirmCancel &&
        createPortal(
          <Sheet onClose={() => setConfirmCancel(false)}>
            <h2 className="text-xl font-extrabold text-ink">Cancel subscription?</h2>
            <p className="mt-2 text-sm text-ink-soft">You keep {cur.name} until <b>{fmtDate(data.endDate)}</b>. After that you move to the Free plan. Your bills, products and staff are never deleted.</p>
            <button type="button" disabled={busy} onClick={cancel} className="mt-5 min-h-12 w-full rounded-xl bg-red-600 font-bold text-white disabled:opacity-60">Yes, cancel</button>
            <button type="button" onClick={() => setConfirmCancel(false)} className="mt-2 w-full py-2 text-sm font-bold text-muted">Keep my plan</button>
          </Sheet>,
          document.body
        )}
    </div>
  );
}

function Sheet({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/50 sm:items-center" onClick={onClose} role="dialog" aria-modal="true">
      <div className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-surface p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-end"><button type="button" aria-label="Close" onClick={onClose} className="-mr-2 -mt-2 rounded-full p-2 text-muted"><X className="h-5 w-5" /></button></div>
        {children}
      </div>
    </div>
  );
}

function ConfirmSheet(props: {
  current: Plan; paidLive: boolean; target: Plan; cycle: Cycle; setCycle: (c: Cycle) => void; usage: Record<LimitKey, number>; endDate: string | null;
  busy: boolean; paymentsEnabled: boolean; onClose: () => void; onPay: () => void; onSchedule: () => void;
}) {
  const { current, target, cycle } = props;
  const kind = classifyChange(current, props.paidLive, target);
  const smaller = kind === "DOWNGRADE" || target.isFallback;
  const price = priceFor(target, cycle);
  const gained = Object.keys(FEATURE_LABELS).filter((k) => hasFeature(target, k) && !hasFeature(current, k));
  const impact = downgradeImpact(current, target, props.usage);
  return createPortal(
    <Sheet onClose={props.onClose}>
      <p className="text-xs font-bold uppercase tracking-wider text-muted">{smaller ? "Change plan" : kind === "RENEW" ? "Renew" : "Upgrade"}</p>
      <h2 className="text-2xl font-extrabold text-ink">{target.name}</h2>
      {!target.isFallback && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          {(["MONTHLY", "ANNUAL"] as Cycle[]).map((c) => (
            <button key={c} type="button" onClick={() => props.setCycle(c)} className={`rounded-xl border-2 p-2 text-sm font-bold ${cycle === c ? "border-brand bg-brand-soft text-brand-dark" : "border-border text-ink-soft"}`}>
              {c === "MONTHLY" ? `Monthly ${rupees(target.monthlyPrice)}` : `Annual ${rupees(target.annualPrice)}`}
            </button>
          ))}
        </div>
      )}
      {gained.length > 0 && (
        <div className="mt-4"><p className="text-sm font-bold text-ink">You get</p>
          {gained.map((g) => <p key={g} className="flex items-center gap-2 text-sm text-ink-soft"><Check className="h-4 w-4 text-brand" />{FEATURE_LABELS[g]}</p>)}
        </div>
      )}
      {(["maxProducts", "maxStaff", "maxBranches"] as LimitKey[]).map((k) => {
        const a = limitOf(current, k), b = limitOf(target, k);
        if (a === b) return null;
        return <p key={k} className="mt-1 text-sm text-ink-soft"><span className="capitalize">{LIMIT_LABELS[k]}</span>: {a ?? "Unlimited"} → <b className="text-ink">{b ?? "Unlimited"}</b></p>;
      })}
      {smaller && (impact.lostFeatures.length > 0 || impact.overLimits.length > 0) && (
        <div className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          {impact.lostFeatures.length > 0 && <p><b>Will stop:</b> {impact.lostFeatures.map((f) => FEATURE_LABELS[f]).join(", ")}.</p>}
          {impact.overLimits.map((o) => (
            <p key={o.key} className="mt-1">You have {o.usage} {LIMIT_LABELS[o.key]} — {target.name} allows {o.max}. Nothing is deleted, but you can&apos;t add more until you&apos;re under the limit.</p>
          ))}
        </div>
      )}
      <p className="mt-4 text-sm text-muted">
        {smaller
          ? props.paidLive
            ? `Starts on ${fmtDate(props.endDate)}, when your current plan ends. You keep everything till then.`
            : "Starts now."
          : kind === "RENEW"
            ? "Adds one more period after your current end date."
            : "Starts today after payment. The rest of the old plan is not refunded."}
      </p>
      {smaller ? (
        <button type="button" disabled={props.busy} onClick={props.onSchedule} className="mt-4 min-h-12 w-full rounded-xl bg-brand font-bold text-white disabled:opacity-60">Confirm change</button>
      ) : (
        <button type="button" disabled={props.busy || !props.paymentsEnabled} onClick={props.onPay} className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand font-bold text-white disabled:opacity-60">
          {props.busy && <Loader2 className="h-4 w-4 animate-spin" />} Pay {rupees(price)} · UPI / Card
        </button>
      )}
      <p className="mt-2 text-center text-xs text-muted">Secure payment by Razorpay. The plan switches only after the payment is confirmed.</p>
    </Sheet>,
    document.body
  );
}
