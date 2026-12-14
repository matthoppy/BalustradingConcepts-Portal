import { needsReview, reportVersion } from "./quote-review";
import type { SessionUser } from "./auth";
import { many, one, run } from "./db";
import { can } from "./permissions";
import { emptyState, esc, money, nzDate, statusLabel, statusPill, JOB_STATUSES } from "./html";

const SORTS: Record<string, string> = {
  updated: "j.updated_at",
  number: "j.number",
  status: "j.status",
  customer: "c.name",
};

export async function moveJobStage(db: D1Database, jobId: number, status: string, actor: string): Promise<string | null> {
  if (!JOB_STATUSES.includes(status as (typeof JOB_STATUSES)[number])) return "That stage is not valid.";
  const job = await one<{ id: number; status: string }>(db, "SELECT id, status FROM jobs WHERE id = ?", jobId);
  if (!job) return "That job was not found.";
  if (job.status === status) return null;
  await run(db, "UPDATE jobs SET status = ?, updated_at = datetime('now') WHERE id = ?", status, jobId);
  await run(db, "INSERT INTO job_events (job_id, status, note, actor_name) VALUES (?, ?, 'Moved on the board', ?)", jobId, status, actor);
  return null;
}

interface ListQuery {
  scope: string;
  search: string;
  status: string;
  type: string;
  salesperson: string;
  from: string;
  to: string;
  sort: string;
  dir: string;
  page: number;
  view: string;
}

function readQuery(params: URLSearchParams, user: SessionUser): ListQuery {
  const page = Math.max(1, Number(params.get("page") || 1) || 1);
  const sort = SORTS[params.get("sort") || ""] ? params.get("sort") || "updated" : "updated";
  const dir = params.get("dir") === "asc" ? "asc" : "desc";
  const view = params.get("view") === "board" ? "board" : "table";
  let salesperson = params.get("salesperson") || "";
  if (salesperson === "me") salesperson = String(user.id);
  return {
    scope: ["review", "active", "v6"].includes(params.get("scope") || "") ? params.get("scope")! : "",
    search: (params.get("search") || "").trim(),
    status: params.get("status") || "",
    type: params.get("type") || "",
    salesperson,
    from: params.get("from") || "",
    to: params.get("to") || "",
    sort,
    dir,
    page,
    view,
  };
}

function where(query: ListQuery, user: SessionUser): { sql: string; binds: Array<string | number> } {
  const binds: Array<string | number> = [];
  const parts = ["1 = 1"];
  if (query.scope === "review") parts.push(needsReview);
  if (query.scope === "active") parts.push("NOT " + needsReview);
  if (query.scope === "v6") parts.push("j.number LIKE 'V6-%'");
  if (query.search) {
    parts.push("(instr(lower(j.number), lower(?)) OR instr(lower(j.title), lower(?)) OR EXISTS (SELECT 1 FROM customers sc WHERE sc.id = j.customer_id AND instr(lower(sc.name),lower(?))))");
    binds.push(query.search, query.search, query.search);
  }
  if (user.installer) {
    parts.push(`EXISTS (SELECT 1 FROM schedule_bookings b JOIN schedule_assignees a ON a.booking_id = b.id WHERE b.job_id = j.id AND a.staff_id = ?)`);
    binds.push(user.id);
  }
  if (query.status && JOB_STATUSES.includes(query.status as (typeof JOB_STATUSES)[number])) {
    parts.push("j.status = ?");
    binds.push(query.status);
  }
  if (query.type) {
    parts.push("j.job_type_code = ?");
    binds.push(query.type);
  }
  if (query.salesperson && Number(query.salesperson) > 0) {
    parts.push("j.assignee_id = ?");
    binds.push(Number(query.salesperson));
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(query.from)) {
    parts.push("substr(j.updated_at, 1, 10) >= ?");
    binds.push(query.from);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(query.to)) {
    parts.push("substr(j.updated_at, 1, 10) <= ?");
    binds.push(query.to);
  }
  return { sql: parts.join(" AND "), binds };
}

export async function jobsPage(db: D1Database, user: SessionUser, params: URLSearchParams): Promise<string> {
  const query = readQuery(params, user);
  const filter = where(query, user);
  const seeMoney = can(user, "financials") && !user.installer;
  const types = await many<{ code: string; name: string }>(db, "SELECT code, name FROM job_types WHERE active = 1 ORDER BY sort_order, name");
  const people = user.installer ? [] : await many<{ id: number; name: string }>(db, "SELECT id, name FROM staff_users ORDER BY name");
  const counts = await many<{ status: string; n: number }>(
    db,
    `SELECT j.status AS status, COUNT(*) AS n FROM jobs j WHERE ${filter.sql} GROUP BY j.status`,
    ...filter.binds,
  );
  const views = `<p class="row noprint">
    <a class="button ${query.view === "table" && !query.status && !query.scope ? "" : "ghost"}" href="/app/jobs">All</a>
    <a class="button ${query.scope === "review" ? "" : "ghost"}" href="/app/jobs?scope=review">Review V6 quotes</a>
    <a class="button ${query.scope === "v6" ? "" : "ghost"}" href="/app/jobs?scope=v6">V6 history</a>
    <a class="button ${query.status === "quote_sent" ? "" : "ghost"}" href="/app/jobs?status=quote_sent&scope=active">Open quotes</a>
    <a class="button ${query.status === "in_production" ? "" : "ghost"}" href="/app/jobs?status=in_production">In production</a>
    ${user.installer ? "" : `<a class="button ghost" href="/app/jobs?salesperson=me">Mine</a>`}
    <a class="button ${query.view === "board" ? "" : "ghost"}" href="/app/jobs?view=board&scope=${query.scope}">Board</a>
    <a class="button ${query.view === "table" ? "" : "ghost"}" href="/app/jobs?view=table&scope=${query.scope}">Table</a>
    ${user.installer ? "" : `<a class="button" href="/app/jobs/new">New job</a>`}
  </p>
  <p class="row">${JOB_STATUSES.map((status) => {
    const n = counts.find((row) => row.status === status)?.n ?? 0;
    return `<a class="status status-${status}" href="/app/jobs?status=${status}&view=${query.view}&scope=${query.scope}">${esc(statusLabel(status))} ${n}</a>`;
  }).join("")}</p>`;
  const form = `<form method="get" class="card grid noprint">
    <input type="hidden" name="view" value="${query.view}">
    <input type="hidden" name="scope" value="${query.scope}">
    <div><label>Job number, title or customer<input name="search" value="${esc(query.search)}"></label></div>
    <div><label>Stage</label><select name="status"><option value="">Any</option>${JOB_STATUSES.map((status) => `<option value="${status}" ${query.status === status ? "selected" : ""}>${esc(statusLabel(status))}</option>`).join("")}</select></div>
    <div><label>Type</label><select name="type"><option value="">Any</option>${types.map((type) => `<option value="${esc(type.code)}" ${query.type === type.code ? "selected" : ""}>${esc(type.name)}</option>`).join("")}</select></div>
    ${people.length ? `<div><label>Salesperson</label><select name="salesperson"><option value="">Anyone</option>${people.map((person) => `<option value="${person.id}" ${query.salesperson === String(person.id) ? "selected" : ""}>${esc(person.name)}</option>`).join("")}</select></div>` : ""}
    <div><label>Updated from</label><input type="date" name="from" value="${esc(query.from)}"></div>
    <div><label>Updated to</label><input type="date" name="to" value="${esc(query.to)}"></div>
    <div><label>Sort</label><select name="sort"><option value="updated">Updated</option><option value="number" ${query.sort === "number" ? "selected" : ""}>Job number</option><option value="customer" ${query.sort === "customer" ? "selected" : ""}>Customer</option><option value="status" ${query.sort === "status" ? "selected" : ""}>Stage</option></select></div>
    <div><button type="submit">Apply</button></div>
  </form>`;
  const body = query.view === "board"
    ? await board(db, filter, seeMoney, !user.installer)
    : await table(db, query, filter, seeMoney, !user.installer);
  return `<h1>Jobs</h1>${views}${query.scope === "review" ? "<p>Imported sent quotes without a follow-up date. Open a job and set its follow-up date to return it to Open quotes.</p>" : ""}${form}${body}${query.view === "board" && !user.installer ? BOARD_SCRIPT : ""}`;
}

async function table(
  db: D1Database,
  query: ListQuery,
  filter: { sql: string; binds: Array<string | number> },
  seeMoney: boolean,
  canEdit = false,
): Promise<string> {
  const pageSize = 40;
  const totalRow = await one<{ n: number }>(db, `SELECT COUNT(*) AS n FROM jobs j WHERE ${filter.sql}`, ...filter.binds);
  const total = totalRow?.n ?? 0;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(query.page, pages);
  const order = `${SORTS[query.sort] || "j.updated_at"} ${query.dir === "asc" ? "ASC" : "DESC"}`;
  const rows = await many<{ id: number; number: string; title: string; status: string; customer: string; updated_at: string; sell_total: number | null }>(
    db,
    `SELECT j.id, j.number, j.title, j.status, j.updated_at, c.name AS customer,
            (SELECT v.sell_total FROM quote_versions v WHERE v.id = ${reportVersion}) AS sell_total
     FROM jobs j JOIN customers c ON c.id = j.customer_id
     WHERE ${filter.sql}
     ORDER BY ${order}
     LIMIT ? OFFSET ?`,
    ...filter.binds,
    pageSize,
    (page - 1) * pageSize,
  );
  if (!rows.length) return emptyState("No jobs", "Nothing matches these filters.");
  const queryString = new URLSearchParams({
    view: "table",
    scope: query.scope,
    search: query.search,
    status: query.status,
    type: query.type,
    salesperson: query.salesperson,
    from: query.from,
    to: query.to,
    sort: query.sort,
    dir: query.dir,
  });
  const pager = `<p class="pager"><span class="muted">${total} jobs · page ${page} of ${pages}</span>
    ${page > 1 ? `<a class="button ghost" href="/app/jobs?${queryString}&page=${page - 1}">Previous</a>` : ""}
    ${page < pages ? `<a class="button ghost" href="/app/jobs?${queryString}&page=${page + 1}">Next</a>` : ""}</p>`;
  return `${pager}<table class="jobs-table"><thead><tr><th>Job</th><th>Customer</th><th>Title</th><th>Stage</th><th>Updated</th>${seeMoney ? "<th>Sell incl GST</th>" : ""}</tr></thead><tbody>
    ${rows
      .map(
        (job) =>
          `<tr class="job-row" data-href="/app/jobs/${job.id}"><td><a href="/app/jobs/${job.id}">${esc(job.number)}</a></td><td>${esc(job.customer)}</td><td>${esc(job.title)}</td><td class="stage-cell">${canEdit ? stagePicker(job.id, job.status) : statusPill(job.status)}</td><td>${esc(nzDate(job.updated_at))}</td>${seeMoney ? `<td>${money(job.sell_total)}</td>` : ""}</tr>`,
      )
      .join("")}</tbody></table>${pager}${TABLE_SCRIPT}`;
}

/** Stage cell: tap the pill to get a small box of stages; picking one saves it straight away. */
function stagePicker(jobId: number, status: string): string {
  return `<details class="menu stage-menu" data-job="${jobId}">
    <summary title="Change stage">${statusPill(status)}</summary>
    <div class="menu-pop stage-pop">${JOB_STATUSES.map(
      (s) => `<button type="button" class="stage-opt${s === status ? " current" : ""}" data-status="${s}">${statusPill(s)}</button>`,
    ).join("")}</div>
  </details>`;
}

const TABLE_SCRIPT = `<script>
  document.querySelectorAll("tr.job-row").forEach((row) => {
    row.addEventListener("click", (event) => {
      if (event.target.closest("a, button, summary, details, input, select")) return;
      location.href = row.dataset.href;
    });
  });
  document.querySelectorAll(".stage-menu .stage-opt").forEach((option) => {
    option.addEventListener("click", async () => {
      const menu = option.closest(".stage-menu");
      const status = option.dataset.status;
      const response = await fetch("/app/jobs/" + menu.dataset.job + "/stage", { method: "POST", body: new URLSearchParams({ status }), credentials: "same-origin" });
      if (!response.ok) { alert(await response.text()); return; }
      menu.querySelector("summary").innerHTML = option.innerHTML;
      menu.querySelectorAll(".stage-opt").forEach((o) => o.classList.toggle("current", o === option));
      menu.open = false;
    });
  });
</script>`;

async function board(db: D1Database, filter: { sql: string; binds: Array<string | number> }, seeMoney: boolean, canDrag: boolean): Promise<string> {
  const rows = await many<{ id: number; number: string; title: string; status: string; customer: string; sell_total: number | null }>(
    db,
    `SELECT id, number, title, status, customer, sell_total FROM (
       SELECT j.id, j.number, j.title, j.status, c.name AS customer, j.updated_at,
              (SELECT v.sell_total FROM quote_versions v WHERE v.id = ${reportVersion}) AS sell_total,
              ROW_NUMBER() OVER (PARTITION BY j.status ORDER BY j.updated_at DESC) AS rn
       FROM jobs j JOIN customers c ON c.id = j.customer_id
       WHERE ${filter.sql}
     ) AS listed WHERE rn <= 30`,
    ...filter.binds,
  );
  const columns = JOB_STATUSES.map((status) => {
    const cards = rows
      .filter((row) => row.status === status)
      .map(
        (row) =>
          `<a class="board-card" ${canDrag ? `draggable="true" data-job="${row.id}"` : ""} href="/app/jobs/${row.id}"><strong>${esc(row.number)}</strong><span>${esc(row.title)}</span><span class="muted">${esc(row.customer)}</span>${seeMoney && row.sell_total != null ? `<span>${money(row.sell_total)}</span>` : ""}</a>`,
      )
      .join("");
    return `<section class="board-col" data-drop-status="${status}"><h2>${esc(statusLabel(status))} <span>${cards ? rows.filter((row) => row.status === status).length : 0}</span></h2>${cards || `<p class="muted">Empty</p>`}</section>`;
  }).join("");
  return `<div class="board">${columns}</div>${canDrag ? `<p class="muted noprint">Drag a card to another stage. Only that job changes.</p>` : ""}`;
}

const BOARD_SCRIPT = `<script>
document.querySelectorAll("[data-job]").forEach((card) => {
  card.addEventListener("dragstart", (event) => event.dataTransfer.setData("text/plain", card.dataset.job || ""));
});
document.querySelectorAll("[data-drop-status]").forEach((column) => {
  column.addEventListener("dragover", (event) => event.preventDefault());
  column.addEventListener("drop", async (event) => {
    event.preventDefault();
    const id = event.dataTransfer.getData("text/plain");
    if (!id) return;
    const body = new URLSearchParams({ status: column.dataset.dropStatus || "" });
    const response = await fetch("/app/jobs/" + id + "/stage", { method: "POST", body, credentials: "same-origin" });
    if (response.ok) window.location.reload();
  });
});
</script>`;
