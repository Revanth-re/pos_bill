import { describe, expect, it } from "vitest";
import { stallShare, forStall, totalsByStall, NO_STALL } from "@/lib/stalls/split";

const stalls = [
  { id: "ff", name: "Fast Food", color: "#E8590C" },
  { id: "ju", name: "Juice", color: "#7C3AED" },
];
// Noodles ₹90 (Fast Food) + 2 Lemon Soda ₹80 (Juice), paid ₹170 by UPI
const mixed = { grandTotal: 170, subtotal: 170, discountTotal: 0, items: [{ lineTotal: 90, stallId: "ff" }, { lineTotal: 80, stallId: "ju" }], payments: [{ method: "UPI", amount: 170 }] };
const juiceOnly = { grandTotal: 40, subtotal: 40, discountTotal: 0, items: [{ lineTotal: 40, stallId: "ju" }], payments: [{ method: "CASH", amount: 40 }] };
const noStall = { grandTotal: 20, subtotal: 20, discountTotal: 0, items: [{ lineTotal: 20, stallId: null }], payments: [{ method: "CASH", amount: 20 }] };

describe("stalls split", () => {
  it("shares a mixed bill by its items", () => {
    expect(stallShare(mixed, "ff")).toBeCloseTo(90 / 170);
    expect(stallShare(mixed, "ju")).toBeCloseTo(80 / 170);
    expect(stallShare(juiceOnly, "ff")).toBe(0);
  });

  it("gives one stall only its part of each bill, payments included", () => {
    const ff = forStall([mixed, juiceOnly], "ff");
    expect(ff).toHaveLength(1);
    expect(ff[0].grandTotal).toBe(90);
    expect(ff[0].payments![0]).toEqual({ method: "UPI", amount: 90 });
    expect(ff[0].items).toHaveLength(1);
    expect(forStall([mixed], null)).toHaveLength(1); // all stalls = unchanged
  });

  it("totals per stall add up to the shop total", () => {
    const rows = totalsByStall([mixed, juiceOnly, noStall], stalls, [{ amount: 100, stallId: "ju" }, { amount: 50, stallId: null }]);
    const ff = rows.find((r) => r.id === "ff")!;
    const ju = rows.find((r) => r.id === "ju")!;
    const none = rows.find((r) => r.id === NO_STALL)!;
    expect(ff).toMatchObject({ sales: 90, bills: 1, upi: 90, cash: 0 });
    expect(ju).toMatchObject({ sales: 120, bills: 2, upi: 80, cash: 40, expenses: 100 });
    expect(none).toMatchObject({ sales: 20, cash: 20, expenses: 50, name: "Not set" });
    expect(rows.reduce((a, r) => a + r.sales, 0)).toBe(230);
  });

  it("hides the Not set row when every line has a stall", () => {
    expect(totalsByStall([mixed], stalls).some((r) => r.id === NO_STALL)).toBe(false);
  });
});
