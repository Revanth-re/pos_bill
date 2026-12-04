-- Fast billing: sizes (Half/Full on one tile) and the hidden "Other" item with a typed price.
ALTER TABLE "products" ADD COLUMN "sizeGroup" TEXT;
ALTER TABLE "products" ADD COLUMN "sizeLabel" TEXT;
ALTER TABLE "products" ADD COLUMN "openPrice" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "products_businessId_sizeGroup_idx" ON "products"("businessId", "sizeGroup");
