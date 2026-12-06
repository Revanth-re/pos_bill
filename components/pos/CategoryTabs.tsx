"use client";

import { useEffect, useRef } from "react";
import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

export interface CategoryOption {
  id: string;
  name: string;
  /** Stall tabs show a coloured dot. */
  color?: string;
}

export const TOP_TAB = "__top";

export function CategoryTabs({
  categories,
  activeId,
  onSelect,
  showTop = false,
}: {
  categories: CategoryOption[];
  activeId: string | null;
  onSelect: (id: string | null) => void;
  /** Show the owner's "Top" items tab first. */
  showTop?: boolean;
}) {
  // When "Top" appears after the first paint, the browser re-snaps to "All" and hides Top off-screen — scroll back to the start.
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (showTop && row.current) row.current.scrollLeft = 0;
  }, [showTop]);
  return (
    <div ref={row} className="no-select flex gap-2 overflow-x-auto pb-1 -mx-1 px-1 scroll-px-1 scrollbar-none snap-x">
      {showTop && (
        <button
          onClick={() => onSelect(TOP_TAB)}
          className={cn(
            "touch-target shrink-0 snap-start rounded-xl px-4 text-sm font-semibold border transition-all duration-150",
            activeId === TOP_TAB
              ? "bg-brand text-white border-brand shadow-sm"
              : "bg-surface text-ink-soft border-border hover:border-brand/40 hover:text-ink"
          )}
        >
          <span className="flex items-center gap-1">
            <Star className="h-3.5 w-3.5" aria-hidden />
            Top
          </span>
        </button>
      )}
      <button
        onClick={() => onSelect(null)}
        className={cn(
          "touch-target shrink-0 snap-start rounded-xl px-4 text-sm font-semibold border transition-all duration-150",
          activeId === null
            ? "bg-brand text-white border-brand shadow-sm"
            : "bg-surface text-ink-soft border-border hover:border-brand/40 hover:text-ink"
        )}
      >
        All
      </button>
      {categories.map((c) => (
        <button
          key={c.id}
          onClick={() => onSelect(c.id)}
          className={cn(
            "touch-target shrink-0 snap-start rounded-xl px-4 text-sm font-semibold border transition-all duration-150",
            activeId === c.id
              ? "bg-brand text-white border-brand shadow-sm"
              : "bg-surface text-ink-soft border-border hover:border-brand/40 hover:text-ink"
          )}
        >
          {c.color && <span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ background: c.color, boxShadow: "0 0 0 2px #fff" }} />}
          {c.name}
        </button>
      ))}
    </div>
  );
}
