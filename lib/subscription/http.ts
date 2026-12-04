import { NextResponse } from "next/server";
import { UnauthenticatedError } from "@/lib/auth";
import { PermissionError } from "@/lib/permissions";
import { CheckoutError } from "./billing";
import { PlanRestrictionError, planErrorResponse } from "./service";

/** Same error shapes as the rest of Billo's API. */
export function subscriptionError(err: unknown, fallback: string) {
  if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (err instanceof PermissionError) return NextResponse.json({ error: "Not permitted" }, { status: 403 });
  if (err instanceof PlanRestrictionError) return planErrorResponse(err);
  if (err instanceof CheckoutError) return NextResponse.json({ error: err.message }, { status: err.status });
  console.error(err);
  return NextResponse.json({ error: fallback }, { status: 500 });
}

/** Only the shop owner may pay for / change / cancel the plan. */
export function assertOwner(role: string) {
  if (role !== "OWNER") throw new PermissionError("settings.manage");
}
