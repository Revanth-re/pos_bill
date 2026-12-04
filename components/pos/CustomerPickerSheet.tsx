"use client";

import { useEffect, useState } from "react";
import { X, Search, User, Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useTr } from "@/lib/i18n/useTr";

interface CustomerOption {
  id: string;
  name: string;
  phone: string | null;
}

export function CustomerPickerSheet({
  open,
  onClose,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (id: string, name: string) => void;
}) {
  const tr = useTr();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CustomerOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const timeout = setTimeout(() => {
      setLoading(true);
      fetch(`/api/customers?q=${encodeURIComponent(query)}`)
        .then((r) => r.json())
        .then((d) => {
          if (!cancelled) setResults(d.customers ?? []);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [open, query]);

  if (!open) return null;

  async function handleQuickAdd() {
    if (!query.trim()) return;
    setCreating(true);
    const res = await fetch("/api/customers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: query.trim() }),
    });
    setCreating(false);
    if (res.ok) {
      const body = await res.json();
      onSelect(body.customer.id, body.customer.name);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center sm:justify-center bg-black/40 backdrop-blur-[2px]">
      <div className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl border border-border bg-surface shadow-lg max-h-[85dvh] flex flex-col toast-enter">
        <div className="flex items-center justify-between border-b border-border p-4">
          <h2 className="text-lg font-bold text-ink">{tr("Select Customer")}</h2>
          <button onClick={onClose} className="touch-target rounded-full p-2 hover:bg-paper">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-4 pb-2">
          <div className="flex items-center gap-2 rounded-xl border border-border bg-surface px-3 touch-target transition-shadow focus-within:border-brand focus-within:ring-3 focus-within:ring-brand-soft">
            <Search className="h-5 w-5 text-muted shrink-0" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tr("Search name or phone…")}
              className="flex-1 bg-transparent py-2.5 text-base outline-none"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 pt-0">
          {loading && <p className="text-sm text-muted">{tr("Searching…")}</p>}
          {!loading && results.length === 0 && query.trim() && (
            <Button variant="secondary" className="w-full" onClick={handleQuickAdd} disabled={creating}>
              <span className="inline-flex items-center gap-1.5">
                <Plus className="h-4 w-4" />
                {creating ? tr("Adding…") : tr('Add "{name}" as a new customer', { name: query.trim() })}
              </span>
            </Button>
          )}
          <ul className="divide-y divide-border rounded-2xl border border-border overflow-hidden mt-2">
            {results.map((c) => (
              <li key={c.id}>
                <button
                  onClick={() => onSelect(c.id, c.name)}
                  className="flex w-full items-center gap-3 p-3 text-left hover:bg-paper"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center border border-border bg-paper text-ink-soft">
                    <User className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="font-bold text-ink">{c.name}</p>
                    {c.phone && <p className="text-sm text-muted">{c.phone}</p>}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
