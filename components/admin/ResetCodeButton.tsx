"use client";

import { useState } from "react";
import { KeyRound, MessageCircle } from "lucide-react";

/**
 * Billo team: make a 6-digit password reset code for someone who forgot their password.
 * Only send it to the SAME WhatsApp number the account logs in with.
 */
export function ResetCodeButton({ userId, phone, name }: { userId: string; phone?: string | null; name: string }) {
  const [code, setCode] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function make() {
    if (!window.confirm(`Make a password reset code for ${name}?\n\nOnly send it if the WhatsApp message came from ${phone ?? "their login number"}.`)) return;
    setBusy(true);
    setErr(null);
    const res = await fetch(`/api/admin/users/${userId}/reset-code`, { method: "POST" }).catch(() => null);
    const data = (await res?.json().catch(() => ({}))) as { code?: string; error?: string } | undefined;
    setBusy(false);
    if (!res?.ok || !data?.code) {
      setErr(data?.error ?? "Couldn't make a code.");
      return;
    }
    setCode(data.code);
  }

  const wa = phone ? phone.replace(/\D/g, "") : "";
  const msg = code
    ? `Your Billo password reset code is ${code}. Type it on the Billo Forgot password screen. Valid for 30 minutes. Don't share it with anyone.`
    : "";

  if (code) {
    return (
      <span style={{ display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <b style={{ fontSize: 16, letterSpacing: 3 }}>{code}</b>
        {wa && (
          <a className="adm-btn wa" href={`https://wa.me/${wa}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noopener noreferrer">
            <MessageCircle /> Send
          </a>
        )}
      </span>
    );
  }
  return (
    <span style={{ display: "inline-flex", flexDirection: "column", gap: 2 }}>
      <button type="button" className="adm-btn" onClick={make} disabled={busy}>
        <KeyRound /> {busy ? "Making…" : "Reset code"}
      </button>
      {err && <small style={{ color: "var(--a-bad, #c0392b)" }}>{err}</small>}
    </span>
  );
}
