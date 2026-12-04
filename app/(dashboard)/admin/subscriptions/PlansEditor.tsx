"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/stores/toastStore";
import { FEATURE_LABELS } from "@/lib/subscription/core";

interface P {
  id: string; slug: string; name: string; description: string | null; monthlyPrice: number; annualPrice: number;
  features: Record<string, boolean>; limits: Record<string, number | null | undefined>; highlights: string[];
  isActive: boolean; isPopular: boolean; isFallback?: boolean; displayOrder?: number;
}
const EMPTY: P = { id: "", slug: "", name: "", description: "", monthlyPrice: 0, annualPrice: 0, features: { billing: true, thermal_printing: true }, limits: { maxProducts: 50, maxStaff: 0, maxBranches: 1, maxStalls: 0, historyDays: 90 }, highlights: [], isActive: true, isPopular: false, displayOrder: 9 };

/** Edit prices, limits, features and visibility — no code change needed. */
export function PlansEditor({ plans }: { plans: P[] }) {
  const [edit, setEdit] = useState<P | null>(null);
  const [newKey, setNewKey] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const keys = Array.from(new Set([...Object.keys(FEATURE_LABELS), ...plans.flatMap((p) => Object.keys(p.features))]));

  async function save() {
    if (!edit) return;
    setBusy(true);
    try {
      const body = {
        name: edit.name, slug: edit.slug, description: edit.description || null, monthlyPrice: Number(edit.monthlyPrice), annualPrice: Number(edit.annualPrice),
        features: edit.features, limits: { ...edit.limits, maxProducts: edit.limits.maxProducts ?? null, maxStaff: edit.limits.maxStaff ?? null, maxBranches: edit.limits.maxBranches ?? null, maxStalls: edit.limits.maxStalls ?? null, historyDays: edit.limits.historyDays ?? null },
        highlights: edit.highlights.filter(Boolean), isActive: edit.isActive, isPopular: edit.isPopular, displayOrder: Number(edit.displayOrder ?? 0),
      };
      const r = await fetch(edit.id ? `/api/admin/plans/${edit.id}` : "/api/admin/plans", { method: edit.id ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "Unable to save");
      toast.success("Plan saved");
      setEdit(null);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const limitInput = (k: "maxProducts" | "maxStaff" | "maxBranches" | "maxStalls" | "historyDays", label: string) => (
    <label className="text-xs font-semibold text-muted">
      {label} <span className="font-normal">(empty = unlimited)</span>
      <input className="field mt-1" inputMode="numeric" value={edit?.limits[k] ?? ""} onChange={(e) => setEdit((x) => x && { ...x, limits: { ...x.limits, [k]: e.target.value === "" ? null : Math.max(0, Number(e.target.value) || 0) } })} />
    </label>
  );

  return (
    <section className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
      <div className="card p-4">
        <div className="flex items-center justify-between"><h2 className="text-lg font-bold text-ink">Plans</h2>
          <button type="button" onClick={() => setEdit({ ...EMPTY })} className="rounded-xl bg-brand px-3 py-2 text-sm font-bold text-white">+ New plan</button></div>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[620px] text-left text-sm">
            <thead className="text-xs text-muted"><tr><th className="py-2">Plan</th><th>Monthly</th><th>Annual</th><th>Products</th><th>Staff</th><th>Stalls</th><th>History</th><th>Status</th><th /></tr></thead>
            <tbody>
              {plans.map((p) => (
                <tr key={p.id} className="border-t border-border">
                  <td className="py-2 font-bold">{p.name} {p.isPopular && <span className="ml-1 rounded-full bg-accent px-2 py-0.5 text-[10px] font-extrabold">★ Popular</span>}{p.isFallback && <span className="ml-1 rounded-full bg-paper px-2 py-0.5 text-[10px]">fallback</span>}</td>
                  <td>₹{p.monthlyPrice}</td><td>₹{p.annualPrice}</td>
                  <td>{p.limits.maxProducts ?? "Unlimited"}</td><td>{p.limits.maxStaff ?? "Unlimited"}</td><td>{p.limits.maxStalls === 0 ? "—" : p.limits.maxStalls ?? "Unlimited"}</td><td>{p.limits.historyDays ? `${p.limits.historyDays} days` : "All"}</td>
                  <td><span className={`rounded-full px-2 py-0.5 text-xs font-bold ${p.isActive ? "bg-green-100 text-green-800" : "bg-paper text-muted"}`}>{p.isActive ? "Active" : "Hidden"}</span></td>
                  <td><button type="button" className="font-bold text-brand" onClick={() => setEdit({ ...p, features: { ...p.features }, limits: { ...p.limits }, highlights: [...p.highlights] })}>Edit</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="card p-4">
        <h2 className="text-lg font-bold text-ink">Features by plan</h2>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted"><tr><th className="py-2 text-left">Feature</th>{plans.map((p) => <th key={p.id} style={{ padding: "0 6px", textAlign: "center" }}>{p.name}</th>)}</tr></thead>
            <tbody>{keys.map((k) => <tr key={k} className="border-t border-border"><td className="py-1.5">{FEATURE_LABELS[k] ?? k}</td>{plans.map((p) => <td key={p.id} className={`text-center font-extrabold ${p.features[k] ? "text-brand" : "text-muted"}`}>{p.features[k] ? "✓" : "–"}</td>)}</tr>)}</tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-muted">Click Edit on a plan to switch features on/off.</p>
      </div>

      {edit && (
        <div className="fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto bg-black/50 p-4" onClick={() => setEdit(null)}>
          <div className="my-8 w-full max-w-2xl rounded-3xl bg-surface p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-xl font-extrabold text-ink">{edit.id ? `Edit ${edit.name}` : "New plan"}</h3>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <label className="text-xs font-semibold text-muted">Name<input className="field mt-1" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></label>
              <label className="text-xs font-semibold text-muted">Short name (url)<input className="field mt-1" value={edit.slug} disabled={Boolean(edit.isFallback)} onChange={(e) => setEdit({ ...edit, slug: e.target.value })} /></label>
              <label className="text-xs font-semibold text-muted">Monthly price ₹<input className="field mt-1" inputMode="numeric" value={edit.monthlyPrice} onChange={(e) => setEdit({ ...edit, monthlyPrice: Number(e.target.value) || 0 })} /></label>
              <label className="text-xs font-semibold text-muted">Annual price ₹<input className="field mt-1" inputMode="numeric" value={edit.annualPrice} onChange={(e) => setEdit({ ...edit, annualPrice: Number(e.target.value) || 0 })} /></label>
              {limitInput("maxProducts", "Max products")}
              {limitInput("maxStaff", "Max staff logins")}
              {limitInput("maxBranches", "Max branches")}
              {limitInput("maxStalls", "Max stalls (0 = no stalls)")}
              {limitInput("historyDays", "Days of history (bills / reports)")}
              <label className="text-xs font-semibold text-muted">Display order<input className="field mt-1" inputMode="numeric" value={edit.displayOrder ?? 0} onChange={(e) => setEdit({ ...edit, displayOrder: Number(e.target.value) || 0 })} /></label>
              <label className="col-span-2 text-xs font-semibold text-muted">Description<input className="field mt-1" value={edit.description ?? ""} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></label>
              <label className="col-span-2 text-xs font-semibold text-muted">Pricing card lines (one per line)<textarea className="field mt-1 min-h-24" value={edit.highlights.join("\n")} onChange={(e) => setEdit({ ...edit, highlights: e.target.value.split("\n") })} /></label>
            </div>
            <div className="mt-4 flex flex-wrap gap-4 text-sm font-semibold">
              <label className="flex items-center gap-2"><input type="checkbox" checked={edit.isActive} disabled={Boolean(edit.isFallback)} onChange={(e) => setEdit({ ...edit, isActive: e.target.checked })} /> Show on pricing (active)</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={edit.isPopular} onChange={(e) => setEdit({ ...edit, isPopular: e.target.checked })} /> Recommended (★ Most popular)</label>
            </div>
            <p className="mt-4 text-sm font-bold text-ink">Features</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {keys.map((k) => (
                <label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(edit.features[k])} onChange={(e) => setEdit({ ...edit, features: { ...edit.features, [k]: e.target.checked } })} />{FEATURE_LABELS[k] ?? k}</label>
              ))}
            </div>
            <div className="mt-2 flex gap-2">
              <input className="field" placeholder="new_feature_key" value={newKey} onChange={(e) => setNewKey(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))} />
              <button type="button" className="rounded-xl border border-border px-3 text-sm font-bold" onClick={() => { if (newKey.length > 1) { setEdit({ ...edit, features: { ...edit.features, [newKey]: true } }); setNewKey(""); } }}>Add feature</button>
            </div>
            <p className="mt-1 text-xs text-muted">New feature keys only take effect where the app checks them (developer adds the check once).</p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setEdit(null)} className="rounded-xl px-4 py-2 font-bold text-muted">Cancel</button>
              <button type="button" disabled={busy} onClick={save} className="rounded-xl bg-brand px-5 py-2 font-bold text-white disabled:opacity-60">Save plan</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
