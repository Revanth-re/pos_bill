import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";

export type DiscountType = "PERCENT" | "FIXED";

export interface CartProduct {
  id: string;
  name: string;
  sellingPrice: number;
  gstPercent: number;
  unit: string;
  currentStock: number;
  trackInventory: boolean;
  imageUrl: string | null;
  categoryId?: string | null;
  /** Name in the shop's language, printed on bills when the bill language isn't English. */
  alias?: string | null;
  /** Sizes: same sizeGroup = one tile on Billing with a size picker (Half / Full…). */
  sizeGroup?: string | null;
  sizeLabel?: string | null;
  /** Stalls feature: the stall that sells this product. */
  stallId?: string | null;
  /** The shop's "Other" item — price typed at the counter (₹ Other). */
  openPrice?: boolean;
}

export interface CartLine {
  product: CartProduct;
  quantity: number;
  discount?: { type: DiscountType; value: number };
}

interface CartState {
  lines: CartLine[];
  orderType: "DINE_IN" | "TAKEAWAY";
  billDiscount?: { type: DiscountType; value: number };
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  heldBillId?: string;
  /** Open bill (eat first, pay later): the table it was sent to the kitchen for. */
  table?: string;

  addProduct: (product: CartProduct) => void;
  /** ₹ Other: adds the typed amount to the single "Other" line (creates it on first use). */
  /** "Other" (+ button): a typed amount, with an optional name ("Extra chutney") and stall. */
  addOpenAmount: (product: CartProduct, amount: number, opts?: { name?: string; stallId?: string | null }) => void;
  /** Replace the cart with these lines (Same again). */
  setLines: (lines: CartLine[]) => void;
  incrementLine: (productId: string) => void;
  decrementLine: (productId: string) => void;
  setLineQuantity: (productId: string, quantity: number) => void;
  removeLine: (productId: string) => void;
  setLineDiscount: (productId: string, discount?: { type: DiscountType; value: number }) => void;
  setBillDiscount: (discount?: { type: DiscountType; value: number }) => void;
  setOrderType: (type: "DINE_IN" | "TAKEAWAY") => void;
  setCustomer: (id?: string, name?: string, phone?: string | null) => void;
  loadHeldBill: (heldBillId: string, lines: CartLine[], orderType: "DINE_IN" | "TAKEAWAY") => void;
  clear: () => void;
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      lines: [],
      orderType: "DINE_IN", // most bills are dine-in; tap Takeaway only for parcels
      billDiscount: undefined,
      customerId: undefined,
      customerName: undefined,
      customerPhone: undefined,
      heldBillId: undefined,

      addProduct: (product) => {
        const lines = get().lines;
        const existing = lines.find((l) => l.product.id === product.id);
        if (existing) {
          set({
            lines: lines.map((l) =>
              l.product.id === product.id ? { ...l, quantity: l.quantity + 1 } : l
            ),
          });
        } else {
          set({ lines: [...lines, { product, quantity: 1 }] });
        }
      },

      addOpenAmount: (product, amount, opts) => {
        const lines = get().lines;
        const round = (n: number) => Math.round(n * 100) / 100;
        const name = opts?.name?.trim() || product.name;
        const stallId = opts?.stallId ?? product.stallId ?? null;
        const price = round(amount);
        // Same name + same price + same stall again (2 × Extra chutney ₹10) → one line, quantity 2.
        const same = lines.find((l) => l.product.openPrice && l.product.name === name && l.product.sellingPrice === price && (l.product.stallId ?? null) === stallId);
        if (same) {
          set({ lines: lines.map((l) => (l === same ? { ...l, quantity: l.quantity + 1 } : l)) });
          return;
        }
        // Each different extra is its own line: id "<other item id>~<line key>" (the key is removed when the bill is sent).
        const id = `${product.id.split("~")[0]}~${Date.now().toString(36)}${lines.length}`;
        set({ lines: [...lines, { product: { ...product, id, name, openPrice: true, sellingPrice: price, stallId }, quantity: 1 }] });
      },

      setLines: (lines) => set({ lines, heldBillId: undefined, table: undefined }),

      incrementLine: (productId) => {
        set({
          lines: get().lines.map((l) =>
            l.product.id === productId ? { ...l, quantity: l.quantity + 1 } : l
          ),
        });
      },

      decrementLine: (productId) => {
        const lines = get()
          .lines.map((l) => (l.product.id === productId ? { ...l, quantity: l.quantity - 1 } : l))
          .filter((l) => l.quantity > 0);
        set({ lines });
      },

      setLineQuantity: (productId, quantity) => {
        if (quantity <= 0) {
          set({ lines: get().lines.filter((l) => l.product.id !== productId) });
          return;
        }
        set({
          lines: get().lines.map((l) => (l.product.id === productId ? { ...l, quantity } : l)),
        });
      },

      removeLine: (productId) => {
        set({ lines: get().lines.filter((l) => l.product.id !== productId) });
      },

      setLineDiscount: (productId, discount) => {
        set({
          lines: get().lines.map((l) => (l.product.id === productId ? { ...l, discount } : l)),
        });
      },

      setBillDiscount: (discount) => set({ billDiscount: discount }),
      setOrderType: (type) => set({ orderType: type }),
      setCustomer: (id, name, phone) => set({ customerId: id, customerName: name, customerPhone: phone ?? undefined }),

      loadHeldBill: (heldBillId, lines, orderType) => set({ heldBillId, lines, orderType, table: undefined }),

      clear: () =>
        set({
          lines: [],
          billDiscount: undefined,
          customerId: undefined,
          customerName: undefined,
          customerPhone: undefined,
          heldBillId: undefined,
          table: undefined,
          orderType: "DINE_IN",
        }),
    }),
    {
      name: "pos-cart-v1",
      storage: createJSONStorage(() => sessionStorage),
      partialize: (s) => ({
        lines: s.lines,
        orderType: s.orderType,
        billDiscount: s.billDiscount,
        customerId: s.customerId,
        customerName: s.customerName,
        customerPhone: s.customerPhone,
        heldBillId: s.heldBillId,
        table: s.table,
      }),
    }
  )
);

/** Client-side estimate only, for display while typing — the server in
 * /api/billing/checkout recomputes this authoritatively before any money
 * or inventory actually moves. */
export function estimateCartTotal(lines: CartLine[]): number {
  return lines.reduce((sum, l) => {
    const base = l.product.sellingPrice * l.quantity;
    const discount = !l.discount
      ? 0
      : l.discount.type === "PERCENT"
        ? (base * l.discount.value) / 100
        : Math.min(l.discount.value, base);
    return sum + (base - discount);
  }, 0);
}

/** Items as the server wants them: product id, qty, discount — plus the typed price for the "Other" line. */
export function cartItemsPayload(lines: CartLine[]) {
  return lines.map((l) => ({
    productId: l.product.id.split("~")[0],
    quantity: l.quantity,
    discount: l.discount,
    ...(l.product.openPrice
      ? { price: l.product.sellingPrice, name: l.product.name.slice(0, 40), ...(l.product.stallId ? { stallId: l.product.stallId } : {}) }
      : {}),
  }));
}
