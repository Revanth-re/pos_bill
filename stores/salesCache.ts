"use client";

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";

export interface SalesReportData {
  totalSales: number;
  totalOrders: number;
  avgOrderValue: number;
  byProduct: { name: string; quantity: number; revenue: number }[];
  byPayment: { method: string; amount: number }[];
  byCashier: { name: string; sales: number; bills: number }[];
  dailySeries: { date: string; sales: number }[];
  /** Stalls feature */
  stallsEnabled?: boolean;
  stalls?: { id: string; name: string; color: string }[];
  stall?: string | null;
  byStall?: { id: string; name: string; color: string; sales: number; bills: number; cash: number; upi: number; card: number; credit: number; expenses: number }[];
  expensesTotal?: number;
}

/** Cache key: the India-time dates, plus the stall when one is picked ("2026-12-01_2026-12-15|<stallId>"). */
export const salesKey = (from: string, to: string, stall?: string | null) => `${from}_${to}${stall ? `|${stall}` : ""}`;

interface SalesCacheState {
  byRange: Partial<Record<string, { data: SalesReportData; fetchedAt: number }>>;
  /** Key being loaded (only the first load of a key shows the skeleton). */
  loading: string | false;
  ensure: (from: string, to: string, opts?: { force?: boolean; stall?: string | null }) => Promise<void>;
}

const STALE_MS = 2 * 60 * 1000; // sales can refresh more often

export const useSalesCache = create<SalesCacheState>()(
  persist(
    (set, get) => ({
      byRange: {},
      loading: false,

      ensure: async (from, to, { force, stall } = {}) => {
        const key = salesKey(from, to, stall);
        const cached = get().byRange[key];
        const fresh = cached && Date.now() - cached.fetchedAt < STALE_MS;
        if (!force && fresh) return;
        if (get().loading === key) return;

        const hasCache = !!cached;
        if (!hasCache) set({ loading: key });
        try {
          const res = await fetch(`/api/reports/sales?range=custom&start=${from}&end=${to}${stall ? `&stall=${encodeURIComponent(stall)}` : ""}`);
          if (res.ok) {
            const data = (await res.json()) as SalesReportData;
            set({
              byRange: {
                ...get().byRange,
                [key]: { data, fetchedAt: Date.now() },
              },
            });
          }
        } finally {
          if (get().loading === key) set({ loading: false });
        }
      },
    }),
    {
      name: "pos-sales-cache-v2",
      storage: createJSONStorage(() => sessionStorage),
      partialize: (s) => ({ byRange: s.byRange }),
    }
  )
);
