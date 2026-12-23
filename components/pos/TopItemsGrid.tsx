"use client";

import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { CartProduct } from "@/stores/cartStore";
import { TOP_PAGE_SIZE } from "@/lib/pos/topItems";
import { useTr } from "@/lib/i18n/useTr";
import { usePosActions } from "./posActions";
import { ProductTile } from "./ProductGrid";

/**
 * Owner-picked top items: big cards, 6 per page so they all fit on a phone screen
 * without scrolling. More than 6 → pages with ‹ 1/2 › buttons and swipe.
 */
export function TopItemsGrid({ products }: { products: CartProduct[] }) {
  const tr = useTr();
  const { view, gridLook } = usePosActions();
  // Grid view "Names only": all top items (up to 24) on one screen, no pages.
  const names = view === "compact" && gridLook === "names";
  const perPage = names ? 24 : view === "compact" ? TOP_PAGE_SIZE * 2 : TOP_PAGE_SIZE; // 24 names, 12 grid tiles or 6 photos
  const [page, setPage] = useState(0);
  const touchX = useRef<number | null>(null);

  const pages = Math.max(1, Math.ceil(products.length / perPage));
  const current = Math.min(page, pages - 1);
  const shown = products.slice(current * perPage, current * perPage + perPage);
  const go = (p: number) => setPage(Math.max(0, Math.min(pages - 1, p)));

  return (
    <div
      onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (touchX.current === null) return;
        const dx = e.changedTouches[0].clientX - touchX.current;
        touchX.current = null;
        if (Math.abs(dx) > 50) go(current + (dx < 0 ? 1 : -1));
      }}
    >
      <div
        className={view === "compact" ? "grid grid-cols-3 gap-2 lg:grid-cols-4" : "grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-3"}
        style={names ? { gap: 6 } : undefined}
      >
        {shown.map((product) => (
          <ProductTile key={product.id} product={product} big />
        ))}
      </div>

      {pages > 1 && (
        <div className="mt-3 flex items-center justify-center gap-3">
          <button
            onClick={() => go(current - 1)}
            disabled={current === 0}
            aria-label={tr("Previous page")}
            className="touch-target flex items-center justify-center rounded-xl border border-border bg-surface px-3 text-ink disabled:opacity-35"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <span className="min-w-14 text-center text-sm font-bold tabular text-ink-soft">
            {current + 1} / {pages}
          </span>
          <button
            onClick={() => go(current + 1)}
            disabled={current === pages - 1}
            aria-label={tr("Next page")}
            className="touch-target flex items-center justify-center rounded-xl border border-border bg-surface px-3 text-ink disabled:opacity-35"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
      )}
    </div>
  );
}

