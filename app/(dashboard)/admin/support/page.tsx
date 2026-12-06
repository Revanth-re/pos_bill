import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, Printer, Clock3, Sprout, Star, CreditCard, PhoneOff, MessageCircle } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { isBilloAdmin } from "@/lib/admin";
import { istDaysAgoStart, nowMs } from "@/lib/time";
import { loadFleet, PLAN_TONE, type ShopRow } from "@/lib/admin/fleet";
import { Page, PageHeader, Card, Kpi, Badge, ShopCell, Health, inr, ago } from "@/components/admin/ui";

export const dynamic = "force-dynamic";

/**
 * Support center — the shops that need a call today: paying shops going quiet, printer trouble,
 * trials about to end, new shops stuck before their first bill, unhappy ratings and failed payments.
 */
export default async function AdminSupportPage() {
  const session = await requireSession();
  if (!isBilloAdmin(session.email)) notFound();
  const now = nowMs();
  const d7 = istDaysAgoStart(6);
  const d30 = istDaysAgoStart(29);

  const [{ shops }, printLogs, ratings, failedPays] = await Promise.all([
    loadFleet(),
    prisma.auditLog.findMany({
      where: { action: "PRINT_ISSUE", createdAt: { gte: d7 } },
      orderBy: { createdAt: "desc" },
      select: { businessId: true, createdAt: true, metadata: true },
    }),
    prisma.auditLog.findMany({
      where: { action: "APP_RATING", createdAt: { gte: d30 } },
      orderBy: { createdAt: "desc" },
      select: { id: true, businessId: true, createdAt: true, metadata: true, staff: { select: { user: { select: { name: true } } } } },
    }),
    prisma.subscriptionPayment.findMany({
      where: { status: "FAILED", createdAt: { gte: d30 } },
      orderBy: { createdAt: "desc" },
      take: 30,
      select: { id: true, businessId: true, amount: true, failureReason: true, createdAt: true, plan: { select: { name: true } } },
    }),
  ]);
  const byId = new Map(shops.map((s) => [s.id, s]));
  const day = 86_400_000;

  const risk = shops
    .filter((s) => (s.plan.kind === "Paid" || s.plan.kind === "Trial") && s.lastBillAt && now - s.lastBillAt.getTime() > 3 * day)
    .sort((a, b) => (a.lastBillAt?.getTime() ?? 0) - (b.lastBillAt?.getTime() ?? 0));
  const slipping = shops.filter((s) => s.plan.kind !== "Paid" && s.plan.kind !== "Trial" && s.stage === "Slipping").sort((a, b) => b.allBills - a.allBills).slice(0, 15);
  const trials = shops
    .filter((s) => s.plan.kind === "Trial" && s.plan.endDate && s.plan.endDate.getTime() - now < 7 * day)
    .sort((a, b) => (a.plan.endDate?.getTime() ?? 0) - (b.plan.endDate?.getTime() ?? 0));
  const stuck = shops
    .filter((s) => !s.lastBillAt && now - s.createdAt.getTime() > day && now - s.createdAt.getTime() < 21 * day)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const noPhone = shops.filter((s) => !s.phone && !s.owner?.phone).slice(0, 20);

  type P = { shop: ShopRow; fails: number; slow: number; last: Date; error: string | null; device: string | null };
  const pm = new Map<string, P>();
  for (const l of printLogs) {
    const s = byId.get(l.businessId);
    if (!s) continue;
    const m = (l.metadata ?? {}) as { ok?: boolean; error?: string; deviceName?: string };
    const x = pm.get(l.businessId) ?? { shop: s, fails: 0, slow: 0, last: l.createdAt, error: null, device: null };
    if (m.ok) x.slow += 1;
    else x.fails += 1;
    if (!x.error && m.error) x.error = m.error;
    if (!x.device && m.deviceName) x.device = m.deviceName;
    pm.set(l.businessId, x);
  }
  const printing = [...pm.values()].sort((a, b) => b.fails - a.fails || b.slow - a.slow);
  const lowRatings = ratings.filter((r) => Number((r.metadata as { stars?: number } | null)?.stars ?? 5) <= 3);

  const wa = (s: ShopRow) => {
    const p = (s.phone ?? s.owner?.phone ?? "").replace(/\D/g, "");
    return p ? `https://wa.me/${p.length === 10 ? `91${p}` : p}` : null;
  };
  const Contact = ({ s }: { s: ShopRow }) => {
    const link = wa(s);
    return link ? <a href={link} target="_blank" rel="noopener" className="adm-btn wa" style={{ height: 32, padding: "0 10px" }}><MessageCircle /> WhatsApp</a> : <span className="muted">no mobile</span>;
  };

  return (
    <Page>
      <PageHeader title="Support center" subtitle="Shops that need a call or a fix — work top to bottom." />

      <div className="adm-kpis" style={{ marginBottom: 16 }}>
        <Kpi icon={AlertTriangle} label="Paying shops going quiet" value={risk.length} sub="no bill in 3+ days" href="#risk" />
        <Kpi icon={Printer} label="Printer trouble (7 days)" value={printing.length} sub={`${printLogs.length} problem reports`} href="#printing" />
        <Kpi icon={Clock3} label="Trials ending ≤ 7 days" value={trials.length} href="#trials" />
        <Kpi icon={Sprout} label="New shops, no bill yet" value={stuck.length} sub="joined in last 3 weeks" href="#stuck" />
      </div>

      <div className="adm-stack">
        <section id="risk">
          <Card title="Paying / trial shops going quiet" subtitle="They pay (or are about to) but stopped billing. Call first." flush>
            <div className="adm-tw">
              <table className="adm-table" style={{ minWidth: 820 }}>
                <thead><tr><th>Shop</th><th>Plan</th><th>Last bill</th><th className="r">Prev 7 days</th><th>Health</th><th>Owner</th><th></th></tr></thead>
                <tbody>
                  {risk.length === 0 && <tr><td colSpan={7} className="adm-empty">Every paying shop billed in the last 3 days.</td></tr>}
                  {risk.map((s) => (
                    <tr key={s.id}>
                      <td><ShopCell id={s.id} name={s.name} sub={s.city ?? undefined} /></td>
                      <td><Badge tone={PLAN_TONE[s.plan.kind]}>{s.plan.name}</Badge></td>
                      <td><b>{ago(s.lastBillAt, now)}</b></td>
                      <td className="r num">{s.pw} bills · {inr(s.pwSales)}</td>
                      <td><Health score={s.health} /></td>
                      <td>{s.owner?.name ?? "—"}<div className="muted">{s.owner?.phone ?? s.phone ?? ""}</div></td>
                      <td><Contact s={s} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </section>

        <section id="printing">
          <Card title="Printer trouble" subtitle="Failed, slow (8s+) or retried prints reported by the app in the last 7 days" flush>
            <div className="adm-tw">
              <table className="adm-table" style={{ minWidth: 820 }}>
                <thead><tr><th>Shop</th><th className="r">Failed</th><th className="r">Slow</th><th>Printer</th><th>Last error</th><th>Last report</th><th></th></tr></thead>
                <tbody>
                  {printing.length === 0 && <tr><td colSpan={7} className="adm-empty">No printing problems this week.</td></tr>}
                  {printing.map((p) => (
                    <tr key={p.shop.id}>
                      <td><ShopCell id={p.shop.id} name={p.shop.name} sub={p.shop.city ?? undefined} /></td>
                      <td className="r num">{p.fails ? <Badge tone="red">{p.fails}</Badge> : 0}</td>
                      <td className="r num">{p.slow ? <Badge tone="amber">{p.slow}</Badge> : 0}</td>
                      <td>{p.device ?? p.shop.printer?.bluetooth ?? "—"}<div className="muted">{p.shop.printer?.paper ? `${p.shop.printer.paper} mm` : ""}{p.shop.printer?.billLanguage && p.shop.printer.billLanguage !== "en" ? ` · ${p.shop.printer.billLanguage} bill (picture)` : ""}</div></td>
                      <td className="muted" style={{ maxWidth: 260 }}>{p.error ?? "—"}</td>
                      <td style={{ whiteSpace: "nowrap" }}>{ago(p.last, now)}</td>
                      <td><Link href={`/admin/shops/${p.shop.id}?tab=setup`} className="adm-btn" style={{ height: 32, padding: "0 10px" }}><Printer /> Setup</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </section>

        <div className="adm-grid adm-g2">
          <section id="trials">
            <Card title="Trials ending soon" subtitle="Pitch the paid plan before it ends">
              {trials.length === 0 ? <p className="adm-empty">No trials end this week.</p> : (
                <ul className="adm-list">
                  {trials.map((s) => (
                    <li key={s.id}>
                      <Link href={`/admin/shops/${s.id}`} className="grow"><b>{s.name}</b><small>{s.w} bills this week · health {s.health}</small></Link>
                      <Badge tone="blue">{s.plan.endDate ? `ends in ${Math.max(0, Math.ceil((s.plan.endDate.getTime() - now) / day))} d` : "—"}</Badge>
                      <Contact s={s} />
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </section>
          <section id="stuck">
            <Card title="Signed up, never billed" subtitle="Help them add products and print the first bill">
              {stuck.length === 0 ? <p className="adm-empty">Every new shop has made a bill.</p> : (
                <ul className="adm-list">
                  {stuck.map((s) => (
                    <li key={s.id}>
                      <Link href={`/admin/shops/${s.id}`} className="grow"><b>{s.name}</b><small>joined {ago(s.createdAt, now)} · {s.products} products · {s.printer?.bluetooth ? "has printer" : "no printer"}</small></Link>
                      <Contact s={s} />
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </section>
        </div>

        <div className="adm-grid adm-g2">
          <Card title={<span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}><Star style={{ width: 16, height: 16, color: "#eab308" }} /> Low ratings (30 days)</span>} subtitle="3 stars or less — find out what went wrong">
            {lowRatings.length === 0 ? <p className="adm-empty">No low ratings.</p> : (
              <ul className="adm-list">
                {lowRatings.map((r) => {
                  const s = byId.get(r.businessId);
                  const stars = Number((r.metadata as { stars?: number } | null)?.stars ?? 0);
                  return (
                    <li key={r.id}>
                      <Link href={`/admin/shops/${r.businessId}`} className="grow"><b>{s?.name ?? "Shop"}</b><small>{r.staff?.user?.name ?? ""} · {ago(r.createdAt, now)}</small></Link>
                      <span style={{ color: "#eab308", fontWeight: 800 }}>{[1, 2, 3, 4, 5].map((n) => <Star key={n} className="inline h-3.5 w-3.5" style={{ fill: n <= stars ? "#eab308" : "none" }} aria-hidden />)}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
          <Card title={<span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}><CreditCard style={{ width: 16, height: 16 }} /> Failed payments (30 days)</span>} subtitle="They tried to pay — help them finish">
            {failedPays.length === 0 ? <p className="adm-empty">No failed payments.</p> : (
              <ul className="adm-list">
                {failedPays.map((p) => (
                  <li key={p.id}>
                    <Link href={`/admin/shops/${p.businessId}`} className="grow"><b>{byId.get(p.businessId)?.name ?? "Shop"}</b><small>{p.plan.name} · {inr(p.amount / 100)} · {p.failureReason ?? "no reason given"}</small></Link>
                    <span className="adm-meter-v">{ago(p.createdAt, now)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="adm-grid adm-g2">
          <Card title="Free shops slipping away" subtitle="Used Billo well, then stopped 7–30 days ago">
            {slipping.length === 0 ? <p className="adm-empty">Nobody slipping right now.</p> : (
              <ul className="adm-list">
                {slipping.map((s) => (
                  <li key={s.id}>
                    <Link href={`/admin/shops/${s.id}`} className="grow"><b>{s.name}</b><small>{s.allBills} bills total · last {ago(s.lastBillAt, now)}</small></Link>
                    <Contact s={s} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title={<span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}><PhoneOff style={{ width: 16, height: 16 }} /> No mobile number</span>} subtitle="We can't reach these shops on WhatsApp">
            {noPhone.length === 0 ? <p className="adm-empty">Every shop has a mobile number.</p> : (
              <ul className="adm-list">
                {noPhone.map((s) => (
                  <li key={s.id}>
                    <Link href={`/admin/shops/${s.id}`} className="grow"><b>{s.name}</b><small>{s.owner?.email ?? "no email"}</small></Link>
                    <span className="adm-meter-v">{ago(s.createdAt, now)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </Page>
  );
}
