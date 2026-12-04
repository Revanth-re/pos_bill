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
  heldBillId?: string;

  addProduct: (product: CartProduct) => void;
  /** ₹ Other: adds the typed amount to the single "Other" line (creates it on first use). */
  addOpenAmount: (product: CartProduct, amount: number) => void;
  /** Replace the cart with these lines (Same again). */
  setLines: (lines: CartLine[]) => void;
  incrementLine: (productId: string) => void;
  decrementLine: (productId: string) => void;
  setLineQuantity: (productId: string, quantity: number) => void;
  removeLine: (productId: string) => void;
  setLineDiscount: (productId: string, discount?: { type: DiscountType; value: number }) => void;
  setBillDiscount: (discount?: { type: DiscountType; value: number }) => void;
  setOrderType: (type: "DINE_IN" | "TAKEAWAY") => void;
  setCustomer: (id?: string, name?: string) => void;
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

      addOpenAmount: (product, amount) => {
        const lines = get().lines;
        const existing = lines.find((l) => l.product.id === product.id);
        const round = (n: number) => Math.round(n * 100) / 100;
        if (existing) {
          set({ lines: lines.map((l) => (l.product.id === product.id ? { ...l, quantity: 1, product: { ...l.product, sellingPrice: round(l.product.sellingPrice * l.quantity + amount) } } : l)) });
        } else {
          set({ lines: [...lines, { product: { ...product, openPrice: true, sellingPrice: round(amount) }, quantity: 1 }] });
        }
      },

      setLines: (lines) => set({ lines, heldBillId: undefined }),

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
      setCustomer: (id, name) => set({ customerId: id, customerName: name }),

      loadHeldBill: (heldBillId, lines, orderType) => set({ heldBillId, lines, orderType }),

      clear: () =>
        set({
          lines: [],
          billDiscount: undefined,
          customerId: undefined,
          customerName: undefined,
          heldBillId: undefined,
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
        heldBillId: s.heldBillId,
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
    productId: l.product.id,
    quantity: l.quantity,
    discount: l.discount,
    ...(l.product.openPrice ? { price: l.product.sellingPrice } : {}),
  }));
}
