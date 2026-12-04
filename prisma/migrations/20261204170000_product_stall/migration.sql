-- Stall picked per product (Add / Edit Product)
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "stallId" TEXT;
ALTER TABLE "products" ADD CONSTRAINT "products_stallId_fkey" FOREIGN KEY ("stallId") REFERENCES "stalls"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX IF NOT EXISTS "products_stallId_idx" ON "products"("stallId");
