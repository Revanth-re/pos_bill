/**
 * Mobile numbers. Accepts any 10-digit number (also handles leading "+91" or "0" and spaces/dashes).
 * Rejects numbers shorter than 10 digits or longer than 10 digits.
 * Stored as "+91XXXXXXXXXX".
 */
export function normalizeIndianMobile(input: string): string | null {
  let d = (input || "").replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  else if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  if (d.length !== 10) return null;
  return `+91${d}`;
}

export const MOBILE_ERROR = "Enter a 10-digit mobile number.";
