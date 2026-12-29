import { notFound } from "next/navigation";
import Link from "next/link";
import { Store, Zap, ReceiptText, IndianRupee, CalendarCheck, Crown, Smartphone, Star, AlertTriangle, Printer, Clock3, ChevronRight } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { isBilloAdmin } from "@/lib/admin";
import { nowMs } from "@/lib/time";
import { loadFleet, STAGE_TONE, PLAN_TONE, dayLabel, type Stage } from "@/lib/admin/fleet";
import { LANGUAGES } from "@/lib/i18n/translations";
import { ResetRequests } from "@/components/admin/ResetRequests";
import { Page, PageHeader, Card, Kpi, Bars, Meter, Funnel, Badge, ShopCell, Health, inr, inrShort, ago } from "@/components/admin/ui";

export const dynamic = "force-dynamic";

/** Billo team home: how the whole business is doing today, where shops drop off, and what needs attention. */
export default async function AdminOverviewPage() {
  const session = await requireSession();
  if (!isBilloAdmin(session.email)) notFound();

  const [fleet, udhaari, expenseShops, tiffinShops] = await Promise.all([
    loadFleet(),
    prisma.customer.groupBy({ by: ["businessId"], where: { outstandingBalance: { gt: 0 } } }),
    prisma.expense.groupBy({ by: ["businessId"] }),
    prisma.tiffinPlan.groupBy({ by: ["businessId"] }),
  ]);
  const { shops, daily, online } = fleet;
  const now = nowMs();
  const n = shops.length || 1;

  const last = daily[daily.length - 1];
  const yesterday = daily[daily.length - 2];
  const week = daily.slice(-7);
  const prevWeek = daily.slice(-14, -7);
  const sum = (arr: typeof daily, k: "bills" | "sales" | "signups") => arr.reduce((a, d) => a + d[k], 0);
  const wau = shops.filter((s) => s.days7 > 0).length;
  const prevWau = shops.filter((s) => s.pw > 0).length;
  const newWeek = sum(week, "signups");
  const paid = shops.filter((s) => s.plan.kind === "Paid").length;
  const trial = shops.filter((s) => s.plan.kind === "Trial").length;
  const installed = shops.filter((s) => s.devices > 0).length;

  // Attention
  const atRisk = shops.filter((s) => (s.plan.kind === "Paid" || s.plan.kind === "Trial") && s.lastBillAt && now - s.lastBillAt.getTime() > 3 * 86_400_000);
  const printing = shops.filter((s) => s.printFails7 >= 2);
  const trialsEnding = shops.filter((s) => s.plan.kind === "Trial" && s.plan.endDate && s.plan.endDate.getTime() - now < 7 * 86_400_000);
  const stuck = shops.filter((s) => !s.lastBillAt && now - s.createdAt.getTime() > 86_400_000 && now - s.createdAt.getTime() < 14 * 86_400_000);

  // Funnel
  const funnel = [
    { label: "Signed up", value: shops.length },
    { label: "Added products", value: shops.filter((s) => s.products > 0).length },
    { label: "First bill", value: shops.filter((s) => s.allBills > 0).length },
    { label: "Used 3+ days / wk", value: shops.filter((s) => s.days7 >= 3).length },
    { label: "Installed app", value: shops.filter((s) => s.allBills > 0 && s.devices > 0).length },
    { label: "Paying", value: paid },
  ];

  const stages: Stage[] = ["Active today", "This week", "Slipping", "Inactive", "Onboarding"];
  const stageCount = (st: Stage) => shops.filter((s) => s.stage === st).length;
  const stageColor: Record<Stage, string> = { "Active today": "#16a34a", "This week": "#0f766e", Slipping: "#d97706", Inactive: "#dc2626", Onboarding: "#2563eb" };

  const langs = new Map<string, number>();
  for (const s of shops) langs.set(s.language, (langs.get(s.language) ?? 0) + 1);
  const models = new Map<string, number>();
  for (const s of shops) if (s.printer?.bluetooth) models.set(s.printer.bluetooth, (models.get(s.printer.bluetooth) ?? 0) + 1);

  const adoption = [
    { label: "Bluetooth printer connected", v: shops.filter((s) => s.printer?.bluetooth).length },
    { label: "App installed", v: installed },
    { label: "More than one login (staff)", v: shops.filter((s) => s.staff > 1).length },
    { label: "Udhaari (credit) in use", v: udhaari.length },
    { label: "Expenses tracked", v: expenseShops.length },
    { label: "GST billing", v: shops.filter((s) => s.gst).length },
    { label: "Logo on bill", v: shops.filter((s) => s.printer?.logo).length },
    { label: "Regional bill language", v: shops.filter((s) => s.printer?.billLanguage && s.printer.billLanguage !== "en").length },
    { label: "Kitchen screen", v: shops.filter((s) => s.kitchenEnabled).length },
    { label: "Tiffin subscriptions", v: tiffinShops.length },
  ].sort((a, b) => b.v - a.v);

  const top = [...shops].filter((s) => s.wSales > 0).sort((a, b) => b.wSales - a.wSales).slice(0, 8);
  const newest = shops.slice(0, 6);
  const hour = new Date(now + 330 * 60_000).getUTCHours();
  const hello = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return (
    <Page>
      <PageHeader
        title={`${hello}, ${session.name.split(" ")[0]}`}
        subtitle={`Here's how Billo is doing right now · ${new Date(now).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" })}`}
        actions={
          <>
            <Link href="/admin/support" className="adm-btn"><AlertTriangle /> Support center</Link>
            <Link href="/admin/printers" className="adm-btn"><Printer /> Printers</Link>
            <Link href="/admin/shops" className="adm-btn primary"><Store /> All shops</Link>
          </>
        }
      />

      <ResetRequests />

      {(atRisk.length > 0 || printing.length > 0 || trialsEnding.length > 0 || stuck.length > 0) && (
        <div className="adm-grid adm-g2" style={{ marginBottom: 16 }}>
          {atRisk.length > 0 && (
            <div className="adm-alert red"><AlertTriangle /><span><b>{atRisk.length} paying / trial shop{atRisk.length > 1 ? "s" : ""}</b> {atRisk.length > 1 ? "haven't" : "hasn't"} billed in 3+ days — call before they churn. <Link href="/admin/support#risk">See list <ChevronRight className="inline h-4 w-4 shrink-0 align-[-3px]" strokeWidth={3} aria-hidden /></Link></span></div>
          )}
          {printing.length > 0 && (
            <div className="adm-alert amber"><Printer /><span><b>{printing.length} shop{printing.length > 1 ? "s" : ""}</b> had printer failures this week. <Link href="/admin/support#printing">Fix now <ChevronRight className="inline h-4 w-4 shrink-0 align-[-3px]" strokeWidth={3} aria-hidden /></Link></span></div>
          )}
          {trialsEnding.length > 0 && (
            <div className="adm-alert blue"><Clock3 /><span><b>{trialsEnding.length} free trial{trialsEnding.length > 1 ? "s" : ""}</b> {trialsEnding.length > 1 ? "end" : "ends"} within 7 days — good time to pitch the paid plan. <Link href="/admin/support#trials">See shops <ChevronRight className="inline h-4 w-4 shrink-0 align-[-3px]" strokeWidth={3} aria-hidden /></Link></span></div>
          )}
          {stuck.length > 0 && (
            <div className="adm-alert amber"><Store /><span><b>{stuck.length} new shop{stuck.length > 1 ? "s" : ""}</b> signed up but never made a bill. <Link href="/admin/support#stuck">Help them start <ChevronRight className="inline h-4 w-4 shrink-0 align-[-3px]" strokeWidth={3} aria-hidden /></Link></span></div>
          )}
        </div>
      )}

      <div className="adm-kpis">
        <Kpi icon={Store} label="Total shops" value={shops.length} delta={{ now: newWeek, before: sum(prevWeek, "signups") }} sub={`+${newWeek} this week`} spark={daily.map((d) => d.signups)} href="/admin/shops" />
        <Kpi icon={Zap} label="Active today" value={last?.active ?? 0} delta={{ now: last?.active ?? 0, before: yesterday?.active ?? 0 }} sub={`of ${shops.length} · vs yesterday`} spark={daily.map((d) => d.active)} href="/admin/shops?stage=today" />
        <Kpi icon={ReceiptText} label="Bills today" value={(last?.bills ?? 0).toLocaleString("en-IN")} delta={{ now: last?.bills ?? 0, before: yesterday?.bills ?? 0 }} sub="vs yesterday" spark={daily.map((d) => d.bills)} />
        <Kpi icon={IndianRupee} label="Billed through Billo today" value={inrShort(last?.sales ?? 0)} delta={{ now: last?.sales ?? 0, before: yesterday?.sales ?? 0 }} sub="vs yesterday" spark={daily.map((d) => d.sales)} />
        <Kpi icon={CalendarCheck} label="Weekly active shops" value={wau} delta={{ now: wau, before: prevWau }} sub={`${Math.round((wau / n) * 100)}% of all shops`} />
        <Kpi icon={Crown} label="MRR" value={inr(fleet.mrr)} sub={`${paid} paid · ${trial} on trial`} href="/admin/subscriptions" />
        <Kpi icon={Smartphone} label="App installed" value={installed} sub={`${Math.round((installed / n) * 100)}% of shops · ${shops.reduce((a, s) => a + s.play, 0)} via Play Store`} />
        <Kpi icon={Star} label="App rating" value={fleet.ratings.count ? `${fleet.ratings.avg.toFixed(1)} / 5` : "—"} sub={`${fleet.ratings.count} ratings`} />
      </div>

      <div className="adm-grid adm-g21" style={{ marginTop: 16 }}>
        <Card title="Bills per day" subtitle={`Last 30 days · ${sum(daily, "bills").toLocaleString("en-IN")} bills · ${inr(sum(daily, "sales"))} billed`}>
          <Bars data={daily.map((d) => ({ label: dayLabel(d.key), value: d.bills, extra: `${d.active} shops · ${inr(d.sales)}` }))} format={(v) => `${v.toLocaleString("en-IN")} bills`} first={dayLabel(daily[0]?.key ?? "")} />
        </Card>
        <Card
          title={<span className="adm-live"><i /> Online now · {online.length}</span>}
          subtitle={`${fleet.active15} people in the last 15 min`}
        >
          {online.length === 0 ? (
            <p className="adm-empty" style={{ padding: "18px 0" }}>Nobody has Billo open right now.</p>
          ) : (
            <ul className="adm-list" style={{ maxHeight: 236, overflowY: "auto" }}>
              {online.slice(0, 12).map((o) => (
                <li key={o.id}>
                  <Link href={`/admin/shops/${o.businessId}`} className="grow">
                    <b>{o.businessName}</b>
                    <small>{o.name} · {o.role.toLowerCase()}{o.lastSeenPath ? ` · on ${o.lastSeenPath}` : ""}</small>
                  </Link>
                  <span className="adm-meter-v">{ago(o.lastSeenAt, now)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="adm-grid adm-g21" style={{ marginTop: 16 }}>
        <Card title="Activation funnel" subtitle="Where new shops drop off — from sign-up to paying">
          <Funnel steps={funnel} />
        </Card>
        <Card title="Shop status" subtitle="Based on their last bill">
          {stages.map((st) => (
            <Meter key={st} label={<Badge tone={STAGE_TONE[st]} dot>{st}</Badge>} value={stageCount(st)} total={shops.length} color={stageColor[st]} />
          ))}
          <div style={{ borderTop: "1px solid var(--a-line-2)", marginTop: 16, paddingTop: 14 }}>
            <p className="adm-kpi-l" style={{ marginBottom: 10 }}>Plans</p>
            <div className="adm-chips">
              {(["Paid", "Trial", "Free", "Expired"] as const).map((k) => (
                <Badge key={k} tone={PLAN_TONE[k]}>{k} · {shops.filter((s) => s.plan.kind === k).length}</Badge>
              ))}
            </div>
          </div>
        </Card>
      </div>

      <div className="adm-grid adm-g3" style={{ marginTop: 16 }}>
        <Card title="Feature adoption" subtitle="Share of all shops using each feature">
          {adoption.map((a) => <Meter key={a.label} label={a.label} value={a.v} total={shops.length} />)}
        </Card>
        <Card title="App language" subtitle="What staff see the app in">
          {[...langs.entries()].sort((a, b) => b[1] - a[1]).map(([code, c]) => (
            <Meter key={code} label={LANGUAGES.find((l) => l.code === code)?.label ?? code} value={c} total={shops.length} color="#6d28d9" />
          ))}
        </Card>
        <Card title="Printer models" subtitle="Bluetooth name of each shop's printer">
          {models.size === 0 ? (
            <p className="adm-empty">No Bluetooth printers connected yet.</p>
          ) : (
            [...models.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([m, c]) => (
              <Meter key={m} label={m} value={c} total={[...models.values()].reduce((a, x) => a + x, 0)} color="#1d4ed8" />
            ))
          )}
        </Card>
      </div>

      <div className="adm-grid adm-g21" style={{ marginTop: 16 }}>
        <Card title="Top shops this week" subtitle="By amount billed in the last 7 days" action={<Link href="/admin/shops?sort=week" className="adm-card-link">All shops <ChevronRight className="inline h-4 w-4 shrink-0 align-[-3px]" strokeWidth={3} aria-hidden /></Link>} flush>
          <div className="adm-tw">
            <table className="adm-table" style={{ minWidth: 560 }}>
              <thead><tr><th>Shop</th><th className="r">Bills</th><th className="r">Billed</th><th>Trend</th><th>Health</th></tr></thead>
              <tbody>
                {top.length === 0 && <tr><td colSpan={5} className="adm-empty">No bills this week yet.</td></tr>}
                {top.map((s) => (
                  <tr key={s.id}>
                    <td><ShopCell id={s.id} name={s.name} sub={[s.city, s.plan.name].filter(Boolean).join(" · ")} /></td>
                    <td className="r num">{s.w}</td>
                    <td className="r num" style={{ fontWeight: 800 }}>{inr(s.wSales)}</td>
                    <td>{s.pwSales ? <span className={`adm-delta ${s.wSales >= s.pwSales ? "up" : "down"}`}>{s.wSales >= s.pwSales ? "▲" : "▼"} {Math.abs(Math.round(((s.wSales - s.pwSales) / s.pwSales) * 100))}%</span> : <span className="adm-delta up">new</span>}</td>
                    <td><Health score={s.health} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card title="Newest sign-ups" subtitle="Setup progress of the latest shops" action={<Link href="/admin/shops?sort=new" className="adm-card-link">See all</Link>}>
          <ul className="adm-list">
            {newest.map((s) => {
              const steps = [s.products > 0, s.allBills > 0, Boolean(s.printer?.bluetooth), s.devices > 0];
              const done = steps.filter(Boolean).length;
              return (
                <li key={s.id}>
                  <Link href={`/admin/shops/${s.id}`} className="grow">
                    <b>{s.name}</b>
                    <small>{[s.city, ago(s.createdAt, now)].filter(Boolean).join(" · ")}</small>
                  </Link>
                  <Badge tone={done === 4 ? "green" : done >= 2 ? "teal" : "amber"}>{done}/4 set up</Badge>
                </li>
              );
            })}
          </ul>
          <p className="adm-foot" style={{ marginTop: 10 }}>Steps: products · first bill · printer · app installed</p>
        </Card>
      </div>

      <p className="adm-foot">Counts skip cancelled and refunded bills. Days are India time. Health = recent use, days used, app, products, printer and staff.</p>
    </Page>
  );
}
