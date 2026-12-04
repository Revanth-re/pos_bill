import { z } from "zod";

const limit = z.union([z.number().int().min(0).max(1_000_000), z.null()]);
export const planInputSchema = z.object({
  name: z.string().trim().min(1).max(40),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,30}$/, "Use small letters, numbers and dashes"),
  description: z.string().trim().max(200).nullable().optional(),
  monthlyPrice: z.number().int().min(0).max(100_000),
  annualPrice: z.number().int().min(0).max(1_000_000),
  features: z.record(z.string().regex(/^[a-z0-9_]{2,40}$/), z.boolean()),
  limits: z.object({ maxProducts: limit, maxStaff: limit, maxBranches: limit }).catchall(limit),
  highlights: z.array(z.string().trim().min(1).max(80)).max(12),
  isActive: z.boolean(),
  isPopular: z.boolean(),
  displayOrder: z.number().int().min(0).max(100),
});
export type PlanInput = z.infer<typeof planInputSchema>;
