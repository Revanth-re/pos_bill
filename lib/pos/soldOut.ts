/**
 * "Sold out today" items on the Billing screen. Saved per shop (printer config JSON, like top items)
 * so every cashier phone sees the same list; it resets by itself the next day (India date).
 */
export interface SoldOut {
  day: string; // YYYY-MM-DD (IST)
  ids: string[];
}

const KEY = "billo-sold-out";

export function todayIST(now = Date.now()): string {
  return new Date(now + 330 * 60_000).toISOString().slice(0, 10);
}

export function normalizeSoldOut(raw: unknown, today = todayIST()): SoldOut {
  const r = (raw ?? {}) as Partial<SoldOut>;
  if (r.day !== today || !Array.isArray(r.ids)) return { day: today, ids: [] };
  return { day: today, ids: r.ids.filter((x): x is string => typeof x === "string").slice(0, 500) };
}

export function getCachedSoldOut(): SoldOut {
  try {
    return normalizeSoldOut(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return normalizeSoldOut(null);
  }
}

function cache(s: SoldOut) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

export async function loadSoldOut(): Promise<SoldOut> {
  try {
    const res = await fetch("/api/settings/sold-out", { cache: "no-store" });
    if (!res.ok) return getCachedSoldOut();
    const s = normalizeSoldOut((await res.json()).soldOut);
    cache(s);
    return s;
  } catch {
    return getCachedSoldOut();
  }
}

/** Mark / unmark one item. Updates this phone at once, then saves for the other phones. */
export async function setSoldOut(productId: string, soldOut: boolean): Promise<SoldOut> {
  const cur = getCachedSoldOut();
  const ids = soldOut ? [...new Set([...cur.ids, productId])] : cur.ids.filter((x) => x !== productId);
  const next = { day: cur.day, ids };
  cache(next);
  try {
    const res = await fetch("/api/settings/sold-out", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId, soldOut }),
    });
    if (res.ok) {
      const s = normalizeSoldOut((await res.json()).soldOut);
      cache(s);
      return s;
    }
  } catch {
    /* offline: stays on this phone */
  }
  return next;
}
