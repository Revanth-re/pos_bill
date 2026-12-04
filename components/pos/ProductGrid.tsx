"use client";

import { ProductImage } from "@/components/ui/ProductImage";
import { formatINR, cn } from "@/lib/utils";
import { useCartStore, type CartProduct } from "@/stores/cartStore";
import { TileStepper } from "./TileStepper";
import { useTr } from "@/lib/i18n/useTr";
import { groupBySize, useLongPress, usePosActions } from "./posActions";

const TILE =
  "no-select relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-border bg-surface text-left shadow-sm transition-all duration-150 touch-target " +
  // Phone: fixed height so exactly 3 rows (6 items) fit on screen; photo shrinks to make room.
  "max-md:h-[clamp(108px,calc((100dvh-var(--pos-chrome,23rem))/3),190px)] hover:border-brand/50 hover:shadow-md active:scale-[0.98]";

export function ProductGrid({ products }: { products: CartProduct[] }) {
  const tr = useTr();

  if (products.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <p className="text-base font-semibold text-ink">{tr("No products found")}</p>
        <p className="mt-1 text-sm text-muted">{tr("Try another name or category.")}</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-2.5 min-[480px]:grid-cols-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 sm:gap-3">
      {groupBySize(products).map((e) =>
        e.kind === "one" ? <ProductTile key={e.product.id} product={e.product} /> : <SizeGroupTile key={"g:" + e.group} group={e.group} members={e.members} />
      )}
    </div>
  );
}

/** Tap = add one. Long-press = type quantity / sold out. Sold-out tiles are greyed and can't be added. */
function ProductTile({ product }: { product: CartProduct }) {
  const tr = useTr();
  const addProduct = useCartStore((s) => s.addProduct);
  const inCartQty = useCartStore((s) => s.lines.find((l) => l.product.id === product.id)?.quantity ?? 0);
  const { soldOut, openItem, stallOf } = usePosActions();
  const out = soldOut.has(product.id);
  const stall = stallOf?.(product) ?? null;
  const press = useLongPress(() => (out ? openItem(product) : addProduct(product)), () => openItem(product));

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={out ? tr("{name} — sold out", { name: product.name }) : tr("Add {name}", { name: product.name })}
      {...press}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          if (!out) addProduct(product);
        }
      }}
      className={cn(TILE, inCartQty > 0 && "border-brand ring-2 ring-brand", out && "opacity-55 grayscale")}
    >
      <ProductImage
        src={product.imageUrl}
        width={200}
        height={96}
        sizes="(max-width: 640px) 50vw, 200px"
        className="aspect-[16/10] h-auto w-full border-b border-border object-cover max-md:aspect-auto max-md:min-h-0 max-md:flex-1"
      />
      {out && <SoldOutBadge />}
      {stall && <StallTag stall={stall} />}
      <div className="flex w-full shrink-0 flex-col p-2.5 sm:p-3 md:flex-1">
        <span className="text-sm font-bold text-ink line-clamp-2 min-h-[2.5em] max-md:line-clamp-1 max-md:min-h-0">{product.name}</span>
        {inCartQty > 0 && <TileStepper productId={product.id} qty={inCartQty} />}
        <span className="mt-auto pt-1 text-base font-extrabold text-brand tabular">{formatINR(product.sellingPrice)}</span>
      </div>
    </div>
  );
}

/** One tile for all sizes of an item: shows the price range; tap opens the size picker. */
function SizeGroupTile({ group, members }: { group: string; members: CartProduct[] }) {
  const tr = useTr();
  const inCartQty = useCartStore((s) => s.lines.filter((l) => members.some((m) => m.id === l.product.id)).reduce((a, l) => a + l.quantity, 0));
  const { soldOut, pickSize, openItem, stallOf } = usePosActions();
  const stall = stallOf?.(members[0]) ?? null;
  const allOut = members.every((m) => soldOut.has(m.id));
  const press = useLongPress(() => pickSize(group, members), () => openItem(members[0]));
  const lo = members[0].sellingPrice;
  const hi = members[members.length - 1].sellingPrice;

  return (
    <div role="button" tabIndex={0} aria-label={tr("Choose size of {name}", { name: group })} {...press} className={cn(TILE, inCartQty > 0 && "border-brand ring-2 ring-brand", allOut && "opacity-55 grayscale")}>
      <ProductImage
        src={members.find((m) => m.imageUrl)?.imageUrl ?? null}
        width={200}
        height={96}
        sizes="(max-width: 640px) 50vw, 200px"
        className="aspect-[16/10] h-auto w-full border-b border-border object-cover max-md:aspect-auto max-md:min-h-0 max-md:flex-1"
      />
      {allOut && <SoldOutBadge />}
      {stall && <StallTag stall={stall} />}
      <span className="absolute right-1.5 top-1.5 rounded-full bg-brand px-2 py-0.5 text-[11px] font-extrabold text-white shadow">
        {inCartQty > 0 ? tr("{n} in bill", { n: inCartQty }) : tr("{n} sizes", { n: members.length })}
      </span>
      <div className="flex w-full shrink-0 flex-col p-2.5 sm:p-3 md:flex-1">
        <span className="text-sm font-bold text-ink line-clamp-2 min-h-[2.5em] max-md:line-clamp-1 max-md:min-h-0">{group}</span>
        <span className="mt-auto pt-1 text-base font-extrabold text-brand tabular">
          {lo === hi ? formatINR(lo) : `${formatINR(lo).replace(/\.00$/, "")} – ${formatINR(hi).replace(/\.00$/, "")}`}
        </span>
      </div>
    </div>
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
