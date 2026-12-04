"use client";

import { toast } from "@/stores/toastStore";

/** Fetch a file from our API and save it. A 403 plan check opens the upgrade sheet by itself. */
export async function downloadFile(url: string, fallbackName: string): Promise<boolean> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (res.status === 403) return false;
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Download failed");
    const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? fallbackName;
    const href = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = href;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(href), 3000);
    return true;
  } catch (e) {
    toast.error(navigator.onLine ? (e as Error).message : "You're offline — downloads need internet.");
    return false;
  }
}
