"use client";

import { onLoginSwitchAccount } from "@/lib/auth/deviceData";
import { getLastLogin, saveLastLogin, forgetLastLogin, maskId } from "@/lib/auth/lastLogin";
import { normalizeIndianMobile } from "@/lib/phone";
import { useCallback, useEffect, useRef, useState } from "react";
import { signIn } from "next-auth/react";
import { useSearchParams } from "next/navigation";
import { ChevronRight, Eye, EyeOff, Store } from "lucide-react";
import { Button } from "@/components/ui/Button";

const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
const validId = (v: string) => (v.includes("@") ? isEmail(v) : !!normalizeIndianMobile(v));

interface Account {
  key?: string; // user id from the lookup (only sent when a number has 2+ shops)
  shop: string;
  name: string;
}

const initials = (s: string) =>
  s
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("") || "B";

/**
 * Login in two steps (old and new accounts):
 *  1. Mobile number (or email) → Billo shows the shop it belongs to.
 *  2. Password.
 * The last account used on this phone opens straight at step 2.
 */
export function LoginForm() {
  const searchParams = useSearchParams();
  const [step, setStep] = useState<"id" | "choose" | "password">("id");
  const [id, setId] = useState("");
  const [choices, setChoices] = useState<Account[]>([]);
  const [account, setAccount] = useState<Account | null>(null);
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const pwRef = useRef<HTMLInputElement>(null);

  const lookup = useCallback(async (typed: string) => {
    setError(null);
    setNotFound(false);
    if (!validId(typed)) {
      setError("Enter your 10-digit mobile number (or your email).");
      return;
    }
    setBusy(true);
    const res = await fetch("/api/auth/lookup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: typed }) }).catch(() => null);
    const data = (await res?.json().catch(() => ({}))) as { accounts?: Account[]; error?: string } | undefined;
    setBusy(false);
    if (!res) return setError("No internet. Please try again.");
    if (!res.ok) return setError(data?.error ?? "Something went wrong. Please try again.");
    const list = data?.accounts ?? [];
    if (list.length === 0) return setNotFound(true);
    if (list.length > 1) {
      setChoices(list);
      setStep("choose");
      return;
    }
    setAccount({ shop: list[0].shop, name: list[0].name });
    setStep("password");
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => {
      // Coming from sign-up / reset ("Log in to my shop") → look the number up right away.
      const fromUrl = searchParams.get("id");
      if (fromUrl) {
        setId(fromUrl);
        void lookup(fromUrl);
        return;
      }
      const l = getLastLogin();
      if (l) {
        setId(l.id);
        setAccount({ shop: l.shop, name: l.name });
        setStep("password");
      }
    }, 0);
    return () => window.clearTimeout(t);
  }, [searchParams, lookup]);

  useEffect(() => {
    if (step === "password") pwRef.current?.focus();
  }, [step]);

  function changeAccount() {
    forgetLastLogin();
    setAccount(null);
    setChoices([]);
    setPassword("");
    setError(null);
    setStep("id");
  }

  async function logIn(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 6) return setError("Password must be at least 6 characters.");
    setBusy(true);
    setError(null);
    let ok = false;
    try {
      const result = await signIn("credentials", { email: id.trim(), password, pick: account?.key ?? "", redirect: false });
      ok = !!result?.ok && !result?.error;
      if (result?.code === "locked") {
        setBusy(false);
        return setError("Too many wrong attempts. Please wait 15 minutes, or use “Forgot password?”.");
      }
      if (result?.error && result.error !== "CredentialsSignin") {
        setBusy(false);
        return setError("Server problem — couldn't reach the database. Please try again in a minute.");
      }
    } catch {
      // Sign-in can still succeed even if the client couldn't parse the response — check the session.
      const s = await fetch("/api/auth/session", { cache: "no-store" }).then((r) => r.json()).catch(() => null);
      ok = !!s?.user;
    }
    if (!ok) {
      setBusy(false);
      return setError("Wrong password. Try again, or tap “Forgot password?”.");
    }
    // Remember this account on this phone (never the password).
    const s = await fetch("/api/auth/session", { cache: "no-store" }).then((r) => r.json()).catch(() => null);
    const u = (s?.user ?? {}) as { name?: string; businessName?: string };
    saveLastLogin({ id: id.trim(), name: u.name ?? account?.name ?? "", shop: u.businessName ?? account?.shop ?? "" });

    // Only same-site paths — never jump to another domain.
    const cb = searchParams.get("callbackUrl") || "";
    const dest = cb.startsWith("/") && !cb.startsWith("//") ? cb : "/dashboard";
    // Different person on this phone? Clear the previous login's saved data first.
    await onLoginSwitchAccount();
    window.location.replace(dest);
  }

  const errBox = error && <p className="border border-danger bg-danger-soft px-3 py-2 text-sm font-medium text-danger rounded-xl">{error}</p>;
  const forgotHref = `/forgot-password${id.trim() ? `?id=${encodeURIComponent(id.trim())}` : ""}`;

  const shopCard = (a: Account, onClick?: () => void) => (
    <div
      onClick={onClick}
      role={onClick ? "button" : undefined}
      style={{ display: "flex", alignItems: "center", gap: 12, border: "2px solid #075E63", background: "#F2FAF9", borderRadius: 14, padding: 12, cursor: onClick ? "pointer" : undefined }}
    >
      <div style={{ width: 44, height: 44, borderRadius: 999, background: "#075E63", color: "#fff", fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
        {a.shop ? initials(a.shop) : <Store size={20} aria-hidden />}
      </div>
      <div style={{ minWidth: 0, flex: 1 }}>
        <p className="truncate text-base font-extrabold text-ink">{a.shop || a.name || "Your shop"}</p>
        <p className="truncate text-sm text-muted">
          {a.name && a.shop ? `${a.name} · ` : ""}
          {maskId(id)}
        </p>
      </div>
      {onClick && <ChevronRight size={20} className="text-muted" aria-hidden />}
    </div>
  );

  return (
    <div className="space-y-4 border border-border bg-surface rounded-2xl shadow-sm p-5">
      {searchParams.get("expired") === "1" && (
        <p className="rounded-xl bg-paper p-3 text-sm font-semibold text-ink">Your login expired (the password was changed). Please log in again.</p>
      )}
      {searchParams.get("deleted") === "1" && (
        <p className="rounded-xl bg-success/10 p-3 text-sm font-semibold text-success">Your Billo account and all its data have been deleted.</p>
      )}

      {step === "id" && (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void lookup(id);
          }}
        >
          <div>
            <label className="mb-1 block text-xs font-semibold text-ink-soft" htmlFor="login-id">Mobile number</label>
            <input
              id="login-id"
              type="text"
              inputMode="tel"
              autoComplete="username"
              value={id}
              onChange={(e) => {
                setId(e.target.value);
                setNotFound(false);
              }}
              className="w-full touch-target border border-border px-3 py-3 text-base outline-none focus:border-brand"
              placeholder="98765 43210"
            />
            <p className="mt-1 text-xs text-muted">The number you gave when you joined Billo. You can also type your email.</p>
          </div>
          {notFound && (
            <div style={{ borderRadius: 12, padding: 12, background: "#FFF6DC", border: "1px solid #f0dc9a", color: "#6b5100" }}>
              <p className="text-sm font-bold">No Billo account on this {id.includes("@") ? "email" : "number"}</p>
              <p className="mt-1 text-sm">Check it once. If you joined Billo with your email, type your email here.</p>
            </div>
          )}
          {errBox}
          <Button type="submit" className="w-full" size="lg" loading={busy}>Next</Button>
        </form>
      )}

      {step === "choose" && (
        <div className="space-y-3">
          <p className="text-sm font-bold text-ink">This number has more than one shop. Choose yours:</p>
          {choices.map((c) => (
            <div key={c.key ?? c.shop}>
              {shopCard(c, () => {
                setAccount(c);
                setStep("password");
              })}
            </div>
          ))}
          <button type="button" onClick={changeAccount} className="w-full text-center text-sm font-semibold text-muted">Use a different number</button>
        </div>
      )}

      {step === "password" && account && (
        <form className="space-y-4" onSubmit={logIn}>
          {shopCard(account)}
          <div>
            <label className="mb-1 block text-xs font-semibold text-ink-soft" htmlFor="login-pw">Password</label>
            <div style={{ position: "relative" }}>
              <input
                id="login-pw"
                ref={pwRef}
                type={showPw ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full touch-target border border-border px-3 py-3 text-base outline-none focus:border-brand"
                style={{ paddingRight: 48 }}
                placeholder="••••••••"
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                aria-label={showPw ? "Hide password" : "Show password"}
                style={{ position: "absolute", right: 4, top: 0, bottom: 0, width: 44, display: "flex", alignItems: "center", justifyContent: "center", color: "#647474" }}
              >
                {showPw ? <EyeOff size={20} aria-hidden /> : <Eye size={20} aria-hidden />}
              </button>
            </div>
          </div>
          {errBox}
          <Button type="submit" className="w-full" size="lg" loading={busy}>Log in</Button>
          <p className="text-center text-sm">
            <a href={forgotHref} className="font-semibold text-brand">Forgot password?</a>
          </p>
          <p className="text-center text-sm">
            <button type="button" onClick={changeAccount} className="font-semibold text-muted">Not your shop? Use another number</button>
          </p>
        </form>
      )}

      <div className="border-t border-border pt-4 text-center">
        <p className="text-sm text-muted">New to Billo? It&apos;s free.</p>
        <a href="/register" className="mt-2 flex min-h-12 w-full items-center justify-center rounded-xl border-2 border-brand text-base font-bold text-brand hover:bg-brand-soft/60">
          Create free account
        </a>
      </div>
    </div>
  );
}
