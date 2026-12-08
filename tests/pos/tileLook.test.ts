import { describe, it, expect } from "vitest";
import { tileImage, categoryColor, shortINR } from "@/lib/pos/tileLook";

describe("tileLook", () => {
  it("uses own photo, else library photo", () => {
    expect(tileImage("Idli", "/uploads/x.jpg")).toBe("/uploads/x.jpg");
    expect(tileImage("Masala Dosa", null)).toBe("/food-library/dosa.jpg");
    expect(tileImage("Paneer Tikka", null)).toBeNull();
  });
  it("colours and prices", () => {
    expect(categoryColor(0)).toBe("#16A34A");
    expect(categoryColor(10)).toBe("#16A34A");
    expect(shortINR("₹30.00")).toBe("₹30");
    expect(shortINR("₹30.50")).toBe("₹30.50");
  });
});
