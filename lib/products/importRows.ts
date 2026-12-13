// Shared rules for "Upload from Excel" (Products). Used by the browser to
// show the preview and by the server to check the rows again before saving.

export const IMPORT_MAX_ROWS = 1000;
export const GST_RATES = [0, 5, 12, 18, 28] as const;

export type ImportRow = {
  name: string;
  price: number;
  category?: string;
  size?: string;
  gst: number;
  unit: string;
  stall?: string;
  /** Item already in the shop — its price/category/etc. get updated. */
  update?: boolean;
};

export type RowIssue = { row: number; name: string; error: string; v?: string };

// Header text -> field. Matching ignores case, spaces, "*", "(₹)" etc.
const HEADERS: Record<string, keyof ImportRow> = {
  itemname: "name", item: "name", name: "name", productname: "name", product: "name",
  price: "price", sellingprice: "price", rate: "price", mrp: "price",
  category: "category", categories: "category", itemcategory: "category", group: "category",
  size: "size", variant: "size",
  gst: "gst", gstpercent: "gst", tax: "gst",
  unit: "unit",
  stall: "stall", counter: "stall",
};

const UNITS: Record<string, string> = {
  pc: "pc", pcs: "pc", piece: "pc", pieces: "pc", nos: "pc", no: "pc",
  plate: "plate", plates: "plate",
  cup: "cup", cups: "cup",
  glass: "glass", glasses: "glass",
  bowl: "bowl",
  kg: "kg", kgs: "kg", kilo: "kg",
  g: "g", gm: "g", gram: "g", grams: "g",
  l: "L", litre: "L", liter: "L", ltr: "L",
  ml: "ml",
  packet: "pkt", pkt: "pkt", pack: "pkt",
  bottle: "bottle",
};

const key = (s: unknown) => String(s ?? "").toLowerCase().replace(/[^a-z]/g, "");
const text = (v: unknown) => (v === null || v === undefined ? "" : String(v)).replace(/\s+/g, " ").trim();

export const productFullName = (name: string, size?: string) => (size ? `${name} (${size})` : name);

/** Map a header row to field positions. Returns null if Item name / Price are missing. */
export function mapHeaders(header: unknown[]): Partial<Record<keyof ImportRow, number>> | null {
  const map: Partial<Record<keyof ImportRow, number>> = {};
  header.forEach((h, i) => {
    const f = HEADERS[key(h)];
    if (f && map[f] === undefined) map[f] = i;
  });
  return map.name === undefined || map.price === undefined ? null : map;
}

/** Find the header row (first row that has Item name + Price) within the first 10 rows. */
export function findHeader(rows: unknown[][]): { index: number; map: Partial<Record<keyof ImportRow, number>> } | null {
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const map = mapHeaders(rows[i] ?? []);
    if (map) return { index: i, map };
  }
  return null;
}

function parsePrice(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const s = text(v).replace(/,/g, "");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

function parseGst(v: unknown): number | null {
  if (v === null || v === undefined || text(v) === "") return 0;
  // Excel may give 0.05 for a cell formatted as 5%.
  let n = typeof v === "number" ? v : Number(text(v).replace("%", ""));
  if (!Number.isFinite(n)) return null;
  if (n > 0 && n < 1) n = Math.round(n * 100);
  return (GST_RATES as readonly number[]).includes(n) ? n : null;
}

export type ParseResult = { ready: ImportRow[]; issues: RowIssue[]; total: number };

/**
 * Check every data row. `existing` is the shop's current product names
 * (any case) so we can skip ones already there.
 */
export function parseRows(rows: unknown[][], existing: Iterable<string> = []): ParseResult | { error: "no-header" | "empty" | "too-many" } {
  const head = findHeader(rows);
  if (!head) return { error: "no-header" };
  const { index, map } = head;
  const have = new Set(Array.from(existing, (n) => n.trim().toLowerCase()));
  const seen = new Set<string>();
  const ready: ImportRow[] = [];
  const issues: RowIssue[] = [];
  let total = 0;
  const get = (r: unknown[], f: keyof ImportRow) => (map[f] === undefined ? undefined : r[map[f]!]);

  for (let i = index + 1; i < rows.length; i++) {
    const r = rows[i] ?? [];
    if (r.every((c) => text(c) === "")) continue; // blank line
    total++;
    if (total > IMPORT_MAX_ROWS) return { error: "too-many" };
    const rowNo = i + 1; // as the shop sees it in Excel
    const name = text(get(r, "name")).slice(0, 100);
    const size = text(get(r, "size")).slice(0, 30) || undefined;
    const shown = productFullName(name, size);
    if (!name) { issues.push({ row: rowNo, name: "", error: "Item name is empty" }); continue; }
    const rawPrice = get(r, "price");
    if (text(rawPrice) === "") { issues.push({ row: rowNo, name: shown, error: "Price is empty" }); continue; }
    const price = parsePrice(rawPrice);
    if (price === null) { issues.push({ row: rowNo, name: shown, error: '"{v}" is not a number', v: text(rawPrice) }); continue; }
    if (price <= 0) { issues.push({ row: rowNo, name: shown, error: "Price must be more than 0" }); continue; }
    if (price > 1_000_000) { issues.push({ row: rowNo, name: shown, error: "Price is too big" }); continue; }
    const gst = parseGst(get(r, "gst"));
    if (gst === null) { issues.push({ row: rowNo, name: shown, error: "GST must be 0, 5, 12, 18 or 28" }); continue; }
    const rawUnit = key(get(r, "unit"));
    const unit = rawUnit ? UNITS[rawUnit] ?? text(get(r, "unit")).slice(0, 20) : "pc";
    const lower = shown.toLowerCase();
    if (seen.has(lower)) { issues.push({ row: rowNo, name: shown, error: "Same item is repeated in this file" }); continue; }
    seen.add(lower);
    const update = have.has(lower) || undefined;
    ready.push({
      name,
      price: Math.round(price * 100) / 100,
      category: text(get(r, "category")).slice(0, 60) || undefined,
      size,
      gst,
      unit,
      stall: text(get(r, "stall")).slice(0, 60) || undefined,
      ...(update ? { update } : {}),
    });
  }
  if (total === 0) return { error: "empty" };
  return { ready, issues, total };
}

/** Very small CSV reader (quotes, commas, new lines). */
export function parseCsv(src: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  const s = src.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(cell); out.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); out.push(row); }
  return out;
}
