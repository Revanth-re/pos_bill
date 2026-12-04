-- Kitchen screen (KDS) is optional per shop. Off by default; switched on for shops already using it.
ALTER TABLE "businesses" ADD COLUMN IF NOT EXISTS "kitchenEnabled" BOOLEAN NOT NULL DEFAULT false;
UPDATE "businesses" b SET "kitchenEnabled" = true
WHERE EXISTS (SELECT 1 FROM "staff" s WHERE s."businessId" = b."id" AND s."role" = 'KITCHEN')
   OR EXISTS (SELECT 1 FROM "audit_logs" a WHERE a."businessId" = b."id" AND a."action" LIKE 'KITCHEN\_%');
