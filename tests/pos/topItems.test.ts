import { describe, expect, it } from "vitest";
import { allTopIds, hasTopItems, normalizeTopItems } from "@/lib/pos/topItems";

describe("top items per stall", () => {
  it("keeps each stall's own list and drops junk", () => {
    const t = normalizeTopItems({ count: 6, productIds: ["a"], byStall: { s1: ["b", "b", "c", 5], s2: [], s3: "x" } });
    expect(t.byStall).toEqual({ s1: ["b", "c"] });
    expect(allTopIds(t).sort()).toEqual(["a", "b", "c"]);
  });
  it("counts a stall-only list as having top items", () => {
    expect(hasTopItems(normalizeTopItems({ productIds: [], byStall: { s1: ["p1"] } }))).toBe(true);
    expect(hasTopItems(normalizeTopItems({ productIds: [] }))).toBe(false);
  });
});
