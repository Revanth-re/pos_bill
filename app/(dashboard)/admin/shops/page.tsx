import { notFound } from "next/navigation";
import { Download, Search, Printer, Smartphone } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { isBilloAdmin } from "@/lib/admin";
import { nowMs } from "@/lib/time";
import { loadFleet, STAGE_TONE, PLAN_TONE, type ShopRow } from "@/lib/admin/fleet";
import { Page, PageHeader, Card, Badge, ShopCell, Health, Pills, inr, ago } from "@/components/admin/ui";

export const dynamic = "force-dynamic";

const STAGES: Record<string, ShopRow["stage"]> = { today: "Active today", week: "This week", slipping: "Slipping", inactive: "Inactive", onboarding: "Onboarding" };
const PLANS: Record<string, ShopRow["plan"]["kind"]> = { paid: "Paid", trial: "Trial", free: "Free", expired: "Expired" };
const SORTS: Record<string, { label: string; fn: (a: ShopRow, b: ShopRow) => number }> = {
  recent: { label: "Last bill", fn: (a, b) => (b.lastBillAt?.getTime() ?? 0) - (a.lastBillAt?.getTime() ?? 0) },
  week: { label: "Billed this week", fn: (a, b) => b.wSales - a.wSales },
  health: { label: "Health (low first)", fn: (a, b) => a.health - b.health },
  new: { label: "Newest", fn: (a, b) => b.createdAt.getTime() - a.createdAt.getTime() },
  total: { label: "All-time billed", fn: (a, b) => b.allSales - a.allSales },
};

/** Every shop with status, plan, health and usage — filter, sort, search, export. Billo team only. */
export default async function AdminShopsPage({ searchParams }: { searchParams: Promise<{ q?: string; stage?: string; plan?: string; sort?: string }> }) {
  const session = await requireSession();
  if (!isBilloAdmin(session.email)) notFound();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().toLowerCase();
  const stage = sp.stage && STAGES[sp.stage] ? sp.stage : "";
  const plan = sp.plan && PLANS[sp.plan] ? sp.plan : "";
  const sort = sp.sort && SORTS[sp.sort] ? sp.sort : "recent";

  const { shops } = await loadFleet();
  const now = nowMs();
  const matchQ = (s: ShopRow) =>
    !q || [s.name, s.city, s.state, s.phone, s.owner?.name, s.owner?.email, s.owner?.phone].some((v) => v?.toLowerCase().includes(q));
  const base = shops.filter(matchQ);
  const rows = base
    .filter((s) => !stage || s.stage === STAGES[stage])
    .filter((s) => !plan || s.plan.kind === PLANS[plan])
    .sort(SORTS[sort].fn);

  const link = (over: Record<string, string>) => {
    const p = new URLSearchParams({ ...(q ? { q } : {}), ...(stage ? { stage } : {}), ...(plan ? { plan } : {}), ...(sort !== "recent" ? { sort } : {}), ...over });
    for (const [k, v] of [...p.entries()]) if (!v) p.delete(k);
    const s = p.toString();
    return `/admin/shops${s ? `?${s}` : ""}`;
  };

  return (
    <Page>
      <PageHeader
        title="Shops"
        subtitle={`${shops.length} shops on Billo · ${rows.length} shown`}
        actions={
          <a href={`/api/admin/shops/export${q ? `?q=${encodeURIComponent(q)}` : ""}`} className="adm-btn">
            <Download /> Export CSV
          </a>
        }
      />

      <Card flush>
        <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 12, borderBottom: "1px solid var(--a-line)" }}>
          <form action="/admin/shops" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {stage && <input type="hidden" name="stage" value={stage} />}
            {plan && <input type="hidden" name="plan" value={plan} />}
            <label className="adm-search">
              <Search />
              <input name="q" defaultValue={sp.q ?? ""} placeholder="Search shop, city, owner, email or mobile" className="adm-input" aria-label="Search shops" />
            </label>
            <select name="sort" defaultValue={sort} className="adm-input" aria-label="Sort">
              {Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>Sort: {v.label}</option>)}
            </select>
            <button className="adm-btn primary" type="submit">Search</button>
          </form>
          <Pills
            items={[
              { href: link({ stage: "" }), label: "All", count: base.length, on: !stage },
              ...Object.entries(STAGES).map(([k, v]) => ({ href: link({ stage: k }), label: v, count: base.filter((s) => s.stage === v).length, on: stage === k })),
            ]}
          />
          <Pills
            items={[
              { href: link({ plan: "" }), label: "Any plan", on: !plan },
              ...Object.entries(PLANS).map(([k, v]) => ({ href: link({ plan: k }), label: v, count: base.filter((s) => s.plan.kind === v).length, on: plan === k })),
            ]}
          />
        </div>
        <div className="adm-tw">
          <table className="adm-table" style={{ minWidth: 1320 }}>
            <thead>
              <tr>
                <th>Shop</th><th>Owner</th><th>Status</th><th>Plan</th><th>Health</th>
                <th className="r">Today</th><th className="r">7 days</th><th className="r">Days used</th><th className="r">All time</th>
                <th>Setup</th><th>Last bill</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={11} className="adm-empty">No shops match these filters.</td></tr>}
              {rows.map((s) => (
                <tr key={s.id}>
                  <td><ShopCell id={s.id} name={s.name} sub={[s.city, `joined ${ago(s.createdAt, now)}`].filter(Boolean).join(" · ")} /></td>
                  <td>
                    <div style={{ fontWeight: 700 }}>{s.owner?.name ?? "—"}</div>
                    <div className="muted">{s.owner?.phone ?? s.phone ?? s.owner?.email ?? ""}</div>
                  </td>
                  <td><Badge tone={STAGE_TONE[s.stage]} dot>{s.stage}</Badge></td>
                  <td>
                    <Badge tone={PLAN_TONE[s.plan.kind]}>{s.plan.name}</Badge>
                    {s.plan.endDate && s.plan.kind !== "Free" && <div className="muted" style={{ marginTop: 3 }}>till {s.plan.endDate.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })}</div>}
                  </td>
                  <td><Health score={s.health} /></td>
                  <td className="r num"><div style={{ fontWeight: 700 }}>{s.today}</div><div className="muted">{inr(s.todaySales)}</div></td>
                  <td className="r num"><div style={{ fontWeight: 700 }}>{s.w}</div><div className="muted">{inr(s.wSales)}</div></td>
                  <td className="r num">{s.days7}/7<div className="muted">{s.days30}/30</div></td>
                  <td className="r num"><div style={{ fontWeight: 700 }}>{inr(s.allSales)}</div><div className="muted">{s.allBills} bills</div></td>
                  <td style={{ minWidth: 190 }}>
                    <div className="adm-chips">
                      <Badge tone={s.products ? "teal" : "gray"}>{s.products} items</Badge>
                      {s.printer?.bluetooth ? <Badge tone="teal"><Printer className="inline h-3 w-3 align-[-2px]" aria-hidden /> BT</Badge> : <Badge tone="gray">No printer</Badge>}
                      {s.devices > 0 && <Badge tone="teal"><Smartphone className="inline h-3 w-3 align-[-2px]" aria-hidden /> {s.devices}</Badge>}
                      {s.printFails7 > 0 && <Badge tone="red">{s.printFails7} print fails</Badge>}
                    </div>
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>{ago(s.lastBillAt, now)}<div className="muted">seen {ago(s.lastSeenAt, now)}</div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <p className="adm-foot">Health score (0–100) adds up recent use, days used this week, app install, products, printer and extra staff — and drops for printer failures.</p>
    </Page>
  );
}
