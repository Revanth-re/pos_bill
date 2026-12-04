"use client";

import { signOut } from "next-auth/react";
import { LogOut } from "lucide-react";
import { logoutEverywhere } from "@/lib/auth/deviceData";

export function KitchenOffLogout() {
  return (
    <button type="button" onClick={() => logoutEverywhere(signOut)} className="mt-5 flex items-center gap-2 rounded-xl border border-border px-5 py-3 font-bold text-ink-soft">
      <LogOut className="h-4 w-4" /> Logout
    </button>
  );
}
