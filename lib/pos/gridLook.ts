/**
 * How tiles look in the billing screen's GRID view (photo view is never affected).
 *  - "letters": big letters on a soft colour, 9 items per phone screen (default)
 *  - "names":   name + price only, ~18 items per phone screen (turn on in Settings)
 * Shop-wide: saved in the default printer's `config` JSON (next to topItems) — no schema change.
 */
export type GridLook = "names" | "letters";
export const DEFAULT_GRID_LOOK: GridLook = "letters";

export function normalizeGridLook(raw: unknown): GridLook {
  return raw === "names" ? "names" : "letters";
}

const CACHE_KEY = "billo-grid-look";

export function getCachedGridLook(): GridLook {
  try {
    return normalizeGridLook(localStorage.getItem(CACHE_KEY));
  } catch {
    return DEFAULT_GRID_LOOK;
  }
}

export function cacheGridLook(l: GridLook) {
  try {
    localStorage.setItem(CACHE_KEY, l);
  } catch {
    /* ignore */
  }
}

export async function loadGridLook(): Promise<GridLook> {
  try {
    const res = await fetch("/api/settings/grid-look", { cache: "no-store" });
    if (!res.ok) throw new Error();
    const l = normalizeGridLook((await res.json()).gridLook);
    cacheGridLook(l);
    return l;
  } catch {
    return getCachedGridLook();
  }
}
