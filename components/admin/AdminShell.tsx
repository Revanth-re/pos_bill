"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { LayoutDashboard, Store, Users, CreditCard, LifeBuoy, Activity, Megaphone, LogOut, ShieldCheck } from "lucide-react";
import { logoutEverywhere } from "@/lib/auth/deviceData";
import "./admin.css";

type Item = { href: string; label: string; icon: typeof Store; soon?: boolean };
const SECTIONS: { title: string; items: Item[] }[] = [
  { title: "Monitor", items: [
    { href: "/admin", label: "Overview", icon: LayoutDashboard },
    { href: "/admin/shops", label: "Shops", icon: Store },
    { href: "/admin/users", label: "Users", icon: Users },
  ] },
  { title: "Revenue", items: [{ href: "/admin/subscriptions", label: "Subscriptions", icon: CreditCard }] },
  { title: "Support", items: [
    { href: "/admin/support", label: "Support center", icon: LifeBuoy },
    { href: "/admin/activity", label: "Activity log", icon: Activity },
  ] },
  { title: "Engage", items: [{ href: "/admin/messages", label: "Messages", icon: Megaphone, soon: true }] },
];

function isOn(path: string, href: string) {
  if (href === "/admin") return path === "/admin";
  return path === href || path.startsWith(href + "/");
}

/** Frame for Billo team logins: dark sidebar on desktop, scrollable tabs on phones. None of the shop app's menus. */
export function AdminShell({ name, children }: { name: string; children: React.ReactNode }) {
  const path = usePathname() ?? "/admin";
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "B";
  const all = SECTIONS.flatMap((s) => s.items).filter((i) => !i.soon);

  return (
    <div className="adm">
      <div className="adm-shell">
        <aside className="adm-side">
          <Link href="/admin" className="adm-brand" aria-label="Billo admin home">
            <img src="/brand/billo-icon.png" alt="" />
            <span>
              <b>Billo</b>
              <small>Admin console</small>
            </span>
          </Link>
          <nav aria-label="Admin">
            {SECTIONS.map((s) => (
              <div key={s.title}>
                <p className="adm-sec">{s.title}</p>
                {s.items.map((it) =>
                  it.soon ? (
                    <span key={it.href} className="adm-link" style={{ cursor: "default", opacity: 0.7 }}>
                      <it.icon /> {it.label} <span className="soon">SOON</span>
                    </span>
                  ) : (
                    <Link key={it.href} href={it.href} className={`adm-link${isOn(path, it.href) ? " on" : ""}`}>
                      <it.icon /> {it.label}
                    </Link>
                  )
                )}
              </div>
            ))}
          </nav>
          <div className="adm-me">
            <span className="av">{initials}</span>
            <div style={{ minWidth: 0 }}>
              <p>{name}</p>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                <ShieldCheck style={{ width: 12, height: 12 }} /> Billo team
              </span>
            </div>
            <button type="button" onClick={() => logoutEverywhere(signOut)} aria-label="Logout" title="Logout">
              <LogOut style={{ width: 16, height: 16 }} />
            </button>
          </div>
        </aside>

        <div className="adm-main">
          <header className="adm-top">
            <div className="adm-top-row">
              <Link href="/admin" className="adm-brand" style={{ padding: 0 }}>
                <img src="/brand/billo-icon.png" alt="" style={{ width: 30, height: 30 }} />
                <span>
                  <b>Billo</b>
                  <small>Admin console</small>
                </span>
              </Link>
              <button
                type="button"
                onClick={() => logoutEverywhere(signOut)}
                className="adm-btn"
                style={{ background: "rgba(255,255,255,.08)", borderColor: "transparent", color: "#fff", height: 34 }}
              >
                <LogOut /> Logout
              </button>
            </div>
            <nav className="adm-tabs" aria-label="Admin sections">
              {all.map((it) => (
                <Link key={it.href} href={it.href} className={isOn(path, it.href) ? "on" : ""}>
                  {it.label}
                </Link>
              ))}
            </nav>
          </header>
          <main>{children}</main>
        </div>
      </div>
    </div>
  );
}
