"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { usePwaInstall } from "@/hooks/usePwaInstall";
import { InstallButton } from "@/components/marketing/InstallButton";

const HIDE_KEY = "billo-install-popup-hidden-until";
const HIDE_DAYS = 3;

/**
 * Shows a small "Get the Billo app" popup a few seconds after someone opens the website.
 * Browsers never let a site open the real install window by itself — it needs a tap —
 * so this popup's "Download app" button opens it. "Not now" hides it for 3 days.
 * Never shown when Billo is already installed / opened as the app.
 */
export function InstallPopup() {
  const { installed } = usePwaInstall();
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (installed) return;
    try {
      if (Number(localStorage.getItem(HIDE_KEY) ?? 0) > Date.now()) return;
    } catch {
      /* ignore */
    }
    if (window.matchMedia?.("(display-mode: standalone)").matches) return;
    const t = window.setTimeout(() => setShow(true), 2500);
    return () => window.clearTimeout(t);
  }, [installed]);

  function notNow() {
    setShow(false);
    try {
      localStorage.setItem(HIDE_KEY, String(Date.now() + HIDE_DAYS * 86_400_000));
    } catch {
      /* ignore */
    }
  }

  if (!show || installed) return null;
  return (
    <div
      role="dialog"
      aria-label="Get the Billo app"
      className="fixed inset-x-3 bottom-3 z-[60] mx-auto max-w-md rounded-2xl border border-border bg-white p-4 shadow-2xl sm:inset-x-auto sm:right-5 sm:bottom-5"
      style={{ animation: "billoPopIn .25s ease-out" }}
    >
      <style>{"@keyframes billoPopIn{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}"}</style>
      <button type="button" onClick={notNow} aria-label="Close" className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-brand-soft/60">
        <X className="h-5 w-5" />
      </button>
      <div className="flex items-center gap-3 pr-8">
        <img src="/brand/billo-icon.png" alt="" width={48} height={48} className="h-12 w-12 shrink-0 rounded-xl object-contain" />
        <div>
          <p className="text-base font-extrabold text-ink">Get the Billo app</p>
          <p className="text-sm text-muted">Free billing on your phone. Print bills, tokens and udhaari in seconds.</p>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
        <InstallButton label="Download app" className="btn btn-primary !min-h-12 w-full justify-center" />
        <button type="button" onClick={notNow} className="btn btn-ghost !min-h-12 px-4">
          Not now
        </button>
      </div>
    </div>
  );
}
