"use client";

import { ExternalLink } from "lucide-react";
import { AMAZON_DISCLOSURE } from "@/lib/marketing/printers";

/** Plain link the user taps. Logs the click in the background (never blocks or redirects). */
export function AmazonButton({ slug, href, src, big = false }: { slug: string; href: string; src: "web" | "app"; big?: boolean }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="sponsored nofollow noopener"
      onClick={() => {
        try {
          navigator.sendBeacon(
            "/api/affiliate/click",
            new Blob([JSON.stringify({ slug, store: "amazon", src })], { type: "application/json" })
          );
        } catch {}
      }}
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        height: big ? 52 : 48,
        borderRadius: 14,
        background: "#172020",
        color: "#fff",
        fontWeight: 800,
        fontSize: big ? 16 : 15,
        textDecoration: "none",
      }}
    >
      Check price on Amazon <ExternalLink style={{ width: 16, height: 16 }} aria-hidden />
    </a>
  );
}

export function AmazonDisclosure() {
  return (
    <p style={{ display: "flex", gap: 6, alignItems: "flex-start", fontSize: 12.5, lineHeight: 1.45, color: "var(--muted, #5b6766)", margin: 0 }}>
      {AMAZON_DISCLOSURE}
    </p>
  );
}
