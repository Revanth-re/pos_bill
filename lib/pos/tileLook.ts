import { suggestLibraryImage } from "@/lib/foodLibrary";

/** Category colours for tile strips and tabs (by category order, so each shop gets distinct colours). */
export const CATEGORY_COLORS = ["#16A34A", "#D97706", "#2563EB", "#9333EA", "#DB2777", "#0891B2", "#CA8A04", "#DC2626", "#4F46E5", "#65A30D"];

export function categoryColor(index: number): string {
  return CATEGORY_COLORS[((index % CATEGORY_COLORS.length) + CATEGORY_COLORS.length) % CATEGORY_COLORS.length];
}

/** Photo for a tile: the shop's own photo, else a matching photo from Billo's food library, else none. */
export function tileImage(name: string, imageUrl: string | null | undefined): string | null {
  return imageUrl || suggestLibraryImage(name)?.imageUrl || null;
}

/** "₹30.00" → "₹30" (big tile prices). */
export const shortINR = (s: string) => s.replace(/\.00$/, "");

export type PosView = "photo" | "compact";
const VIEW_KEY = "billo-pos-view";

export function loadPosView(): PosView {
  try {
    return localStorage.getItem(VIEW_KEY) === "compact" ? "compact" : "photo";
  } catch {
    return "photo";
  }
}

export function savePosView(v: PosView) {
  try {
    localStorage.setItem(VIEW_KEY, v);
  } catch {
    /* private mode */
  }
}
