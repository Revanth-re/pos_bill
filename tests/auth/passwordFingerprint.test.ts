import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/db/prisma", () => ({ prisma: {} }));
import { passwordFingerprint } from "@/lib/auth/liveCheck";

describe("password fingerprint (logs out old logins after a password change)", () => {
  it("changes when the password hash changes", () => {
    expect(passwordFingerprint("$2a$10$aaa")).not.toBe(passwordFingerprint("$2a$10$bbb"));
    expect(passwordFingerprint("$2a$10$aaa")).toHaveLength(16);
    expect(passwordFingerprint(null)).toBe("");
  });
});
