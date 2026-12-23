/**
 * "Top items" on the Billing screen — products the OWNER picks, in the owner's order.
 * Saved on the business's default printer record (printer.config.topItems), like the bill
 * format, so every device shows the same list. Cached on the device for instant display.
 */
/** 24 fits on one screen with the "Names only" grid look (3 × 8); other views use pages. */
export type TopCount = 4 | 6 | 12 | 24;
export const MAX_TOP_ITEMS = 24;

export interface TopItems {
  count: TopCount;
  productIds: string[];
  /** Stalls feature: each stall's own fast-selling products (stallId → product ids, in order). */
  byStall?: Record<string, string[]>;
}

export const DEFAULT_TOP_ITEMS: TopItems = { count: 6, productIds: [] };

/** Cards per page on the Billing screen (6 fit on a phone screen). */
export const TOP_PAGE_SIZE = 6;

export function normalizeTopItems(raw: unknown): TopItems {
  if (!raw || typeof raw !== "object") return DEFAULT_TOP_ITEMS;
  const r = raw as Partial<TopItems>;
  const count: TopCount = r.count === 4 || r.count === 12 || r.count === 24 ? r.count : (r.count as number) === 22 ? 24 : 6;
  const out: TopItems = { count, productIds: cleanIds(r.productIds) };
  if (r.byStall && typeof r.byStall === "object") {
    const byStall: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(r.byStall).slice(0, 20)) {
      const ids = cleanIds(v);
      if (k.length <= 40 && ids.length) byStall[k] = ids;
    }
    if (Object.keys(byStall).length) out.byStall = byStall;
  }
  return out;
}

function cleanIds(raw: unknown): string[] {
  const ids = Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string" && x.length <= 40) : [];
  return Array.from(new Set(ids)).slice(0, MAX_TOP_ITEMS);
}

/** Every product id used anywhere (shop list + every stall's list). */
export function allTopIds(t: TopItems): string[] {
  return Array.from(new Set([...t.productIds, ...Object.values(t.byStall ?? {}).flat()]));
}

/** True when any top list (shop or a stall) has products. */
export function hasTopItems(t: TopItems | null): boolean {
  return !!t && allTopIds(t).length > 0;
}

const CACHE_KEY = "billo-top-items";

export function getCachedTopItems(): TopItems {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? normalizeTopItems(JSON.parse(raw)) : DEFAULT_TOP_ITEMS;
  } catch {
    return DEFAULT_TOP_ITEMS;
  }
}

export function cacheTopItems(t: TopItems) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(t));
  } catch {
    /* ignore */
  }
}

export async function loadTopItems(): Promise<TopItems> {
  try {
    const res = await fetch("/api/settings/top-items", { cache: "no-store" });
    if (!res.ok) throw new Error();
    const t = normalizeTopItems((await res.json()).topItems);
    cacheTopItems(t);
    return t;
  } catch {
    return getCachedTopItems();
  }
}
