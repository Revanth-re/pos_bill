import { describe, it, expect } from "vitest";
import { parseLoginId, phoneEmail, isPhoneEmail, shownEmail, maskEmail, maskPhone, loginKey } from "@/lib/auth/identity";

describe("login with mobile number or email", () => {
  it("reads mobile numbers in any common format", () => {
    for (const v of ["9876543210", "98765 43210", "+91 98765-43210", "09876543210", "919876543210"]) {
      expect(parseLoginId(v)).toEqual({ kind: "phone", phone: "+919876543210" });
    }
  });
  it("reads emails (lower-cased)", () => {
    expect(parseLoginId(" Owner@Shop.com ")).toEqual({ kind: "email", email: "owner@shop.com" });
  });
  it("rejects junk", () => {
    expect(parseLoginId("12345")).toBeNull();
    expect(parseLoginId("owner@")).toBeNull();
    expect(parseLoginId("")).toBeNull();
  });
  it("mobile-only accounts get a hidden internal email", () => {
    const e = phoneEmail("+919876543210");
    expect(e).toBe("m9876543210@phone.getbillo.in");
    expect(isPhoneEmail(e)).toBe(true);
    expect(shownEmail(e)).toBe("");
    expect(shownEmail("a@b.com")).toBe("a@b.com");
  });
  it("masks email and phone", () => {
    expect(maskEmail("murugan@gmail.com")).toBe("mu*****@gmail.com");
    expect(maskPhone("+919876543210")).toBe("98xxxxx210");
  });
  it("same lock key whatever format the number was typed in", () => {
    expect(loginKey(parseLoginId("98765 43210")!)).toBe(loginKey(parseLoginId("+919876543210")!));
  });
});
