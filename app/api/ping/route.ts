import { NextResponse } from "next/server";

// Tiny "I'm alive" check for the hosting platform (Render's health check).
// No database, no login — so it costs almost nothing. (/api/health also checks the database.)
export const dynamic = "force-dynamic";
export function GET() {
  return NextResponse.json({ ok: true });
}
