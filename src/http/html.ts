import type { SessionUser } from "./auth";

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
  const nav = user
    ? `<nav>
        <a href="/app">Jobs</a>
        <a href="/app/customers">Customers</a>
        <a href="/app/pricebook">Price book</a>
        <a href="/app/systems">Systems</a>
        <a href="/app/settings">Settings</a>
        <a href="/app/logout">Log out</a>
      </nav>`
    : "";
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)} · BCL</title>
  <style>
    :root { --ink:#1c2430; --paper:#f4f1eb; --brand:#1e3a4c; --copper:#a24b2a; --line:#d9d2c5; --card:#fffdf8; }
    * { box-sizing: border-box; }
    body { margin:0; font-family: system-ui, sans-serif; background:var(--paper); color:var(--ink); line-height:1.4; }
    header { background:var(--brand); color:#f4f1eb; }
    header .bar { max-width:1100px; margin:0 auto; padding:0.8rem 1rem; display:flex; flex-wrap:wrap; gap:0.6rem 1rem; align-items:center; justify-content:space-between; }
    header a { color:#f4f1eb; text-decoration:none; }
    nav a { margin-right:0.85rem; }
    .brand { font-weight:650; letter-spacing:0.01em; }
    main { max-width:1100px; margin:0 auto; padding:1rem; }
    h1 { font-size:1.45rem; margin:0.2rem 0 0.8rem; }
    h2 { font-size:1.1rem; margin:1.2rem 0 0.4rem; }
    a { color:var(--brand); }
    .card { background:var(--card); border:1px solid var(--line); padding:0.9rem; margin:0 0 0.9rem; }
    .grid { display:grid; gap:0.7rem; grid-template-columns:repeat(auto-fit, minmax(160px, 1fr)); }
    label { display:block; font-size:0.82rem; color:#3d4652; margin-bottom:0.2rem; }
    input, select, textarea { font:inherit; width:100%; padding:0.45rem 0.5rem; border:1px solid var(--line); background:white; color:var(--ink); }
    textarea { min-height:4.5rem; }
    button, .button { display:inline-block; background:var(--copper); color:white; border:0; padding:0.5rem 0.85rem; text-decoration:none; cursor:pointer; font:inherit; }
    button.quiet, .button.quiet { background:var(--brand); }
    button.ghost, .button.ghost { background:transparent; color:var(--brand); border:1px solid var(--brand); }
    table { width:100%; border-collapse:collapse; font-size:0.92rem; background:var(--card); }
    th, td { text-align:left; padding:0.35rem 0.45rem; border-bottom:1px solid var(--line); vertical-align:top; }
    th { font-size:0.78rem; letter-spacing:0.02em; text-transform:uppercase; color:#4c5662; }
    .warn { background:#f6e4d8; border-left:4px solid var(--copper); padding:0.45rem 0.7rem; margin:0.35rem 0; }
    .info { background:#e7eef2; border-left:4px solid var(--brand); padding:0.45rem 0.7rem; margin:0.35rem 0; }
    .muted { color:#5c6570; }
    .placeholder { background:#f3e7c8; }
    .row { display:flex; flex-wrap:wrap; gap:0.5rem; align-items:center; }
    .status { display:inline-block; padding:0.1rem 0.4rem; border:1px solid var(--line); background:white; font-size:0.82rem; }
    svg.elevation { width:100%; height:auto; background:white; border:1px solid var(--line); }
    pre { white-space:pre-wrap; word-break:break-word; background:white; border:1px solid var(--line); padding:0.7rem; }
    @media (max-width:700px) {
      table { display:block; overflow-x:auto; }
      nav a { display:inline-block; margin:0.15rem 0.7rem 0.15rem 0; }
    }
    @media print {
      header, form, .noprint { display:none !important; }
      body, .card, table { background:white; }
    }
  </style>
</head>
<body>
  <header><div class="bar"><a class="brand" href="/app">Balustrading Concepts</a>${nav}</div></header>
  <main>
    ${notice ? `<div class="warn">${esc(notice)}</div>` : ""}
    ${body}
  </main>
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
