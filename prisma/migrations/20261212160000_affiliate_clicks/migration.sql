-- Printer recommendations: count taps on "Check price on Amazon" (new table only)
CREATE TABLE IF NOT EXISTS "affiliate_clicks" (
    "id" TEXT NOT NULL,
    "printerSlug" TEXT NOT NULL,
    "store" TEXT NOT NULL,
    "src" TEXT NOT NULL,
    "businessId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "affiliate_clicks_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "affiliate_clicks_createdAt_idx" ON "affiliate_clicks"("createdAt");
