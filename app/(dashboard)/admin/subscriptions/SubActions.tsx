"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/stores/toastStore";

type Mode = "assign" | "extend" | "cancel" | "history" | null;
interface History {
  payments: { id: string; amount: number; status: string; paidAt: string | null; createdAt: string; gatewayPaymentId: string | null; gatewayOrderId: string; plan: { name: string } }[];
  events: { id: string; type: string; fromPlan: string | null; toPlan: string | null; reason: string | null; actorEmail: string | null; createdAt: string }[];
}

/** Assign / extend / cancel with a required reason (saved in the subscription history). */
export function SubActions({ businessId, shopName, plans }: { businessId: string; shopName: string; plans: { slug: string; name: string }[] }) {
  const [mode, setMode] = useState<Mode>(null);
  const [plan, setPlan] = useState(plans[plans.length - 1]?.slug ?? "");
  const [cycle, setCycle] = useState<"MONTHLY" | "ANNUAL">("MONTHLY");
  const [days, setDays] = useState("30");
  const [immediate, setImmediate] = useState(false);
  const [reason, setReason] = useState("");
  const [hist, setHist] = useState<History | null>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function open(m: Mode) {
    setMode(m);
    if (m === "history") {
      const r = await fetch(`/api/admin/subscriptions/${businessId}`, { cache: "no-store" });
      setHist(r.ok ? await r.json() : null);
    }
  }
  async function submit() {
    setBusy(true);
    try {
      const body = mode === "assign" ? { action: "assign", plan, cycle, days: days ? Number(days) : null, reason } : mode === "extend" ? { action: "extend", days: Number(days), reason } : { action: "cancel", immediate, reason };
      const r = await fetch(`/api/admin/subscriptions/${businessId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "Failed");
      toast.success("Saved");
      setMode(null);
      setReason("");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const btn = (m: Mode, label: string) => <button type="button" onClick={() => open(m)} className="font-bold text-brand hover:underline">{label}</button>;
  return (
    <div className="flex flex-wrap gap-x-2 gap-y-1">
      {btn("assign", "Assign plan")}·{btn("extend", "Extend")}·{btn("cancel", "Cancel")}·{btn("history", "History")}
      {mode && (
        <div className="fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto bg-black/50 p-4" onClick={() => setMode(null)}>
          <div className="my-10 w-full max-w-lg rounded-3xl bg-surface p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-extrabold text-ink">{shopName}</h3>
            {mode === "history" ? (
              <div className="mt-3 max-h-[60vh] space-y-4 overflow-y-auto text-sm">
                <div><p className="font-bold">Payments</p>{(hist?.payments ?? []).map((p) => <p key={p.id} className="border-t border-border py-1">₹{p.amount / 100} · {p.plan.name} · {p.status} · {new Date(p.paidAt ?? p.createdAt).toLocaleDateString("en-IN")} <span className="font-mono text-xs text-muted">{p.gatewayPaymentId ?? p.gatewayOrderId}</span></p>)}{hist?.payments.length === 0 && <p className="text-muted">None</p>}</div>
                <div><p className="font-bold">Plan history</p>{(hist?.events ?? []).map((e) => <p key={e.id} className="border-t border-border py-1"><b>{e.type}</b> {e.fromPlan ?? ""}{e.toPlan ? ` → ${e.toPlan}` : ""} · {new Date(e.createdAt).toLocaleString("en-IN")}{e.actorEmail ? ` · ${e.actorEmail}` : ""}{e.reason ? <><br /><span className="text-muted">{e.reason}</span></> : null}</p>)}</div>
              </div>
            ) : (
              <div className="mt-3 space-y-3 text-sm">
                {mode === "assign" && (
                  <>
                    <select className="field" value={plan} onChange={(e) => setPlan(e.target.value)}>{plans.map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}</select>
                    <select className="field" value={cycle} onChange={(e) => setCycle(e.target.value as "MONTHLY" | "ANNUAL")}><option value="MONTHLY">Monthly</option><option value="ANNUAL">Annual</option></select>
                    <label className="block text-xs font-semibold text-muted">Days (empty = one billing cycle)<input className="field mt-1" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, ""))} /></label>
                  </>
                )}
                {mode === "extend" && <label className="block text-xs font-semibold text-muted">Add days<input className="field mt-1" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, ""))} /></label>}
                {mode === "cancel" && <label className="flex items-center gap-2"><input type="checkbox" checked={immediate} onChange={(e) => setImmediate(e.target.checked)} /> End right now (otherwise keeps access until the end date)</label>}
                <label className="block text-xs font-semibold text-muted">Reason (saved in audit log)<input className="field mt-1" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. paid by cash at shop" /></label>
                <button type="button" disabled={busy || reason.trim().length < 3} onClick={submit} className="min-h-11 w-full rounded-xl bg-brand font-bold text-white disabled:opacity-50">Save</button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
