"use client";

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";

type RangeKey = "today" | "yesterday" | "week" | "month";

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

/** Cache key: range, plus the stall when one is picked ("today|<stallId>"). */
export const salesKey = (range: RangeKey, stall?: string | null) => (stall ? `${range}|${stall}` : range);

interface SalesCacheState {
  byRange: Partial<Record<string, { data: SalesReportData; fetchedAt: number }>>;
  loading: boolean;
  ensure: (range: RangeKey, opts?: { force?: boolean; stall?: string | null }) => Promise<void>;
}

const STALE_MS = 2 * 60 * 1000; // sales can refresh more often

export const useSalesCache = create<SalesCacheState>()(
  persist(
    (set, get) => ({
      byRange: {},
      loading: false,

      ensure: async (range, { force, stall } = {}) => {
        const key = salesKey(range, stall);
        const cached = get().byRange[key];
        const fresh = cached && Date.now() - cached.fetchedAt < STALE_MS;
        if (!force && fresh) return;
        if (get().loading) return;

        const hasCache = !!cached;
        if (!hasCache) set({ loading: true });
        try {
          const res = await fetch(`/api/reports/sales?range=${range}${stall ? `&stall=${encodeURIComponent(stall)}` : ""}`);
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
          set({ loading: false });
        }
      },
    }),
    {
      name: "pos-sales-cache-v1",
      storage: createJSONStorage(() => sessionStorage),
      partialize: (s) => ({ byRange: s.byRange }),
    }
  )
);
