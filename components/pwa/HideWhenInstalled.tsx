"use client";

import type { ReactNode } from "react";
import { usePwaInstall } from "@/hooks/usePwaInstall";

/** Shows its content only when Billo is NOT installed / not opened as the app. */
export function HideWhenInstalled({ children }: { children: ReactNode }) {
  const { installed } = usePwaInstall();
  if (installed) return null;
  return <>{children}</>;
}
