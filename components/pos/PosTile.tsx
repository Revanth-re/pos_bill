"use client";

import { Minus, MoreVertical } from "lucide-react";
import { ProductImage } from "@/components/ui/ProductImage";
import { cn } from "@/lib/utils";
import { useTr } from "@/lib/i18n/useTr";
import { useLongPress, usePosActions } from "./posActions";

/**
 * One billing tile, in two looks (shop picks on the Billing screen):
 *  - photo:   picture (own or from Billo's food library), name, local name, big price.
 *             Items in the bill get a red − on the photo and a quantity badge.
 *  - compact: no photo, 12 per phone screen — name, local name, big price.
 * Both: a colour strip per category, a ⋮ button for Sold out / quantity, sold-out tiles greyed.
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
  const { view } = usePosActions();
  const compact = view === "compact";
  const press = useLongPress(onTap, onMenu);
  const rows = compact ? 4 : 3;
  // Phone: exactly `rows` rows fit between the search bar and the cart bar (--pos-chrome).
  const height = compact
    ? `clamp(96px, calc((100dvh - var(--pos-chrome, 23rem)) / ${rows}), 150px)`
    : `clamp(${big ? 120 : 112}px, calc((100dvh - var(--pos-chrome, 23rem)) / ${rows}), ${big ? 220 : 200}px)`;
  const showAlias = alias && alias.trim() && alias.trim().toLowerCase() !== title.trim().toLowerCase();

  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  const menuBtn = (
    <button
      type="button"
      onPointerDown={stop}
      onPointerUp={stop}
      onClick={(e) => {
        e.stopPropagation();
        onMenu();
      }}
      aria-label={tr("More options for {name}", { name: title })}
      style={{ position: "absolute", right: 4, bottom: compact ? 4 : undefined, top: compact ? undefined : 4, width: 30, height: 30, borderRadius: 999, display: "flex", alignItems: "center", justifyContent: "center", background: compact ? "transparent" : "rgba(255,255,255,.92)", color: "var(--color-ink-soft, #4b5563)", zIndex: 2 }}
    >
      <MoreVertical style={{ width: 18, height: 18 }} />
    </button>
  );

  const qtyBadge =
    qty > 0 ? (
      <span
        aria-label={tr("{n} in bill", { n: qty })}
        className="bg-brand text-white tabular"
        style={{ position: "absolute", top: compact ? -1 : 6, right: compact ? -1 : 38, minWidth: 26, height: 26, padding: "0 7px", borderRadius: 999, fontWeight: 900, fontSize: 14, display: "flex", alignItems: "center", justifyContent: "center", border: "2px solid #fff", zIndex: 2 }}
      >
        {qty}
      </span>
    ) : badge ? (
      <span className="bg-brand text-white" style={{ position: "absolute", top: 6, right: compact ? 6 : 38, borderRadius: 999, padding: "2px 8px", fontSize: 11, fontWeight: 800, zIndex: 2 }}>
        {badge}
      </span>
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
      style={{ height, display: "flex", flexDirection: "column", border: `1.5px solid ${qty > 0 ? "var(--color-brand)" : "#1a1a1a"}`, background: out ? "#f1f1ef" : undefined }}
    >
      {!compact && (
        <div style={{ position: "relative", flex: "1 1 0%", minHeight: 0, overflow: "hidden", filter: out ? "grayscale(1)" : undefined, opacity: out ? 0.5 : 1 }}>
          <ProductImage src={image} width={240} height={120} sizes="(max-width: 640px) 50vw, 240px" className="absolute inset-0 h-full! w-full! object-cover" />
        </div>
      )}

      <div style={{ flexShrink: 0, display: "flex", flexDirection: "column", padding: compact ? "10px 10px 8px 10px" : "6px 9px 7px", flex: compact ? "1 1 0%" : undefined, minHeight: 0 }}>
        <span className={cn("font-extrabold leading-tight", out ? "text-muted" : "text-ink")} style={{ fontSize: compact ? 15 : 14, display: "-webkit-box", WebkitLineClamp: compact ? 2 : 1, WebkitBoxOrient: "vertical", overflow: "hidden", paddingRight: compact ? 14 : 0 }}>
          {title}
        </span>
        {showAlias && (
          <span className="text-muted" style={{ fontSize: 12.5, lineHeight: 1.25, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {alias}
          </span>
        )}
        <span
          className="tabular"
          style={{ marginTop: compact ? "auto" : 1, fontSize: compact ? 21 : 19, fontWeight: 900, lineHeight: 1.1, color: out ? "#9aa3a2" : "var(--color-brand)", textDecoration: out ? "line-through" : undefined }}
        >
          {price}
        </span>
      </div>

      {out && (
        <span
          className="pointer-events-none"
          style={{ position: "absolute", left: compact ? 10 : "50%", top: compact ? "52%" : "32%", transform: compact ? "translateY(-50%)" : "translate(-50%,-50%)", background: "#B91C1C", color: "#fff", fontWeight: 900, fontSize: compact ? 10.5 : 12.5, letterSpacing: 0.4, borderRadius: 8, padding: compact ? "2px 6px" : "4px 9px", whiteSpace: "nowrap", zIndex: 1 }}
        >
          {tr("Sold out").toUpperCase()}
        </span>
      )}

      {stall && (
        <span
          className="pointer-events-none"
          style={{ position: "absolute", left: !compact && qty > 0 && onMinus ? 46 : 6, top: 6, maxWidth: "60%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", borderRadius: 999, padding: "2px 8px", fontSize: 10.5, fontWeight: 800, color: "#fff", background: stall.color, zIndex: 1 }}
        >
          {stall.name}
        </span>
      )}

      {qtyBadge}
      {menuBtn}

      {!compact && qty > 0 && onMinus && (
        <button
          type="button"
          onPointerDown={stop}
          onPointerUp={stop}
          onClick={(e) => {
            e.stopPropagation();
            onMinus();
          }}
          aria-label={qty === 1 ? tr("Remove item") : tr("Reduce quantity")}
          style={{ position: "absolute", top: 6, left: 6, width: 36, height: 36, borderRadius: 999, background: "#fff", border: "2px solid #B91C1C", color: "#B91C1C", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 2px 6px rgba(0,0,0,.18)", zIndex: 3 }}
        >
          <Minus style={{ width: 20, height: 20 }} strokeWidth={3} />
        </button>
      )}
    </div>
  );
}
