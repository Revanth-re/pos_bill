import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/auth", () => ({ requireSession: async () => ({ businessId: "shopA", role: "OWNER" }), UnauthenticatedError: class extends Error {} }));

describe("subscriptions switched OFF", () => {
  it("opens every gate and hides the plan APIs", async () => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_SUBSCRIPTIONS_ENABLED", "");
    const svc = await import("@/lib/subscription/service");
    await expect(svc.checkFeatureAccess("shopA", "analytics")).resolves.toBeUndefined();
    await expect(svc.checkPlanLimit("shopA", "maxStaff", 999)).resolves.toBeUndefined();
    const current = await import("@/app/api/subscription/current/route");
    expect((await current.GET()).status).toBe(404);
    const cron = await import("@/app/api/cron/subscriptions/route");
    const res = await cron.GET(new Request("http://x/api/cron/subscriptions"));
    expect((await res.json()).skipped).toBeTruthy();
    vi.unstubAllEnvs();
  });
});
