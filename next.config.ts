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
      // SECURITY: on every page and API response.
      {
        source: "/:path*",
        headers: [
          // No other website may show Billo inside a frame (stops click-jacking).
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          // Safe CSP that can't break the app: blocks framing, plugins, <base> tricks and forms posting elsewhere.
          // (Scripts aren't locked down here — GA, Razorpay and Next.js inline scripts still need to run.)
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self' https://api.razorpay.com https://checkout.razorpay.com; upgrade-insecure-requests",
          },
          // Always HTTPS for 2 years, subdomains too.
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          // Browsers must not guess file types (an "image" can't run as a script).
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Other sites only see "getbillo.in", never full page links (bill links stay private).
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // Camera only for Billo itself (product photos); no microphone or location. (Bluetooth printing is untouched.)
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
