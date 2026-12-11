import type { Metadata } from "next";
import Link from "next/link";
import { ChefHat } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { getShellBusiness } from "@/lib/data/business";
import { KitchenScreen } from "./KitchenScreen";
import { KitchenOffLogout } from "./KitchenOffLogout";
import { ReadyBoard } from "./ReadyBoard";

export const metadata: Metadata = { title: "Kitchen · Billo" };

export default async function KitchenPage() {
  const session = await requireSession();
  const business = await getShellBusiness(session.businessId);
  if (!business?.kitchenEnabled) {
    return (
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center p-6 text-center">
        <ChefHat className="h-14 w-14 text-brand/40" />
        <h1 className="mt-3 text-xl font-extrabold text-ink">Kitchen screen is off</h1>
        {session.role === "OWNER" || session.role === "MANAGER" ? (
          <>
            <p className="mt-1 text-muted">Turn it on if your cook should see orders on a phone or tablet.</p>
            <Link href="/settings#kitchen" className="mt-5 rounded-xl bg-brand px-5 py-3 font-bold text-white">Open Settings</Link>
          </>
        ) : (
          <>
            <p className="mt-1 text-muted">The owner has turned off the kitchen screen for this shop.</p>
            {session.role === "KITCHEN" && <KitchenOffLogout />}
          </>
        )}
      </div>
    );
  }
  // Kitchen staff: the full kitchen screen. Owner / manager / counter: only the orders marked Ready.
  if (session.role !== "KITCHEN") return <ReadyBoard />;
  return <KitchenScreen kitchenOnly userName={session.name} businessName={business.name} />;
}
