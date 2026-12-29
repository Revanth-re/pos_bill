"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Check, KeyRound, MessageCircle, Phone, X } from "lucide-react";

interface Req {
  rid: string;
  requestedAt: string;
  name: string;
  phone: string | null;
  email: string;
  shop: string;
  shopId: string;
  role: string;
}

const ago = (iso: string) => {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  return m < 1 ? "just now" : `${m} min ago`;
};

/**
 * Billo team: owners who asked to reset their password (no email / WhatsApp code).
 * Approve → their waiting screen opens "Set new password" by itself.
 * Approve only if you know it's really them (they messaged from that number, or you called).
 */
export function ResetRequests() {
  const [list, setList] = useState<Req[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await fetch("/api/admin/reset-requests", { cache: "no-store" }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    if (r?.requests) setList(r.requests as Req[]);
  }, []);

  useEffect(() => {
    const first = window.setTimeout(load, 0);
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 15000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(t);
    };
  }, [load]);

  async function decide(r: Req, approve: boolean) {
    if (approve && !window.confirm(`Approve password reset for ${r.name} (${r.shop})?\n\nOnly approve if they messaged from ${r.phone ?? "their number"} or you called them.`)) return;
    setBusy(r.rid);
    setMsg(null);
    const res = await fetch("/api/admin/reset-requests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rid: r.rid, approve }) }).catch(() => null);
    setBusy(null);
    if (!res?.ok) setMsg("That request expired or was already handled.");
    else setMsg(approve ? `Approved. ${r.name}'s screen now shows "Set new password".` : "Rejected.");
    void load();
  }

  if (!list || list.length === 0) return null;
  return (
    <div className="adm-card" style={{ marginBottom: 16, border: "2px solid #f0b429", padding: 0 }}>
      <div style={{ padding: "12px 14px", display: "flex", alignItems: "center", gap: 8, borderBottom: "1px solid var(--a-line)", background: "#FFF8E6" }}>
        <KeyRound style={{ width: 18, height: 18 }} />
        <b>Password reset requests ({list.length})</b>
        <span className="muted" style={{ marginLeft: "auto", fontSize: 12 }}>Approve only if you know it&apos;s them</span>
      </div>
      {msg && <p style={{ padding: "8px 14px", fontSize: 13, fontWeight: 700, color: "var(--a-good, #15803d)" }}>{msg}</p>}
      <div className="adm-tw">
        <table className="adm-table" style={{ minWidth: 760 }}>
          <thead><tr><th>Person</th><th>Shop</th><th>Mobile</th><th>Asked</th><th>Check</th><th>Decide</th></tr></thead>
          <tbody>
            {list.map((r) => {
              const wa = (r.phone ?? "").replace(/\D/g, "");
              return (
                <tr key={r.rid}>
                  <td><b>{r.name}</b><div className="muted">{r.email || "No email"} · {r.role.toLowerCase()}</div></td>
                  <td>{r.shopId ? <Link href={`/admin/shops/${r.shopId}`} className="adm-card-link">{r.shop}</Link> : r.shop}</td>
                  <td style={{ whiteSpace: "nowrap" }}>{r.phone ?? "—"}</td>
                  <td style={{ whiteSpace: "nowrap" }}>{ago(r.requestedAt)}</td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    {wa && <a className="adm-btn wa" href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer"><MessageCircle /> Chat</a>}{" "}
                    {r.phone && <a className="adm-btn" href={`tel:${r.phone}`}><Phone /> Call</a>}
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    <button type="button" className="adm-btn primary" disabled={busy === r.rid} onClick={() => decide(r, true)}><Check /> Approve</button>{" "}
                    <button type="button" className="adm-btn" disabled={busy === r.rid} onClick={() => decide(r, false)}><X /> Reject</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
