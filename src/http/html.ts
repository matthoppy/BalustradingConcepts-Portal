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

/** dd/mm/yyyy. Stored values stay ISO. */
export function nzDate(value: string | null | undefined): string {
  if (!value) return "—";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function nzWhen(value: string | null | undefined): string {
  if (!value) return "—";
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(value);
  if (!match) return nzDate(value);
  return `${match[3]}/${match[2]}/${match[1]} ${match[4]}:${match[5]}`;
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

export function statusPill(status: string): string {
  return `<span class="status status-${esc(status)}">${esc(statusLabel(status))}</span>`;
}

export function emptyState(title: string, text: string): string {
  return `<div class="empty"><strong>${esc(title)}</strong><p>${esc(text)}</p></div>`;
}

function icon(path: string): string {
  return `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}

const ICONS = {
  home: icon(`<path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z"/>`),
  jobs: icon(`<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 9h8M8 13h8M8 17h5"/>`),
  people: icon(`<path d="M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1"/><circle cx="9.5" cy="7" r="3"/><path d="M21 19v-1a3.5 3.5 0 0 0-2.5-3.3"/><path d="M16 4.1a3 3 0 0 1 0 5.8"/>`),
  cal: icon(`<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4M16 3v4M4 10h16"/>`),
  today: icon(`<circle cx="12" cy="12" r="8"/><path d="M12 8v5l3 2"/>`),
  design: icon(`<path d="M4 18 14 8l2 2L6 20H4z"/><path d="M13 7l3-3 3 3-3 3"/>`),
  box: icon(`<path d="M3 8l9-4 9 4-9 4z"/><path d="M3 8v8l9 4 9-4V8"/><path d="M12 12v8"/>`),
  chart: icon(`<path d="M4 19V5M4 19h16"/><path d="M8 16v-5M12 16V8M16 16v-3"/>`),
  gear: icon(`<circle cx="12" cy="12" r="3"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>`),
  staff: icon(`<circle cx="12" cy="8" r="3"/><path d="M5 19a7 7 0 0 1 14 0"/>`),
};

interface NavItem {
  href: string;
  label: string;
  icon: keyof typeof ICONS;
  exact?: boolean;
}

function navItems(user: SessionUser): NavItem[] {
  const items: NavItem[] = [
    { href: "/app", label: "Dashboard", icon: "home", exact: true },
    { href: "/app/jobs", label: "Jobs", icon: "jobs" },
  ];
  if (!user.installer) items.push({ href: "/app/customers", label: "Customers", icon: "people" });
  items.push({ href: "/app/schedule", label: "Calendar", icon: "cal" });
  if (user.installer) items.push({ href: "/app/schedule/mine", label: "Today", icon: "today" });
  if (!user.installer) items.push({ href: "/app/designer", label: "Designer", icon: "design" });
  if (!user.installer) items.push({ href: "/app/orders", label: "Orders", icon: "box" });
  if (!user.installer) items.push({ href: "/app/reports", label: "Reports", icon: "chart" });
  if (!user.installer && (can(user, "settings") || can(user, "invoicing") || can(user, "pricing_rules"))) {
    items.push({ href: "/app/settings", label: "Settings", icon: "gear" });
  }
  if (can(user, "staff")) items.push({ href: "/app/staff", label: "Staff", icon: "staff" });
  return items;
}

function navLink(item: NavItem): string {
  return `<a href="${item.href}" data-nav="${item.exact ? "exact" : "prefix"}">${ICONS[item.icon]}<span>${esc(item.label)}</span></a>`;
}

export function page(title: string, body: string, user: SessionUser | null, notice?: string): string {
  const authed = user ? shell(user, body, notice) : authShell(body, notice);
  return `<!doctype html>
<html lang="en-NZ">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)} · BCL</title>
  <link rel="icon" href="/favicon.ico">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
  <style>${CSS}</style>
</head>
<body class="${user ? "app" : "auth"}">
  ${authed}
</body>
</html>`;
}

function shell(user: SessionUser, body: string, notice?: string): string {
  const items = navItems(user);
  const links = items.map(navLink).join("");
  const bottom = items
    .filter((item) => ["/app", "/app/jobs", "/app/schedule", "/app/schedule/mine", "/app/customers"].includes(item.href))
    .slice(0, 4)
    .map(navLink)
    .join("");
  const create = user.installer
    ? ""
    : `<details class="menu">
        <summary class="button">Create</summary>
        <div class="menu-pop">
          <a href="/app/jobs/new">New job</a>
          <a href="/app/customers/new">New customer</a>
          <a href="/app/schedule/new">New booking</a>
        </div>
      </details>`;
  return `<aside class="side" id="side">
      <a class="brand" href="/app"><img class="logo" src="/brand/logo.png" alt="Balustrading Concepts"></a>
      <nav class="side-nav">${links}</nav>
      <button type="button" class="collapse" id="collapse">Hide menu</button>
    </aside>
    <div class="workspace">
      <header class="top">
        <button type="button" class="icon-btn" id="open-nav" aria-label="Open menu">${ICONS.jobs}</button>
        <form class="search" method="get" action="/app/search" role="search">
          <input name="q" placeholder="Search jobs, customers, addresses" aria-label="Search" autocomplete="off">
        </form>
        ${create}
        <details class="menu user-menu">
          <summary>${esc(user.name)}<span>${esc(user.role)}</span></summary>
          <div class="menu-pop">
            <a href="/app/schedule/mine">My schedule</a>
            <a href="/app/logout">Log out</a>
          </div>
        </details>
      </header>
      <main>
        ${notice ? `<div class="toast" role="status">${esc(notice)}</div>` : ""}
        ${body}
      </main>
    </div>
    <nav class="bottom">${bottom}</nav>
    <script>
      const path = location.pathname;
      document.querySelectorAll("[data-nav]").forEach((link) => {
        const href = link.getAttribute("href") || "";
        const on = link.dataset.nav === "exact" ? path === href : path === href || path.startsWith(href + "/");
        if (on) link.classList.add("active");
      });
      const side = document.getElementById("side");
      document.getElementById("open-nav")?.addEventListener("click", () => side.classList.toggle("open"));
      document.getElementById("collapse")?.addEventListener("click", () => {
        document.body.classList.toggle("collapsed");
        localStorage.setItem("bcl-nav", document.body.classList.contains("collapsed") ? "1" : "0");
      });
      if (localStorage.getItem("bcl-nav") === "1") document.body.classList.add("collapsed");
      // Drop-down menus (Create, user): close on a click outside, on Escape, and when another opens.
      const menus = Array.from(document.querySelectorAll("details.menu"));
      const closeMenus = (except) => menus.forEach((m) => { if (m !== except) m.open = false; });
      menus.forEach((m) => m.addEventListener("toggle", () => { if (m.open) closeMenus(m); }));
      document.addEventListener("click", (event) => closeMenus(menus.find((m) => m.contains(event.target))));
      document.addEventListener("keydown", (event) => { if (event.key === "Escape") closeMenus(); });
    </script>`;
}

function authShell(body: string, notice?: string): string {
  return `<main class="auth-main">${notice ? `<div class="toast">${esc(notice)}</div>` : ""}${body}</main>`;
}

const CSS = `
:root {
  --ink:#1c2430; --muted:#5c6778; --paper:#f4f6f8; --card:#fff; --line:#e4e7ec;
  --brand:#1364cd; --brand-dark:#0e4ea3; --brand-soft:#e8f1fc;
  --shadow:0 1px 2px rgba(16,24,40,.06), 0 8px 24px rgba(16,24,40,.04);
  --radius:12px; --side:248px; --top:64px;
  --ok:#067647; --ok-bg:#dcfae6; --warn:#b54708; --warn-bg:#fef0c7; --bad:#b42318; --bad-bg:#fee4e2;
  --font:"Inter", system-ui, sans-serif;
}
* { box-sizing:border-box; }
body { margin:0; font-family:var(--font); color:var(--ink); background:var(--paper); line-height:1.5; }
a { color:var(--brand); }
h1 { font-size:1.6rem; letter-spacing:-.02em; margin:.2rem 0 .9rem; }
h2 { font-size:1rem; margin:0 0 .6rem; }
.auth-main { min-height:100vh; display:grid; place-items:center; padding:1.5rem; }
.login-card { width:min(28rem, 100%); background:var(--card); border:1px solid var(--line); border-radius:16px; box-shadow:var(--shadow); padding:1.4rem; }
.login-card img { height:56px; }
.app { min-height:100vh; }
.side { position:fixed; inset:0 auto 0 0; width:var(--side); background:#fff; border-right:1px solid var(--line); display:flex; flex-direction:column; z-index:30; }
.brand { display:flex; align-items:center; padding:1rem 1rem .4rem; }
.logo { height:42px; width:auto; }
.side-nav { display:flex; flex-direction:column; gap:.15rem; padding:.4rem .7rem; overflow:auto; }
.side-nav a, .bottom a { display:flex; align-items:center; gap:.65rem; color:var(--ink); text-decoration:none; font-weight:550; font-size:.94rem; border-radius:9px; padding:.55rem .7rem; }
.side-nav a.active, .bottom a.active { background:var(--brand-soft); color:var(--brand-dark); }
.side-nav a:hover, .bottom a:hover { background:#f3f5f8; }
.ico { width:18px; height:18px; flex:none; }
.collapse { margin:auto .8rem .9rem; background:transparent; color:var(--muted); border:1px solid var(--line); border-radius:8px; padding:.4rem; font:inherit; cursor:pointer; }
.workspace { margin-left:var(--side); min-height:100vh; }
.top { position:sticky; top:0; z-index:20; height:var(--top); display:flex; align-items:center; gap:.7rem; padding:0 1.1rem; background:rgba(255,255,255,.92); backdrop-filter:blur(10px); border-bottom:1px solid var(--line); }
.search { flex:1; }
.search input { width:100%; background:#f6f7f9; border:1px solid transparent; border-radius:999px; padding:.55rem .9rem; font:inherit; }
.search input:focus { outline:2px solid var(--brand-soft); border-color:var(--brand); background:#fff; }
.icon-btn { display:none; border:1px solid var(--line); background:#fff; border-radius:8px; padding:.4rem; }
.menu { position:relative; }
.menu summary { list-style:none; cursor:pointer; }
.menu summary::-webkit-details-marker { display:none; }
.user-menu summary { font-weight:600; }
.user-menu summary span { display:block; font-weight:500; color:var(--muted); font-size:.75rem; }
.menu-pop { position:absolute; right:0; top:calc(100% + .35rem); background:#fff; border:1px solid var(--line); border-radius:10px; box-shadow:var(--shadow); min-width:11rem; padding:.3rem; z-index:40; }
.menu-pop a { display:block; padding:.5rem .65rem; border-radius:8px; text-decoration:none; color:var(--ink); }
.menu-pop a:hover { background:#f3f5f8; }
.typeahead { position:relative; }
.ta-list { position:absolute; left:0; right:0; top:calc(100% + .2rem); background:#fff; border:1px solid var(--line); border-radius:10px; box-shadow:var(--shadow); z-index:30; max-height:20rem; overflow:auto; padding:.25rem; }
.ta-item { display:flex; flex-direction:column; padding:.45rem .6rem; border-radius:8px; cursor:pointer; }
.ta-item span { font-size:.8rem; }
.ta-item:hover, .ta-item.active { background:var(--brand-soft); }
.ta-empty { padding:.45rem .6rem; }
.ta-state { margin:.25rem 0 0; font-size:.8rem; }
input.readonly, input[readonly] { background:#f3f5f8; color:var(--muted); }
.orbit3d { margin:0 0 .9rem; padding:.6rem; }
.orbit3d figcaption { display:flex; justify-content:space-between; align-items:center; font-weight:600; margin-bottom:.4rem; }
.orbit-canvas { touch-action:none; cursor:grab; user-select:none; border-radius:10px; overflow:hidden; }
.orbit-canvas:active { cursor:grabbing; }
.orbit-canvas svg { display:block; width:100%; height:auto; max-height:560px; overflow:hidden; }
table.jobs-table { overflow:visible; }
tr.job-row { cursor:pointer; }
tr.job-row:hover td { background:#f7f9fc; }
.stage-menu summary { display:inline-block; }
.stage-pop { left:0; right:auto; display:flex; flex-direction:column; gap:.2rem; min-width:12rem; }
.stage-opt { background:transparent; justify-content:flex-start; padding:.3rem .4rem; border-radius:8px; }
.stage-opt:hover { background:#f3f5f8; }
.stage-opt.current { outline:2px solid var(--brand-soft); }
@media (max-width:640px) { .stage-pop { left:auto; right:0; } }
main { padding:1.25rem 1.4rem 5rem; max-width:1180px; }
.card, fieldset { background:var(--card); border:1px solid var(--line); border-radius:var(--radius); box-shadow:var(--shadow); padding:1rem 1.05rem; margin:0 0 .9rem; }
legend { font-weight:650; padding:0 .25rem; }
.grid { display:grid; gap:.8rem; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); }
.span-2 { grid-column:1 / -1; }
label { display:block; font-size:.8rem; font-weight:600; color:#3d4654; margin:.15rem 0 .25rem; }
input, select, textarea { font:inherit; width:100%; padding:.55rem .65rem; border:1px solid #d5dbe3; border-radius:8px; background:#fff; color:var(--ink); }
textarea { min-height:5rem; }
input:focus, select:focus, textarea:focus { outline:2px solid var(--brand-soft); border-color:var(--brand); }
input:invalid:not(:placeholder-shown) { border-color:var(--bad); }
button, .button { display:inline-flex; align-items:center; justify-content:center; gap:.35rem; background:var(--brand); color:#fff; border:0; border-radius:8px; padding:.55rem .9rem; text-decoration:none; cursor:pointer; font:inherit; font-weight:600; }
button:hover, .button:hover { background:var(--brand-dark); }
button.ghost, .button.ghost, button.quiet, .button.quiet { background:#fff; color:var(--ink); border:1px solid var(--line); }
.button.danger, button.danger { background:var(--bad); }
table { width:100%; border-collapse:collapse; background:var(--card); border:1px solid var(--line); border-radius:var(--radius); overflow:hidden; }
th, td { text-align:left; padding:.65rem .75rem; border-bottom:1px solid var(--line); vertical-align:top; }
th { font-size:.75rem; letter-spacing:.04em; text-transform:uppercase; color:var(--muted); background:#fafbfc; }
tr:last-child td { border-bottom:0; }
.warn { background:var(--bad-bg); color:#7a271a; border-radius:8px; padding:.55rem .75rem; margin:.4rem 0; }
.info, .toast { background:var(--brand-soft); color:#0e3f86; border-radius:8px; padding:.6rem .8rem; margin:0 0 .9rem; }
.muted { color:var(--muted); }
.placeholder { background:#fff6d8; padding:.45rem .7rem; border-radius:8px; }
.row { display:flex; flex-wrap:wrap; gap:.5rem; align-items:center; }
.check { display:flex; align-items:center; }
.check label { display:flex; gap:.4rem; align-items:center; margin:0; font-weight:500; }
.check input { width:auto; }
.status { display:inline-flex; align-items:center; border-radius:999px; padding:.12rem .55rem; font-size:.78rem; font-weight:650; background:#f2f4f7; color:#344054; text-transform:capitalize; }
.status-lead { background:#eef2ff; color:#3538cd; }
.status-measure { background:#e0f2fe; color:#026aa2; }
.status-quote_sent { background:#fef0c7; color:#b54708; }
.status-accepted, .status-paid, .status-installed { background:#dcfae6; color:#067647; }
.status-deposit_paid { background:#ccfbf1; color:#107569; }
.status-in_production { background:#dbeafe; color:#175cd3; }
.status-invoiced { background:#ede9fe; color:#6927da; }
.status-lost, .status-cancelled { background:#fee4e2; color:#b42318; }
.kpis { display:grid; grid-template-columns:repeat(5, minmax(0,1fr)); gap:.7rem; margin:0 0 1rem; }
.kpi { background:#fff; border:1px solid var(--line); border-radius:var(--radius); box-shadow:var(--shadow); padding:.85rem .95rem; }
.kpi span { display:block; color:var(--muted); font-size:.78rem; font-weight:600; }
.kpi strong { display:block; font-size:1.35rem; letter-spacing:-.03em; margin-top:.2rem; }
.bars { display:flex; align-items:flex-end; gap:.7rem; height:140px; }
.bar-col { flex:1; display:flex; flex-direction:column; justify-content:flex-end; align-items:center; gap:.25rem; height:100%; }
.bar { width:100%; max-width:28px; border-radius:6px 6px 2px 2px; min-height:0; }
.bar.quote { background:#93c5fd; }
.bar.won { background:var(--brand); }
.bar-col span { font-size:.72rem; color:var(--muted); }
.tabs { display:flex; gap:.25rem; overflow:auto; border-bottom:1px solid var(--line); margin:0 0 1rem; }
.tabs a { text-decoration:none; color:var(--muted); font-weight:600; padding:.55rem .75rem; border-bottom:2px solid transparent; white-space:nowrap; }
.tabs a:hover, .tabs a.active { color:var(--brand-dark); border-color:var(--brand); }
.board { display:flex; gap:.7rem; overflow:auto; padding-bottom:.6rem; }
.board-col { flex:0 0 220px; background:#f0f2f5; border-radius:12px; padding:.55rem; min-height:12rem; }
.board-col h2 { font-size:.8rem; text-transform:capitalize; display:flex; justify-content:space-between; }
.board-card { display:block; background:#fff; border-radius:10px; padding:.6rem .65rem; margin:0 0 .45rem; text-decoration:none; color:var(--ink); box-shadow:0 1px 2px rgba(16,24,40,.06); }
.board-card strong, .board-card span { display:block; margin-top:.15rem; }
.board-card:active { cursor:grabbing; }
.pager { display:flex; gap:.4rem; align-items:center; margin:.8rem 0; }
.empty { background:#fff; border:1px dashed #cfd6e0; border-radius:var(--radius); padding:1.4rem; text-align:center; color:var(--muted); }
.cal-legend, .cal-key { display:inline-flex; gap:.35rem; align-items:center; margin-right:.8rem; }
.cal-key i { width:.7rem; height:.7rem; border-radius:99px; display:inline-block; }
.cal-week, .cal-month { display:grid; gap:.45rem; }
.cal-week, .cal-month { grid-template-columns:repeat(7, minmax(0, 1fr)); }
.cal-col, .cal-cell, .cal-hour { background:#fff; border:1px solid var(--line); border-radius:10px; min-height:6.2rem; padding:.4rem; }
.cal-hour { display:grid; grid-template-columns:3.4rem 1fr; min-height:3.4rem; }
.cal-out { opacity:.55; }
.cal-event { display:block; margin:.25rem 0; padding:.3rem .4rem; border-radius:8px; text-decoration:none; color:var(--ink); font-size:.8rem; background:#f8fafc; }
.cal-event span { display:block; }
.mine-card, .visit { background:#fff; border:1px solid var(--line); border-radius:14px; padding:1rem; margin:0 0 .8rem; box-shadow:var(--shadow); }
.mine-kind { font-weight:700; margin:0 0 .3rem; }
.visit .button, .visit button { min-height:48px; }
.split { display:grid; grid-template-columns:1.2fr .8fr; gap:.8rem; }
svg.elevation, .sketch svg { width:100%; height:auto; background:#fff; border:1px solid var(--line); border-radius:10px; }
.live-dock { position:sticky; top:var(--top); z-index:15; background:rgba(255,255,255,.96); backdrop-filter:blur(8px); padding:.35rem 0 .55rem; margin:0 0 .8rem; border-bottom:1px solid var(--line); }
.live-dock svg.elevation { width:100%; max-width:none; height:auto; max-height:none; display:block; border:0; border-radius:0; }
.elev-tools { display:flex; gap:.4rem; flex-wrap:wrap; align-items:center; margin:0 0 .4rem; }
.elev-tools button { min-height:44px; min-width:44px; }
.elev-viewport { overflow:auto; max-height:72vh; background:#fff; border:1px solid var(--line); border-radius:10px; touch-action:pan-x pan-y; }
.elev-viewport svg.elevation text.edit { cursor:pointer; }
#elev-jumps { display:flex; gap:.35rem; flex-wrap:wrap; }
#live-cuts { margin:.6rem 0 1rem; }
.elev-editor { position:fixed; z-index:40; font-size:16px; min-width:6rem; min-height:44px; padding:.35rem .5rem; }
@media (max-width: 720px) {
  .live-dock { position:static; }
  .elev-viewport { max-height:68vh; }
}
.design-form input[type="hidden"] { display:none; }
.design-form input, .design-form select, .design-form textarea { min-height:48px; font-size:1.05rem; }
.design-form textarea { min-height:7rem; }
.design-form .row button, .design-form button[type="submit"] { min-height:48px; padding:.7rem 1.1rem; }
.design-form h2 { margin:.1rem 0 .6rem; font-size:1.05rem; }
.run-height { display:none; }
form:has(option[value="run"]:checked) .run-height { display:block; }
.help { color:var(--muted); font-size:.82rem; margin:.25rem 0 0; }
.design-form details summary { cursor:pointer; font-weight:650; padding:.2rem 0; }
.design-form [data-section] .pg { display:none; }
.design-form [data-pitch="steps"] .pg[data-for="steps"], .design-form [data-pitch="each_step"] .pg[data-for="each_step"], .design-form [data-pitch="rise_going"] .pg[data-for="rise_going"], .design-form [data-pitch="angle"] .pg[data-for="angle"] { display:grid; }
.design-form .pg[data-for="each_step"] textarea { font-family:ui-monospace,SFMono-Regular,Menlo,monospace; }
.colour-field .row { align-items:center; gap:.5rem; flex-wrap:nowrap; }
.colour-field .swatches { display:flex; flex-wrap:wrap; gap:.3rem; margin-top:.45rem; }
.colour-field .swatch-group { display:flex; flex-wrap:wrap; gap:.3rem; align-items:center; width:100%; }
.colour-field .swatch-group small { width:5.5rem; color:#667; }
.swatch { width:26px; height:26px; min-height:26px; padding:0; border-radius:6px; border:1px solid rgba(0,0,0,.18); box-shadow:inset 0 0 0 1px rgba(255,255,255,.25); cursor:pointer; }
.swatch.big { width:40px; height:40px; flex:none; display:inline-block; }
#live-plan:empty { display:none; }
#live-plan svg { width:100%; height:auto; display:block; border-top:1px solid var(--line); max-height:380px; }
#live-plan svg.iso { max-height:560px; }
.design-form [hidden] { display:none !important; }
.missing { color:#9a3412; font-weight:700; }
.bom-note summary { cursor:pointer; color:var(--muted); font-size:.82rem; }
.sketch { min-height:140px; }
pre { white-space:pre-wrap; word-break:break-word; background:#fff; border:1px solid var(--line); border-radius:10px; padding:.7rem; }
.skeleton { height:1rem; border-radius:6px; background:linear-gradient(90deg, #eef1f4, #f7f8fa, #eef1f4); background-size:200% 100%; }
body.collapsed { --side:76px; }
body.collapsed .side-nav span, body.collapsed .brand, body.collapsed .collapse { display:none; }
body.collapsed .side-nav a { justify-content:center; }
.bottom { display:none; }
@media (max-width:900px) {
  .kpis, .split { grid-template-columns:1fr 1fr; }
  .side { transform:translateX(-105%); transition:transform .18s ease; }
  .side.open { transform:none; box-shadow:var(--shadow); }
  .workspace { margin-left:0; }
  .icon-btn { display:inline-flex; }
  .collapse { display:none; }
  .bottom { display:flex; position:fixed; left:0; right:0; bottom:0; background:#fff; border-top:1px solid var(--line); z-index:25; justify-content:space-around; padding:.2rem .2rem calc(.2rem + env(safe-area-inset-bottom)); }
  .bottom a { flex-direction:column; gap:.1rem; font-size:.68rem; padding:.35rem .2rem; }
  .bottom .ico { width:20px; height:20px; }
  main { padding:1rem .85rem 6rem; }
  table { display:block; overflow-x:auto; }
  .cal-week, .cal-month { grid-template-columns:1fr; }
  .user-menu summary span { display:none; }
}
@media (max-width:640px) {
  .kpis { grid-template-columns:1fr 1fr; }
  .span-2 { grid-column:auto; }
  .logo { height:36px; }
  .tight th, .tight td { padding:.5rem .35rem; }
}
.print-only { display:none; }
.print-bar { gap:.6rem; align-items:center; }
@media print {
  .side, .top, .bottom, form, .noprint, .toast { display:none !important; }
  .print-only { display:block; }
  a[href]::after { content:none; }
  .workspace { margin:0; }
  body, .card, table { background:#fff; box-shadow:none; }
}
`;
