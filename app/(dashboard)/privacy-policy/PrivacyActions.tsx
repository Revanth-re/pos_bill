"use client";

import { useState } from "react";
import { Check, CheckCircle2, Download } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { toast } from "@/stores/toastStore";

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true });
const mask = (p: string) => {
  const d = p.replace(/\D/g, "").slice(-10);
  return d.length === 10 ? `${d.slice(0, 2)}xxxxx${d.slice(7)}` : "";
};

/** Tick + "I accept", and "Download PDF" (with the Billo logo and the acknowledgement). */
export function PrivacyActions({ ack, accepted }: { ack: string; accepted: { at: string; name: string; phone: string } | null }) {
  const [done, setDone] = useState(accepted);
  const [ticked, setTicked] = useState(false);
  const [busy, setBusy] = useState(false);

  async function accept() {
    setBusy(true);
    const res = await fetch("/api/privacy/accept", { method: "POST" }).catch(() => null);
    const data = (await res?.json().catch(() => ({}))) as { at?: string; error?: string } | undefined;
    setBusy(false);
    if (!res?.ok || !data?.at) return toast.error(data?.error ?? "Couldn't save. Please try again.");
    setDone({ at: data.at, name: "", phone: "" });
    toast.success("Thank you. Policy accepted.");
  }

  return (
    <div className="space-y-3 rounded-2xl border border-border bg-surface p-4 shadow-sm">
      {done ? (
        <div className="flex items-start gap-2 rounded-xl p-3 text-sm font-bold" style={{ background: "#E6F4EA", color: "#1e5b30" }}>
          <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden />
          <span>
            Accepted on {when(done.at)}
            {done.name ? ` by ${done.name}` : ""}
            {done.phone && mask(done.phone) ? ` (${mask(done.phone)})` : ""}
          </span>
        </div>
      ) : (
        <>
          <button type="button" onClick={() => setTicked((t) => !t)} className="flex w-full items-start gap-3 text-left" aria-pressed={ticked}>
            <span
              className="flex shrink-0 items-center justify-center rounded-md border-2 border-brand"
              style={{ width: 24, height: 24, background: ticked ? "var(--brand, #075E63)" : "#fff", color: "#fff" }}
            >
              {ticked && <Check className="h-4 w-4" aria-hidden />}
            </span>
            <span className="text-sm text-ink">{ack}</span>
          </button>
          <Button className="w-full" size="lg" loading={busy} disabled={!ticked} onClick={() => void accept()}>
            I accept
          </Button>
        </>
      )}
      <a
        href="/api/privacy/pdf"
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border-2 border-brand text-base font-bold text-brand"
      >
        <Download className="h-5 w-5" aria-hidden /> Download PDF
      </a>
    </div>
  );
}
