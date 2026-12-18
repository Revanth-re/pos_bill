import { describe, expect, it } from "vitest";
import { calculateBillTotals } from "@/lib/billing/calculateTotals";
import { discountSchema } from "@/validations/billing";

const products = new Map([
  ["tea", { id: "tea", name: "Tea", sellingPrice: 100, gstPercent: 0, taxInclusive: false }],
  ["dosa", { id: "dosa", name: "Dosa", sellingPrice: 60, gstPercent: 0, taxInclusive: false }],
]) as never;
const biz = { gstEnabled: false } as never;

describe("discounts can never go above 100%", () => {
  it("schema rejects a 150% discount", () => {
    expect(discountSchema.safeParse({ type: "PERCENT", value: 150 }).success).toBe(false);
    expect(discountSchema.safeParse({ type: "PERCENT", value: 100 }).success).toBe(true);
    expect(discountSchema.safeParse({ type: "FIXED", value: 150 }).success).toBe(true);
  });

  it("a 150% line discount only makes that line free, never eats other items", () => {
    const t = calculateBillTotals(
      { items: [{ productId: "tea", quantity: 1, discount: { type: "PERCENT", value: 150 } }, { productId: "dosa", quantity: 1 }] } as never,
      products,
      biz
    );
    expect(t.grandTotal).toBe(60);
  });

  it("a fixed discount bigger than the line is capped at the line amount", () => {
    const t = calculateBillTotals(
      { items: [{ productId: "tea", quantity: 1, discount: { type: "FIXED", value: 500 } }, { productId: "dosa", quantity: 1 }] } as never,
      products,
      biz
    );
    expect(t.grandTotal).toBe(60);
  });
});
