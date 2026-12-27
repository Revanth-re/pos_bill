"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, BellOff, Check, Clock, Flame, Monitor, Undo2, WifiOff } from "lucide-react";
import { useTr } from "@/lib/i18n/useTr";

/**
 * Owner / manager / counter view of the kitchen: only the orders the kitchen marked READY.
 * No cooking buttons — kitchen staff keep their own screen. The counter taps "Served"
 * when the food is handed over, and the order leaves the list.
 */

type Order = {
  id: string;
  token: number;
  createdAt: string;
  type: "DINE_IN" | "TAKEAWAY";
  label: string | null;
  items: { name: string; alias: string | null; qty: number }[];
  status: "NEW" | "COOKING" | "READY" | "SERVED";
  statusAt: string | null;
  table?: string | null;
  extra?: boolean;
};

// Every 10 s (was 4 s): new orders still show quickly, but ~60% fewer server calls.
// Paused while the screen is off / another app is open; checks at once when it comes back.
const POLL_MS = 10_000;
const LATE_MS = 5 * 60 * 1000; // red after 5 minutes waiting
const SOUND_KEY = "billo-ready-sound";

export function ReadyBoard() {
  const tr = useTr();
  const [ready, setReady] = useState<Order[]>([]);
  const [cooking, setCooking] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [offline, setOffline] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [sound, setSound] = useState(false);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [undo, setUndo] = useState<Order | null>(null);
  const seen = useRef<Set<string> | null>(null);
  const hidden = useRef<Set<string>>(new Set()); // served here, still saving
  const audio = useRef<AudioContext | null>(null);
  const soundOn = useRef(false);
  const undoTimer = useRef<number | undefined>(undefined);

  const beep = useCallback(() => {
    const ctx = audio.current;
    if (!ctx || !soundOn.current) return;
    const t0 = ctx.currentTime;
    [0, 0.2, 0.4].forEach((d, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = [988, 1319, 1568][i];
      g.gain.setValueAtTime(0.0001, t0 + d);
      g.gain.exponentialRampToValueAtTime(0.35, t0 + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.18);
      o.connect(g).connect(ctx.destination);
      o.start(t0 + d);
      o.stop(t0 + d + 0.2);
    });
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/kitchen", { cache: "no-store" });
      if (res.status === 401) {
        window.location.href = "/login?callbackUrl=/kitchen";
        return;
      }
      if (!res.ok) throw new Error(String(res.status));
      const data: { orders: Order[] } = await res.json();
      const r = data.orders
        .filter((o) => o.status === "READY" && !hidden.current.has(o.id))
        .sort((a, b) => ((b.statusAt ?? "") > (a.statusAt ?? "") ? 1 : -1));
      setReady(r);
      setCooking(data.orders.filter((o) => o.status !== "READY").length);
      if (seen.current) {
        const added = r.filter((o) => !seen.current!.has(o.id)).map((o) => o.id);
        if (added.length) {
          beep();
          setFresh(new Set(added));
          window.setTimeout(() => setFresh(new Set()), 6000);
        }
      }
      seen.current = new Set(r.map((o) => o.id));
      setOffline(false);
    } catch {
      setOffline(true);
    } finally {
      setLoaded(true);
    }
  }, [beep]);

  useEffect(() => {
    const first = window.setTimeout(load, 0);
    const id = window.setInterval(() => document.visibilityState === "visible" && load(), POLL_MS);
    const tick = window.setInterval(() => setNow(Date.now()), 15000);
    const onVis = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
      window.clearInterval(tick);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [load]);

  // Remember the sound choice; browsers need a tap before playing, so it switches on with the button.
  useEffect(() => {
    try {
      if (localStorage.getItem(SOUND_KEY) === "1") {
        const t = window.setTimeout(() => setSound(true), 0);
        return () => window.clearTimeout(t);
      }
    } catch {
      /* private mode */
    }
  }, []);
  useEffect(() => {
    soundOn.current = sound;
  }, [sound]);
  function toggleSound() {
    const next = !sound;
    if (next && !audio.current) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) audio.current = new AC();
    }
    void audio.current?.resume();
    setSound(next);
    soundOn.current = next;
    try {
      localStorage.setItem(SOUND_KEY, next ? "1" : "0");
    } catch {
      /* ignore */
    }
    if (next) beep();
  }

  async function save(id: string, status: "READY" | "SERVED") {
    const res = await fetch("/api/kitchen", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invoiceId: id, status }),
    }).catch(() => null);
    return !!res?.ok;
  }

  async function serve(o: Order) {
    hidden.current.add(o.id);
    setReady((r) => r.filter((x) => x.id !== o.id));
    window.clearTimeout(undoTimer.current);
    setUndo(o);
    undoTimer.current = window.setTimeout(() => setUndo(null), 6000);
    const ok = await save(o.id, "SERVED");
    if (!ok) {
      hidden.current.delete(o.id);
      setOffline(true);
      void load();
    }
  }

  async function undoServe() {
    const o = undo;
    if (!o) return;
    setUndo(null);
    hidden.current.delete(o.id);
    setReady((r) => [o, ...r]);
    await save(o.id, "READY");
    void load();
  }

  const ago = (iso: string | null) => {
    const ms = iso ? now - new Date(iso).getTime() : 0;
    const m = Math.floor(ms / 60000);
    return { m, late: ms > LATE_MS };
  };

  return (
    <div className="mx-auto w-full max-w-3xl p-3 sm:p-4" style={{ paddingBottom: 120 }}>
      <div className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <h1 className="text-xl font-extrabold text-ink">{tr("Ready to serve")}</h1>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              onClick={toggleSound}
              aria-label={sound ? tr("Sound on") : tr("Sound off")}
              title={sound ? tr("Sound on") : tr("Sound off")}
              className={sound ? "bg-brand text-white" : "border border-border bg-surface text-ink-soft"}
              style={{ width: 40, height: 40, borderRadius: 12, display: "flex", alignItems: "center", justifyContent: "center" }}
            >
              {sound ? <Bell className="h-5 w-5" /> : <BellOff className="h-5 w-5" />}
            </button>
            <a
              href="/token-display"
              target="_blank"
              rel="noopener"
              title={tr("Customer screen")}
              className="border border-border bg-surface text-ink-soft"
              style={{ height: 40, borderRadius: 12, display: "flex", alignItems: "center", gap: 6, padding: "0 12px", fontSize: 13, fontWeight: 700 }}
            >
              <Monitor className="h-4 w-4" /> <span className="hidden min-[480px]:inline">{tr("Customer screen")}</span>
            </a>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
          <span className="bg-brand-soft text-brand" style={{ display: "inline-flex", alignItems: "center", gap: 5, borderRadius: 999, padding: "4px 11px", fontSize: 13, fontWeight: 800 }}>
            <Bell className="h-3.5 w-3.5" /> {tr("{n} ready", { n: ready.length })}
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5, borderRadius: 999, padding: "4px 11px", fontSize: 13, fontWeight: 800, background: "#FFF4D6", color: "#8a5a00" }}>
            <Flame className="h-3.5 w-3.5" /> {tr("Cooking now: {n}", { n: cooking })}
          </span>
          {offline && (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5, borderRadius: 999, padding: "4px 11px", fontSize: 13, fontWeight: 800, background: "#FEE2E2", color: "#B91C1C" }}>
              <WifiOff className="h-3.5 w-3.5" /> {tr("No internet — retrying")}
            </span>
          )}
        </div>
      </div>

      {loaded && ready.length === 0 && (
        <div className="text-muted" style={{ textAlign: "center", padding: "48px 16px" }}>
          <Check className="mx-auto h-10 w-10 text-brand/40" />
          <p className="mt-2 font-bold text-ink">{tr("Nothing waiting")}</p>
          <p className="text-sm">{tr("Orders show here as soon as the kitchen marks them Ready.")}</p>
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 10 }}>
        {ready.map((o) => {
          const { m, late } = ago(o.statusAt);
          const isFresh = fresh.has(o.id);
          return (
            <div
              key={o.id}
              className="bg-surface"
              style={{ display: "flex", alignItems: "center", gap: 12, borderRadius: 16, padding: "12px 12px 12px 12px", border: `1.5px solid ${late ? "#DC2626" : "#1a1a1a"}`, background: late ? "#FFF5F5" : isFresh ? "#F0FDF4" : undefined }}
            >
              <div className="bg-brand text-white" style={{ width: 76, height: 76, borderRadius: 14, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: 0.5, opacity: 0.85 }}>{o.table ? (/^\d+$/.test(o.table) ? tr("TABLE") : tr("ORDER")) : tr("TOKEN")}</span>
                <span className="tabular" style={{ fontSize: o.table && o.table.length > 3 ? 16 : 32, fontWeight: 900, lineHeight: 1, maxWidth: 70, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{o.table ?? o.token}</span>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                {o.items.map((it, i) => (
                  <div key={i} className="font-extrabold text-ink" style={{ fontSize: 15, lineHeight: 1.35 }}>
                    {it.qty} x {it.name}
                  </div>
                ))}
                <div style={{ display: "flex", alignItems: "center", gap: 5, marginTop: 4, fontSize: 12.5, color: late ? "#DC2626" : "var(--color-muted, #6b7280)", fontWeight: late ? 800 : 500 }}>
                  <Clock className="h-3.5 w-3.5" />
                  {m < 1 ? tr("Just now") : late ? tr("Waiting {n} min", { n: m }) : tr("Ready {n} min ago", { n: m })}
                  {" · "}
                  {o.type === "DINE_IN" ? tr("Dine-in") : tr("Takeaway")}
                  {o.label ? ` · ${o.label}` : ""}
                </div>
              </div>
              <button
                type="button"
                onClick={() => serve(o)}
                aria-label={tr("Mark token {n} served", { n: o.table ?? o.token })}
                style={{ width: 64, height: 64, borderRadius: 14, background: "#16A34A", color: "#fff", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2, fontSize: 12, fontWeight: 800, flexShrink: 0 }}
                className="active:scale-95"
              >
                <Check className="h-6 w-6" strokeWidth={3} />
                {tr("Served")}
              </button>
            </div>
          );
        })}
      </div>

      {undo && (
        <div
          role="status"
          className="toast-enter bg-ink text-white shadow-lg"
          style={{ position: "fixed", left: 12, right: 12, bottom: "calc(5.5rem + env(safe-area-inset-bottom))", maxWidth: 460, margin: "0 auto", borderRadius: 14, display: "flex", alignItems: "center", gap: 10, padding: "8px 8px 8px 14px", zIndex: 50 }}
        >
          <span className="text-sm font-semibold" style={{ flex: 1 }}>{undo.table ? tr("{table} served", { table: /^\d+$/.test(undo.table) ? tr("Table {n}", { n: undo.table }) : undo.table }) : tr("Token {n} served", { n: undo.token })}</span>
          <button type="button" onClick={undoServe} className="font-bold" style={{ display: "flex", alignItems: "center", gap: 5, minHeight: 38, padding: "0 12px", borderRadius: 10, background: "rgba(255,255,255,.15)" }}>
            <Undo2 className="h-4 w-4" /> {tr("Undo")}
          </button>
        </div>
      )}
    </div>
  );
}
