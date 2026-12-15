import { NextResponse } from "next/server";

/**
 * Digital Asset Links for the Play Store / APK app (TWA). Served at /.well-known/assetlinks.json
 * via a rewrite in next.config.ts. Android checks this file when the app is installed; if the app's
 * signing key or package name is not listed here, the app opens with a browser bar (X + URL) on top.
 *
 * Add keys without code changes (Vercel → Settings → Environment Variables):
 *   TWA_SHA256  = one or more SHA-256 fingerprints, comma separated (upload key, Play app-signing key, new PWABuilder key…)
 *   TWA_PACKAGE = one or more package names, comma separated (default in.getbillo.twa)
 * Fingerprints are public (they are inside every APK) — never put the keystore or its passwords here.
 */
const BUILT_IN = [
  "E9:60:B0:A2:1F:87:4F:2D:EF:72:A9:38:F3:FB:38:64:95:EE:70:54:15:FD:AB:CC:84:3B:8F:61:76:34:EF:7E", // first PWABuilder upload key
  "A2:20:27:90:2A:C6:BD:DD:10:06:01:42:9C:87:40:4D:CE:63:4C:43:FB:64:DC:88:BC:F8:00:EF:4C:53:99:5E", // PWABuilder package 15 Dec 2026 (Billo.apk / Billo.aab)
];

const list = (v: string | undefined) => (v ?? "").split(",").map((s) => s.trim()).filter(Boolean);
/** "e960b0a2…" or "E9:60:B0:…" → "E9:60:B0:…" (Android compares the colon form). */
const norm = (fp: string) => {
  const hex = fp.replace(/[^0-9a-f]/gi, "").toUpperCase();
  return hex.length === 64 ? hex.match(/.{2}/g)!.join(":") : null;
};

export function GET() {
  const fingerprints = [...new Set([...BUILT_IN, ...list(process.env.TWA_SHA256)].map(norm).filter((x): x is string => !!x))];
  const packages = list(process.env.TWA_PACKAGE);
  return NextResponse.json(
    (packages.length ? packages : ["in.getbillo.twa"]).map((package_name) => ({
      relation: ["delegate_permission/common.handle_all_urls"],
      target: { namespace: "android_app", package_name, sha256_cert_fingerprints: fingerprints },
    })),
    { headers: { "Cache-Control": "public, max-age=300" } }
  );
}
