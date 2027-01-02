import { readFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { fonts, safe } from "./invoicePdf";
import { POLICY_EFFECTIVE, POLICY_SECTIONS, POLICY_VERSION, ackText } from "@/lib/legal/privacyPolicy";
import { SITE } from "@/lib/marketing/site";

export interface PrivacyPdfInput {
  shopName: string;
  shopId: string;
  ownerName: string;
  role: string;
  mobile: string;
  acceptedAt: Date | null;
  acceptedPhone: string;
  now: Date;
}

const ist = (d: Date) =>
  d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true });
const mask = (p: string) => {
  const d = p.replace(/\D/g, "").slice(-10);
  return d.length === 10 ? `+91 ${d.slice(0, 2)}xxxxx${d.slice(7)}` : p || "-";
};

/** A4 "Data Privacy Policy" with the Billo logo, the shop's details and the acknowledgement. */
export async function renderPrivacyPdf(input: PrivacyPdfInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const f = await fonts();
  const reg = await doc.embedFont(f.regular);
  const bold = await doc.embedFont(f.bold);
  doc.setTitle(`Billo Data Privacy Policy – ${input.shopName}`);
  doc.setProducer("Billo · getbillo.in");
  const logoBytes = await readFile(path.join(process.cwd(), "public", "brand", "billo-logo.png")).catch(() => null);
  const logo = logoBytes ? await doc.embedPng(logoBytes) : null;

  const W = 595.28, H = 841.89, M = 50;
  const ink = rgb(0.09, 0.13, 0.13), muted = rgb(0.4, 0.45, 0.45), brand = rgb(0.027, 0.369, 0.388), line = rgb(0.86, 0.9, 0.89), soft = rgb(0.95, 0.98, 0.98);
  const docId = `BILLO-PP-${input.shopId.slice(-6).toUpperCase()}-${POLICY_VERSION.replace(".", "")}`;
  const pages: PDFPage[] = [];
  let page!: PDFPage;
  let y = 0;
  const newPage = () => {
    page = doc.addPage([W, H]);
    pages.push(page);
    y = H - M;
  };
  const text = (s: string, x: number, size: number, font: PDFFont = reg, color = ink) => page.drawText(safe(font, s), { x, y, size, font, color });
  const wrap = (s: string, width: number, size: number, font: PDFFont) => {
    const words = safe(font, s).split(" ");
    const out: string[] = [];
    let cur = "";
    for (const w of words) {
      const t = cur ? `${cur} ${w}` : w;
      if (font.widthOfTextAtSize(t, size) <= width) cur = t;
      else {
        if (cur) out.push(cur);
        cur = w;
      }
    }
    if (cur) out.push(cur);
    return out.length ? out : [""];
  };
  const need = (h: number) => {
    if (y - h < M + 22) newPage();
  };

  // ---- Header: logo + document id
  newPage();
  if (logo) {
    const h = 34;
    const w = (logo.width / logo.height) * h;
    page.drawImage(logo, { x: M, y: y - h + 6, width: w, height: h });
  }
  const rightText = (s: string, yy: number, size: number, color = muted) => {
    const t = safe(reg, s);
    page.drawText(t, { x: W - M - reg.widthOfTextAtSize(t, size), y: yy, size, font: reg, color });
  };
  rightText("getbillo.in", y, 9);
  rightText(`Document ID: ${docId}`, y - 12, 9);
  y -= 52;
  text("Data Privacy Policy", M, 22, bold, brand);
  y -= 16;
  text(`Version ${POLICY_VERSION} · Effective ${POLICY_EFFECTIVE} · Downloaded ${ist(input.now)}`, M, 9.5, reg, muted);
  y -= 22;

  // ---- Shop details table
  const rows: [string, string][] = [
    ["Shop name", input.shopName],
    [input.role === "OWNER" ? "Owner" : "Name", input.ownerName],
    ["Login mobile", input.mobile ? `+91 ${input.mobile.replace(/^\+?91/, "")}` : "-"],
    ["Shop ID", input.shopId],
  ];
  const rowH = 22, col = 150;
  for (const [k, v] of rows) {
    page.drawRectangle({ x: M, y: y - rowH + 6, width: col, height: rowH, color: soft, borderColor: line, borderWidth: 0.8 });
    page.drawRectangle({ x: M + col, y: y - rowH + 6, width: W - 2 * M - col, height: rowH, borderColor: line, borderWidth: 0.8 });
    y -= 9;
    text(k, M + 8, 10, bold);
    text(v, M + col + 8, 10);
    y -= rowH - 9;
  }
  y -= 14;

  // ---- Policy sections
  POLICY_SECTIONS.forEach((s, i) => {
    const lines = wrap(s.text, W - 2 * M, 10, reg);
    need(20 + lines.length * 13.5);
    text(`${i + 1}. ${s.title}`, M, 11.5, bold, brand);
    y -= 15;
    for (const l of lines) {
      text(l, M, 10, reg);
      y -= 13.5;
    }
    y -= 5;
  });

  // ---- Acknowledgement box
  const ack = ackText(input.ownerName, input.shopName);
  const status = input.acceptedAt
    ? `Accepted on ${ist(input.acceptedAt)} from ${mask(input.acceptedPhone || input.mobile)} in the Billo app.`
    : "Not accepted yet. Open More > Privacy & data policy in the Billo app and tap I accept.";
  const ackLines = wrap(ack, W - 2 * M - 24, 10.5, reg);
  const stLines = wrap(status, W - 2 * M - 24, 10.5, bold);
  const boxH = 30 + (ackLines.length + stLines.length) * 15;
  need(boxH + 10);
  y -= 4;
  page.drawRectangle({ x: M, y: y - boxH, width: W - 2 * M, height: boxH, color: soft, borderColor: brand, borderWidth: 1.2 });
  y -= 18;
  text("Acknowledgement", M + 12, 11.5, bold, brand);
  y -= 16;
  for (const l of ackLines) {
    text(l, M + 12, 10.5);
    y -= 15;
  }
  for (const l of stLines) {
    text(l, M + 12, 10.5, bold, input.acceptedAt ? brand : rgb(0.7, 0.35, 0.1));
    y -= 15;
  }

  // ---- Footer on every page
  pages.forEach((p, i) => {
    p.drawLine({ start: { x: M, y: M + 14 }, end: { x: W - M, y: M + 14 }, thickness: 0.6, color: line });
    const left = safe(reg, `Billo · getbillo.in · Support: ${SITE.phone} · ${SITE.email}`);
    p.drawText(left, { x: M, y: M, size: 8.5, font: reg, color: muted });
    const r = `Page ${i + 1} of ${pages.length}`;
    p.drawText(r, { x: W - M - reg.widthOfTextAtSize(r, 8.5), y: M, size: 8.5, font: reg, color: muted });
  });
  return doc.save();
}
