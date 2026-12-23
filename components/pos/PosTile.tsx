"use client";

import { Minus, Plus } from "lucide-react";
import { ProductImage } from "@/components/ui/ProductImage";
import { cn } from "@/lib/utils";
import { useTr } from "@/lib/i18n/useTr";
import { useLongPress, usePosActions } from "./posActions";

/** Soft colours for items whose category has no colour (picked from the name, so it never changes). */
const LETTER_COLORS = ["#B5531B", "#1F5FA8", "#3B7A2A", "#8B3FA8", "#B0306A", "#0E7A8A"];

/** "Masala Dosa" → "MD", "Tea" → "TE", "Idli (2 pcs)" → "ID", "చాయ్" → "చా". */
export function tileLetters(name: string): string {
  const words = name.replace(/\(.*?\)/g, " ").split(/[\s\-/&+,]+/).filter((w) => /^\p{L}/u.test(w));
  if (words.length === 0) return name.trim().slice(0, 2).toUpperCase();
  if (words.length === 1) return Array.from(words[0]).slice(0, 2).join("").toUpperCase();
  return (Array.from(words[0])[0] + Array.from(words[1])[0]).toUpperCase();
}

function letterColor(name: string, color: string | null): string {
  if (color && /^#[0-9a-f]{6}$/i.test(color)) return color;
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return LETTER_COLORS[h % LETTER_COLORS.length];
}

/**
 * One billing tile, in two looks (shop picks on the Billing screen):
 *  - photo:   picture (own or from Billo's food library), name, local name, big price.
 *             Items in the bill get a red − on the photo and a quantity badge.
 *  - compact (grid): no photo, 9 per phone screen (3 × 3) — letters on a soft category colour, small name, price.
 * Both: long-press opens Sold out / quantity options; items in the bill show a count badge and a − qty + bar; sold-out tiles greyed.
 * Layout-critical bits use inline styles (some arbitrary Tailwind classes don't build everywhere).
 */
export function PosTile({
  title,
  alias,
  price,
  image,
  color,
  qty,
  out,
  badge,
  stall,
  big,
  onTap,
  onMenu,
  onMinus,
}: {
  title: string;
  alias?: string | null;
  price: string;
  image: string | null;
  color: string | null;
  qty: number;
  out: boolean;
  /** Small text badge top-right when not in the bill (e.g. "2 sizes"). */
  badge?: string;
  stall?: { name: string; color: string } | null;
  /** Top items: taller tiles on tablets. */
  big?: boolean;
  onTap: () => void;
  onMenu: () => void;
  /** Photo view only; omitted for size groups (they open the size picker). */
  onMinus?: () => void;
}) {
  const tr = useTr();
  const { view, gridLook } = usePosActions();
  const compact = view === "compact";
  // Grid view, "Names only" (shop setting; default is Letters): name + price, ~18 per phone screen, no letter box.
  const names = compact && gridLook === "names";
  const press = useLongPress(onTap, onMenu);
  const rows = 3;
  // "₹80 – ₹140" (size groups) gets a smaller font so it never gets cut off.
  const isRange = /[–-]/.test(price.replace(/^-/, ""));
  // Phone: exactly 3 rows fit between the search bar and the cart bar (--pos-chrome).
  // Grid view has 3 columns on a phone → 9 items per screen.
  // Names only: 7 rows in the full list (3 × 7 = 21), 8 rows for Top items (3 × 8 = 24 on one screen).
  // The 56px minimum keeps a 2-line name + price readable without overlapping on small phones.
  const height = names
    ? `clamp(56px, calc((100dvh - var(--pos-chrome, 23rem)) / ${big ? 8 : 7} - 7px), 92px)`
    : compact
    ? `clamp(104px, calc((100dvh - var(--pos-chrome, 23rem)) / 3 - 6px), 168px)`
    : `clamp(${big ? 120 : 112}px, calc((100dvh - var(--pos-chrome, 23rem)) / ${rows}), ${big ? 220 : 200}px)`;
  const tint = letterColor(title, color);
  const showAlias = alias && alias.trim() && alias.trim().toLowerCase() !== title.trim().toLowerCase();

  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  const qtyBadge =
    qty > 0 ? (
      <span
        aria-label={tr("{n} in bill", { n: qty })}
        className="bg-brand text-white tabular"
        style={{ position: "absolute", top: compact ? -1 : 6, right: compact ? -1 : 6, minWidth: names ? 22 : 26, height: names ? 22 : 26, padding: names ? "0 5px" : "0 7px", borderRadius: 999, fontWeight: 900, fontSize: 14, display: "flex", alignItems: "center", justifyContent: "center", border: "2px solid #fff", zIndex: 2 }}
      >
        {qty}
      </span>
    ) : badge && !compact ? (
      <span className="bg-brand text-white" style={{ position: "absolute", top: 6, right: 6, borderRadius: 999, padding: "2px 8px", fontSize: 11, fontWeight: 800, zIndex: 2 }}>
        {badge}
      </span>
    ) : null;

  // Names only: tiles are too small for − qty + (tap adds one; reduce in the cart).
  const inBill = qty > 0 && !!onMinus && !out && !names;
  // Big − qty + bar (replaces the small red − that used to sit on the photo).
  const stepBtn = (label: string, onClick: () => void, icon: React.ReactNode) => (
    <button
      type="button"
      onPointerDown={stop}
      onPointerUp={stop}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      aria-label={label}
      style={{ width: 32, height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--color-brand)", flexShrink: 0 }}
    >
      {icon}
    </button>
  );
  const stepper = inBill ? (
    <div
      className="bg-brand-soft"
      style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: compact ? 26 : 30, borderRadius: 9, marginTop: compact ? 4 : 0, flexShrink: 0, width: compact ? undefined : 92 }}
    >
      {stepBtn(qty === 1 ? tr("Remove item") : tr("Reduce quantity"), onMinus!, <Minus style={{ width: 17, height: 17 }} strokeWidth={3} />)}
      <span className="tabular" style={{ fontWeight: 900, fontSize: 15, color: "var(--color-brand)" }}>
        {qty}
      </span>
      {stepBtn(tr("Add {name}", { name: title }), onTap, <Plus style={{ width: 17, height: 17 }} strokeWidth={3} />)}
    </div>
  ) : null;

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={out ? tr("{name} — sold out", { name: title }) : tr("Add {name}", { name: title })}
      {...press}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onTap();
        }
      }}
      className={cn(
        "no-select relative cursor-pointer overflow-hidden rounded-2xl bg-surface text-left shadow-sm transition-all duration-150 hover:shadow-md active:scale-[0.98]",
        qty > 0 && "ring-2 ring-brand"
      )}
      // 1.5px black border on every card (brand colour when the item is in the bill).
      style={{
        height,
        display: "flex",
        flexDirection: "column",
        border: `1.5px solid ${qty > 0 ? "var(--color-brand)" : names ? "#cfd6d6" : "#1a1a1a"}`,
        // Names only: thin category colour edge on the left.
        borderLeft: names ? `4px solid ${tint}` : undefined,
        borderRadius: names ? 12 : undefined,
        background: out ? "#f1f1ef" : names && qty > 0 ? "#F2FAF9" : undefined,
      }}
    >
      {compact && !names && (
        // Grid view (Letters): letters on a soft colour instead of a photo.
        <div
          aria-hidden
          style={{ flex: "1 1 0%", minHeight: 30, margin: "6px 6px 0", borderRadius: 11, background: `${tint}1F`, color: tint, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: inBill ? 20 : 24, letterSpacing: 0.5, filter: out ? "grayscale(1)" : undefined, opacity: out ? 0.5 : 1, overflow: "hidden" }}
        >
          {tileLetters(title)}
        </div>
      )}
      {!compact && (
        <div style={{ position: "relative", flex: "1 1 0%", minHeight: 0, overflow: "hidden", filter: out ? "grayscale(1)" : undefined, opacity: out ? 0.5 : 1 }}>
          <ProductImage src={image} width={240} height={120} sizes="(max-width: 640px) 50vw, 240px" className="absolute inset-0 h-full! w-full! object-cover" />
        </div>
      )}

      <div style={{ flexShrink: 0, flex: names ? "1 1 0%" : undefined, justifyContent: names ? "space-between" : undefined, display: "flex", flexDirection: "column", padding: names ? "5px 7px 5px 7px" : compact ? "5px 8px 7px" : "6px 9px 7px", minHeight: 0 }}>
        <span className={cn("font-extrabold leading-tight", out ? "text-muted" : "text-ink")} style={{ fontSize: names ? 11.5 : compact ? 12 : 14, fontWeight: compact ? 700 : undefined, lineHeight: names ? 1.12 : compact ? 1.2 : undefined, paddingRight: names && qty > 0 ? 14 : undefined, display: "-webkit-box", WebkitLineClamp: compact && !inBill ? 2 : 1, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
          {title}
        </span>
        {showAlias && !inBill && !compact && (
          <span className="text-muted" style={{ fontSize: 12.5, lineHeight: 1.25, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {alias}
          </span>
        )}
        {/* Photo view: price and the − qty + bar share one row, so the photo keeps its size. */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, marginTop: compact ? 1 : 1 }}>
          <span
            className="tabular"
            style={{ fontSize: isRange ? (compact ? 12 : 15) : names ? 13.5 : compact ? 15.5 : 19, letterSpacing: isRange ? -0.3 : undefined, fontWeight: 900, lineHeight: 1.1, color: out ? "#9aa3a2" : "var(--color-brand)", textDecoration: out ? "line-through" : undefined, whiteSpace: "nowrap" }}
          >
            {price}
          </span>
          {!compact && stepper}
          {compact && badge && qty === 0 && !names && (
            <span className="bg-brand-soft text-brand" style={{ borderRadius: 6, padding: "1px 5px", fontSize: 9.5, fontWeight: 800, whiteSpace: "nowrap", flexShrink: 0 }}>
              {badge}
            </span>
          )}
        </div>
        {compact && stepper}
      </div>

      {out && (
        <span
          className="pointer-events-none"
          style={{ position: "absolute", left: "50%", top: names ? "50%" : compact ? "30%" : "32%", transform: "translate(-50%,-50%)", background: "#B91C1C", color: "#fff", fontWeight: 900, fontSize: compact ? 10.5 : 12.5, letterSpacing: 0.4, borderRadius: 8, padding: compact ? "2px 6px" : "4px 9px", whiteSpace: "nowrap", zIndex: 1 }}
        >
          {tr("Sold out").toUpperCase()}
        </span>
      )}

      {stall && (
        <span
          className="pointer-events-none"
          style={{ position: "absolute", left: 6, top: 6, maxWidth: "60%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", borderRadius: 999, padding: "2px 8px", fontSize: 10.5, fontWeight: 800, color: "#fff", background: stall.color, zIndex: 1 }}
        >
          {stall.name}
        </span>
      )}

      {qtyBadge}

    </div>
  );
}
