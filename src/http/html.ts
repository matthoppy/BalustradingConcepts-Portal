import type { SessionUser } from "./auth";
import { can } from "./permissions";

export function esc(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function money(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return "—";
  return n.toLocaleString("en-NZ", { style: "currency", currency: "NZD" });
}

export function page(title: string, body: string, user: SessionUser | null, notice?: string): string {
  const links: string[] = [];
  if (user) {
    links.push(`<a href="/app">Home</a>`, `<a href="/app/jobs">Jobs</a>`, `<a href="/app/schedule">Schedule</a>`, `<a href="/app/customers">Customers</a>`);
    if (can(user, "costs")) links.push(`<a href="/app/pricebook">Price book</a>`);
    if (can(user, "pricing_rules")) links.push(`<a href="/app/systems">Systems</a>`);
    if (can(user, "settings") || can(user, "invoicing") || can(user, "pricing_rules")) links.push(`<a href="/app/settings">Settings</a>`);
    if (can(user, "staff")) links.push(`<a href="/app/staff">Staff</a>`);
    links.push(`<a href="/app/logout">Log out</a>`);
  }
  const nav = links.length ? `<nav>${links.join("")}</nav>` : "";
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)} · BCL</title>
  <link rel="icon" href="/favicon.ico">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Open+Sans:wght@400;600;700&display=swap" rel="stylesheet">
  <style>
    :root { --ink:#333333; --paper:#f4f5f7; --brand:#1364cd; --brand-dark:#0f4d9f; --line:#d5d8de; --card:#ffffff; --footer:#2b2b2b; }
    * { box-sizing: border-box; }
    body { margin:0; font-family: "Open Sans", system-ui, sans-serif; background:var(--paper); color:var(--ink); line-height:1.45; }
    header { background:#fff; color:var(--ink); border-bottom:1px solid var(--line); }
    header .bar { max-width:1100px; margin:0 auto; padding:0.55rem 1rem; display:flex; flex-wrap:wrap; gap:0.6rem 1rem; align-items:center; justify-content:space-between; }
    header a { color:var(--ink); text-decoration:none; }
    nav a { margin-right:0.85rem; font-weight:600; }
    nav a:hover { color:var(--brand); }
    .logo { height:44px; width:auto; display:block; }
    main { max-width:1100px; margin:0 auto; padding:1rem 1rem 3rem; }
    h1 { font-size:1.45rem; margin:0.2rem 0 0.8rem; }
    h2 { font-size:1.1rem; margin:1.2rem 0 0.4rem; }
    a { color:var(--brand); }
    .card { background:var(--card); border:1px solid var(--line); padding:0.9rem; margin:0 0 0.9rem; }
    fieldset { border:1px solid var(--line); background:var(--card); margin:0 0 1rem; padding:0.8rem 1rem 1rem; }
    legend { font-weight:700; padding:0 0.3rem; color:var(--brand); }
    .grid { display:grid; gap:0.7rem; grid-template-columns:repeat(auto-fit, minmax(180px, 1fr)); }
    .span-2 { grid-column:1 / -1; }
    .check { display:flex; align-items:center; }
    .check label { display:flex; gap:0.45rem; align-items:center; margin:0; }
    .check input { width:auto; }
    label { display:block; font-size:0.82rem; color:#3d4652; margin-bottom:0.2rem; }
    input, select, textarea { font:inherit; width:100%; padding:0.45rem 0.5rem; border:1px solid var(--line); background:white; color:var(--ink); border-radius:0; }
    textarea { min-height:4.5rem; }
    button, .button { display:inline-block; background:var(--brand); color:white; border:0; border-radius:0; padding:0.5rem 0.85rem; text-decoration:none; cursor:pointer; font:inherit; font-weight:600; }
    button:hover, .button:hover { background:var(--brand-dark); }
    button.quiet, .button.quiet { background:var(--brand-dark); }
    button.ghost, .button.ghost { background:transparent; color:var(--brand); border:1px solid var(--brand); }
    table { width:100%; border-collapse:collapse; font-size:0.92rem; background:var(--card); }
    th, td { text-align:left; padding:0.35rem 0.45rem; border-bottom:1px solid var(--line); vertical-align:top; }
    th { font-size:0.78rem; letter-spacing:0.02em; text-transform:uppercase; color:#4c5662; }
    .warn { background:#fde8e8; border-left:4px solid #b42318; padding:0.45rem 0.7rem; margin:0.35rem 0; }
    .info { background:#e8f1fb; border-left:4px solid var(--brand); padding:0.45rem 0.7rem; margin:0.35rem 0; }
    .muted { color:#5c6570; }
    .placeholder { background:#fff6d8; padding:0.45rem 0.7rem; }
    .row { display:flex; flex-wrap:wrap; gap:0.5rem; align-items:center; }
    .status { display:inline-block; padding:0.1rem 0.4rem; border:1px solid var(--line); background:white; font-size:0.82rem; }
    .cal-legend, .cal-key { display:inline-flex; gap:0.4rem; align-items:center; margin-right:0.8rem; }
    .cal-week, .cal-month { display:grid; gap:0.4rem; }
    .cal-week { grid-template-columns:repeat(7, minmax(0, 1fr)); }
    .cal-month { grid-template-columns:repeat(7, minmax(0, 1fr)); }
    .cal-col, .cal-cell, .cal-hour { background:white; border:1px solid var(--line); min-height:5.5rem; padding:0.35rem; }
    .cal-hour { display:grid; grid-template-columns:3.2rem 1fr; min-height:3.2rem; }
    .cal-out { opacity:0.55; }
    .cal-event { display:block; background:#f4f8fd; margin:0.25rem 0; padding:0.25rem 0.35rem; text-decoration:none; color:var(--ink); font-size:0.82rem; }
    .cal-event span { display:block; }
    .mine-card { background:white; border:1px solid var(--line); padding:0.9rem 1rem; margin:0 0 0.7rem; }
    .mine-kind { font-weight:700; margin:0 0 0.3rem; }
    .login-card { max-width:28rem; margin:2rem auto; }
    .login-card img { height:64px; width:auto; margin-bottom:0.6rem; }
    svg.elevation { width:100%; height:auto; background:white; border:1px solid var(--line); }
    pre { white-space:pre-wrap; word-break:break-word; background:white; border:1px solid var(--line); padding:0.7rem; }
    footer.site { background:var(--footer); color:#eee; padding:0.8rem 1rem; font-size:0.85rem; }
    @media (max-width:700px) {
      table { display:block; overflow-x:auto; }
      .cal-week, .cal-month { grid-template-columns:1fr; }
      .mine-card { font-size:1.05rem; }
      .mine-card .button { padding:0.7rem 1rem; }
      nav a { display:inline-block; margin:0.15rem 0.7rem 0.15rem 0; }
      .logo { height:36px; }
      .span-2 { grid-column:auto; }
    }
    @media print {
      header, form, .noprint, footer.site { display:none !important; }
      body, .card, table, fieldset { background:white; }
    }
  </style>
</head>
<body>
  <header><div class="bar"><a href="/app"><img class="logo" src="/brand/logo.png" alt="Balustrading Concepts"></a>${nav}</div></header>
  <main>
    ${notice ? `<div class="warn">${esc(notice)}</div>` : ""}
    ${body}
  </main>
  <footer class="site">Balustrading Concepts</footer>
</body>
</html>`;
}

export const JOB_STATUSES = [
  "lead",
  "measure",
  "quote_sent",
  "accepted",
  "deposit_paid",
  "in_production",
  "installed",
  "invoiced",
  "paid",
  "lost",
  "cancelled",
] as const;

export function statusLabel(status: string): string {
  return status.replaceAll("_", " ");
}
