import type { SessionUser } from "./auth";
import { many } from "./db";
import { esc, money, statusLabel } from "./html";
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
  const seeMoney = can(user, "financials");
  const seeCosts = can(user, "costs");
  const jobs = await many<JobMoney>(
    db,
    `SELECT j.id, j.number, j.title, j.status, j.updated_at, j.quote_due, j.quote_date, j.measure_date, j.install_date, j.glass_spec,
            v.sell_total, v.cost_total, v.nett_total, v.created_at AS quote_created, v.status AS quote_status
     FROM jobs j
     LEFT JOIN quotes q ON q.id = (SELECT id FROM quotes WHERE job_id = j.id ORDER BY id DESC LIMIT 1)
     LEFT JOIN quote_versions v ON v.id = (
       SELECT id FROM quote_versions WHERE quote_id = q.id ORDER BY version_no DESC LIMIT 1
     )`,
  );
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

  const bounds = periodBounds(today);
  const pipeline = pipelineSection(jobs, seeMoney, seeCosts);
  const quotes = quotesSection(jobs, sent, today, seeMoney);
  const wins = winSection(jobs, bounds, seeMoney, seeCosts);
  const week = weekSection(jobs, bookings, today);
  const waiting = waitingSection(glassJobs, pos);
  const overdue = overdueSection(jobs, today);
  return `<h1>Dashboard</h1>
    ${pipeline}
    ${quotes}
    ${wins}
    ${week}
    ${waiting}
    ${overdue}`;
}

function pipelineSection(jobs: JobMoney[], seeMoney: boolean, seeCosts: boolean): string {
  const order = ["lead", "measure", "quote_sent", "accepted", "deposit_paid", "in_production", "installed", "invoiced", "paid", "lost", "cancelled"];
  const rows = order.map((status) => {
    const group = jobs.filter((job) => job.status === status);
    const sell = group.reduce((sum, job) => sum + (job.sell_total ?? 0), 0);
    const cost = group.reduce((sum, job) => sum + (job.cost_total ?? 0), 0);
    const nett = group.reduce((sum, job) => sum + (job.nett_total ?? 0), 0);
    const margin = nett > 0 ? `${Math.round(((nett - cost) / nett) * 100)}%` : "—";
    return `<tr><td><a href="/app/jobs?status=${status}">${esc(statusLabel(status))}</a></td><td>${group.length}</td>${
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
  const lines = open.map((job) => {
    const version = sent.filter((row) => row.job_id === job.id).sort((a, b) => a.created_at.localeCompare(b.created_at))[0];
    const from = version?.created_at || job.quote_date || job.updated_at;
    const age = daysBetween(from, today);
    const due = !job.quote_due || job.quote_due.slice(0, 10) <= today;
    return `<tr><td><a href="/app/jobs/${job.id}">${esc(job.number)}</a></td><td>${esc(job.title)}</td><td>${age} days</td><td>${due ? "Follow-up due" : esc(job.quote_due ?? "")}</td>${
      seeMoney ? `<td>${money(version?.sell_total ?? job.sell_total)}</td>` : ""
    }</tr>`;
  });
  return `<h2>Quotes out</h2>
    ${lines.length ? `<table><thead><tr><th>Job</th><th>Title</th><th>Age</th><th>Follow-up</th>${seeMoney ? "<th>Sell incl GST</th>" : ""}</tr></thead><tbody>${lines.join("")}</tbody></table>` : `<p class="muted">No quotes are out.</p>`}`;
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
    <p class="muted">Win rate is won jobs divided by won plus lost, using the job's last update in the period. Quoted value is the latest quote written in the period.</p>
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
      lines.push(`<li><a href="/app/jobs/${job.id}">${esc(job.number)}</a> quote follow-up was due ${esc(job.quote_due)}</li>`);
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
