import { redirect } from "next/navigation";
import { SUBSCRIPTIONS_ON } from "@/lib/subscription/flag";
import { Suspense } from "react";
import { SubscriptionScreen } from "./SubscriptionScreen";

export const metadata = { title: "My plan · Billo" };

export default function SubscriptionPage() {
  if (!SUBSCRIPTIONS_ON) redirect("/dashboard");
  return (
    <Suspense>
      <SubscriptionScreen />
    </Suspense>
  );
}
