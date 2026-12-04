"use client";

import { useEffect, useState } from "react";
import type { StallLite } from "./split";

/** Stalls setup on this phone (cached so Billing works offline). */
export interface StallsConfig {
  enabled: boolean;
  stalls: StallLite[];
  /** categoryId → stallId */
  categoryStall: Record<string, string>;
}

const KEY = "billo-stalls";
const EMPTY: StallsConfig = { enabled: false, stalls: [], categoryStall: {} };

export function getCachedStalls(): StallsConfig {
  try {
    return { ...EMPTY, ...JSON.parse(localStorage.getItem(KEY) ?? "null") };
  } catch {
    return EMPTY;
  }
}

export async function loadStalls(): Promise<StallsConfig> {
  try {
    const res = await fetch("/api/stalls", { cache: "no-store" });
    if (!res.ok) return getCachedStalls();
    const body = (await res.json()) as { enabled?: boolean; stalls?: StallLite[]; categories?: { id: string; stallId: string | null }[] };
    if (!Array.isArray(body.stalls)) return getCachedStalls();
    const cfg: StallsConfig = {
      enabled: Boolean(body.enabled),
      stalls: body.stalls,
      categoryStall: Object.fromEntries((body.categories ?? []).filter((c) => c.stallId).map((c) => [c.id, c.stallId as string])),
    };
    try {
      localStorage.setItem(KEY, JSON.stringify(cfg));
    } catch {
      /* ignore */
    }
    return cfg;
  } catch {
    return getCachedStalls();
  }
}

/** Stalls setup for screens (cached first, then fresh from the server). */
export function useStalls(): StallsConfig {
  const [cfg, setCfg] = useState<StallsConfig>(EMPTY);
  useEffect(() => {
    let alive = true;
    const t = window.setTimeout(() => alive && setCfg(getCachedStalls()), 0);
    void loadStalls().then((c) => alive && setCfg(c));
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, []);
  return cfg;
}
