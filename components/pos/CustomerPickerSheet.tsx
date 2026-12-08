"use client";

import { useEffect, useRef, useState } from "react";
import { X, Search, User, Plus, Phone, ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useTr } from "@/lib/i18n/useTr";
import { toast } from "@/stores/toastStore";

interface CustomerOption {
  id: string;
  name: string;
  phone: string | null;
}

const onlyDigits = (s: string) => s.replace(/\D/g, "");

/** Pick a customer for the bill, or add a new one (name + optional mobile). */
export function CustomerPickerSheet({
  open,
  onClose,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (id: string, name: string, phone?: string | null) => void;
}) {
  const tr = useTr();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CustomerOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setAdding(false);
      setQuery("");
      return;
    }
    let cancelled = false;
    const timeout = setTimeout(() => {
      setLoading(true);
      fetch(`/api/customers?q=${encodeURIComponent(query)}`)
        .then((r) => r.json())
        .then((d) => {
          if (!cancelled) setResults(d.customers ?? []);
        })
        .catch(() => {})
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

  function startAdd() {
    const q = query.trim();
    const isPhone = /^\d[\d ]{5,}$/.test(q);
    setName(isPhone ? "" : q);
    setPhone(isPhone ? onlyDigits(q).slice(-10) : "");
    setAdding(true);
    setTimeout(() => nameRef.current?.focus(), 50);
  }

  const phoneDigits = onlyDigits(phone);
  const phoneBad = phoneDigits.length > 0 && !(phoneDigits.length === 10 && /^[6-9]/.test(phoneDigits));

  async function save() {
    if (!name.trim() || phoneBad) return;
    setSaving(true);
    try {
      const res = await fetch("/api/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), phone: phoneDigits || undefined }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(body.error ?? tr("Unable to save the customer."));
        return;
      }
      onSelect(body.customer.id, body.customer.name, body.customer.phone);
    } catch {
      toast.error(tr("No internet. Please try again."));
    } finally {
      setSaving(false);
    }
  }

  const field: React.CSSProperties = { display: "flex", alignItems: "center", gap: 8, padding: "0 12px", minHeight: 48 };

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center sm:justify-center bg-black/40 backdrop-blur-[2px]" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl border border-border bg-surface shadow-lg flex flex-col toast-enter"
        style={{ maxHeight: "85dvh" }}
      >
        <div className="flex items-center justify-between border-b border-border p-4">
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {adding && (
              <button onClick={() => setAdding(false)} aria-label={tr("Back")} className="rounded-full p-1.5 hover:bg-paper" style={{ marginLeft: -6 }}>
                <ChevronLeft className="h-5 w-5" />
              </button>
            )}
            <h2 className="text-lg font-bold text-ink">{adding ? tr("New customer") : tr("Select Customer")}</h2>
          </div>
          <button onClick={onClose} aria-label={tr("Close")} className="touch-target rounded-full p-2 hover:bg-paper">
            <X className="h-5 w-5" />
          </button>
        </div>

        {adding ? (
          <div className="p-4" style={{ display: "flex", flexDirection: "column", gap: 14, paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}>
            <div>
              <label className="text-sm font-semibold text-ink" htmlFor="cust-name">{tr("Name")} <span className="text-brand">*</span></label>
              <div className="mt-1.5 rounded-xl border border-border focus-within:border-brand" style={field}>
                <User className="h-4 w-4 text-muted" style={{ flexShrink: 0 }} />
                <input
                  id="cust-name"
                  ref={nameRef}
                  value={name}
                  maxLength={120}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={tr("Customer name")}
                  className="text-base text-ink"
                  style={{ flex: 1, minWidth: 0, background: "transparent", outline: "none", border: 0, height: 46 }}
                />
              </div>
            </div>
            <div>
              <label className="text-sm font-semibold text-ink" htmlFor="cust-phone">
                {tr("Mobile number")} <span className="font-normal text-muted">({tr("optional")})</span>
              </label>
              <div className="mt-1.5 rounded-xl border border-border focus-within:border-brand" style={field}>
                <Phone className="h-4 w-4 text-muted" style={{ flexShrink: 0 }} />
                <span className="font-semibold text-ink-soft">+91</span>
                <input
                  id="cust-phone"
                  inputMode="numeric"
                  maxLength={12}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/[^\d ]/g, ""))}
                  onKeyDown={(e) => e.key === "Enter" && save()}
                  placeholder="98765 43210"
                  className="text-base text-ink"
                  style={{ flex: 1, minWidth: 0, background: "transparent", outline: "none", border: 0, height: 46 }}
                />
              </div>
              <p className="mt-1.5 text-xs" style={{ color: phoneBad ? "#B91C1C" : undefined }}>
                <span className={phoneBad ? "" : "text-muted"}>
                  {phoneBad ? tr("Enter a 10-digit mobile number") : tr("Add the number to send bills on WhatsApp.")}
                </span>
              </p>
            </div>
            <Button className="w-full" loading={saving} disabled={!name.trim() || phoneBad} onClick={save}>
              {tr("Save and add to bill")}
            </Button>
          </div>
        ) : (
          <>
            <div className="p-4 pb-2" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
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
              <button
                onClick={startAdd}
                className="rounded-xl border border-dashed border-brand/50 font-semibold text-brand hover:bg-brand-soft"
                style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 46 }}
              >
                <Plus className="h-4 w-4" />
                {query.trim() && !/^\d/.test(query.trim()) ? tr('Add "{name}" as a new customer', { name: query.trim() }) : tr("Add new customer")}
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 pt-1">
              {loading && results.length === 0 && <p className="text-sm text-muted">{tr("Searching…")}</p>}
              {!loading && results.length === 0 && (
                <p className="text-sm text-muted" style={{ textAlign: "center", padding: "8px 0" }}>
                  {query.trim() ? tr("No customer found") : tr("No customers yet")}
                </p>
              )}
              {results.length > 0 && (
                <ul className="divide-y divide-border rounded-2xl border border-border overflow-hidden">
                  {results.map((c) => (
                    <li key={c.id}>
                      <button onClick={() => onSelect(c.id, c.name, c.phone)} className="flex w-full items-center gap-3 p-3 text-left hover:bg-paper">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-paper text-ink-soft">
                          <User className="h-4 w-4" />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <p className="font-bold text-ink truncate">{c.name}</p>
                          {c.phone && <p className="text-sm text-muted">{c.phone}</p>}
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
