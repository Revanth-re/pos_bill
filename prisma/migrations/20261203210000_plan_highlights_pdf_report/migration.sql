-- Starter card: the PDF is a full sales report (any month), plus PDF bills.
UPDATE "subscription_plans" SET "highlights" = ARRAY['Everything in Free','Up to 500 products','GST billing','Monthly sales report (PDF)','PDF bills','Full data backup download'], "updatedAt" = CURRENT_TIMESTAMP WHERE "slug" = 'starter';
