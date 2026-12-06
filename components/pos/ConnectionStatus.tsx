"use client";

import { useEffect, useState } from "react";
import { useSyncStore } from "@/stores/syncStore";
import { cn } from "@/lib/utils";
import { useTr } from "@/lib/i18n/useTr";

/**
 * Renders the green / yellow / red indicator required by spec §12. "Syncing" is driven
 * by the offline queue's own state (see stores/syncStore.ts), not just the
 * raw navigator.onLine flag, so it stays yellow until pending bills are
 * actually flushed to the server.
 */
export function ConnectionStatus() {
  const tr = useTr();
  const [online, setOnline] = useState(() => (typeof navigator !== "undefined" ? navigator.onLine : true));
  const pendingCount = useSyncStore((s) => s.pendingCount);
  const syncing = useSyncStore((s) => s.syncing);

  // Render only after mount: the server can't know this phone's network / sync state (avoids a hydration mismatch).
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setMounted(true), 0);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  // All good (online, nothing waiting to sync) → show nothing, so the Hold button gets the space.
  if (!mounted || (online && !syncing && pendingCount === 0)) return null;

  let color = "bg-success";
  let label = tr("Online");
  if (!online) {
    color = "bg-danger";
    label = tr("Offline");
  } else if (syncing || pendingCount > 0) {
    color = "bg-gold";
    label = pendingCount > 0 ? `${tr("Syncing")} (${pendingCount})` : tr("Syncing");
  }

  return (
    <div className="flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1 text-xs font-semibold text-ink-soft">
      <span className={cn("h-2 w-2 rounded-full", color)} />
      {label}
    </div>
  );
}
