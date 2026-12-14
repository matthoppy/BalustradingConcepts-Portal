import { reportVersion, needsReview, followUp } from "./quote-review";
import type { SessionUser } from "./auth";
import { many, manyOrEmpty } from "./db";
import { esc, money, nzDate, statusLabel } from "./html";
import { can } from "./permissions";
import { addDays, startOfWeek } from "./schedule";

const WON = ["accepted", "deposit_paid", "in_production", "installed", "invoiced", "paid"];
const OPEN_FOR_GLASS = ["accepted", "deposit_paid", "in_production"];

export function aucklandToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Pacific/Auckland", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function periodBounds(today: string): { month: [string, string]; quarter: [string, string]; year: [string, string] } {
  const [year, month] = today.split("-").map(Number);
  const monthStart = `${today.slice(0, 7)}-01`;
  const nextMonth = month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, "0")}-01`;
  const quarterStartMonth = Math.floor((month - 1) / 3) * 3 + 1;
  const quarterStart = `${year}-${String(quarterStartMonth).padStart(2, "0")}-01`;
  const quarterEndMonth = quarterStartMonth + 3;
  const quarterEnd = quarterEndMonth > 12 ? `${year + 1}-01-01` : `${year}-${String(quarterEndMonth).padStart(2, "0")}-01`;
  return {
    month: [monthStart, nextMonth],
    quarter: [quarterStart, quarterEnd],
    year: [addDays(today, -365), addDays(today, 1)],
  };
}

interface LatestQuote {
  job_id: number;
  sell_total: number | null;
  cost_total: number | null;
  nett_total: number | null;
  created_at: string;
}

interface JobMoney {
  review: number;
  id: number;
  number: string;
  title: string;
  status: string;
  updated_at: string;
  quote_due: string | null;
  quote_date: string | null;
  measure_date: string | null;
  install_date: string | null;
  glass_spec: string | null;
  sell_total: number | null;
  cost_total: number | null;
  nett_total: number | null;
  quote_created: string | null;
  quote_status: string | null;
}

function inRange(value: string | null | undefined, start: string, end: string): boolean {
  if (!value) return false;
  const day = value.slice(0, 10);
  return day >= start && day < end;
}

function daysBetween(from: string, today: string): number {
  const [ay, am, ad] = from.slice(0, 10).split("-").map(Number);
  const [by, bm, bd] = today.split("-").map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
}

export async function dashboardHtml(db: D1Database, user: SessionUser, today: string): Promise<string> {
  if (user.installer) return installerHome(db, user, today);
  const seeMoney = can(user, "financials");
  const seeCosts = can(user, "costs");
  const allJobs = await many<JobMoney>(
    db,
    `SELECT ${needsReview} AS review,
            j.id, j.number, j.title, j.status, j.updated_at, j.quote_due, j.quote_date, j.measure_date, j.install_date, j.glass_spec,
            v.sell_total, v.cost_total, v.nett_total, v.created_at AS quote_created, v.status AS quote_status
     FROM jobs j
     LEFT JOIN quote_versions v ON v.id = ${reportVersion}`,
  );
  // Older calendars have no completed_at column. In that case only a future booking is known.
  const measures = await many<{ job_id: number; starts_at: string; completed_at?: string | null }>(
    db, `SELECT mb.* FROM schedule_bookings mb JOIN jobs j ON j.id = mb.job_id
         WHERE mb.kind = 'measure' AND j.status IN ('accepted','deposit_paid')`,
  );
  const handled = new Set(measures.filter((m) => m.completed_at || m.starts_at.slice(0, 10) >= today).map((m) => m.job_id));
  const jobs = allJobs.filter((job) => !job.review);
  const reviewCount = allJobs.length - jobs.length;
  const sent = await many<{ job_id: number; created_at: string; sell_total: number | null }>(
    db,
    `SELECT q.job_id, v.created_at, v.sell_total
     FROM quote_versions v
     JOIN quotes q ON q.id = v.quote_id
     WHERE v.status = 'sent'`,
  );
  const bookings = await many<{ kind: string; starts_at: string; number: string; title: string; job_id: number; address: string | null }>(
    db,
    `SELECT b.kind, b.starts_at, b.address, j.id AS job_id, j.number, j.title
     FROM schedule_bookings b JOIN jobs j ON j.id = b.job_id
     WHERE b.kind IN ('measure', 'install')`,
  );
  const glassJobs = await many<{ id: number; number: string; title: string }>(
    db,
    `SELECT DISTINCT j.id, j.number, j.title
     FROM jobs j
     WHERE j.status IN ('accepted', 'deposit_paid', 'in_production')
       AND (
         (j.glass_spec IS NOT NULL AND trim(j.glass_spec) != '')
         OR EXISTS (
           SELECT 1 FROM quotes q
           JOIN quote_versions v ON v.quote_id = q.id
           JOIN quote_items i ON i.version_id = v.id
           JOIN systems s ON s.code = i.system_code AND s.uses_glass = 1
           WHERE q.job_id = j.id
         )
       )
     ORDER BY j.number`,
  );
  const pos = await many<{ id: number; number: string; title: string; po_number: string }>(
    db,
    `SELECT j.id, j.number, j.title, po.number AS po_number
     FROM purchase_orders po JOIN jobs j ON j.id = po.job_id
     WHERE po.status = 'draft'
     ORDER BY po.id DESC LIMIT 30`,
  );

  const snags = await manyOrEmpty<{ id: number; number: string; job_id: number; category: string; severity: string; description: string }>(
    db,
    `SELECT s.id, j.number, j.id AS job_id, s.category, s.severity, s.description
     FROM job_snags s JOIN jobs j ON j.id = s.job_id
     WHERE s.status = 'open' ORDER BY s.id DESC LIMIT 12`,
  );
  const websiteLeads = await many<{ id: number; number: string; title: string; created_at: string }>(
    db,
    `SELECT id, number, title, created_at FROM jobs WHERE status = 'lead' AND lead_source = 'website' ORDER BY id DESC LIMIT 8`,
  );
  const bounds = periodBounds(today);
  const pipeline = pipelineSection(jobs, seeMoney, seeCosts);
  const quotes = quotesSection(jobs, sent, today, seeMoney);
  const wins = winSection(jobs, bounds, seeMoney, seeCosts);
  const week = weekSection(allJobs, bookings, today);
  const waiting = waitingSection(glassJobs, pos);
  const overdue = overdueSection(jobs, today);
  return `<h1>Dashboard</h1>
    ${websiteLeadSection(websiteLeads)}
    ${measureQueue(jobs, today, handled)}
    ${reviewCount ? `<p class="card"><a href="/app/jobs?scope=review">Review ${reviewCount} imported quotes</a> · No follow-up date. These are excluded from the active pipeline. Set a follow-up date to bring a quote back.</p>` : ""}
    ${kpiRow(jobs, bookings, today, seeMoney)}
    ${trendChart(jobs, today)}
    ${pipeline}
    <div class="split">${quotes}${week}</div>
    ${wins}
    <div class="split">${snagSection(snags)}${waiting}</div>
    ${overdue}`;
}

function measureQueue(jobs: JobMoney[], today: string, handled: Set<number>): string {
  const pending = jobs.filter((job) => ["accepted", "deposit_paid"].includes(job.status)
    && !handled.has(job.id) && (!job.measure_date || job.measure_date.slice(0, 10) < today));
  if (!pending.length) return "";
  const list = (rows: JobMoney[]) => rows.map((j) =>
    `<li><a href="/app/jobs/${j.id}">${esc(j.number)} · ${esc(j.title)}</a> · <a href="/app/schedule/new?job=${j.id}">Book site measure</a></li>`
  ).join("");
  const local = pending.filter((j) => !j.number.startsWith("V6-"));
  const imports = pending.filter((j) => j.number.startsWith("V6-"));
  return `<section class="card"><h2>Site measures after acceptance</h2>
    ${local.length ? `<ul>${list(local)}</ul>` : ""}
    ${imports.length ? `<details><summary>Check previous site measures · ${imports.length} V6 jobs</summary>
    <p>Check the original job before booking a visit. Measurement history may be missing.</p>
    <ul>${list(imports)}</ul></details>` : ""}</section>`;
}

async function installerHome(db: D1Database, user: SessionUser, today: string): Promise<string> {
  const start = startOfWeek(today);
  const end = addDays(start, 7);
  const visits = await many<{ number: string; kind: string; starts_at: string; address: string | null; job_id: number }>(
    db,
    `SELECT j.number, b.kind, b.starts_at, b.address, j.id AS job_id
     FROM schedule_bookings b
     JOIN jobs j ON j.id = b.job_id
     JOIN schedule_assignees a ON a.booking_id = b.id AND a.staff_id = ?
     WHERE substr(b.starts_at, 1, 10) >= ? AND substr(b.starts_at, 1, 10) < ?
     ORDER BY b.starts_at`,
    user.id,
    today,
    addDays(today, 7),
  );
  const snags = await manyOrEmpty<{ number: string; description: string; job_id: number }>(
    db,
    `SELECT j.number, s.description, j.id AS job_id
     FROM job_snags s JOIN jobs j ON j.id = s.job_id
     WHERE s.status = 'open' AND EXISTS (
       SELECT 1 FROM schedule_bookings b JOIN schedule_assignees a ON a.booking_id = b.id
       WHERE b.job_id = j.id AND a.staff_id = ?
     ) ORDER BY s.id DESC LIMIT 12`,
    user.id,
  );
  const weekCount = visits.filter((row) => row.starts_at.slice(0, 10) >= start && row.starts_at.slice(0, 10) < end).length;
  return `<h1>Dashboard</h1>
    <div class="kpis">
      <article class="kpi"><span>Visits this week</span><strong>${weekCount}</strong></article>
      <article class="kpi"><span>Coming up</span><strong>${visits.length}</strong></article>
      <article class="kpi"><span>Open snags</span><strong>${snags.length}</strong></article>
    </div>
    <h2>Your visits</h2>
    ${visits.length ? `<ul>${visits.map((row) => `<li><a href="/app/jobs/${row.job_id}">${esc(row.number)}</a> ${esc(row.kind)} ${esc(nzDate(row.starts_at))} ${esc(row.address ?? "")}</li>`).join("")}</ul>` : `<p class="muted">Nothing assigned in the next week.</p>`}
    <p><a class="button" href="/app/schedule/mine">Open today</a></p>
    <h2>Open snags</h2>
    ${snags.length ? `<ul>${snags.map((row) => `<li><a href="/app/jobs/${row.job_id}">${esc(row.number)}</a> ${esc(row.description)}</li>`).join("")}</ul>` : `<p class="muted">No open snags.</p>`}`;
}

function kpiRow(jobs: JobMoney[], bookings: Array<{ starts_at: string }>, today: string, seeMoney: boolean): string {
  const open = jobs.filter((job) => job.status === "quote_sent");
  const openValue = open.reduce((sum, job) => sum + (job.sell_total ?? 0), 0);
  const bounds = periodBounds(today);
  const won = jobs.filter((job) => WON.includes(job.status) && inRange(job.updated_at, bounds.month[0], bounds.month[1]));
  const lost = jobs.filter((job) => job.status === "lost" && inRange(job.updated_at, bounds.month[0], bounds.month[1]));
  const decided = won.length + lost.length;
  const rate = decided === 0 ? "—" : `${Math.round((won.length / decided) * 100)}%`;
  const wonValue = won.reduce((sum, job) => sum + (job.sell_total ?? 0), 0);
  const start = startOfWeek(today);
  const end = addDays(start, 7);
  const scheduled = bookings.filter((row) => inRange(row.starts_at, start, end)).length;
  const overdue = jobs.filter((job) => job.status === "quote_sent" && job.quote_due && job.quote_due.slice(0, 10) < today).length;
  return `<div class="kpis">
    <article class="kpi"><span>Open quotes</span><strong>${seeMoney ? money(openValue) : open.length}</strong></article>
    <article class="kpi"><span>Won this month</span><strong>${seeMoney ? money(wonValue) : won.length}</strong></article>
    <article class="kpi"><span>Conversion</span><strong>${rate}</strong></article>
    <article class="kpi"><span>Scheduled this week</span><strong>${scheduled}</strong></article>
    <article class="kpi"><span>Overdue follow-ups</span><strong>${overdue}</strong></article>
  </div>`;
}

function trendChart(jobs: JobMoney[], today: string): string {
  const [year, month] = today.split("-").map(Number);
  const months = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(Date.UTC(year, month - 1 - (5 - index), 1));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
  });
  const points = months.map((key) => {
    const quoted = jobs.filter((job) => job.quote_created?.slice(0, 7) === key).length;
    const won = jobs.filter((job) => WON.includes(job.status) && job.updated_at.slice(0, 7) === key).length;
    return { key, quoted, won };
  });
  const max = Math.max(1, ...points.flatMap((point) => [point.quoted, point.won]));
  const bars = points
    .map((point) => {
      const label = new Date(Date.UTC(Number(point.key.slice(0, 4)), Number(point.key.slice(5, 7)) - 1, 1)).toLocaleString("en-NZ", { month: "short", timeZone: "UTC" });
      return `<div class="bar-col"><div class="bar quote" style="height:${Math.round((point.quoted / max) * 100)}%"></div><div class="bar won" style="height:${Math.round((point.won / max) * 100)}%"></div><span>${label}</span></div>`;
    })
    .join("");
  return `<section class="card"><h2>Quotes and won work</h2><div class="bars">${bars}</div><p class="muted">Each pair is quotes written, then jobs won, by month. Counts only.</p></section>`;
}

function snagSection(snags: Array<{ job_id: number; number: string; category: string; severity: string; description: string }>): string {
  if (!snags.length) return `<section><h2>Open snags</h2><p class="muted">No open snags.</p></section>`;
  return `<section><h2>Open snags</h2><ul>${snags
    .map((snag) => `<li><a href="/app/jobs/${snag.job_id}">${esc(snag.number)}</a> ${esc(snag.category.replaceAll("_", " "))} · ${esc(snag.severity)} · ${esc(snag.description)}</li>`)
    .join("")}</ul></section>`;
}

function websiteLeadSection(leads: Array<{ id: number; number: string; title: string; created_at: string }>): string {
  const rows = leads
    .map((lead) => `<li><a href="/app/jobs/${lead.id}">${esc(lead.number)}</a> ${esc(lead.title)} <span class="muted">${esc(nzDate(lead.created_at))}</span></li>`)
    .join("");
  return `<section class="card"><h2>Website leads</h2>${rows ? `<ul>${rows}</ul>` : `<p class="muted">No website enquiries waiting.</p>`}<p><a href="/app/jobs?status=lead">All leads</a></p></section>`;
}

function pipelineSection(jobs: JobMoney[], seeMoney: boolean, seeCosts: boolean): string {
  const order = ["lead", "measure", "quote_sent", "accepted", "deposit_paid", "in_production", "installed", "invoiced", "paid", "lost", "cancelled"];
  const rows = order.map((status) => {
    const group = jobs.filter((job) => job.status === status);
    const sell = group.reduce((sum, job) => sum + (job.sell_total ?? 0), 0);
    const cost = group.reduce((sum, job) => sum + (job.cost_total ?? 0), 0);
    const nett = group.reduce((sum, job) => sum + (job.nett_total ?? 0), 0);
    const margin = nett > 0 ? `${Math.round(((nett - cost) / nett) * 100)}%` : "—";
    return `<tr><td><a href="/app/jobs?status=${status}&scope=active">${esc(statusLabel(status))}</a></td><td>${group.length}</td>${
      seeMoney ? `<td>${money(sell)}</td>` : ""
    }${seeCosts ? `<td>${money(cost)}</td><td>${margin}</td>` : ""}</tr>`;
  });
  return `<h2>Pipeline</h2>
    <table><thead><tr><th>Stage</th><th>Jobs</th>${seeMoney ? "<th>Sell incl GST</th>" : ""}${seeCosts ? "<th>Cost</th><th>Margin</th>" : ""}</tr></thead>
    <tbody>${rows.join("")}</tbody></table>`;
}

function quotesSection(
  jobs: JobMoney[],
  sent: Array<{ job_id: number; created_at: string; sell_total: number | null }>,
  today: string,
  seeMoney: boolean,
): string {
  const open = jobs.filter((job) => job.status === "quote_sent");
  const shown = open.sort((a, b) => (a.quote_due || "9999").localeCompare(b.quote_due || "9999")).slice(0, 12);
  const lines = shown.map((job) => {
    const version = sent.filter((row) => row.job_id === job.id).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    const from = version?.created_at || job.quote_date || job.updated_at;
    const age = daysBetween(from, today);
    const due = followUp(job.quote_due, today);
    return `<tr><td><a href="/app/jobs/${job.id}">${esc(job.number)}</a></td><td>${esc(job.title)}</td><td>${age} days</td><td>${esc(due)}</td>${
      seeMoney ? `<td>${money(job.sell_total ?? version?.sell_total ?? null)}</td>` : ""
    }</tr>`;
  });
  return `<h2>Quotes out</h2>
    ${lines.length ? `<table><thead><tr><th>Job</th><th>Title</th><th>Age</th><th>Follow-up</th>${seeMoney ? "<th>Sell incl GST</th>" : ""}</tr></thead><tbody>${lines.join("")}</tbody></table>${open.length > shown.length ? `<p class="muted">Showing ${shown.length} of ${open.length}. <a href="/app/jobs?status=quote_sent&scope=active">All open quotes</a></p>` : ""}` : `<p class="muted">No quotes are out.</p>`}`;
}

function winSection(
  jobs: JobMoney[],
  bounds: { month: [string, string]; quarter: [string, string]; year: [string, string] },
  seeMoney: boolean,
  seeCosts: boolean,
): string {
  const rows = (["month", "quarter", "year"] as const).map((key) => {
    const [start, end] = bounds[key];
    const quoted = jobs.filter((job) => inRange(job.quote_created, start, end));
    const won = jobs.filter((job) => WON.includes(job.status) && inRange(job.updated_at, start, end));
    const lost = jobs.filter((job) => job.status === "lost" && inRange(job.updated_at, start, end));
    const decided = won.length + lost.length;
    const rate = decided === 0 ? "—" : `${Math.round((won.length / decided) * 100)}%`;
    const quotedSell = quoted.reduce((sum, job) => sum + (job.sell_total ?? 0), 0);
    const wonSell = won.reduce((sum, job) => sum + (job.sell_total ?? 0), 0);
    const wonCost = won.reduce((sum, job) => sum + (job.cost_total ?? 0), 0);
    const wonNett = won.reduce((sum, job) => sum + (job.nett_total ?? 0), 0);
    const margin = wonNett > 0 ? `${Math.round(((wonNett - wonCost) / wonNett) * 100)}%` : "—";
    const label = key === "month" ? "This month" : key === "quarter" ? "This quarter" : "Last 12 months";
    return `<tr><td>${label}</td><td>${rate}</td><td>${won.length} won / ${lost.length} lost</td>${
      seeMoney ? `<td>${money(quotedSell)}</td><td>${money(wonSell)}</td>` : ""
    }${seeCosts ? `<td>${margin}</td>` : ""}</tr>`;
  });
  return `<h2>Won work</h2>
    <p class="muted">Win rate is won jobs divided by won plus lost, using the job's last update in the period. Quoted value uses the selected revision dated in the period. Accepted prices take priority, followed by sent quotes and drafts.</p>
    <table><thead><tr><th></th><th>Win rate</th><th>Jobs</th>${seeMoney ? "<th>Quoted</th><th>Won</th>" : ""}${seeCosts ? "<th>Margin</th>" : ""}</tr></thead>
    <tbody>${rows.join("")}</tbody></table>`;
}

function weekSection(
  jobs: JobMoney[],
  bookings: Array<{ kind: string; starts_at: string; number: string; title: string; job_id: number; address: string | null }>,
  today: string,
): string {
  const start = startOfWeek(today);
  const end = addDays(start, 7);
  const lines: string[] = [];
  for (const booking of bookings) {
    if (!inRange(booking.starts_at, start, end)) continue;
    lines.push(
      `<li><a href="/app/jobs/${booking.job_id}">${esc(booking.number)}</a> ${esc(booking.kind)} ${esc(booking.starts_at.slice(0, 16))} ${esc(booking.address ?? "")}</li>`,
    );
  }
  for (const job of jobs) {
    if (job.measure_date && inRange(job.measure_date, start, end) && !bookings.some((row) => row.job_id === job.id && row.kind === "measure" && row.starts_at.slice(0, 10) === job.measure_date?.slice(0, 10))) {
      lines.push(`<li><a href="/app/jobs/${job.id}">${esc(job.number)}</a> measure on the job ${esc(job.measure_date)}</li>`);
    }
    if (job.install_date && inRange(job.install_date, start, end) && !bookings.some((row) => row.job_id === job.id && row.kind === "install" && row.starts_at.slice(0, 10) === job.install_date?.slice(0, 10))) {
      lines.push(`<li><a href="/app/jobs/${job.id}">${esc(job.number)}</a> install on the job ${esc(job.install_date)}</li>`);
    }
  }
  return `<h2>This week</h2>${lines.length ? `<ul>${lines.join("")}</ul>` : `<p class="muted">No measures or installs this week.</p>`}`;
}

function waitingSection(
  glassJobs: Array<{ id: number; number: string; title: string }>,
  pos: Array<{ id: number; number: string; title: string; po_number: string }>,
): string {
  const glass = glassJobs.map((job) => `<li><a href="/app/jobs/${job.id}">${esc(job.number)}</a> ${esc(job.title)}</li>`).join("") || `<li class="muted">None</li>`;
  const orders = pos.map((job) => `<li><a href="/app/jobs/${job.id}">${esc(job.number)}</a> ${esc(job.po_number)} ${esc(job.title)}</li>`).join("") || `<li class="muted">None</li>`;
  return `<h2>Waiting</h2>
    <div class="grid"><div class="card"><h2>Glass</h2><ul>${glass}</ul></div><div class="card"><h2>Purchase orders</h2><ul>${orders}</ul></div></div>`;
}

function overdueSection(jobs: JobMoney[], today: string): string {
  const lines: string[] = [];
  for (const job of jobs) {
    if (job.status === "quote_sent" && job.quote_due && job.quote_due.slice(0, 10) < today) {
      lines.push(`<li><a href="/app/jobs/${job.id}">${esc(job.number)}</a> · Follow-up due ${esc(nzDate(job.quote_due))}</li>`);
    }
    if ((job.status === "lead" || job.status === "measure") && job.measure_date && job.measure_date.slice(0, 10) < today) {
      lines.push(`<li><a href="/app/jobs/${job.id}">${esc(job.number)}</a> measure date ${esc(job.measure_date)} has passed</li>`);
    }
    if (["accepted", "deposit_paid", "in_production"].includes(job.status) && job.install_date && job.install_date.slice(0, 10) < today) {
      lines.push(`<li><a href="/app/jobs/${job.id}">${esc(job.number)}</a> install date ${esc(job.install_date)} has passed</li>`);
    }
  }
  return `<h2>Overdue</h2>${lines.length ? `<ul>${lines.join("")}</ul>` : `<p class="muted">Nothing overdue.</p>`}`;
}
