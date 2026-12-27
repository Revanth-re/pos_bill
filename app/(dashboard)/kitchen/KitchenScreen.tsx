"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { signOut } from "next-auth/react";
import { ChefHat, Check, Maximize2, Minimize2, Volume2, VolumeX, Undo2, WifiOff, Clock, LogOut, HandPlatter, ArrowLeft } from "lucide-react";
import { useLanguage } from "@/lib/i18n/LanguageProvider";
import { LANGUAGES, type LanguageCode } from "@/lib/i18n/translations";
import { kt } from "./kitchenText";
import { logoutEverywhere } from "@/lib/auth/deviceData";

type Status = "NEW" | "COOKING" | "READY" | "SERVED";
type Order = {
  id: string;
  token: number;
  createdAt: string;
  type: "DINE_IN" | "TAKEAWAY";
  label: string | null;
  items: { name: string; alias: string | null; qty: number }[];
  status: Status;
  statusAt: string | null;
  /** Eat first, pay later: the table (or name) instead of a token. */
  table?: string | null;
  extra?: boolean;
};

// Every 10 s (was 4 s): new orders still show quickly, but ~60% fewer server calls.
// Paused while the screen is off / another app is open; checks at once when it comes back.
const POLL_MS = 10_000;
const LANG_KEY = "billo-kitchen-lang";
/** One tap in the kitchen: To cook → Ready. The counter taps the ready token when served. Old "COOKING" marks count as To cook. */
type Lane = "COOK" | "READY";
const laneOf = (s: Status): Lane => (s === "READY" ? "READY" : "COOK");

/**
 * Kitchen Display. Bills appear as orders: To cook → Ready → Served (one tap each).
 * Kitchen staff (KITCHEN role) see only this screen; owners/cashiers open it from the menu.
 */
export function KitchenScreen({ kitchenOnly, userName, businessName = "" }: { kitchenOnly: boolean; userName: string; businessName?: string }) {
  const { language: shopLang } = useLanguage();
  const [lang, setLang] = useState<LanguageCode>(shopLang);
  const t = useMemo(() => kt(lang), [lang]);

  const [orders, setOrders] = useState<Order[]>([]);
  const [served, setServed] = useState<Order[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [offline, setOffline] = useState(false);
  const [sound, setSound] = useState(false);
  const [full, setFull] = useState(false);
    const [now, setNow] = useState(() => Date.now());
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [struck, setStruck] = useState<Record<string, boolean>>({});
  const seen = useRef<Set<string> | null>(null);
  const pendingSave = useRef<Map<string, Status>>(new Map());
  const audio = useRef<AudioContext | null>(null);
  const soundOn = useRef(false);

  // The chef's own language choice (this device only).
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(LANG_KEY);
    } catch {
      /* private mode */
    }
    if (saved && LANGUAGES.some((l) => l.code === saved)) {
      const id = setTimeout(() => setLang(saved as LanguageCode), 0);
      return () => clearTimeout(id);
    }
  }, []);
  function pickLang(code: LanguageCode) {
    setLang(code);
    try {
      localStorage.setItem(LANG_KEY, code);
    } catch {
      /* ignore */
    }
  }

  const beep = useCallback(() => {
    const ctx = audio.current;
    if (!ctx || !soundOn.current) return;
    const t0 = ctx.currentTime;
    [0, 0.22].forEach((d, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = i ? 1175 : 880;
      g.gain.setValueAtTime(0.0001, t0 + d);
      g.gain.exponentialRampToValueAtTime(0.4, t0 + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.2);
      o.connect(g).connect(ctx.destination);
      o.start(t0 + d);
      o.stop(t0 + d + 0.22);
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
      const data: { orders: Order[]; served: Order[] } = await res.json();
      // Keep taps that are still saving, so a poll never flips a card back.
      const apply = (o: Order): Order => (pendingSave.current.has(o.id) ? { ...o, status: pendingSave.current.get(o.id)! } : o);
      const all = [...data.orders, ...data.served].map(apply);
      setOrders(all.filter((o) => o.status !== "SERVED"));
      setServed(all.filter((o) => o.status === "SERVED").slice(0, 15));

      if (seen.current) {
        const added = data.orders.filter((o) => !seen.current!.has(o.id)).map((o) => o.id);
        if (added.length) {
          beep();
          setFresh(new Set(added));
          setTimeout(() => setFresh(new Set()), 8000);
        }
      }
      seen.current = new Set(all.map((o) => o.id));
      setOffline(false);
    } catch {
      setOffline(true);
    } finally {
      setLoaded(true);
    }
  }, [beep]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const id = setInterval(() => document.visibilityState === "visible" && load(), POLL_MS);
    const tick = setInterval(() => setNow(Date.now()), 15000);
    const onVis = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearTimeout(first);
      clearInterval(id);
      clearInterval(tick);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [load]);

  // Keep the kitchen screen awake.
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
    const get = async () => {
      try {
        if (nav.wakeLock && document.visibilityState === "visible") lock = await nav.wakeLock.request("screen");
      } catch {
        /* not supported */
      }
    };
    get();
    document.addEventListener("visibilitychange", get);
    return () => {
      document.removeEventListener("visibilitychange", get);
      lock?.release().catch(() => {});
    };
  }, []);

  useEffect(() => {
    const onFs = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  function toggleSound() {
    if (!audio.current) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) audio.current = new AC();
    }
    audio.current?.resume().catch(() => {});
    soundOn.current = !sound;
    setSound(!sound);
    if (!sound) setTimeout(beep, 50);
  }

  function toggleFull() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen?.().catch(() => {});
  }

  async function move(order: Order, status: Status) {
    pendingSave.current.set(order.id, status);
    const moved = { ...order, status, statusAt: new Date().toISOString() };
    if (status === "SERVED") {
      setOrders((o) => o.filter((x) => x.id !== order.id));
      setServed((s) => [moved, ...s.filter((x) => x.id !== order.id)].slice(0, 15));
    } else {
      setServed((s) => s.filter((x) => x.id !== order.id));
      setOrders((o) => [...o.filter((x) => x.id !== order.id), moved].sort(byTime));
    }
    try {
      const res = await fetch("/api/kitchen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invoiceId: order.id, status }),
      });
      if (!res.ok) throw new Error();
    } catch {
      setOffline(true);
    } finally {
      pendingSave.current.delete(order.id);
      load();
    }
  }

  const byLane = (l: Lane) => orders.filter((o) => laneOf(o.status) === l);
  const counts = { COOK: byLane("COOK").length, READY: byLane("READY").length };

  // Total of each item still to make — the chef's prep list.
  const summary = useMemo(() => {
    const m = new Map<string, number>();
    for (const o of orders) if (laneOf(o.status) === "COOK") for (const it of o.items) m.set(it.name, (m.get(it.name) ?? 0) + it.qty);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [orders]);

  const mins = (iso: string) => Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
  const laneTitle: Record<Lane, string> = { COOK: t("cookLane"), READY: t("readyLane") };

  function renderCard(o: Order) {
    const m = mins(o.createdAt);
    const ready = o.status === "READY";
    const timer = ready ? "bg-success/10 text-success" : m >= 15 ? "bg-danger/10 text-danger" : m >= 8 ? "bg-amber-100 text-amber-800" : "bg-paper text-ink-soft";
    return (
      <div key={o.id} className={`flex flex-col overflow-hidden rounded-2xl border bg-surface shadow-sm ${fresh.has(o.id) ? "border-accent ring-4 ring-accent/50" : ready ? "border-success/40" : "border-border"}`}>
        <div className="flex items-start justify-between gap-2 px-4 pt-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-muted">{o.table ? (/^\d+$/.test(o.table) ? t("table") : t("order")) : t("token")}</p>
            <p className={`font-black leading-none tabular ${o.table && o.table.length > 3 ? "text-2xl" : "text-4xl"} ${ready ? "text-success" : "text-brand"}`}>{o.table ?? o.token}</p>
            {o.extra && <p className="mt-1 inline-block rounded-md bg-accent px-1.5 py-0.5 text-[11px] font-extrabold text-ink">{t("extra")}</p>}
          </div>
          <div className="flex flex-col items-end gap-1">
            <span className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-sm font-extrabold tabular ${timer}`}>
              <Clock className="h-3.5 w-3.5" /> {m} {t("min")}
            </span>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${o.type === "DINE_IN" ? "bg-brand-soft text-brand-dark" : "bg-accent/30 text-ink"}`}>
              {o.type === "DINE_IN" ? t("dineIn") : t("takeaway")}
              {o.label ? ` · ${o.label}` : ""}
            </span>
          </div>
        </div>
        <ul className="flex-1 px-2 py-2">
          {o.items.map((it, i) => {
            const k = `${o.id}:${i}`;
            return (
              <li key={k}>
                <button
                  type="button"
                  onClick={() => setStruck((s) => ({ ...s, [k]: !s[k] }))}
                  className={`flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-paper ${struck[k] ? "opacity-40 line-through" : ""}`}
                >
                  <span className="min-w-10 rounded-lg bg-brand-soft px-2 py-0.5 text-center text-lg font-black text-brand-dark tabular">{fmtQty(it.qty)}</span>
                  <span className="text-lg font-bold leading-tight text-ink">{it.name}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <div className="flex gap-2 border-t border-border p-2">
          <button type="button" onClick={() => move(o, "READY")} className="flex min-h-14 flex-1 items-center justify-center gap-2 rounded-xl bg-success text-xl font-extrabold text-white active:scale-95">
            <Check className="h-6 w-6" /> {t("markReady")}
          </button>
        </div>
      </div>
    );
  }

  function renderLane(l: Lane, cols: string) {
    const list = byLane(l).sort(byTime);
    return list.length === 0 ? (
      <p className="py-10 text-center text-sm text-muted">{t("empty")}</p>
    ) : (
      <div className={`grid gap-3 ${cols}`}>{list.map((o) => renderCard(o))}</div>
    );
  }

  return (
    <div className="fixed inset-0 z-[70] flex flex-col overflow-y-auto bg-paper text-ink">
      {/* Top bar — same look as the rest of Billo */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-surface px-3 py-2 sm:px-4">
        {!kitchenOnly && (
          <a href="/dashboard" className="flex min-h-10 items-center rounded-xl border border-border px-3 text-ink-soft" aria-label={t("back")} title={t("back")}>
            <ArrowLeft className="h-4 w-4" />
          </a>
        )}
        <img src="/brand/billo-icon.png" alt="" className="h-8 w-8 rounded-lg" onError={(e) => (e.currentTarget.style.display = "none")} />
        <div className="min-w-0 leading-tight">
          <p className="flex items-center gap-1.5 text-base font-extrabold text-ink"><ChefHat className="h-5 w-5 text-brand" /> {t("kitchen")}</p>
          {businessName && <p className="truncate text-xs text-muted">{businessName}</p>}
        </div>
        <span className="rounded-full bg-accent px-2.5 py-0.5 text-sm font-extrabold text-brand-deep">
          {counts.COOK} {t("toCook")}
        </span>
        {offline && (
          <span className="flex items-center gap-1 rounded-full bg-danger/10 px-2 py-0.5 text-xs font-bold text-danger">
            <WifiOff className="h-3.5 w-3.5" /> {t("reconnecting")}
          </span>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <select
            value={lang}
            onChange={(e) => pickLang(e.target.value as LanguageCode)}
            aria-label="Language"
            className="min-h-10 rounded-xl border border-border bg-surface px-2 text-sm font-bold text-ink"
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={toggleSound}
            className={`flex min-h-10 items-center gap-1.5 rounded-xl px-3 text-sm font-bold ${sound ? "bg-brand-soft text-brand-dark" : "bg-accent text-brand-deep"}`}
          >
            {sound ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            <span className="hidden sm:inline">{sound ? t("soundOn") : t("soundOff")}</span>
          </button>
          <button type="button" onClick={toggleFull} className="flex min-h-10 items-center rounded-xl border border-border px-3 text-ink-soft" aria-label="Full screen">
            {full ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
          {kitchenOnly && (
            <button
              type="button"
              onClick={() => logoutEverywhere(signOut)}
              className="flex min-h-10 items-center gap-1.5 rounded-xl border border-border px-3 text-sm font-bold text-ink-soft"
              title={userName}
            >
              <LogOut className="h-4 w-4" /> <span className="hidden sm:inline">{t("logout")}</span>
            </button>
          )}
        </div>
      </div>

      {/* Prep list: total of each item to make */}
      {summary.length > 0 && (
        <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-border bg-surface/60 px-3 py-2 sm:px-4">
          <span className="shrink-0 text-xs font-bold uppercase tracking-wide text-muted">{t("itemsToMake")}</span>
          {summary.map(([name, qty]) => (
            <span key={name} className="flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 text-sm font-bold">
              <span className="text-brand tabular">{fmtQty(qty)}×</span> {name}
            </span>
          ))}
        </div>
      )}

      {/* Ready: tokens to call at the counter. Tap a token when it's handed over. */}
      {counts.READY > 0 && (
        <div className="shrink-0 border-b border-success/30 bg-success/5 px-3 py-2.5 sm:px-4">
          <p className="mb-1.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-success">
            <span className="h-2.5 w-2.5 rounded-full bg-success" /> {t("readyLane")} · {counts.READY}
          </p>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {byLane("READY")
              .sort(byTime)
              .map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => move(o, "SERVED")}
                  className="flex shrink-0 items-center gap-2 rounded-2xl bg-success px-4 py-2 text-white shadow-sm active:scale-95"
                  title={t("served")}
                >
                  <span className="text-3xl font-black tabular">{o.table ? `${/^\d+$/.test(o.table) ? "T" : ""}${o.table}` : o.token}</span>
                  <span className="flex flex-col items-start text-[11px] font-bold leading-tight opacity-90">
                    <HandPlatter className="h-4 w-4" /> {t("served")}
                  </span>
                </button>
              ))}
          </div>
        </div>
      )}

      {!loaded ? (
        <p className="py-20 text-center text-muted">{t("loading")}</p>
      ) : counts.COOK === 0 ? (
        <div className="flex-1 py-20 text-center">
          <ChefHat className="mx-auto h-14 w-14 text-brand/30" />
          <p className="mt-3 text-xl font-bold">{t("noOrders")}</p>
          <p className="mt-1 text-muted">{t("noOrdersSub")}</p>
        </div>
      ) : (
        <div className="flex-1 p-3 sm:p-4">
          <h2 className="mb-2 flex items-center gap-2 text-base font-extrabold">
            <span className="h-3 w-3 rounded-full bg-accent" /> {laneTitle.COOK}
            <span className="rounded-full bg-surface px-2.5 py-0.5 tabular">{counts.COOK}</span>
          </h2>
          {renderLane("COOK", "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4")}
        </div>
      )}

      {/* Served today — tap to bring back */}
      {served.length > 0 && (
        <div className="shrink-0 border-t border-border bg-surface px-3 py-2.5 sm:px-4">
          <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-muted">{t("servedRecent")}</p>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {served.map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => move(o, "READY")}
                className="flex shrink-0 items-center gap-1.5 rounded-xl border border-border bg-paper px-3 py-1.5 text-lg font-black tabular text-ink-soft hover:bg-brand-soft"
              >
                {o.table ? `${/^\d+$/.test(o.table) ? "T" : ""}${o.table}` : o.token} <Undo2 className="h-4 w-4 text-muted" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const byTime = (a: Order, b: Order) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0);

function fmtQty(q: number) {
  return Number.isInteger(q) ? String(q) : q.toFixed(q < 1 ? 3 : 2).replace(/0+$/, "").replace(/\.$/, "");
}
