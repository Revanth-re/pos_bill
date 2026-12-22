"use client";

import { useState } from "react";
import { useTr } from "@/lib/i18n/useTr";
import { toast } from "@/stores/toastStore";
import { cacheGridLook, type GridLook } from "@/lib/pos/gridLook";

/** Tiny picture of the tile layout next to each choice. */
function Mini({ look }: { look: GridLook }) {
  const n = look === "names" ? 18 : 9;
  return (
    <span aria-hidden style={{ width: 46, padding: 3, border: "1px solid var(--border)", borderRadius: 7, background: "#FAFAF7", display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 2, flexShrink: 0 }}>
      {Array.from({ length: n }, (_, i) =>
        look === "names" ? (
          <span key={i} style={{ height: 6, borderRadius: 2, background: "#fff", border: "1px solid #cfd6d6", borderLeft: "2px solid #B5531B" }} />
        ) : (
          <span key={i} style={{ height: 14, borderRadius: 3, background: "#FFE8D6" }} />
        )
      )}
    </span>
  );
}

export function GridLookSettings({ initial, canEdit }: { initial: GridLook; canEdit: boolean }) {
  const tr = useTr();
  const [look, setLook] = useState<GridLook>(initial);
  const [saving, setSaving] = useState(false);

  const pick = async (next: GridLook) => {
    if (!canEdit || saving || next === look) return;
    const before = look;
    setLook(next);
    setSaving(true);
    try {
      const res = await fetch("/api/settings/grid-look", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gridLook: next }) });
      if (!res.ok) throw new Error();
      cacheGridLook(next);
      toast.success(tr("Saved"));
    } catch {
      setLook(before);
      toast.error(tr("Could not save. Please try again."));
    } finally {
      setSaving(false);
    }
  };

  const options: { id: GridLook; title: string; sub: string }[] = [
    { id: "letters", title: tr("Letters"), sub: tr("9 items per screen, big letters on colour") },
    { id: "names", title: tr("Names only"), sub: tr("18 items per screen, name + price") },
  ];

  return (
    <div role="radiogroup" aria-label={tr("Grid view tiles")} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {options.map((o) => {
        const on = look === o.id;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={!canEdit}
            onClick={() => void pick(o.id)}
            style={{ display: "flex", alignItems: "center", gap: 12, textAlign: "left", padding: 12, borderRadius: 14, border: on ? "2px solid var(--brand)" : "1.5px solid var(--border)", background: on ? "var(--brand-soft)" : "var(--surface)", opacity: canEdit ? 1 : 0.7 }}
          >
            <span style={{ width: 20, height: 20, borderRadius: 999, border: "2px solid var(--brand)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              {on && <span style={{ width: 10, height: 10, borderRadius: 999, background: "var(--brand)" }} />}
            </span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span className="block font-bold text-ink" style={{ fontSize: 15 }}>{o.title}</span>
              <span className="block text-muted" style={{ fontSize: 12.5 }}>{o.sub}</span>
            </span>
            <Mini look={o.id} />
          </button>
        );
      })}
      <p className="text-muted" style={{ fontSize: 12.5, marginTop: 4 }}>{tr("Photo view is not changed. All billing phones of the shop use this look.")}</p>
    </div>
  );
}
