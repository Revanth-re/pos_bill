// "Upload from Excel" for Customers. Columns: Name *, Mobile number, Address.
// Used by the browser (preview) and the server (check again before saving).

export const CUSTOMER_IMPORT_MAX = 2000;

export type CustomerRow = { name: string; phone?: string; address?: string };
export type CustomerIssue = { row: number; name: string; error: string; v?: string };

const key = (s: unknown) => String(s ?? "").toLowerCase().replace(/[^a-z]/g, "");
const text = (v: unknown) => (v === null || v === undefined ? "" : String(v)).replace(/\s+/g, " ").trim();

const HEADERS: Record<string, keyof CustomerRow> = {
  name: "name", customername: "name", customer: "name", fullname: "name",
  mobilenumber: "phone", mobile: "phone", mobileno: "phone", phone: "phone", phonenumber: "phone", phoneno: "phone", whatsapp: "phone", whatsappnumber: "phone", number: "phone", contact: "phone",
  address: "address", area: "address", location: "address",
};

/** "+91 98765 43210" / "098765-43210" / 9876543210 → "9876543210". null = not a valid Indian mobile. */
export function cleanPhone(v: unknown): string | null {
  let d = (typeof v === "number" ? String(Math.round(v)) : text(v)).replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return d.length === 10 && /^[6-9]/.test(d) ? d : null;
}

export type CustomerParse = { ready: CustomerRow[]; issues: CustomerIssue[]; total: number };

export function parseCustomerRows(
  rows: unknown[][],
  existing: { name: string; phone: string | null }[] = []
): CustomerParse | { error: "no-header" | "empty" | "too-many" } {
  let index = -1;
  let map: Partial<Record<keyof CustomerRow, number>> = {};
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const m: Partial<Record<keyof CustomerRow, number>> = {};
    (rows[i] ?? []).forEach((h, j) => {
      const f = HEADERS[key(h)];
      if (f && m[f] === undefined) m[f] = j;
    });
    if (m.name !== undefined) { index = i; map = m; break; }
  }
  if (index < 0) return { error: "no-header" };

  const phones = new Set(existing.map((c) => c.phone && cleanPhone(c.phone)).filter(Boolean) as string[]);
  const names = new Set(existing.filter((c) => !c.phone).map((c) => c.name.trim().toLowerCase()));
  const ready: CustomerRow[] = [];
  const issues: CustomerIssue[] = [];
  let total = 0;
  const get = (r: unknown[], f: keyof CustomerRow) => (map[f] === undefined ? undefined : r[map[f]!]);

  for (let i = index + 1; i < rows.length; i++) {
    const r = rows[i] ?? [];
    if (r.every((c) => text(c) === "")) continue;
    total++;
    if (total > CUSTOMER_IMPORT_MAX) return { error: "too-many" };
    const rowNo = i + 1;
    const name = text(get(r, "name")).slice(0, 120);
    if (!name) { issues.push({ row: rowNo, name: "", error: "Name is empty" }); continue; }
    const rawPhone = get(r, "phone");
    let phone: string | undefined;
    if (text(rawPhone) !== "") {
      const p = cleanPhone(rawPhone);
      if (!p) { issues.push({ row: rowNo, name, error: '"{v}" is not a 10-digit mobile number', v: text(rawPhone) }); continue; }
      phone = p;
    }
    if (phone ? phones.has(phone) : names.has(name.toLowerCase())) {
      issues.push({ row: rowNo, name, error: "Already in your customers, skipped" });
      continue;
    }
    if (phone) phones.add(phone);
    else names.add(name.toLowerCase());
    const address = text(get(r, "address")).slice(0, 300) || undefined;
    ready.push({ name, ...(phone ? { phone } : {}), ...(address ? { address } : {}) });
  }
  if (total === 0) return { error: "empty" };
  return { ready, issues, total };
}
