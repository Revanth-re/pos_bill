"use client";

import { useState } from "react";
import { Phone } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { toast } from "@/stores/toastStore";
import { getLastLogin, saveLastLogin } from "@/lib/auth/lastLogin";

/** Profile → "Mobile (login)" with a Change button (new number + current password). */
export function MobileRow({ mobile }: { mobile: string }) {
  const [open, setOpen] = useState(false);
  const [num, setNum] = useState("");
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setErr(null);
    const res = await fetch("/api/profile/mobile", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mobile: num, password: pw }) }).catch(() => null);
    const data = (await res?.json().catch(() => ({}))) as { error?: string; mobile?: string } | undefined;
    setBusy(false);
    if (!res?.ok || !data?.mobile) return setErr(data?.error ?? "Couldn't change the number. Please try again.");
    // The login screen on this phone remembers the new number.
    const last = getLastLogin();
    if (last) saveLastLogin({ ...last, id: data.mobile });
    toast.success(`Mobile number changed. Log in with ${data.mobile} from now.`);
    setOpen(false);
    window.setTimeout(() => window.location.reload(), 900);
  }

  return (
    <>
      <div className="flex items-center gap-3 p-4">
        <Phone className="h-5 w-5 shrink-0 text-ink-soft" />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-muted">Mobile (login)</p>
          <p className="truncate font-bold text-ink">{mobile || "Not added"}</p>
        </div>
        <button type="button" onClick={() => { setOpen(true); setErr(null); }} className="min-h-9 shrink-0 rounded-lg border-2 border-brand px-3 text-sm font-bold text-brand">
          {mobile ? "Change" : "Add"}
        </button>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 sm:items-center sm:p-4" onClick={() => !busy && setOpen(false)}>
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
            className="w-full space-y-3 rounded-t-3xl bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:max-w-sm sm:rounded-3xl"
          >
            <div>
              <p className="text-lg font-extrabold text-ink">Change mobile number</p>
              <p className="text-sm text-muted">You will log in with the new number</p>
            </div>
            {mobile && (
              <div>
                <label className="field-label">Current number</label>
                <input className="field" value={mobile} disabled style={{ background: "#f4f6f6", color: "#647474" }} />
              </div>
            )}
            <div>
              <label className="field-label" htmlFor="new-mobile">New mobile number</label>
              <div style={{ display: "flex" }}>
                <span className="flex items-center rounded-l-xl border border-r-0 border-border bg-paper px-3 font-semibold text-ink-soft">+91</span>
                <input id="new-mobile" type="tel" inputMode="numeric" maxLength={14} required autoFocus className="field" style={{ borderTopLeftRadius: 0, borderBottomLeftRadius: 0 }} value={num} onChange={(e) => setNum(e.target.value)} placeholder="98765 43210" />
              </div>
            </div>
            <div>
              <label className="field-label" htmlFor="mobile-pw">Current password</label>
              <input id="mobile-pw" type="password" required autoComplete="current-password" className="field" value={pw} onChange={(e) => setPw(e.target.value)} />
            </div>
            <p className="rounded-xl p-3 text-sm" style={{ background: "#FFF6DC", color: "#6b5100" }}>
              Your old number will stop working for login. Bills, items and customers stay the same.
            </p>
            {err && <p className="rounded-xl border border-danger/30 bg-danger-soft px-3 py-2 text-sm font-medium text-danger">{err}</p>}
            <div className="grid grid-cols-2 gap-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
              <Button type="submit" loading={busy} disabled={num.replace(/\D/g, "").length < 10 || !pw}>Change number</Button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
