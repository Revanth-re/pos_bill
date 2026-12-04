import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // SPEED: keep visited screens in the browser so going back to them is instant
  // (3 min for server-rendered screens; refreshed after any change — see ApiCacheBoot).
  experimental: {
    staleTimes: { dynamic: 180, static: 600 },
  },
  // PDF bills read these font files at runtime — make sure Vercel ships them with the function.
  outputFileTracingIncludes: {
    "/api/bills/[id]/pdf": ["./lib/pdf/fonts/**"],
    "/api/export/report-pdf": ["./lib/pdf/fonts/**"],
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
        pathname: "/**",
      },
    ],
  },
  // Play Store app link file (see app/api/assetlinks/route.ts).
  async rewrites() {
    return [{ source: "/.well-known/assetlinks.json", destination: "/api/assetlinks" }];
  },
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        source: "/manifest.json",
        headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }],
      },
      {
        source: "/pwa-boot.js",
        headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }],
      },
    ];
  },
};

export default nextConfig;
