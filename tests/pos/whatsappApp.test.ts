import { afterEach, describe, expect, it, vi } from "vitest";
import { openWhatsApp, setWaApp } from "@/lib/printing/billMessage";

function fakeBrowser(ua: string) {
  const store = new Map<string, string>();
  const opened: string[] = [];
  const loc = { href: "" };
  vi.stubGlobal("navigator", { userAgent: ua });
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
  vi.stubGlobal("window", { open: (u: string) => void opened.push(u), location: loc });
  return { opened, loc };
}

afterEach(() => vi.unstubAllGlobals());

describe("openWhatsApp", () => {
  it("opens normal WhatsApp (wa.me) by default", () => {
    const b = fakeBrowser("Mozilla/5.0 (Linux; Android 14)");
    openWhatsApp("Bill ₹100", "98765 43210");
    expect(b.opened[0]).toBe("https://wa.me/919876543210?text=Bill%20%E2%82%B9100");
    expect(b.loc.href).toBe("");
  });

  it("opens WhatsApp Business on Android when picked, with wa.me as fallback", () => {
    const b = fakeBrowser("Mozilla/5.0 (Linux; Android 14)");
    setWaApp("business");
    openWhatsApp("Hi", "9876543210");
    expect(b.loc.href.startsWith("intent://send/?phone=919876543210&text=Hi#Intent;scheme=whatsapp;package=com.whatsapp.w4b;")).toBe(true);
    expect(b.loc.href).toContain(`S.browser_fallback_url=${encodeURIComponent("https://wa.me/919876543210?text=Hi")}`);
    expect(b.opened).toHaveLength(0);
  });

  it("ignores the Business choice on iPhone", () => {
    const b = fakeBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)");
    setWaApp("business");
    openWhatsApp("Hi");
    expect(b.opened[0]).toBe("https://wa.me/?text=Hi");
  });
});
