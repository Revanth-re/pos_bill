/**
 * Finds a size inside a product name, so "Chicken Biryani Half" and "Chicken Biryani Full"
 * show as ONE tile on the billing screen even when the owner added them as two products.
 *
 *   "Chicken Biryani Half"     → { group: "Chicken Biryani", label: "Half" }
 *   "Chicken Biryani (Full)"   → { group: "Chicken Biryani", label: "Full" }
 *   "Chicken Biryani - Full Plate" → label "Full Plate"
 *   "Half Chicken Biryani"     → { group: "Chicken Biryani", label: "Half" }
 *   "Tea Small" / "Coffee Large" / "Juice 500ml" / "Chicken 65 4 pcs"
 * Names without a size → null (normal tile).
 */
const WORDS = [
  "half plate", "full plate", "half", "full", "quarter", "qtr", "small", "medium", "large", "regular", "reg",
  "mini", "big", "jumbo", "single", "double", "family", "family pack", "plate", "1/2", "3/4",
  "sm", "md", "lg", "xl",
];
const WORD_RE = WORDS.map((w) => w.replace(/[/]/g, "\\/")).sort((a, b) => b.length - a.length).join("|");
// "250ml", "1 ltr", "500 g", "1kg", "4 pcs", "2 pieces", "6pc"
const AMOUNT_RE = String.raw`\d+(?:\.\d+)?\s*(?:ml|l|ltr|litre|liter|g|gm|gms|kg|pcs?|pieces?|nos?)`;
const SIZE = `(?:${WORD_RE}|${AMOUNT_RE})`;

const SUFFIX = new RegExp(String.raw`^(.*?\S)\s*(?:[-–:/,]\s*|\(\s*|\[\s*|\s+)(${SIZE})\s*[)\]]?\s*$`, "i");
const PREFIX = new RegExp(String.raw`^(${WORD_RE})\s+(.+\S)\s*$`, "i");

const tidy = (s: string) => s.replace(/\s+/g, " ").trim();
const title = (s: string) => tidy(s).replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\b(Ml|Ltr|Kg|Gm|Gms|Pcs|Pc)\b/g, (m) => m.toLowerCase());

export function splitSize(name: string): { group: string; label: string } | null {
  const n = tidy(name || "");
  if (n.length < 3) return null;
  let m = n.match(SUFFIX);
  if (m) {
    const group = tidy(m[1].replace(/[-–:/,(\[]\s*$/, ""));
    // "Chicken 65" alone must not lose its number; only cut when something real is left.
    if (group.length >= 2 && /[a-z\u0900-\u0DFF]/i.test(group)) return { group, label: title(m[2]) };
  }
  m = n.match(PREFIX);
  if (m && m[2].length >= 2) return { group: tidy(m[2]), label: title(m[1]) };
  return null;
}
