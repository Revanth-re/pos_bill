/**
 * Master switch for paid plans. OFF by default: every shop gets every feature, and the app and
 * website show no plans, prices, upgrade prompts or payments. Turn ON later by setting
 * NEXT_PUBLIC_SUBSCRIPTIONS_ENABLED=true (in .env and Vercel) and redeploying.
 * The plan tables, admin pages and code stay in place so nothing is lost while it is off.
 */
export const SUBSCRIPTIONS_ON = process.env.NEXT_PUBLIC_SUBSCRIPTIONS_ENABLED === "true";

export function subscriptionsOffResponse() {
  return Response.json({ error: "Plans are not available yet.", code: "SUBSCRIPTIONS_OFF" }, { status: 404 });
}
