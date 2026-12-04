-- Stalls: one shop, several counters (Fast Food + Juice…), sales and expenses split per stall. Off by default.
ALTER TABLE "businesses" ADD COLUMN "stallsEnabled" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "stalls" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#E8590C',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "stalls_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "stalls_businessId_idx" ON "stalls"("businessId");
ALTER TABLE "stalls" ADD CONSTRAINT "stalls_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "categories" ADD COLUMN "stallId" TEXT;
ALTER TABLE "categories" ADD CONSTRAINT "categories_stallId_fkey" FOREIGN KEY ("stallId") REFERENCES "stalls"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "expenses" ADD COLUMN "stallId" TEXT;
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_stallId_fkey" FOREIGN KEY ("stallId") REFERENCES "stalls"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "invoice_items" ADD COLUMN "stallId" TEXT;
CREATE INDEX "invoice_items_stallId_idx" ON "invoice_items"("stallId");

-- Stall per product (picked in Add / Edit product).
