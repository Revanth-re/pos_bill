import type { CartLine, CartProduct } from "@/stores/cartStore";

/** The shop's hidden "Other" item (₹ Other button), cached on this phone. */
const OPEN_KEY = "billo-open-item";
export async function getOpenItem(): Promise<CartProduct> {
  try {
    const c = JSON.parse(localStorage.getItem(OPEN_KEY) ?? "null");
    if (c?.id) return c;
  } catch {
    /* ignore */
  }
  const res = await fetch("/api/products/open-item", { cache: "no-store" });
  if (!res.ok) throw new Error("Couldn't add Other — check your internet once and try again.");
  const { product } = await res.json();
  const item: CartProduct = { id: product.id, name: product.name, sellingPrice: 0, gstPercent: Number(product.gstPercent ?? 0), unit: product.unit ?? "pc", currentStock: 0, trackInventory: false, imageUrl: null, openPrice: true };
  try {
    localStorage.setItem(OPEN_KEY, JSON.stringify(item));
  } catch {
    /* ignore */
  }
  return item;
}
export function getCachedOpenItem(): CartProduct | null {
  try {
    return JSON.parse(localStorage.getItem(OPEN_KEY) ?? "null");
  } catch {
    return null;
  }
}

/** "Same again": the last bill's items on this phone. */
const LAST_KEY = "billo-last-bill";
export function rememberLastBill(lines: CartLine[]) {
  try {
    localStorage.setItem(LAST_KEY, JSON.stringify(lines.map((l) => ({ product: l.product, quantity: l.quantity }))));
  } catch {
    /* ignore */
  }
}
export function getLastBill(): CartLine[] {
  try {
    const v = JSON.parse(localStorage.getItem(LAST_KEY) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
