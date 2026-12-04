"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const KINDS = [
  { id: "NOTE", label: "Note" },
  { id: "CALL", label: "Called" },
  { id: "ISSUE", label: "Issue" },
  { id: "RESOLVED", label: "Resolved" },
] as const;

/** Billo team: add a support note / call log to a shop. Saved in the shop's activity timeline. */
export function ShopNotes({ shopId }: { shopId: string }) {
  const [text, setText] = useState("");
  const [kind, setKind] = useState<(typeof KINDS)[number]["id"]>("NOTE");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const router = useRouter();

  async function save() {
    if (!text.trim()) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch(`/api/admin/shops/${shopId}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, kind }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "Couldn't save the note.");
      setText("");
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="adm-pills" style={{ marginBottom: 8 }}>
        {KINDS.map((k) => (
          <button key={k.id} type="button" onClick={() => setKind(k.id)} className={`adm-pill${kind === k.id ? " on" : ""}`} style={{ cursor: "pointer" }}>
            {k.label}
          </button>
        ))}
      </div>
      <textarea
        className="adm-input"
        rows={3}
        value={text}
        maxLength={1000}
        onChange={(e) => setText(e.target.value)}
        placeholder="e.g. Called owner — printer was off, fixed. Wants Hindi bills."
      />
      {err && <p style={{ color: "var(--a-bad)", fontSize: 13, margin: "6px 0 0" }}>{err}</p>}
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 8 }}>
        <button type="button" className="adm-btn primary" disabled={busy || !text.trim()} onClick={save} style={{ opacity: busy || !text.trim() ? 0.6 : 1 }}>
          {busy ? "Saving…" : "Save note"}
        </button>
      </div>
    </div>
  );
}
