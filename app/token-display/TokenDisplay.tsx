"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Volume2 } from "lucide-react";
import { useTr } from "@/lib/i18n/useTr";

/**
 * Customer screen for a TV / tablet at the counter.
 * Left: "Ready — please collect" (green tokens, newest first). Right: "Preparing".
 * Uses the same kitchen data; a token leaves when the counter taps Served.
 */

type Order = { id: string; token: number; status: "NEW" | "COOKING" | "READY" | "SERVED"; statusAt: string | null; table?: string | null };

// Every 8 s (was 4 s) and only while the screen is on — half the server calls.
const POLL_MS = 8000;
const MAX_READY = 12;
const MAX_PREP = 24;

export function TokenDisplay({ shopName }: { shopName: string }) {
  const tr = useTr();
  const [ready, setReady] = useState<Order[]>([]);
  const [prep, setPrep] = useState<Order[]>([]);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [soundAsk, setSoundAsk] = useState(true);
  const seen = useRef<Set<string> | null>(null);
  const audio = useRef<AudioContext | null>(null);

  const chime = useCallback(() => {
    const ctx = audio.current;
    if (!ctx) return;
    const t0 = ctx.currentTime;
    [0, 0.25].forEach((d, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = i ? 1318 : 1046;
      g.gain.setValueAtTime(0.0001, t0 + d);
      g.gain.exponentialRampToValueAtTime(0.4, t0 + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.4);
      o.connect(g).connect(ctx.destination);
      o.start(t0 + d);
      o.stop(t0 + d + 0.42);
    });
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/kitchen", { cache: "no-store" });
      if (res.status === 401) {
        window.location.href = "/login?callbackUrl=/token-display";
        return;
      }
      if (!res.ok) return;
      const data: { orders: Order[] } = await res.json();
      const r = data.orders.filter((o) => o.status === "READY" && !o.table).sort((a, b) => ((b.statusAt ?? "") > (a.statusAt ?? "") ? 1 : -1));
      setReady(r);
      setPrep(data.orders.filter((o) => o.status !== "READY" && !o.table));
      if (seen.current) {
        const added = r.filter((o) => !seen.current!.has(o.id)).map((o) => o.id);
        if (added.length) {
          chime();
          setFresh(new Set(added));
          window.setTimeout(() => setFresh(new Set()), 8000);
        }
      }
      seen.current = new Set(r.map((o) => o.id));
    } catch {
      /* keep showing the last list */
    }
  }, [chime]);

  useEffect(() => {
    const first = window.setTimeout(load, 0);
    const id = window.setInterval(() => document.visibilityState === "visible" && load(), POLL_MS);
    const onShow = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [load]);

  // Keep the TV screen awake.
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
    const get = () => nav.wakeLock?.request("screen").then((l) => (lock = l)).catch(() => null);
    void get();
    const onVis = () => document.visibilityState === "visible" && get();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      void lock?.release().catch(() => null);
    };
  }, []);

  // Browsers only play sound after one tap on the screen.
  function enableSound() {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AC && !audio.current) audio.current = new AC();
    void audio.current?.resume();
    setSoundAsk(false);
    void document.documentElement.requestFullscreen?.().catch(() => null);
    chime();
  }

  const shownReady = ready.slice(0, MAX_READY);
  const big = shownReady.length <= 6;

  return (
    <div style={{ minHeight: "100dvh", background: "#0f1a1a", color: "#fff", display: "flex", flexDirection: "column", fontFamily: "inherit" }} onClick={soundAsk ? enableSound : undefined}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 28px", borderBottom: "1px solid rgba(255,255,255,.08)" }}>
        <span style={{ fontSize: "clamp(18px, 2.2vw, 30px)", fontWeight: 800 }}>{shopName}</span>
        {soundAsk && (
          <span style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 15, fontWeight: 700, background: "rgba(255,255,255,.1)", borderRadius: 999, padding: "8px 14px" }}>
            <Volume2 style={{ width: 18, height: 18 }} /> {tr("Tap the screen to turn on sound")}
          </span>
        )}
      </div>

      <div style={{ flex: 1, display: "flex", minHeight: 0 }}>
        <section style={{ flex: 1.7, padding: "24px 28px" }}>
          <h1 style={{ fontSize: "clamp(18px, 2.4vw, 34px)", fontWeight: 900, color: "#86EFAC", letterSpacing: 0.5 }}>{tr("READY — PLEASE COLLECT")}</h1>
          {shownReady.length === 0 ? (
            <p style={{ marginTop: 24, fontSize: "clamp(16px, 2vw, 26px)", color: "rgba(255,255,255,.5)" }}>{tr("Your token will show here when it is ready.")}</p>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: `repeat(${big ? 3 : 4}, minmax(0, 1fr))`, gap: "clamp(10px, 1.4vw, 20px)", marginTop: 20 }}>
              {shownReady.map((o) => (
                <div
                  key={o.id}
                  className={fresh.has(o.id) ? "token-flash" : undefined}
                  style={{ background: "#16A34A", borderRadius: 18, aspectRatio: big ? "1.5" : "1.6", display: "flex", alignItems: "center", justifyContent: "center", fontSize: big ? "clamp(48px, 8vw, 130px)" : "clamp(36px, 5.5vw, 90px)", fontWeight: 900 }}
                >
                  {o.token}
                </div>
              ))}
            </div>
          )}
        </section>
        <section style={{ flex: 1, background: "#162525", padding: "24px 26px" }}>
          <h2 style={{ fontSize: "clamp(16px, 2vw, 28px)", fontWeight: 900, color: "#F2C94C", letterSpacing: 0.5 }}>{tr("PREPARING")}</h2>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "clamp(8px, 1.2vw, 18px) clamp(16px, 2vw, 30px)", marginTop: 18, fontSize: "clamp(26px, 3.6vw, 56px)", fontWeight: 800, color: "#d6e2e1" }}>
            {prep.slice(0, MAX_PREP).map((o) => (
              <span key={o.id} className="tabular">{o.token}</span>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
