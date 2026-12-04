import { readFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";

export interface PdfBill {
  invoiceNumber: string;
  tokenNumber: number | null;
  createdAt: Date;
  status: string;
  cashier: string;
  orderType: string;
  customerName: string | null;
  business: { name: string; address: string | null; gstin: string | null };
  items: { name: string; qty: number; unitPrice: number; total: number }[];
  subtotal: number;
  discountTotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  grandTotal: number;
  payments: { method: string; amount: number }[];
}

let fontCache: { regular: Uint8Array; bold: Uint8Array } | null = null;
export async function fonts() {
  if (!fontCache) {
    const dir = path.join(process.cwd(), "lib", "pdf", "fonts");
    const [regular, bold] = await Promise.all([readFile(path.join(dir, "NotoSans-Regular.ttf")), readFile(path.join(dir, "NotoSans-Bold.ttf"))]);
    fontCache = { regular, bold };
  }
  return fontCache;
}

const money = (n: number) => "₹" + n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qtyStr = (q: number) => (Number.isInteger(q) ? String(q) : q.toFixed(3).replace(/0+$/, "").replace(/\.$/, ""));

/** Keeps only characters the font can draw (Indian-language names fall back to "?" rather than breaking the PDF). */
const charSets = new WeakMap<PDFFont, Set<number>>();
export function safe(font: PDFFont, text: string): string {
  let set = charSets.get(font);
  if (!set) {
    set = new Set(font.getCharacterSet());
    charSets.set(font, set);
  }
  let out = "";
  for (const ch of text) out += set.has(ch.codePointAt(0)!) ? ch : "?";
  return out.replace(/\?{2,}/g, "?");
}

/** A4 tax invoice / bill as a real PDF (Noto Sans, so ₹ prints correctly). */
export async function renderInvoicePdf(bill: PdfBill): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const f = await fonts();
  // The bundled fonts are already cut down to Latin + ₹ (small), so they are embedded whole —
  // pdf-lib's own subsetting garbles Noto Sans.
  const reg = await doc.embedFont(f.regular);
  const bold = await doc.embedFont(f.bold);
  doc.setTitle(`${bill.business.name} – ${bill.invoiceNumber}`);
  doc.setProducer("Billo · getbillo.in");

  const W = 595.28, H = 841.89, M = 48;
  const ink = rgb(0.09, 0.13, 0.13), muted = rgb(0.38, 0.45, 0.45), brand = rgb(0.027, 0.369, 0.388), line = rgb(0.86, 0.9, 0.89);
  let page: PDFPage = doc.addPage([W, H]);
  let y = H - M;

  const text = (s: string, x: number, size = 10, font: PDFFont = reg, color = ink) => page.drawText(safe(font, s), { x, y, size, font, color });
  const right = (s: string, xRight: number, size = 10, font: PDFFont = reg, color = ink) => {
    const t = safe(font, s);
    page.drawText(t, { x: xRight - font.widthOfTextAtSize(t, size), y, size, font, color });
  };
  const rule = () => page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.8, color: line });
  const wrap = (s: string, width: number, size: number, font: PDFFont) => {
    const words = safe(font, s).split(" ");
    const lines: string[] = [];
    let cur = "";
    for (const w of words) {
      const t = cur ? cur + " " + w : w;
      if (font.widthOfTextAtSize(t, size) <= width) cur = t;
      else {
        if (cur) lines.push(cur);
        cur = w;
      }
    }
    if (cur) lines.push(cur);
    return lines.length ? lines : [""];
  };

  // Header
  text(bill.business.name, M, 20, bold);
  right(bill.business.gstin ? "TAX INVOICE" : "BILL", W - M, 14, bold, brand);
  y -= 16;
  for (const l of wrap(bill.business.address ?? "", 300, 9.5, reg)) {
    text(l, M, 9.5, reg, muted);
    y -= 13;
  }
  if (bill.business.gstin) {
    text(`GSTIN: ${bill.business.gstin}`, M, 9.5, bold, muted);
    y -= 13;
  }
  y -= 8;
  rule();
  y -= 20;

  const when = bill.createdAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
  text(`Bill no: ${bill.invoiceNumber}`, M, 10.5, bold);
  right(`Date: ${when}`, W - M, 10);
  y -= 15;
  text(`${bill.orderType === "DINE_IN" ? "Dine-in" : "Takeaway"}${bill.tokenNumber ? `  ·  Token ${bill.tokenNumber}` : ""}`, M, 10);
  right(`Cashier: ${bill.cashier}`, W - M, 10, reg, muted);
  y -= 15;
  if (bill.customerName) {
    text(`Customer: ${bill.customerName}`, M, 10);
    y -= 15;
  }
  if (bill.status === "CANCELLED" || bill.status === "REFUNDED") {
    text(bill.status === "CANCELLED" ? "CANCELLED BILL" : "REFUNDED BILL", M, 12, bold, rgb(0.78, 0.16, 0.16));
    y -= 16;
  }
  y -= 6;

  // Items table
  const cols = { name: M, qty: 360, rate: 450, amt: W - M };
  const header = () => {
    page.drawRectangle({ x: M, y: y - 6, width: W - 2 * M, height: 22, color: rgb(0.85, 0.94, 0.94) });
    y += 2;
    text("Item", cols.name + 6, 10, bold, brand);
    right("Qty", cols.qty + 20, 10, bold, brand);
    right("Rate", cols.rate + 20, 10, bold, brand);
    right("Amount", cols.amt - 6, 10, bold, brand);
    y -= 24;
  };
  header();
  bill.items.forEach((it, i) => {
    const lines = wrap(it.name, cols.qty - cols.name - 40, 10, reg);
    const rowH = lines.length * 13 + 8;
    if (y - rowH < M + 140) {
      page = doc.addPage([W, H]);
      y = H - M;
      header();
    }
    text(`${i + 1}. ${lines[0]}`, cols.name + 6, 10);
    right(qtyStr(it.qty), cols.qty + 20, 10);
    right(money(it.unitPrice), cols.rate + 20, 10);
    right(money(it.total), cols.amt - 6, 10);
    for (const l of lines.slice(1)) {
      y -= 13;
      text("   " + l, cols.name + 6, 10);
    }
    y -= 13;
    rule();
    y -= 13;
  });

  // Totals
  y -= 4;
  const tot = (label: string, v: number, strong = false) => {
    text(label, 340, strong ? 12 : 10, strong ? bold : reg, strong ? ink : muted);
    right(money(v), W - M - 6, strong ? 12 : 10, strong ? bold : reg);
    y -= strong ? 20 : 15;
  };
  tot("Subtotal", bill.subtotal);
  if (bill.discountTotal > 0) tot("Discount", -bill.discountTotal);
  if (bill.cgstTotal > 0) tot("CGST", bill.cgstTotal);
  if (bill.sgstTotal > 0) tot("SGST", bill.sgstTotal);
  if (bill.igstTotal > 0) tot("IGST", bill.igstTotal);
  page.drawLine({ start: { x: 340, y: y + 6 }, end: { x: W - M, y: y + 6 }, thickness: 1, color: ink });
  y -= 12;
  tot("Total", bill.grandTotal, true);
  if (bill.payments.length) {
    text("Paid by: " + bill.payments.map((p) => `${p.method} ${money(p.amount)}`).join(", "), 340, 9.5, reg, muted);
    y -= 14;
  }

  // Footer
  page.drawText(safe(reg, "Thank you! Billed with Billo · getbillo.in"), { x: M, y: M - 10, size: 9, font: reg, color: muted });
  return doc.save();
}
