import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { fonts, safe } from "./invoicePdf";

export interface SalesReport {
  businessName: string;
  address: string | null;
  gstin: string | null;
  from: string; // YYYY-MM-DD
  to: string;
  summary: { sales: number; bills: number; avgBill: number; discount: number; cgst: number; sgst: number; igst: number; cancelled: number; cancelledAmount: number; expenses: number };
  payments: { method: string; amount: number }[];
  daily: { date: string; bills: number; sales: number; cash: number; upi: number; card: number; other: number; expenses: number }[];
  topItems: { name: string; qty: number; sales: number }[];
  expensesByCategory: { name: string; amount: number }[];
  cashiers: { name: string; bills: number; sales: number }[];
  /** Stalls feature: report for one stall ("Juice Stall"), or a per-stall table for all stalls. */
  stallName?: string | null;
  stalls?: { name: string; bills: number; sales: number; cash: number; upi: number; card: number; credit: number; expenses: number }[];
}

const money = (n: number) => "₹" + n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money0 = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
const nice = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const short = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString("en-IN", { day: "2-digit", month: "short", weekday: "short", timeZone: "UTC" });

/** Monthly (or any period) sales report as an A4 PDF — for the owner, accountant or bank. */
export async function renderSalesReportPdf(r: SalesReport): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const f = await fonts();
  const reg = await doc.embedFont(f.regular);
  const bold = await doc.embedFont(f.bold);
  doc.setTitle(`${r.businessName} – Sales report ${r.from} to ${r.to}`);
  doc.setProducer("Billo · getbillo.in");

  const W = 595.28, H = 841.89, M = 42;
  const ink = rgb(0.09, 0.13, 0.13), muted = rgb(0.38, 0.45, 0.45), brand = rgb(0.027, 0.369, 0.388), soft = rgb(0.85, 0.94, 0.94), line = rgb(0.86, 0.9, 0.89);
  let page: PDFPage = doc.addPage([W, H]);
  let y = H - M;
  let pageNo = 1;

  const text = (s: string, x: number, size = 9.5, font: PDFFont = reg, color = ink) => page.drawText(safe(font, s), { x, y, size, font, color });
  const right = (s: string, xr: number, size = 9.5, font: PDFFont = reg, color = ink) => {
    const t = safe(font, s);
    page.drawText(t, { x: xr - font.widthOfTextAtSize(t, size), y, size, font, color });
  };
  const fit = (s: string, width: number, size: number, font: PDFFont) => {
    let t = safe(font, s);
    while (t.length > 1 && font.widthOfTextAtSize(t, size) > width) t = t.slice(0, -2) + "…";
    return t;
  };
  const footer = () => page.drawText(safe(reg, `${r.businessName}${r.stallName ? ` · ${r.stallName}` : ""} · Sales report ${nice(r.from)} – ${nice(r.to)} · Page ${pageNo} · Billo`), { x: M, y: 24, size: 8, font: reg, color: muted });
  const need = (h: number) => {
    if (y - h < 50) {
      footer();
      page = doc.addPage([W, H]);
      pageNo++;
      y = H - M;
    }
  };
  const section = (title: string) => {
    need(60);
    y -= 8;
    text(title, M, 12.5, bold, brand);
    y -= 18;
  };

  /** Simple table: columns with x (left) or xr (right-aligned). */
  const table = (cols: { label: string; x?: number; xr?: number; w?: number }[], rows: string[][], boldLast = false) => {
    const head = () => {
      page.drawRectangle({ x: M, y: y - 5, width: W - 2 * M, height: 18, color: soft });
      y += 1;
      cols.forEach((c) => (c.xr ? right(c.label, c.xr, 9, bold, brand) : text(c.label, c.x!, 9, bold, brand)));
      y -= 19;
    };
    need(40);
    head();
    rows.forEach((row, i) => {
      if (y < 70) {
        need(9999);
        head();
      }
      const isLast = boldLast && i === rows.length - 1;
      const font = isLast ? bold : reg;
      cols.forEach((c, j) => (c.xr ? right(row[j], c.xr, 9, font) : text(fit(row[j], c.w ?? 200, 9, font), c.x!, 9, font)));
      y -= 6;
      page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.5, color: line });
      y -= 9;
    });
  };

  // Header
  text(r.businessName, M, 18, bold);
  right("SALES REPORT", W - M, 12, bold, brand);
  y -= 15;
  if (r.stallName) { right(`Stall: ${r.stallName}`, W - M, 10, bold, ink); }
  if (r.address) { text(r.address, M, 9, reg, muted); y -= 12; }
  if (r.gstin) { text(`GSTIN: ${r.gstin}`, M, 9, bold, muted); y -= 12; }
  y -= 6;
  text(`Period: ${nice(r.from)} to ${nice(r.to)}`, M, 10.5, bold);
  right(`Made on ${new Date().toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" })}`, W - M, 9, reg, muted);
  y -= 22;

  // Summary boxes
  const s = r.summary;
  const boxes: [string, string][] = [
    ["Total sales", money0(s.sales)],
    ["Bills", String(s.bills)],
    ["Average bill", money(s.avgBill)],
    ["Expenses", money0(s.expenses)],
    ["Sales - Expenses", money0(s.sales - s.expenses)],
    ["Discounts given", money0(s.discount)],
  ];
  const bw = (W - 2 * M - 2 * 10) / 3;
  boxes.forEach(([label, value], i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const bx = M + col * (bw + 10), by = y - row * 54;
    page.drawRectangle({ x: bx, y: by - 40, width: bw, height: 46, color: rgb(0.97, 0.98, 0.97), borderColor: line, borderWidth: 0.8 });
    page.drawText(safe(reg, label), { x: bx + 10, y: by - 8, size: 8.5, font: reg, color: muted });
    page.drawText(safe(bold, value), { x: bx + 10, y: by - 28, size: 15, font: bold, color: i === 4 ? brand : ink });
  });
  y -= 2 * 54 + 6;

  // Stalls: one row per stall (all-stalls report)
  if (r.stalls?.length) {
    section("Sales by stall");
    const t = r.stalls.reduce((a, x) => ({ bills: a.bills, sales: a.sales + x.sales, cash: a.cash + x.cash, upi: a.upi + x.upi, other: a.other + x.card + x.credit, expenses: a.expenses + x.expenses }), { bills: 0, sales: 0, cash: 0, upi: 0, other: 0, expenses: 0 });
    table(
      [{ label: "Stall", x: M + 8, w: 120 }, { label: "Bills", xr: 210 }, { label: "Sales", xr: 285 }, { label: "Cash", xr: 345 }, { label: "UPI", xr: 405 }, { label: "Other", xr: 455 }, { label: "Expenses", xr: W - M - 8 }],
      [
        ...r.stalls.map((x) => [x.name, String(x.bills), money0(x.sales), money0(x.cash), money0(x.upi), money0(x.card + x.credit), money0(x.expenses)]),
        ["Total", "", money0(t.sales), money0(t.cash), money0(t.upi), money0(t.other), money0(t.expenses)],
      ],
      true
    );
    y -= 2;
    text("A bill with items from two stalls is split by item; its payment is shared in the same ratio.", M, 8, reg, muted);
    y -= 12;
  }

  // Tax + payments
  section("Tax and payments");
  const taxRows: string[][] = [];
  if (s.cgst || s.sgst || s.igst) {
    taxRows.push(["CGST collected", money(s.cgst)], ["SGST collected", money(s.sgst)]);
    if (s.igst) taxRows.push(["IGST collected", money(s.igst)]);
  }
  for (const p of r.payments) taxRows.push([`Received by ${p.method}`, money(p.amount)]);
  if (s.cancelled) taxRows.push([`Cancelled / refunded bills (${s.cancelled}) — not counted above`, money(s.cancelledAmount)]);
  table([{ label: "Item", x: M + 8, w: 380 }, { label: "Amount", xr: W - M - 8 }], taxRows);

  // Day-wise
  section("Day-wise sales");
  const tot = r.daily.reduce((a, d) => ({ bills: a.bills + d.bills, sales: a.sales + d.sales, cash: a.cash + d.cash, upi: a.upi + d.upi, card: a.card + d.card, other: a.other + d.other, expenses: a.expenses + d.expenses }), { bills: 0, sales: 0, cash: 0, upi: 0, card: 0, other: 0, expenses: 0 });
  table(
    [{ label: "Date", x: M + 8, w: 90 }, { label: "Bills", xr: 185 }, { label: "Sales", xr: 260 }, { label: "Cash", xr: 325 }, { label: "UPI", xr: 390 }, { label: "Card", xr: 445 }, { label: "Other", xr: 495 }, { label: "Expenses", xr: W - M - 8 }],
    [
      ...r.daily.map((d) => [short(d.date), String(d.bills), money0(d.sales), money0(d.cash), money0(d.upi), money0(d.card), money0(d.other), money0(d.expenses)]),
      ["Total", String(tot.bills), money0(tot.sales), money0(tot.cash), money0(tot.upi), money0(tot.card), money0(tot.other), money0(tot.expenses)],
    ],
    true
  );

  // Items
  if (r.topItems.length) {
    section("Item-wise sales");
    table(
      [{ label: "#", x: M + 8, w: 20 }, { label: "Item", x: M + 30, w: 300 }, { label: "Qty", xr: 420 }, { label: "Sales", xr: W - M - 8 }],
      r.topItems.map((i, n) => [String(n + 1), i.name, Number.isInteger(i.qty) ? String(i.qty) : i.qty.toFixed(2), money0(i.sales)])
    );
  }

  // Expenses by category
  if (r.expensesByCategory.length) {
    section("Expenses by category");
    table([{ label: "Category", x: M + 8, w: 380 }, { label: "Amount", xr: W - M - 8 }], [...r.expensesByCategory.map((e) => [e.name, money(e.amount)]), ["Total", money(s.expenses)]], true);
  }

  // Cashiers
  if (r.cashiers.length > 1) {
    section("Sales by cashier");
    table([{ label: "Cashier", x: M + 8, w: 300 }, { label: "Bills", xr: 420 }, { label: "Sales", xr: W - M - 8 }], r.cashiers.map((c) => [c.name, String(c.bills), money0(c.sales)]));
  }

  need(30);
  y -= 6;
  text("Sales exclude cancelled and refunded bills. Made with Billo · getbillo.in", M, 8.5, reg, muted);
  footer();
  return doc.save();
}
