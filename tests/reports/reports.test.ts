import { describe, expect, it, vi } from "vitest";
import { toCsv } from "@/lib/reports/csv";
import { parseRange, istHour, istDateString } from "@/lib/reports/range";
import { renderInvoicePdf } from "@/lib/pdf/invoicePdf";

describe("CSV export", () => {
  it("starts with a BOM so Excel shows ₹ and Indian names", () => {
    expect(toCsv(["a"], [["₹"]]).startsWith("﻿")).toBe(true);
  });
  it("quotes commas/quotes and blocks Excel formulas", () => {
    const csv = toCsv(["x", "y"], [["Dosa, plain", '2" pack'], ["=HYPERLINK(1)", -5]]);
    expect(csv).toContain('"Dosa, plain"');
    expect(csv).toContain('"2"" pack"');
    expect(csv).toContain("'=HYPERLINK(1)");
    expect(csv).toContain(",-5"); // numbers stay numbers
  });
});

describe("date ranges (IST)", () => {
  it("defaults to this month so far", () => {
    const r = parseRange(null, null, new Date("2026-12-03T10:00:00Z"));
    expect(r.from).toBe("2026-12-01");
    expect(r.start.toISOString()).toBe("2026-11-30T18:30:00.000Z");
    expect(r.end.toISOString()).toBe("2026-12-03T18:29:59.999Z");
  });
  it("caps a range at 366 days", () => {
    const r = parseRange("2020-01-01", "2026-12-03");
    expect(r.end.getTime() - r.start.getTime()).toBeLessThanOrEqual(366 * 86_400_000);
  });
  it("uses India time for hours and dates", () => {
    expect(istHour(new Date("2026-12-03T18:45:00Z"))).toBe(0); // 00:15 IST next day
    expect(istDateString(new Date("2026-12-03T18:45:00Z"))).toBe("2026-12-04");
  });
});

describe("PDF bill", () => {
  it("makes a real PDF and survives names in other scripts", async () => {
    const pdf = await renderInvoicePdf({
      invoiceNumber: "INV-1", tokenNumber: 7, createdAt: new Date(), status: "PAID", cashier: "Ravi", orderType: "DINE_IN", customerName: null,
      business: { name: "Shop", address: null, gstin: "36ABCDE1234F1Z5" },
      items: Array.from({ length: 60 }, (_, i) => ({ name: i % 2 ? "Masala Dosa" : "ఇడ్లీ", qty: 1, unitPrice: 50, total: 50 })),
      subtotal: 3000, discountTotal: 0, cgstTotal: 75, sgstTotal: 75, igstTotal: 0, grandTotal: 3150, payments: [{ method: "UPI", amount: 3150 }],
    });
    const head = Buffer.from(pdf.slice(0, 5)).toString();
    expect(head).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(20_000);
  });
});

describe("export gating", () => {
  it("returns UPGRADE_REQUIRED when the plan lacks Excel exports", async () => {
    vi.doMock("@/lib/auth", () => ({ requireSession: async () => ({ businessId: "b", role: "OWNER", staffId: "s", email: "", name: "", userId: "u" }), UnauthenticatedError: class extends Error {} }));
    vi.doMock("@/lib/db/prisma", () => ({ prisma: {} }));
    const svc = await vi.importActual<typeof import("@/lib/subscription/service")>("@/lib/subscription/service");
    vi.doMock("@/lib/subscription/service", () => ({
      ...svc,
      checkFeatureAccess: async () => { throw new svc.PlanRestrictionError("Excel report downloads is not included in your Free plan.", { feature: "export_reports", currentPlan: "Free", suggestedPlan: { slug: "pro", name: "Pro", monthlyPrice: 199 } }); },
    }));
    const route = await import("@/app/api/export/route");
    const res = await route.GET(new Request("http://x/api/export?type=bills"));
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("UPGRADE_REQUIRED");
  });
});
