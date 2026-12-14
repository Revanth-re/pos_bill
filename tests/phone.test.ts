import { describe, it, expect } from "vitest";
import { normalizeIndianMobile } from "@/lib/phone";

describe("normalizeIndianMobile", () => {
  it("accepts any 10-digit number and normalizes +91 / leading 0 / spaces", () => {
    expect(normalizeIndianMobile("9876543210")).toBe("+919876543210");
    expect(normalizeIndianMobile("98765 43210")).toBe("+919876543210");
    expect(normalizeIndianMobile("+91 98765-43210")).toBe("+919876543210");
    expect(normalizeIndianMobile("09876543210")).toBe("+919876543210");
    expect(normalizeIndianMobile("1234567890")).toBe("+911234567890");
    expect(normalizeIndianMobile("9999999999")).toBe("+919999999999");
  });

  it("rejects numbers shorter or longer than 10 digits", () => {
    expect(normalizeIndianMobile("")).toBeNull();
    expect(normalizeIndianMobile("987654321")).toBeNull();
    expect(normalizeIndianMobile("98765432101")).toBeNull();
    expect(normalizeIndianMobile("9198765432101")).toBeNull();
  });
});
