"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, MessageCircle, Users, XCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { supportResetLink } from "@/lib/support";

type Step = "id" | "code" | "wait" | "owner" | "password" | "done";
const REQ_KEY = "billo-reset-request"; // { rid, id, at } so a reload keeps waiting
const RESEND_SECONDS = 30;

/**
 * Forgot password, 3 steps:
 *  1. Mobile number (or email)
 *  2. 6-digit code — by email (automatic), or on WhatsApp from the Billo team
 *     (cashier / kitchen staff: the shop owner resets it from More → Staff)
 *  3. Set a new password
 */
export default function ForgotPasswordPage() {
  const [step, setStep] = useState<Step>("id");
  const [via, setVia] = useState<"email" | "support" | "whatsapp">("support");
  const [botLink, setBotLink] = useState<string | null>(null);
  const [id, setId] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [otp, setOtp] = useState("");
  const [ticket, setTicket] = useState<{ ticket: string; key: string } | null>(null);
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(0); // seconds until "send again" works
  const [rid, setRid] = useState<string | null>(null); // waiting for Billo-team approval
  const [rejected, setRejected] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => {
      const fromUrl = new URLSearchParams(window.location.search).get("id");
      if (fromUrl) setId(fromUrl);
      // Came back while a request was waiting for approval → keep waiting.
      try {
        const saved = JSON.parse(localStorage.getItem(REQ_KEY) ?? "null") as { rid: string; id: string; at: number } | null;
        if (saved && Date.now() - saved.at < 30 * 60 * 1000 && (!fromUrl || fromUrl === saved.id)) {
          setId(saved.id);
          setRid(saved.rid);
          setVia("support");
          setStep("wait");
        }
      } catch {
        /* ignore */
      }
    }, 0);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    if (wait <= 0) return;
    const t = window.setTimeout(() => setWait((w) => w - 1), 1000);
    return () => window.clearTimeout(t);
  }, [wait]);

  // Waiting screen: ask every 4 s whether the Billo team approved.
  useEffect(() => {
    if (step !== "wait" || !rid) return;
    let stop = false;
    const tick = async () => {
      const r = await fetch(`/api/auth/reset-request?rid=${encodeURIComponent(rid)}`, { cache: "no-store" }).then((x) => x.json()).catch(() => null);
      if (stop || !r) return;
      if (r.status === "approved" && typeof r.ticket === "string" && typeof r.key === "string") {
        localStorage.removeItem(REQ_KEY);
        setTicket({ ticket: r.ticket, key: r.key });
        setStep("password");
      } else if (r.status === "rejected" || r.status === "expired") {
        localStorage.removeItem(REQ_KEY);
        setRejected(true);
      }
    };
    void tick();
    const t = window.setInterval(tick, 4000);
    return () => {
      stop = true;
      window.clearInterval(t);
    };
  }, [step, rid]);

  async function post(url: string, body: unknown): Promise<Record<string, unknown> | null> {
    setBusy(true);
    setError(null);
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    setBusy(false);
    if (!res) {
      setError("No internet. Please try again.");
      return null;
    }
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      setError(typeof data.error === "string" ? data.error : "Something went wrong. Please try again.");
      return null;
    }
    return data;
  }

  async function sendCode() {
    const r = await post("/api/auth/forgot-password", { id });
    if (!r) return;
    setOtp("");
    if (r.via === "owner") return setStep("owner");
    setVia(r.via === "email" ? "email" : r.via === "whatsapp" ? "whatsapp" : "support");
    setBotLink(typeof r.link === "string" ? r.link : null);
    setSentTo(r.via === "email" && typeof r.to === "string" ? r.to : null);
    setWait(r.via === "email" ? RESEND_SECONDS : 0);
    if (r.via !== "email" && r.via !== "whatsapp" && typeof r.rid === "string") {
      setRid(r.rid);
      setRejected(false);
      try {
        localStorage.setItem(REQ_KEY, JSON.stringify({ rid: r.rid, id: id.trim(), at: Date.now() }));
      } catch {
        /* ignore */
      }
      return setStep("wait");
    }
    setStep("code");
  }

  // Automatic (official WhatsApp) when set up; otherwise a message to the Billo team.
  const waLink = via === "whatsapp" ? botLink : supportResetLink(id.trim());
  const mm = (s: number) => `0:${String(s).padStart(2, "0")}`;

  const subtitle: Record<Step, string> = {
    id: "Enter the mobile number you log in with.",
    code: via === "email" ? `We sent a 6-digit code to ${sentTo ?? "your email"}.` : "Get your 6-digit code on WhatsApp.",
    wait: "Your request is sent to the Billo team.",
    owner: "Your shop owner can reset it.",
    password: "Code verified. Now set your new password.",
    done: "Your password is changed.",
  };

  const errBox = error && <p className="rounded-xl border border-danger/30 bg-danger-soft px-3 py-2 text-sm font-medium text-danger">{error}</p>;

  return (
    <div className="flex min-h-screen items-center justify-center bg-paper p-4">
      <div className="w-full max-w-sm space-y-4">
        <div className="mb-4 text-center">
          <img src="/brand/billo-logo.png" alt="Billo" className="mx-auto mb-4 h-14 w-auto" />
          <h1 className="text-xl font-extrabold text-ink">{step === "password" ? "Set new password" : "Forgot password"}</h1>
          <p className="mt-1 text-sm text-muted">{subtitle[step]}</p>
        </div>

        <div className="card space-y-4 p-5">
          {step === "id" && (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                void sendCode();
              }}
            >
              <div>
                <label className="field-label" htmlFor="fp-id">Mobile number</label>
                <input id="fp-id" type="text" inputMode="tel" autoComplete="username" required className="field" value={id} onChange={(e) => setId(e.target.value)} placeholder="98765 43210" />
                <p className="mt-1 text-xs text-muted">Old accounts can type their email here.</p>
              </div>
              {errBox}
              <Button type="submit" className="w-full" size="lg" loading={busy}>Next</Button>
            </form>
          )}

          {step === "owner" && (
            <div className="space-y-3">
              <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                <Users size={22} className="text-brand" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden />
                <p className="text-sm text-ink">
                  This is a staff login. Ask your <b>shop owner</b> to open <b>More → Staff</b>, tap your name and set a new password. You can log in right after.
                </p>
              </div>
              <a href="/login" className="flex min-h-12 w-full items-center justify-center rounded-xl bg-brand font-bold text-white">Back to log in</a>
            </div>
          )}

          {step === "wait" && (
            <div className="space-y-4">
              {!rejected ? (
                <>
                  <div style={{ display: "flex", gap: 12, alignItems: "center", borderRadius: 12, padding: 12, background: "#F2FAF9", border: "1px solid #bfe3e1" }}>
                    <Loader2 size={26} className="animate-spin text-brand" style={{ flexShrink: 0 }} aria-hidden />
                    <div>
                      <p className="text-sm font-bold text-ink">Waiting for Billo to approve…</p>
                      <p className="text-sm text-muted">Keep this screen open. It moves to &quot;Set new password&quot; by itself once approved.</p>
                    </div>
                  </div>
                  {waLink && (
                    <a href={waLink} target="_blank" rel="noopener noreferrer" style={{ background: "#1FAF55" }} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl font-bold text-white">
                      <MessageCircle size={20} aria-hidden /> Get it faster on WhatsApp
                    </a>
                  )}
                  <p className="text-center text-xs text-muted">Send the WhatsApp message from the number you log in with, so Billo knows it&apos;s you.</p>
                </>
              ) : (
                <div className="space-y-3">
                  <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                    <XCircle size={22} className="text-danger" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden />
                    <p className="text-sm text-ink">This request was not approved or it expired. Message Billo on WhatsApp from the number you log in with, then try again.</p>
                  </div>
                  {waLink && (
                    <a href={waLink} target="_blank" rel="noopener noreferrer" style={{ background: "#1FAF55" }} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl font-bold text-white">
                      <MessageCircle size={20} aria-hidden /> Message Billo
                    </a>
                  )}
                </div>
              )}
              <button type="button" className="w-full text-center text-sm font-semibold text-muted" onClick={() => { localStorage.removeItem(REQ_KEY); setRid(null); setRejected(false); setStep("id"); }}>
                Change number / try again
              </button>
            </div>
          )}

          {step === "code" && (
            <form
              className="space-y-4"
              onSubmit={async (e) => {
                e.preventDefault();
                const r = await post("/api/auth/verify-code", { id, otp });
                if (r && typeof r.ticket === "string" && typeof r.key === "string") {
                  setTicket({ ticket: r.ticket, key: r.key });
                  setStep("password");
                }
              }}
            >
              {via !== "email" && (
                <div className="space-y-3">
                  <p className="text-sm text-ink">
                    Tap below and send the message <b>from the same mobile number</b> you log in with.{" "}
                    {via === "whatsapp" ? "Billo replies in a few seconds with your 6-digit code." : "The Billo team will reply with your 6-digit code."}
                  </p>
                  {waLink ? (
                    <a
                      href={waLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => {
                        if (wait > 0) e.preventDefault();
                        else setWait(RESEND_SECONDS);
                      }}
                      style={{ background: "#1FAF55", opacity: wait > 0 ? 0.6 : 1 }}
                      className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl font-bold text-white"
                    >
                      <MessageCircle size={20} aria-hidden /> {wait > 0 ? `Message sent · again in ${mm(wait)}` : "Get code on WhatsApp"}
                    </a>
                  ) : (
                    <p className="rounded-xl bg-paper p-3 text-sm text-muted">Contact the Billo team, or the person who set up Billo for you.</p>
                  )}
                </div>
              )}
              <div className={via !== "email" ? "border-t border-border pt-4" : ""}>
                <label className="field-label" htmlFor="fp-otp">Enter the 6-digit code</label>
                <input
                  id="fp-otp"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  autoFocus={via === "email"}
                  className="field text-center text-2xl font-bold tracking-[0.4em]"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                  placeholder="------"
                />
              </div>
              {errBox}
              <Button type="submit" className="w-full" size="lg" loading={busy} disabled={otp.length !== 6}>
                Verify code
              </Button>
              {via === "email" && (
                <button
                  type="button"
                  disabled={wait > 0 || busy}
                  className="w-full text-center text-sm font-semibold text-brand disabled:text-muted"
                  onClick={() => void sendCode()}
                >
                  {wait > 0 ? `Send code again in ${mm(wait)}` : "Didn't get it? Send code again"}
                </button>
              )}
              <button type="button" className="w-full text-center text-sm font-semibold text-muted" onClick={() => { setStep("id"); setOtp(""); setError(null); setWait(0); }}>
                Change number
              </button>
            </form>
          )}

          {step === "password" && (
            <form
              className="space-y-4"
              onSubmit={async (e) => {
                e.preventDefault();
                if (password !== password2) return setError("Both passwords must be the same.");
                if (ticket && (await post("/api/auth/reset-password", { id, key: ticket.key, ticket: ticket.ticket, password }))) setStep("done");
              }}
            >
              <div style={{ display: "flex", gap: 8, alignItems: "center", borderRadius: 12, padding: "10px 12px", background: "#E6F4EA", color: "#1e5b30" }}>
                <CheckCircle2 size={20} aria-hidden /> <span className="text-sm font-bold">Code verified. Change your password now.</span>
              </div>
              <div>
                <label className="field-label" htmlFor="fp-pass">New password</label>
                <input id="fp-pass" type="password" minLength={6} required autoFocus autoComplete="new-password" className="field" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 6 characters" />
              </div>
              <div>
                <label className="field-label" htmlFor="fp-pass2">Type it again</label>
                <input id="fp-pass2" type="password" minLength={6} required autoComplete="new-password" className="field" value={password2} onChange={(e) => setPassword2(e.target.value)} placeholder="Same password" />
              </div>
              {errBox}
              <Button type="submit" className="w-full" size="lg" loading={busy} disabled={password.length < 6 || password2.length < 6}>
                Change my password
              </Button>
            </form>
          )}

          {step === "done" && (
            <div className="space-y-3 text-center">
              <CheckCircle2 size={44} className="mx-auto text-success" aria-hidden />
              <p className="text-base font-bold text-ink">Password changed</p>
              <a href={`/login?id=${encodeURIComponent(id.trim())}`} className="flex min-h-12 w-full items-center justify-center rounded-xl bg-brand font-bold text-white">
                Log in with new password
              </a>
            </div>
          )}
        </div>
        <p className="text-center text-sm">
          <a href="/login" className="font-semibold text-brand">Back to log in</a>
        </p>
      </div>
    </div>
  );
}
