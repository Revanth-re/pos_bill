import Link from "next/link";
import { Check, ChevronRight, X } from "lucide-react";

/** Building blocks for the Billo admin console (styles in admin.css). Server-safe — no hooks. */

export function Page({ children }: { children: React.ReactNode }) {
  return <div className="adm-page">{children}</div>;
}

export function PageHeader({
  title,
  subtitle,
  crumbs,
  actions,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  crumbs?: { href?: string; label: string }[];
  actions?: React.ReactNode;
}) {
  return (
    <div className="adm-head">
      <div style={{ minWidth: 0 }}>
        {crumbs && (
          <div className="adm-crumb">
            {crumbs.map((c, i) => (
              <span key={i} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                {i > 0 && <ChevronRight style={{ width: 13, height: 13 }} />}
                {c.href ? <Link href={c.href}>{c.label}</Link> : <span>{c.label}</span>}
              </span>
            ))}
          </div>
        )}
        <h1 className="adm-h1">{title}</h1>
        {subtitle && <p className="adm-sub">{subtitle}</p>}
      </div>
      {actions && <div className="adm-actions">{actions}</div>}
    </div>
  );
}

export function Card({
  title,
  subtitle,
  action,
  children,
  flush,
  style,
}: {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  flush?: boolean;
  style?: React.CSSProperties;
}) {
  return (
    <section className="adm-card" style={style}>
      {(title || action) && (
        <div className="adm-card-h">
          <div style={{ minWidth: 0 }}>
            {title && <h2>{title}</h2>}
            {subtitle && <p>{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {flush ? <div style={{ marginTop: title ? 12 : 0 }}>{children}</div> : <div className="adm-card-b">{children}</div>}
    </section>
  );
}

export type Tone = "green" | "amber" | "red" | "blue" | "violet" | "teal" | "gray";
export function Badge({ tone = "gray", dot, children }: { tone?: Tone; dot?: boolean; children: React.ReactNode }) {
  return (
    <span className={`adm-badge ${tone}`}>
      {dot && <i />}
      {children}
    </span>
  );
}

export function Delta({ now, before }: { now: number; before: number }) {
  if (!before && !now) return <span className="adm-delta flat">—</span>;
  if (!before) return <span className="adm-delta up">new</span>;
  const pct = Math.round(((now - before) / before) * 100);
  const cls = pct > 0 ? "up" : pct < 0 ? "down" : "flat";
  return <span className={`adm-delta ${cls}`}>{pct > 0 ? "▲" : pct < 0 ? "▼" : ""} {Math.abs(pct)}%</span>;
}

export function Sparkline({ values, color = "#0f766e" }: { values: number[]; color?: string }) {
  if (values.length < 2) return null;
  const max = Math.max(1, ...values);
  const w = 100;
  const h = 30;
  const step = w / (values.length - 1);
  const pts = values.map((v, i) => `${(i * step).toFixed(2)},${(h - 2 - (v / max) * (h - 4)).toFixed(2)}`);
  return (
    <svg className="adm-spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden>
      <polygon points={`0,${h} ${pts.join(" ")} ${w},${h}`} fill={color} opacity={0.08} />
      <polyline points={pts.join(" ")} fill="none" stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

export function Kpi({
  label,
  value,
  sub,
  delta,
  spark,
  icon: Icon,
  href,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  delta?: { now: number; before: number };
  spark?: number[];
  icon?: React.ComponentType<{ className?: string }>;
  href?: string;
}) {
  const body = (
    <>
      <span className="adm-kpi-l">
        {Icon && <Icon />}
        {label}
      </span>
      <span className="adm-kpi-v">{value}</span>
      {(sub || delta) && (
        <span className="adm-kpi-s">
          {delta && <Delta now={delta.now} before={delta.before} />}
          {sub}
        </span>
      )}
      {spark && <Sparkline values={spark} />}
    </>
  );
  return href ? (
    <Link href={href} className="adm-card adm-kpi" style={{ textDecoration: "none", color: "inherit" }}>
      {body}
    </Link>
  ) : (
    <div className="adm-card adm-kpi">{body}</div>
  );
}

/** Column chart with a hover tooltip on every bar. `highlightLast` tints today. */
export function Bars({
  data,
  format = (n) => String(n),
  small,
  highlightLast = true,
  first,
  last = "Today",
}: {
  data: { label: string; value: number; extra?: string }[];
  format?: (n: number) => string;
  small?: boolean;
  highlightLast?: boolean;
  first?: string;
  last?: string;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div>
      <div className={`adm-bars${small ? " sm" : ""}`} role="img" aria-label="Bar chart">
        <div className="adm-grid-l" style={{ top: 8 }}>
          <span>{format(max)}</span>
        </div>
        <div className="adm-grid-l" style={{ top: "54%" }} />
        {data.map((d, i) => (
          <div key={d.label + i} className={`adm-barc${highlightLast && i === data.length - 1 ? " today" : ""}`}>
            <div className="adm-bar" style={{ height: `${d.value ? Math.max(2, (d.value / max) * 100) : 0}%` }} />
            <span className="adm-tip">
              <b>{format(d.value)}</b>
              {d.label}
              {d.extra ? ` · ${d.extra}` : ""}
            </span>
          </div>
        ))}
      </div>
      <div className="adm-axis">
        <span>{first ?? data[0]?.label}</span>
        <span>{last}</span>
      </div>
    </div>
  );
}

export function Meter({ label, value, total, right, color }: { label: React.ReactNode; value: number; total: number; right?: React.ReactNode; color?: string }) {
  const pct = total ? Math.round((value / total) * 100) : 0;
  return (
    <div className="adm-meter">
      <span className="adm-meter-l">{label}</span>
      <span className="adm-meter-v">{right ?? `${value} · ${pct}%`}</span>
      <div className="adm-meter-t">
        <div style={{ width: `${pct}%`, background: color }} />
      </div>
    </div>
  );
}

export function Funnel({ steps }: { steps: { label: string; value: number }[] }) {
  const top = Math.max(1, steps[0]?.value ?? 1);
  return (
    <div>
      {steps.map((s, i) => {
        const pct = Math.round((s.value / top) * 100);
        const prev = i > 0 ? steps[i - 1].value : 0;
        return (
          <div key={s.label} className="adm-funnel-row">
            <span className="l">{s.label}</span>
            <span className="t">
              <div style={{ width: `${Math.max(s.value ? 3 : 0, pct)}%` }} />
            </span>
            <span className="v">
              {s.value}
              <small title="Share of sign-ups · conversion from the step above">{i === 0 ? "of sign-ups" : `${pct}% · step ${prev ? Math.round((s.value / prev) * 100) : 0}%`}</small>
            </span>
          </div>
        );
      })}
    </div>
  );
}

const AV_COLORS = [
  ["#e6f4f2", "#0f766e"],
  ["#dbeafe", "#1d4ed8"],
  ["#ede9fe", "#6d28d9"],
  ["#fef3c7", "#b45309"],
  ["#fce7f3", "#be185d"],
  ["#dcfce7", "#15803d"],
];
export function Avatar({ name, size }: { name: string; size?: number }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const [bg, fg] = AV_COLORS[h % AV_COLORS.length];
  return (
    <span className="adm-av" style={{ background: bg, color: fg, ...(size ? { width: size, height: size } : {}) }}>
      {initials}
    </span>
  );
}

export function ShopCell({ id, name, sub }: { id: string; name: string; sub?: string }) {
  return (
    <Link href={`/admin/shops/${id}`} className="adm-shop">
      <Avatar name={name} />
      <span style={{ minWidth: 0 }}>
        <b>{name}</b>
        {sub && <small>{sub}</small>}
      </span>
    </Link>
  );
}

export function Health({ score }: { score: number }) {
  const color = score >= 70 ? "#16a34a" : score >= 40 ? "#d97706" : "#dc2626";
  return (
    <span className="adm-health" title="Health score: activity, consistency, setup and printing">
      <span className="adm-health-bar">
        <div style={{ width: `${score}%`, background: color }} />
      </span>
      <b style={{ color }}>{score}</b>
    </span>
  );
}

export function CheckRow({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <div className={`adm-check ${ok ? "ok" : "no"}`}>
      <span className="dot">{ok ? <Check /> : <X />}</span>
      <span>{children}</span>
    </div>
  );
}

export function Pills({ items }: { items: { href: string; label: string; count?: number; on?: boolean }[] }) {
  return (
    <div className="adm-pills">
      {items.map((p) => (
        <Link key={p.href} href={p.href} className={`adm-pill${p.on ? " on" : ""}`}>
          {p.label}
          {p.count !== undefined && <span>{p.count}</span>}
        </Link>
      ))}
    </div>
  );
}

export const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
export const inrShort = (n: number) =>
  n >= 1e7 ? `₹${(n / 1e7).toFixed(1)}Cr` : n >= 1e5 ? `₹${(n / 1e5).toFixed(1)}L` : n >= 1e3 ? `₹${(n / 1e3).toFixed(1)}k` : `₹${Math.round(n)}`;

export function ago(d?: Date | null, now = Date.now()): string {
  if (!d) return "—";
  const s = Math.max(0, Math.round((now - d.getTime()) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const days = Math.round(h / 24);
  if (days < 30) return `${days} d ago`;
  const mo = Math.round(days / 30);
  return mo < 12 ? `${mo} mo ago` : `${Math.round(mo / 12)} y ago`;
}
