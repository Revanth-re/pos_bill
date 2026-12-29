import { nowMs } from "@/lib/time";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { isBilloAdmin } from "@/lib/admin";
import { Search, Users as UsersIcon, Crown, UserCog, ChefHat } from "lucide-react";
import { fmtIST } from "@/components/admin/AdminNav";
import { ResetRequests } from "@/components/admin/ResetRequests";
import { shownEmail } from "@/lib/auth/identity";
import { Page, PageHeader, Card, Kpi, Badge, Pills, Avatar, ago } from "@/components/admin/ui";

export const dynamic = "force-dynamic";

/** Every login on Billo (owners, managers, cashiers, kitchen) with their shop. Billo team only. */
export default async function AdminUsersPage({ searchParams }: { searchParams: Promise<{ q?: string; role?: string }> }) {
  const session = await requireSession();
  if (!isBilloAdmin(session.email)) notFound();
  const { q = "", role = "" } = await searchParams;
  const term = q.trim();
  const roles = ["OWNER", "MANAGER", "CASHIER", "KITCHEN"] as const;
  const roleFilter = roles.includes(role as (typeof roles)[number]) ? (role as (typeof roles)[number]) : undefined;

  const [users, counts] = await Promise.all([
    prisma.user.findMany({
      where: {
        ...(term
          ? { OR: [{ name: { contains: term, mode: "insensitive" } }, { email: { contains: term, mode: "insensitive" } }, { phone: { contains: term } }] }
          : {}),
        ...(roleFilter ? { staff: { some: { role: roleFilter } } } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 500,
      select: {
        id: true, name: true, email: true, phone: true, createdAt: true,
        staff: { select: { role: true, status: true, lastSeenAt: true, business: { select: { id: true, name: true } } } },
      },
    }),
    prisma.staff.groupBy({ by: ["role"], _count: { _all: true } }),
  ]);
  const total = await prisma.user.count();
  const c = (r: string) => counts.find((x) => x.role === r)?._count._all ?? 0;

  const now = nowMs();
  const roleLink = (r: string) => `/admin/users?${new URLSearchParams({ ...(term ? { q: term } : {}), ...(r ? { role: r } : {}) })}`;
  return (
    <Page>
      <PageHeader title="Users" subtitle={`Every login on Billo — ${total} people across owners, managers, cashiers and kitchen`} />
      <ResetRequests />
      <div className="adm-kpis" style={{ marginBottom: 16 }}>
        <Kpi icon={UsersIcon} label="All logins" value={total} />
        <Kpi icon={Crown} label="Owners" value={c("OWNER")} href={roleLink("OWNER")} />
        <Kpi icon={UserCog} label="Managers + cashiers" value={c("MANAGER") + c("CASHIER")} sub={`${c("MANAGER")} managers · ${c("CASHIER")} cashiers`} href={roleLink("CASHIER")} />
        <Kpi icon={ChefHat} label="Kitchen" value={c("KITCHEN")} href={roleLink("KITCHEN")} />
      </div>

      <Card flush>
        <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 12, borderBottom: "1px solid var(--a-line)" }}>
          <form action="/admin/users" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {roleFilter && <input type="hidden" name="role" value={roleFilter} />}
            <label className="adm-search">
              <Search />
              <input name="q" defaultValue={term} placeholder="Search name, email or mobile" aria-label="Search users" className="adm-input" />
            </label>
            <button type="submit" className="adm-btn primary">Search</button>
          </form>
          <Pills items={[{ href: roleLink(""), label: "All roles", on: !roleFilter }, ...roles.map((r) => ({ href: roleLink(r), label: r[0] + r.slice(1).toLowerCase(), count: c(r), on: roleFilter === r }))]} />
        </div>
        <div className="adm-tw">
          <table className="adm-table" style={{ minWidth: 820 }}>
            <thead><tr><th>Person</th><th>Mobile</th><th>Shop · role</th><th>Last seen</th><th>Joined</th></tr></thead>
            <tbody>
              {users.length === 0 && <tr><td colSpan={5} className="adm-empty">No users found.</td></tr>}
              {users.map((u) => (
                <tr key={u.id}>
                  <td>
                    <span className="adm-shop"><Avatar name={u.name} /><span style={{ minWidth: 0 }}><b>{u.name}</b><small>{shownEmail(u.email) || "No email (mobile login)"}</small></span></span>
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>{u.phone ?? <Badge tone="red">missing</Badge>}</td>
                  <td>
                    {u.staff.length === 0 ? <span className="muted">No shop</span> : u.staff.map((s) => (
                      <div key={s.business.id} style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", margin: "2px 0" }}>
                        <Link href={`/admin/shops/${s.business.id}`} className="adm-card-link">{s.business.name}</Link>
                        <Badge tone={s.role === "OWNER" ? "violet" : s.role === "KITCHEN" ? "amber" : "teal"}>{s.role.toLowerCase()}</Badge>
                        {s.status !== "ACTIVE" && <Badge tone="gray">{s.status.toLowerCase()}</Badge>}
                      </div>
                    ))}
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>{lastSeen(u.staff, now)}</td>
                  <td style={{ whiteSpace: "nowrap" }}>{fmtIST(u.createdAt, false)}<div className="muted">{ago(u.createdAt, now)}</div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {users.length === 500 && <p className="adm-foot" style={{ padding: "0 14px 14px" }}>Showing the newest 500 — search to narrow down.</p>}
      </Card>
    </Page>
  );
}

/** Most recent time any of this person's logins had Billo open; "Online" within 2 minutes. */
function lastSeen(staff: { lastSeenAt: Date | null }[], now: number) {
  const t = Math.max(0, ...staff.map((s) => s.lastSeenAt?.getTime() ?? 0));
  if (!t) return <span className="muted">Never</span>;
  if (now - t < 2 * 60_000) return <span className="adm-live" style={{ fontWeight: 800, color: "var(--a-good)" }}><i /> Online</span>;
  return <>{ago(new Date(t), now)}<div className="muted">{fmtIST(new Date(t))}</div></>;
}
