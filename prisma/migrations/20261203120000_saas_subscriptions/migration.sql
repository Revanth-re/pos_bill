-- Billo SaaS subscriptions: plans, business subscriptions, payments (Razorpay), history.

-- Enums
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'SUBSCRIPTION';
CREATE TYPE "SubscriptionStatus" AS ENUM ('TRIAL', 'ACTIVE', 'PENDING', 'PAST_DUE', 'CANCELLED', 'EXPIRED');
CREATE TYPE "BillingCycle" AS ENUM ('MONTHLY', 'ANNUAL');
CREATE TYPE "SubscriptionPaymentStatus" AS ENUM ('CREATED', 'PAID', 'FAILED');

-- Plans
CREATE TABLE "subscription_plans" (
  "id" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "monthlyPrice" INTEGER NOT NULL DEFAULT 0,
  "annualPrice" INTEGER NOT NULL DEFAULT 0,
  "currency" TEXT NOT NULL DEFAULT 'INR',
  "features" JSONB NOT NULL DEFAULT '{}',
  "limits" JSONB NOT NULL DEFAULT '{}',
  "highlights" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "isPopular" BOOLEAN NOT NULL DEFAULT false,
  "isFallback" BOOLEAN NOT NULL DEFAULT false,
  "displayOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "subscription_plans_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "subscription_plans_slug_key" ON "subscription_plans"("slug");
CREATE INDEX "subscription_plans_isActive_displayOrder_idx" ON "subscription_plans"("isActive", "displayOrder");

-- Business subscriptions (one per account business)
CREATE TABLE "business_subscriptions" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "planId" TEXT NOT NULL,
  "billingCycle" "BillingCycle",
  "status" "SubscriptionStatus" NOT NULL DEFAULT 'ACTIVE',
  "startDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endDate" TIMESTAMP(3),
  "trialStartDate" TIMESTAMP(3),
  "trialEndDate" TIMESTAMP(3),
  "autoRenew" BOOLEAN NOT NULL DEFAULT false,
  "cancelledAt" TIMESTAMP(3),
  "pendingPlanId" TEXT,
  "pendingCycle" "BillingCycle",
  "lastReminderDays" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "business_subscriptions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "business_subscriptions_businessId_key" ON "business_subscriptions"("businessId");
CREATE INDEX "business_subscriptions_status_endDate_idx" ON "business_subscriptions"("status", "endDate");
CREATE INDEX "business_subscriptions_planId_idx" ON "business_subscriptions"("planId");
ALTER TABLE "business_subscriptions" ADD CONSTRAINT "business_subscriptions_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "business_subscriptions" ADD CONSTRAINT "business_subscriptions_planId_fkey" FOREIGN KEY ("planId") REFERENCES "subscription_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business_subscriptions" ADD CONSTRAINT "business_subscriptions_pendingPlanId_fkey" FOREIGN KEY ("pendingPlanId") REFERENCES "subscription_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Payments
CREATE TABLE "subscription_payments" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "subscriptionId" TEXT,
  "planId" TEXT NOT NULL,
  "billingCycle" "BillingCycle" NOT NULL,
  "amount" INTEGER NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'INR',
  "paymentGateway" TEXT NOT NULL DEFAULT 'razorpay',
  "gatewayOrderId" TEXT NOT NULL,
  "gatewayPaymentId" TEXT,
  "gatewaySignature" TEXT,
  "status" "SubscriptionPaymentStatus" NOT NULL DEFAULT 'CREATED',
  "paymentMethod" TEXT,
  "failureReason" TEXT,
  "receiptNumber" TEXT,
  "createdByEmail" TEXT,
  "paidAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "subscription_payments_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "subscription_payments_gatewayOrderId_key" ON "subscription_payments"("gatewayOrderId");
CREATE UNIQUE INDEX "subscription_payments_gatewayPaymentId_key" ON "subscription_payments"("gatewayPaymentId");
CREATE UNIQUE INDEX "subscription_payments_receiptNumber_key" ON "subscription_payments"("receiptNumber");
CREATE INDEX "subscription_payments_businessId_createdAt_idx" ON "subscription_payments"("businessId", "createdAt");
CREATE INDEX "subscription_payments_status_createdAt_idx" ON "subscription_payments"("status", "createdAt");
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "business_subscriptions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_planId_fkey" FOREIGN KEY ("planId") REFERENCES "subscription_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- History / audit
CREATE TABLE "subscription_events" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "fromPlan" TEXT,
  "toPlan" TEXT,
  "fromStatus" TEXT,
  "toStatus" TEXT,
  "reason" TEXT,
  "actorEmail" TEXT,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "subscription_events_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "subscription_events_businessId_createdAt_idx" ON "subscription_events"("businessId", "createdAt");
ALTER TABLE "subscription_events" ADD CONSTRAINT "subscription_events_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Starting plans (editable later from /admin/subscriptions)
INSERT INTO "subscription_plans" ("id","slug","name","description","monthlyPrice","annualPrice","features","limits","highlights","isPopular","isFallback","displayOrder","updatedAt") VALUES
('plan_free','free','Free','For small shops getting started',0,0,
 '{"billing":true,"thermal_printing":true,"basic_reports":true,"customers":true,"gst_billing":false,"pdf_invoices":false,"cloud_backup":false,"expenses":false,"advanced_reports":false,"export_reports":false,"analytics":false,"multi_branch":false,"priority_support":false}',
 '{"maxProducts":50,"maxStaff":0,"maxBranches":1}',
 ARRAY['Billing + thermal printing','Up to 50 products','Basic sales report','Basic customers','1 owner login'],false,true,0,CURRENT_TIMESTAMP),
('plan_starter','starter','Starter','For growing shops',99,999,
 '{"billing":true,"thermal_printing":true,"basic_reports":true,"customers":true,"gst_billing":true,"pdf_invoices":true,"cloud_backup":true,"expenses":false,"advanced_reports":false,"export_reports":false,"analytics":false,"multi_branch":false,"priority_support":false}',
 '{"maxProducts":500,"maxStaff":0,"maxBranches":1}',
 ARRAY['Everything in Free','Up to 500 products','GST billing','PDF invoices','Cloud backup'],false,false,1,CURRENT_TIMESTAMP),
('plan_pro','pro','Pro','For busy restaurants with staff',199,1999,
 '{"billing":true,"thermal_printing":true,"basic_reports":true,"customers":true,"gst_billing":true,"pdf_invoices":true,"cloud_backup":true,"expenses":true,"advanced_reports":true,"export_reports":true,"analytics":true,"multi_branch":false,"priority_support":false}',
 '{"maxProducts":null,"maxStaff":3,"maxBranches":1}',
 ARRAY['Everything in Starter','Unlimited products','3 staff logins','Staff performance & advanced reports','Expense tracking & profit','Export reports'],true,false,2,CURRENT_TIMESTAMP),
('plan_business','business','Business','For multiple branches',399,3999,
 '{"billing":true,"thermal_printing":true,"basic_reports":true,"customers":true,"gst_billing":true,"pdf_invoices":true,"cloud_backup":true,"expenses":true,"advanced_reports":true,"export_reports":true,"analytics":true,"multi_branch":true,"priority_support":true}',
 '{"maxProducts":null,"maxStaff":10,"maxBranches":3}',
 ARRAY['Everything in Pro','10 staff logins','Up to 3 branches','Consolidated branch reports','Priority support'],false,false,3,CURRENT_TIMESTAMP)
ON CONFLICT ("slug") DO NOTHING;

-- Existing shops: Business plan free until 3 March 2027 (then Free unless they pay).
INSERT INTO "business_subscriptions" ("id","businessId","planId","status","startDate","trialStartDate","trialEndDate","endDate","updatedAt")
SELECT 'sub_' || b."id", b."id", 'plan_business', 'TRIAL', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP,
       TIMESTAMP '2027-03-02 18:30:00', TIMESTAMP '2027-03-02 18:30:00', CURRENT_TIMESTAMP
FROM "businesses" b
WHERE NOT EXISTS (SELECT 1 FROM "business_subscriptions" s WHERE s."businessId" = b."id");

INSERT INTO "subscription_events" ("id","businessId","type","toPlan","toStatus","reason")
SELECT 'evt_' || b."id", b."id", 'TRIAL_STARTED', 'business', 'TRIAL', 'Existing shop: Business plan free for 3 months'
FROM "businesses" b;
