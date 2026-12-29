"use client";

import { useState } from "react";
import { Mail } from "lucide-react";
import { Button } from "@/components/ui/Button";

/** Mobile-only accounts: add an email so "Forgot password" can send a code without calling support. */
export function AddEmailCard() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const res = await fetch("/api/profile/email", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) }).catch(() => null);
    const data = (await res?.json().catch(() => ({}))) as { error?: string } | undefined;
    setBusy(false);
    if (!res?.ok) return setMsg({ ok: false, text: data?.error ?? "Couldn't save. Please try again." });
    setMsg({ ok: true, text: "Email saved. If you forget your password, the code will come here." });
    setPassword("");
    window.setTimeout(() => window.location.reload(), 1500);
  }

  return (
    <form onSubmit={save} className="space-y-3 rounded-2xl border border-border bg-surface p-4 shadow-sm">
      <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
        <Mail size={20} className="text-brand" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden />
        <div>
          <p className="font-bold text-ink">Add an email (for forgot password)</p>
          <p className="text-sm text-muted">You log in with your mobile number. If you ever forget your password, we send a code to this email.</p>
        </div>
      </div>
      <input type="email" required className="field" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="owner@gmail.com" />
      <input type="password" required className="field" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Your current password" autoComplete="current-password" />
      {msg && <p className={`rounded-xl px-3 py-2 text-sm font-medium ${msg.ok ? "bg-success/10 text-success" : "bg-danger-soft text-danger"}`}>{msg.text}</p>}
      <Button type="submit" className="w-full" loading={busy} disabled={!email || !password}>Save email</Button>
    </form>
  );
}
