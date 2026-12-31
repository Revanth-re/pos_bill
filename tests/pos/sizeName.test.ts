import { describe, it, expect } from "vitest";
import { splitSize } from "@/lib/pos/sizeName";

describe("size inside a product name", () => {
  it.each([
    ["Chicken Biryani Half", "Chicken Biryani", "Half"],
    ["Chicken Biryani Full", "Chicken Biryani", "Full"],
    ["chicken biryani (full)", "chicken biryani", "Full"],
    ["Chicken Biryani - Full Plate", "Chicken Biryani", "Full Plate"],
    ["Half Chicken Biryani", "Chicken Biryani", "Half"],
    ["Tea Small", "Tea", "Small"],
    ["Coffee Large", "Coffee", "Large"],
    ["Juice 500ml", "Juice", "500ml"],
    ["Chicken 65 4 pcs", "Chicken 65", "4 pcs"],
    ["Mutton Biryani Quarter", "Mutton Biryani", "Quarter"],
    ["Pizza Regular", "Pizza", "Regular"],
  ])("%s", (name, group, label) => {
    expect(splitSize(name)).toEqual({ group, label });
  });
  it.each(["Masala Dosa", "Chicken 65", "Tea", "Fullmeals", "Halwa", "Smalltown Special", "Plain"])("no size: %s", (name) => {
    expect(splitSize(name)).toBeNull();
  });
});
