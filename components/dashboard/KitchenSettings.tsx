"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChefHat } from "lucide-react";
import { Toggle } from "@/components/ui/Toggle";
import { toast } from "@/stores/toastStore";
import { useTr } from "@/lib/i18n/useTr";

/**
 * Kitchen screen (KDS) on/off. Off: no Kitchen menu, no Kitchen role — bills just print as usual.
 * On: cook sees new orders on a phone/tablet and taps Ready.
 */
export function KitchenSettings({ initial, kitchenStaff, canEdit }: { initial: boolean; kitchenStaff: number; canEdit: boolean }) {
  const tr = useTr();
  const [on, setOn] = useState(initial);
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function toggle() {
    const next = !on;
    setBusy(true);
    try {
      const res = await fetch("/api/business", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kitchenEnabled: next }) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? tr("Unable to save"));
      setOn(next);
      toast.success(next ? tr("Kitchen screen turned on") : tr("Kitchen screen turned off"));
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-soft"><ChefHat className="h-6 w-6 text-brand" /></span>
        <div className="min-w-0 flex-1">
          <p className="font-bold text-ink">{tr("Use kitchen screen")}</p>
          <p className="text-sm text-muted">{on ? tr("Orders show on the kitchen phone/tablet. Cook taps Ready.") : tr("Off — the cook works from the printed bill or kitchen slip.")}</p>
        </div>
        <Toggle size="lg" checked={on} disabled={!canEdit || busy} onChange={() => void toggle()} label={tr("Use kitchen screen")} />
      </div>
      {on && (
        <ol className="space-y-1 rounded-xl bg-paper p-3 text-sm text-ink-soft">
          <li>{tr("1. Add a staff login with role Kitchen (Staff page) — or open More → Kitchen display on any phone.")}</li>
          <li>{tr("2. Every bill appears there instantly under To cook.")}</li>
          <li>{tr("3. Cook taps Ready → the token shows in Ready for the counter to call → tap the token when served.")}</li>
        </ol>
      )}
      {!on && kitchenStaff > 0 && (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{kitchenStaff === 1 ? tr("1 kitchen login will see “Kitchen screen is off” until you turn it back on.") : tr("{n} kitchen logins will see “Kitchen screen is off” until you turn it back on.", { n: kitchenStaff })}</p>
      )}
    </div>
  );
}
