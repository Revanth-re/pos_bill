"use client";

/**
 * "Continue as Sri Murugan Tiffins": the login screen remembers the last account used on
 * this phone, so the owner only types the password. Only the typed number/email, the
 * person's name and the shop name are kept — never the password.
 */
const KEY = "billo-last-login";

export interface LastLogin {
  /** What they typed to log in: "9876543210" or "owner@shop.com". */
  id: string;
  name: string;
  shop: string;
}

export function getLastLogin(): LastLogin | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as LastLogin;
    return v && typeof v.id === "string" && v.id ? v : null;
  } catch {
    return null;
  }
}

export function saveLastLogin(v: LastLogin) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ id: v.id.trim(), name: v.name.slice(0, 60), shop: v.shop.slice(0, 80) }));
  } catch {
    /* ignore */
  }
}

export function forgetLastLogin() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

/** "9876543210" → "98xxxxx210"; emails → "mu*****@gmail.com". */
export function maskId(id: string): string {
  if (id.includes("@")) {
    const [u, d] = id.split("@");
    const keep = u.length <= 2 ? u.slice(0, 1) : u.slice(0, 2);
    return `${keep}${"*".repeat(Math.max(3, u.length - keep.length))}@${d}`;
  }
  const digits = id.replace(/\D/g, "").slice(-10);
  return digits.length === 10 ? `${digits.slice(0, 2)}xxxxx${digits.slice(7)}` : id;
}

export const LAST_LOGIN_KEY = KEY;
