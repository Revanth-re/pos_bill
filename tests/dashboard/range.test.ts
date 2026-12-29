import { describe, it, expect } from "vitest";
import { parseRange } from "@/lib/dashboard/range";

// 29 Dec 2026, 12:00 India time
const NOW = new Date("2026-12-29T06:30:00Z");

describe("dashboard ranges (India days)", () => {
  it("today", () => {
    const r = parseRange({}, NOW);
    expect(r.key).toBe("today");
    expect(r.fromStr).toBe("2026-12-29");
    expect(r.toStr).toBe("2026-12-29");
    expect(r.from.toISOString()).toBe("2026-12-28T18:30:00.000Z");
  });
  it("yesterday", () => {
    const r = parseRange({ range: "yesterday" }, NOW);
    expect([r.fromStr, r.toStr]).toEqual(["2026-12-28", "2026-12-28"]);
  });
  it("last 7 / 30 days include today", () => {
    expect(parseRange({ range: "7d" }, NOW).fromStr).toBe("2026-12-23");
    expect(parseRange({ range: "7d" }, NOW).days).toBe(7);
    expect(parseRange({ range: "30d" }, NOW).fromStr).toBe("2026-11-30");
  });
  it("3 and 6 months", () => {
    expect(parseRange({ range: "3m" }, NOW).fromStr).toBe("2026-09-29");
    expect(parseRange({ range: "6m" }, NOW).fromStr).toBe("2026-06-29");
  });
  it("custom: swapped, future and too-long dates are fixed", () => {
    const r = parseRange({ range: "custom", from: "2026-12-10", to: "2026-12-01" }, NOW);
    expect([r.fromStr, r.toStr, r.days]).toEqual(["2026-12-01", "2026-12-10", 10]);
    expect(parseRange({ range: "custom", from: "2026-12-20", to: "2027-03-01" }, NOW).toStr).toBe("2026-12-29");
    expect(parseRange({ range: "custom", from: "2020-01-01", to: "2026-12-29" }, NOW).days).toBe(366);
    expect(parseRange({ range: "custom", from: "junk" }, NOW).fromStr).toBe("2026-12-29");
  });
  it("previous period has the same length", () => {
    const r = parseRange({ range: "7d" }, NOW);
    expect(r.prevTo.getTime() - r.prevFrom.getTime()).toBe(r.to.getTime() - r.from.getTime());
  });
});
