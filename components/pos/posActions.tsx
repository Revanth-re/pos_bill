"use client";

import { splitSize } from "@/lib/pos/sizeName";
import { createContext, useContext, useRef } from "react";
import type { CartProduct } from "@/stores/cartStore";

export type StallTag = { id: string; name: string; color: string };

/** What the Billing screen lets a product tile do besides "tap = add one". */
export interface PosActions {
  soldOut: Set<string>;
  /** Long-press a tile: type a quantity / mark sold out. */
  openItem: (product: CartProduct) => void;
  /** Tap a tile that has sizes: pick Half / Full… */
  pickSize: (group: string, members: CartProduct[]) => void;
  /** Stalls feature: which stall sells this item (null when stalls are off). */
  stallOf?: (product: CartProduct) => { id: string; name: string; color: string } | null;
  /** Tile look chosen on the Billing screen. */
  view?: "photo" | "compact";
  /** Grid view tile look (shop setting): names only (18 per screen) or letters (9 per screen). */
  gridLook?: "names" | "letters";
  /** Category colour strip for a tile. */
  colorOf?: (product: CartProduct) => string | null;
}

const Ctx = createContext<PosActions>({ soldOut: new Set(), openItem: () => {}, pickSize: () => {}, view: "photo" });
export const PosActionsProvider = Ctx.Provider;
export const usePosActions = () => useContext(Ctx);

/** One tile on the grid: a single product, or a size group (all sizes of "Biryani"). */
export type TileEntry = { kind: "one"; product: CartProduct } | { kind: "group"; group: string; members: CartProduct[] };

/**
 * Sizes of one dish become one tile (kept where the first size appears):
 *  - products saved with sizes (sizeGroup), and
 *  - products the owner added separately with the size in the name ("Chicken Biryani Half",
 *    "Chicken Biryani Full", "Tea Small" …), found automatically in the same category.
 *    A plain "Tea" next to "Tea Large" joins as "Regular".
 */
export function groupBySize(products: CartProduct[]): TileEntry[] {
  const out: TileEntry[] = [];
  const groups = new Map<string, Extract<TileEntry, { kind: "group" }>>();
  const add = (key: string, group: string, p: CartProduct) => {
    const existing = groups.get(key);
    if (existing) existing.members.push(p);
    else {
      const entry = { kind: "group" as const, group, members: [p] };
      groups.set(key, entry);
      out.push(entry);
    }
  };
  // Names that have a size → which (category, dish) they belong to.
  const auto = new Map<string, { group: string; label: string }>();
  const autoKeys = new Set<string>();
  for (const p of products) {
    if (p.sizeGroup?.trim()) continue;
    const s = splitSize(p.name);
    if (!s) continue;
    auto.set(p.id, s);
    autoKeys.add(`${p.categoryId ?? ""}|${s.group.toLowerCase()}`);
  }
  for (const p of products) {
    const g = p.sizeGroup?.trim();
    if (g) {
      add(g.toLowerCase(), g, p);
      continue;
    }
    const s = auto.get(p.id);
    if (s) {
      add(`auto:${p.categoryId ?? ""}|${s.group.toLowerCase()}`, s.group, { ...p, sizeLabel: p.sizeLabel || s.label });
      continue;
    }
    // Plain "Tea" when "Tea Large" exists in the same category → the regular size.
    const plainKey = `${p.categoryId ?? ""}|${p.name.trim().toLowerCase()}`;
    if (autoKeys.has(plainKey)) {
      add(`auto:${plainKey}`, p.name.trim(), { ...p, sizeLabel: p.sizeLabel || "Regular" });
      continue;
    }
    out.push({ kind: "one", product: p });
  }
  for (const e of groups.values()) e.members.sort((a, b) => a.sellingPrice - b.sellingPrice);
  // A "group" of one size is just a normal tile (keep the product exactly as it was).
  const byId = new Map(products.map((p) => [p.id, p]));
  return out.map((e) => (e.kind === "group" && e.members.length === 1 ? { kind: "one", product: byId.get(e.members[0].id) ?? e.members[0] } : e));
}

/**
 * Long-press (≈0.5s) without moving = `onLong`; a normal tap = `onTap`.
 * Scrolling the grid never triggers either.
 */
export function useLongPress(onTap: () => void, onLong: () => void, ms = 480) {
  const timer = useRef<number | null>(null);
  const fired = useRef(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const clear = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
  };
  return {
    onPointerDown: (e: React.PointerEvent) => {
      fired.current = false;
      start.current = { x: e.clientX, y: e.clientY };
      clear();
      timer.current = window.setTimeout(() => {
        fired.current = true;
        try {
          navigator.vibrate?.(30);
        } catch {
          /* ignore */
        }
        onLong();
      }, ms);
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (start.current && (Math.abs(e.clientX - start.current.x) > 10 || Math.abs(e.clientY - start.current.y) > 10)) clear();
    },
    onPointerUp: clear,
    onPointerLeave: clear,
    onPointerCancel: clear,
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
      // Desktop: right-click opens the same options as a long-press on a phone.
      if (e.button === 2 && !fired.current) {
        clear();
        fired.current = true;
        onLong();
      }
    },
    onClick: () => {
      if (fired.current) {
        fired.current = false;
        return;
      }
      onTap();
    },
  };
}
