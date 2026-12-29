"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { ChevronDown, Eye, EyeOff, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { toast } from "@/stores/toastStore";

/** Profile → Change password (owner, manager, cashier, kitchen — everyone changes their own). */
export function ChangePasswordCard() {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (pw.length < 6) return setError("New password must be at least 6 characters.");
    if (pw !== pw2) return setError("Both new passwords must be the same.");
    setBusy(true);
    const res = await fetch("/api/profile/password", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ current, password: pw }) }).catch(() => null);
    const data = (await res?.json().catch(() => ({}))) as { error?: string; loginId?: string } | undefined;
    if (!res?.ok) {
      setBusy(false);
      return setError(data?.error ?? "Couldn't change the password. Please try again.");
    }
    // The old login is signed out everywhere; sign this phone in again with the new password.
    const again = data?.loginId ? await signIn("credentials", { email: data.loginId, password: pw, redirect: false }).catch(() => null) : null;
    toast.success("Password changed");
    if (again?.ok && !again.error) window.location.reload();
    else window.location.replace("/login");
  }

  const type = show ? "text" : "password";
  return (
    <div className="rounded-2xl border border-border bg-surface shadow-sm">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-3 p-4 text-left" aria-expanded={open}>
        <KeyRound className="h-5 w-5 shrink-0 text-brand" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block font-bold text-ink">Change password</span>
          <span className="block text-sm text-muted">Set a new password for your login</span>
        </span>
        <ChevronDown className="h-5 w-5 text-muted" style={{ transform: open ? "rotate(180deg)" : undefined, transition: "transform .15s" }} aria-hidden />
      </button>
      {open && (
        <form onSubmit={save} className="space-y-3 border-t border-border p-4">
          <div>
            <label className="field-label" htmlFor="cp-cur">Current password</label>
            <input id="cp-cur" type={type} required autoComplete="current-password" className="field" value={current} onChange={(e) => setCurrent(e.target.value)} />
          </div>
          <div>
            <label className="field-label" htmlFor="cp-new">New password</label>
            <input id="cp-new" type={type} required minLength={6} autoComplete="new-password" className="field" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="At least 6 characters" />
          </div>
          <div>
            <label className="field-label" htmlFor="cp-new2">Type new password again</label>
            <input id="cp-new2" type={type} required minLength={6} autoComplete="new-password" className="field" value={pw2} onChange={(e) => setPw2(e.target.value)} placeholder="Same password" />
          </div>
          <button type="button" onClick={() => setShow((s) => !s)} className="inline-flex items-center gap-2 text-sm font-semibold text-brand">
            {show ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />} {show ? "Hide passwords" : "Show passwords"}
          </button>
          {error && <p className="rounded-xl border border-danger/30 bg-danger-soft px-3 py-2 text-sm font-medium text-danger">{error}</p>}
          <Button type="submit" className="w-full" loading={busy} disabled={!current || pw.length < 6 || pw2.length < 6}>
            Change password
          </Button>
          <p className="text-xs text-muted">Other phones logged in to your account will need the new password.</p>
        </form>
      )}
    </div>
  );
}
