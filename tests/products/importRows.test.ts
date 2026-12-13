import { describe, it, expect } from "vitest";
import { parseRows, parseCsv } from "@/lib/products/importRows";

const head = ["Item name *", "Price (₹) *", "Category", "Size", "GST %", "Unit"];

describe("parseRows", () => {
  it("reads good rows, sizes, units and gst", () => {
    const r = parseRows([
      head,
      ["Masala Dosa", 60, "Tiffins", "", 5, "Plate"],
      ["Veg Biryani", 80, "Rice", "Half", "", ""],
      ["Veg Biryani", 140, "Rice", "Full", 0.05, "plate"],
      [null, null, null, null, null, null],
      ["Tea", "15", "Beverages", "", "", "Cup"],
    ]);
    if ("error" in r) throw new Error(r.error);
    expect(r.ready).toHaveLength(4);
    expect(r.issues).toHaveLength(0);
    expect(r.ready[0]).toMatchObject({ name: "Masala Dosa", price: 60, gst: 5, unit: "plate" });
    expect(r.ready[2]).toMatchObject({ size: "Full", gst: 5 });
    expect(r.ready[3]).toMatchObject({ price: 15, unit: "cup", gst: 0 });
  });

  it("reports bad rows and skips existing names", () => {
    const r = parseRows(
      [head, ["Idli", "", "", "", "", ""], ["Vada", "₹70/-", "", "", "", ""], ["Poori", 50, "", "", 7, ""], ["Coffee", 20], ["coffee", 25]],
      ["Poori"]
    );
    if ("error" in r) throw new Error(r.error);
    expect(r.ready.map((x) => x.name)).toEqual(["Coffee"]);
    expect(r.issues.map((x) => x.error)).toEqual([
      "Price is empty",
      '"{v}" is not a number',
      "GST must be 0, 5, 12, 18 or 28",
      "Same item is repeated in this file",
    ]);
    expect(r.issues[0].row).toBe(2);
  });

  it("marks items already in the shop as updates", () => {
    const r = parseRows([head, ["Poha", 90, "Breakfast"], ["Upma", 50]], ["poha"]);
    if ("error" in r) throw new Error(r.error);
    expect(r.ready).toEqual([
      expect.objectContaining({ name: "Poha", category: "Breakfast", update: true }),
      expect.not.objectContaining({ update: true }),
    ]);
  });

  it("needs the header", () => {
    expect(parseRows([["a", "b"], ["x", 1]])).toEqual({ error: "no-header" });
  });

  it("reads csv with quotes", () => {
    expect(parseCsv('Item name,Price\n"Dosa, plain",40\r\n')).toEqual([["Item name", "Price"], ["Dosa, plain", "40"]]);
  });

  it("supports custom category names and category header aliases", () => {
    const r = parseRows([
      ["Item", "Price", "Categories"],
      ["Gobi Manchurian", 90, "Chinese Starters"],
      ["Mango Lassi", 60, "Summer Specials"],
    ]);
    if ("error" in r) throw new Error(r.error);
    expect(r.ready.map((x) => x.category)).toEqual(["Chinese Starters", "Summer Specials"]);
  });
});
