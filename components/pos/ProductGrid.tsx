"use client";

import { formatINR } from "@/lib/utils";
import { useCartStore, type CartProduct } from "@/stores/cartStore";
import { useTr } from "@/lib/i18n/useTr";
import { groupBySize, usePosActions } from "./posActions";
import { PosTile } from "./PosTile";
import { tileImage, shortINR } from "@/lib/pos/tileLook";

export function ProductGrid({ products }: { products: CartProduct[] }) {
  const tr = useTr();
  const { view, gridLook } = usePosActions();

  if (products.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <p className="text-base font-semibold text-ink">{tr("No products found")}</p>
        <p className="mt-1 text-sm text-muted">{tr("Try another name or category.")}</p>
      </div>
    );
  }

  return (
    <div
      className={
        view === "compact"
          ? "grid grid-cols-3 gap-2 min-[560px]:grid-cols-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
          : "grid grid-cols-2 gap-2.5 min-[480px]:grid-cols-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 sm:gap-3"
      }
      // Names only: slightly tighter gaps so 6 rows fit.
      style={view === "compact" && gridLook === "names" ? { gap: 6 } : undefined}
    >
      {groupBySize(products).map((e) =>
        e.kind === "one" ? <ProductTile key={e.product.id} product={e.product} /> : <SizeGroupTile key={"g:" + e.group} group={e.group} members={e.members} />
      )}
    </div>
  );
}

/** Tap = add one. Long-press (right-click on PC) = type quantity / sold out. Sold-out tiles are greyed and can't be added. */
export function ProductTile({ product, big }: { product: CartProduct; big?: boolean }) {
  const addProduct = useCartStore((s) => s.addProduct);
  const decrementLine = useCartStore((s) => s.decrementLine);
  const inCartQty = useCartStore((s) => s.lines.find((l) => l.product.id === product.id)?.quantity ?? 0);
  const { soldOut, openItem, stallOf, colorOf } = usePosActions();
  const out = soldOut.has(product.id);
  return (
    <PosTile
      title={product.name}
      alias={product.alias}
      price={shortINR(formatINR(product.sellingPrice))}
      image={tileImage(product.name, product.imageUrl)}
      color={colorOf?.(product) ?? null}
      qty={inCartQty}
      out={out}
      stall={stallOf?.(product) ?? null}
      big={big}
      onTap={() => (out ? openItem(product) : addProduct(product))}
      onMenu={() => openItem(product)}
      onMinus={() => decrementLine(product.id)}
    />
  );
}

/** One tile for all sizes of an item: shows the price range; tap opens the size picker. */
export function SizeGroupTile({ group, members, big }: { group: string; members: CartProduct[]; big?: boolean }) {
  const tr = useTr();
  const inCartQty = useCartStore((s) => s.lines.filter((l) => members.some((m) => m.id === l.product.id)).reduce((a, l) => a + l.quantity, 0));
  const { soldOut, pickSize, openItem, stallOf, colorOf } = usePosActions();
  const allOut = members.every((m) => soldOut.has(m.id));
  const lo = members[0].sellingPrice;
  const hi = members[members.length - 1].sellingPrice;
  const own = members.find((m) => m.imageUrl)?.imageUrl ?? null;
  return (
    <PosTile
      title={group}
      alias={members[0].alias?.replace(/\s*\([^)]*\)\s*$/, "") ?? null}
      price={lo === hi ? shortINR(formatINR(lo)) : `${shortINR(formatINR(lo))} – ${shortINR(formatINR(hi))}`}
      image={tileImage(group, own)}
      color={colorOf?.(members[0]) ?? null}
      qty={inCartQty}
      out={allOut}
      badge={tr("{n} sizes", { n: members.length })}
      stall={stallOf?.(members[0]) ?? null}
      big={big}
      onTap={() => pickSize(group, members)}
      onMenu={() => openItem(members[0])}
    />
  );
}

export function SoldOutBadge() {
  const tr = useTr();
  return (
    <span className="pointer-events-none absolute left-1/2 top-1/3 -translate-x-1/2 -translate-y-1/2 -rotate-6 rounded-lg border-2 border-danger bg-white/95 px-2.5 py-0.5 text-sm font-extrabold uppercase tracking-wide text-danger shadow">
      {tr("Sold out")}
    </span>
  );
}

/** Small coloured stall name on a tile (Stalls feature). */
export function StallTag({ stall }: { stall: { name: string; color: string } }) {
  return (
    <span className="pointer-events-none absolute left-1.5 top-1.5 max-w-[70%] truncate rounded-full px-2 py-0.5 text-[10.5px] font-extrabold text-white shadow" style={{ background: stall.color }}>
      {stall.name}
    </span>
  );
}
