import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Download, ReceiptText } from "lucide-react";
import { loadBill } from "@/lib/billing/billForShare";
import { readBillShareCode } from "@/lib/billing/shareLink";

// Public bill page — the link the shop sends to the customer on WhatsApp.
export const metadata: Metadata = { title: "Your bill", robots: { index: false, follow: false } };

const inr = (n: number) => `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const qtyText = (q: number) => (Number.isInteger(q) ? String(q) : q.toFixed(2).replace(/0+$/, ""));
const METHOD: Record<string, string> = { CASH: "Cash", UPI: "UPI", CARD: "Card", CREDIT: "Credit", WALLET: "Wallet" };

export default async function PublicBill({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const id = readBillShareCode(code);
  const found = id ? await loadBill(id) : null;
  if (!found) notFound();
  const b = found.bill;
  const voided = b.status === "CANCELLED" || b.status === "REFUNDED";
  const gst = b.cgstTotal + b.sgstTotal + b.igstTotal;
  const row: React.CSSProperties = { display: "flex", justifyContent: "space-between", gap: 12 };

  return (
    <main style={{ minHeight: "100dvh", background: "#F4F4F0", padding: "24px 14px" }}>
      <div style={{ maxWidth: 420, margin: "0 auto" }}>
        <div style={{ background: "#fff", borderRadius: 20, boxShadow: "0 2px 12px rgba(0,0,0,.06)", overflow: "hidden" }}>
          <div style={{ background: "#0B5C5F", color: "#fff", padding: "20px 20px 18px", textAlign: "center" }}>
            <div style={{ display: "inline-flex", width: 44, height: 44, borderRadius: 12, background: "rgba(255,255,255,.15)", alignItems: "center", justifyContent: "center" }}>
              <ReceiptText style={{ width: 24, height: 24 }} />
            </div>
            <h1 style={{ fontSize: 20, fontWeight: 800, marginTop: 8 }}>{b.business.name}</h1>
            {b.business.address && <p style={{ fontSize: 13, opacity: 0.8, marginTop: 2 }}>{b.business.address}</p>}
            {b.business.gstin && <p style={{ fontSize: 12, opacity: 0.8, marginTop: 2 }}>GSTIN {b.business.gstin}</p>}
          </div>

          <div style={{ padding: 20, fontSize: 14, color: "#1F2937" }}>
            {voided && (
              <p style={{ background: "#FEE2E2", color: "#B91C1C", fontWeight: 700, borderRadius: 10, padding: "8px 12px", marginBottom: 12, textAlign: "center" }}>
                {b.status === "CANCELLED" ? "This bill was cancelled" : "This bill was refunded"}
              </p>
            )}
            <div style={{ ...row, color: "#6B7280", fontSize: 13 }}>
              <span>Bill {b.invoiceNumber}{b.tokenNumber ? ` · Token ${b.tokenNumber}` : ""}</span>
              <span>{b.createdAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "numeric", minute: "2-digit" })}</span>
            </div>
            {b.customerName && <p style={{ color: "#6B7280", fontSize: 13, marginTop: 2 }}>Customer: {b.customerName}</p>}

            <div style={{ borderTop: "1px dashed #D1D5DB", margin: "14px 0" }} />
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {b.items.map((it, i) => (
                <div key={i} style={row}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600 }}>{it.name}</div>
                    <div style={{ color: "#6B7280", fontSize: 12 }}>{qtyText(it.qty)} x {inr(it.unitPrice)}</div>
                  </div>
                  <div style={{ fontWeight: 600, whiteSpace: "nowrap" }}>{inr(it.total)}</div>
                </div>
              ))}
            </div>
            <div style={{ borderTop: "1px dashed #D1D5DB", margin: "14px 0" }} />

            <div style={{ display: "flex", flexDirection: "column", gap: 6, color: "#4B5563" }}>
              {(b.discountTotal > 0 || gst > 0) && <div style={row}><span>Subtotal</span><span>{inr(b.subtotal)}</span></div>}
              {b.discountTotal > 0 && <div style={row}><span>Discount</span><span>- {inr(b.discountTotal)}</span></div>}
              {b.cgstTotal > 0 && <div style={row}><span>CGST</span><span>{inr(b.cgstTotal)}</span></div>}
              {b.sgstTotal > 0 && <div style={row}><span>SGST</span><span>{inr(b.sgstTotal)}</span></div>}
              {b.igstTotal > 0 && <div style={row}><span>IGST</span><span>{inr(b.igstTotal)}</span></div>}
            </div>
            <div style={{ ...row, alignItems: "baseline", marginTop: 10, fontSize: 20, fontWeight: 800, color: "#111827" }}>
              <span>Total</span><span>{inr(b.grandTotal)}</span>
            </div>
            {b.payments.length > 0 && (
              <p style={{ color: "#6B7280", fontSize: 13, marginTop: 4 }}>
                Paid by {b.payments.map((p) => METHOD[p.method] ?? p.method).join(" + ")}
              </p>
            )}

            <a
              href={`/b/${code}/pdf`}
              style={{ marginTop: 20, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 48, borderRadius: 14, background: "#0B5C5F", color: "#fff", fontWeight: 700 }}
            >
              <Download style={{ width: 18, height: 18 }} /> Download PDF
            </a>
            <p style={{ textAlign: "center", color: "#6B7280", fontSize: 13, marginTop: 14 }}>Thank you, visit again!</p>
          </div>
        </div>
        <p style={{ textAlign: "center", color: "#9CA3AF", fontSize: 12, marginTop: 14 }}>
          Bill made with <a href="https://getbillo.in" style={{ color: "#0B5C5F", fontWeight: 600 }}>Billo</a> · free billing app for shops
        </p>
      </div>
    </main>
  );
}
