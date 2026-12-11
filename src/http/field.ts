import type { SessionUser } from "./auth";
import { many, one, run } from "./db";
import { esc, nzWhen } from "./html";
import { mapsUrl } from "./region";
import { addDays, kindMeta, saveBooking } from "./schedule";

export const SNAG_CATEGORIES = [
  ["wrong_measurement", "Wrong measurement"],
  ["damaged_glass", "Damaged glass"],
  ["missing_parts", "Missing parts"],
  ["site_not_ready", "Site not ready"],
  ["customer_issue", "Customer issue"],
  ["other", "Other"],
] as const;

export const SEVERITIES = ["low", "normal", "high"] as const;

const STAGE_RANK: Record<string, number> = {
  lead: 0,
  measure: 1,
  quote_sent: 2,
  accepted: 3,
  deposit_paid: 4,
  in_production: 5,
  installed: 6,
  invoiced: 7,
  paid: 8,
};

/** Where a finished visit should leave the job. Lost and cancelled stay put, and a later stage is not moved backward. */
export function completionStatus(kind: string, current: string): string | null {
  if (current === "lost" || current === "cancelled") return null;
  const rank = STAGE_RANK[current] ?? 0;
  const target = kind === "install" ? "installed" : kind === "measure" ? "measure" : kind === "delivery" || kind === "workshop" ? "in_production" : null;
  if (!target) return null;
  return rank < (STAGE_RANK[target] ?? rank) ? target : null;
}

export async function assignedToJob(db: D1Database, staffId: number, jobId: number): Promise<boolean> {
  const row = await one<{ id: number }>(
    db,
    `SELECT b.id FROM schedule_bookings b
     JOIN schedule_assignees a ON a.booking_id = b.id
     WHERE b.job_id = ? AND a.staff_id = ? LIMIT 1`,
    jobId,
    staffId,
  );
  return Boolean(row);
}

export async function finishVisit(
  db: D1Database,
  bookingId: number,
  staffId: number,
  actor: string,
  note: string,
  photoCount: number,
  restrictToAssignee: boolean,
): Promise<{ jobId: number } | { error: string }> {
  if (photoCount < 1 && note.trim().length < 8) {
    return { error: "Add at least one photo, or a short note if you cannot take one." };
  }
  const booking = await one<{ id: number; job_id: number; kind: string; completed_at: string | null }>(
    db,
    restrictToAssignee
      ? `SELECT b.id, b.job_id, b.kind, b.completed_at
         FROM schedule_bookings b
         JOIN schedule_assignees a ON a.booking_id = b.id AND a.staff_id = ?
         WHERE b.id = ?`
      : `SELECT b.id, b.job_id, b.kind, b.completed_at FROM schedule_bookings b WHERE b.id = ?`,
    ...(restrictToAssignee ? [staffId, bookingId] : [bookingId]),
  );
  if (!booking) return { error: "That visit is not on your schedule." };
  if (booking.completed_at) return { error: "This visit is already marked complete." };
  await run(
    db,
    "UPDATE schedule_bookings SET completed_at = datetime('now'), completed_by = ?, completion_note = ?, updated_at = datetime('now') WHERE id = ?",
    staffId,
    note.trim() || null,
    booking.id,
  );
  const job = await one<{ status: string }>(db, "SELECT status FROM jobs WHERE id = ?", booking.job_id);
  const next = job ? completionStatus(booking.kind, job.status) : null;
  if (next) {
    await run(db, "UPDATE jobs SET status = ?, updated_at = datetime('now') WHERE id = ?", next, booking.job_id);
    await run(
      db,
      "INSERT INTO job_events (job_id, status, note, actor_name) VALUES (?, ?, ?, ?)",
      booking.job_id,
      next,
      `Visit completed${note.trim() ? `: ${note.trim()}` : ""}`,
      actor,
    );
  } else if (job) {
    await run(
      db,
      "INSERT INTO job_events (job_id, status, note, actor_name) VALUES (?, ?, ?, ?)",
      booking.job_id,
      job.status,
      `Visit completed${note.trim() ? `: ${note.trim()}` : ""}`,
      actor,
    );
  }
  return { jobId: booking.job_id };
}

export async function createSnag(
  db: D1Database,
  input: { jobId: number; bookingId: number | null; category: string; severity: string; description: string; staffId: number; actor: string },
): Promise<{ id: number } | { error: string }> {
  const description = input.description.trim();
  if (description.length < 4) return { error: "Describe the snag." };
  const category = SNAG_CATEGORIES.some(([code]) => code === input.category) ? input.category : "other";
  const severity = SEVERITIES.includes(input.severity as (typeof SEVERITIES)[number]) ? input.severity : "normal";
  const id = await run(
    db,
    `INSERT INTO job_snags (job_id, booking_id, category, severity, description, reported_by, reported_name)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    input.jobId,
    input.bookingId,
    category,
    severity,
    description,
    input.staffId,
    input.actor,
  );
  const job = await one<{ status: string }>(db, "SELECT status FROM jobs WHERE id = ?", input.jobId);
  await run(
    db,
    "INSERT INTO job_events (job_id, status, note, actor_name) VALUES (?, ?, ?, ?)",
    input.jobId,
    job?.status ?? "lead",
    `Snag: ${labelOf(category)} (${severity}). ${description}`,
    input.actor,
  );
  return { id };
}

export async function resolveSnag(db: D1Database, snagId: number, jobId: number, actor: string, staffId: number, resolution: string): Promise<string | null> {
  const note = resolution.trim();
  if (note.length < 4) return "Add a resolution note.";
  const snag = await one<{ id: number; status: string }>(db, "SELECT id, status FROM job_snags WHERE id = ? AND job_id = ?", snagId, jobId);
  if (!snag) return "That snag was not found.";
  if (snag.status === "resolved") return "That snag is already resolved.";
  await run(
    db,
    `UPDATE job_snags SET status = 'resolved', resolution_note = ?, resolved_by = ?, resolved_name = ?, resolved_at = datetime('now') WHERE id = ?`,
    note,
    staffId,
    actor,
    snagId,
  );
  const job = await one<{ status: string }>(db, "SELECT status FROM jobs WHERE id = ?", jobId);
  await run(db, "INSERT INTO job_events (job_id, status, note, actor_name) VALUES (?, ?, ?, ?)", jobId, job?.status ?? "lead", `Snag resolved: ${note}`, actor);
  return null;
}

export async function scheduleReturn(
  db: D1Database,
  snagId: number,
  jobId: number,
  actor: string,
  staffId: number,
  when: { date: string; start: string; end: string; assignee: number },
): Promise<string | null> {
  const snag = await one<{ id: number; category: string; description: string }>(
    db,
    "SELECT id, category, description FROM job_snags WHERE id = ? AND job_id = ? AND status = 'open'",
    snagId,
    jobId,
  );
  if (!snag) return "That snag is not open.";
  const address = await one<{ address: string | null }>(db, "SELECT address FROM schedule_bookings WHERE job_id = ? AND address IS NOT NULL ORDER BY id DESC LIMIT 1", jobId);
  const saved = await saveBooking(
    db,
    {
      jobId,
      kind: "install",
      startsAt: `${when.date} ${when.start}`,
      endsAt: `${when.date} ${when.end}`,
      address: address?.address ?? "",
      notes: `Return visit for snag ${snag.id}: ${labelOf(snag.category)}. ${snag.description}`,
      staffIds: [when.assignee || staffId],
    },
    actor,
    staffId,
    null,
  );
  if ("errors" in saved) return saved.errors[0] ?? "Could not book the return visit.";
  await run(db, "UPDATE job_snags SET return_booking_id = ? WHERE id = ?", saved.id, snag.id);
  return null;
}

export async function saveFieldFile(
  db: D1Database,
  file: { jobId: number; key: string; name: string; type: string; size: number; kind: string; snagId: number | null; bookingId: number | null },
): Promise<void> {
  await run(
    db,
    "INSERT INTO job_files (job_id, r2_key, filename, content_type, size_bytes, kind, snag_id, booking_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    file.jobId,
    file.key,
    file.name,
    file.type,
    file.size,
    file.kind,
    file.snagId,
    file.bookingId,
  );
}

function labelOf(code: string): string {
  return SNAG_CATEGORIES.find(([value]) => value === code)?.[1] ?? code.replaceAll("_", " ");
}

function tel(phone: string | null): string {
  if (!phone) return "";
  const href = phone.replace(/[^\d+]/g, "");
  if (!href) return esc(phone);
  return `<a class="button" href="tel:${esc(href)}">${esc(phone)}</a>`;
}

const FIELD_SCRIPT = `<script>
document.querySelectorAll("form.field-form").forEach((form) => {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const state = form.querySelector(".save-state");
    if (state) state.textContent = "Saving…";
    try {
      const response = await fetch(form.action, { method: "POST", body: new FormData(form), credentials: "same-origin", redirect: "follow" });
      if (!response.ok) throw new Error("save failed");
      window.location.href = response.url;
    } catch {
      if (state) state.textContent = "Not saved. Check the connection and try again. Your photos are still on this phone.";
    }
  });
});
</script>`;

interface VisitRow {
  id: number;
  job_id: number;
  kind: string;
  starts_at: string;
  ends_at: string;
  address: string | null;
  notes: string | null;
  completed_at: string | null;
  completion_note: string | null;
  number: string;
  job_title: string;
  job_notes: string | null;
  access_notes: string | null;
  site_contact_phone: string | null;
  customer_phone: string | null;
  customer_mobile: string | null;
  customer_name: string;
}

export async function todayHtml(db: D1Database, user: SessionUser, today: string): Promise<string> {
  const until = addDays(today, 14);
  const rows = await many<VisitRow>(
    db,
    `SELECT b.id, b.job_id, b.kind, b.starts_at, b.ends_at, b.address, b.notes, b.completed_at, b.completion_note,
            j.number, j.title AS job_title, j.notes AS job_notes, j.access_notes, j.site_contact_phone,
            c.phone AS customer_phone, c.mobile AS customer_mobile, c.name AS customer_name
     FROM schedule_bookings b
     JOIN jobs j ON j.id = b.job_id
     JOIN customers c ON c.id = j.customer_id
     JOIN schedule_assignees a ON a.booking_id = b.id AND a.staff_id = ?
     WHERE substr(b.starts_at, 1, 10) >= ? AND substr(b.starts_at, 1, 10) < ?
     ORDER BY b.starts_at, b.id`,
    user.id,
    today,
    until,
  );
  const ids = [...new Set(rows.map((row) => row.job_id))];
  const items = ids.length
    ? await many<{ job_id: number; description: string | null; system_code: string | null }>(
        db,
        `SELECT q.job_id, i.description, i.system_code
         FROM quote_items i
         JOIN quote_versions v ON v.id = i.version_id
         JOIN quotes q ON q.id = v.quote_id
         WHERE q.job_id IN (${ids.map(() => "?").join(",")})
         ORDER BY i.sort_order, i.id`,
        ...ids,
      )
    : [];
  if (!rows.length) {
    return `<h1>Today</h1><div class="empty"><strong>Nothing assigned</strong><p>Visits for the next two weeks will show here.</p></div>`;
  }
  const cards = rows.map((row) => {
    const meta = kindMeta(row.kind);
    const phone = row.site_contact_phone || row.customer_mobile || row.customer_phone;
    const design = items
      .filter((item) => item.job_id === row.job_id)
      .slice(0, 8)
      .map((item) => `<li>${esc(item.system_code ?? "")} ${esc(item.description ?? "")}</li>`)
      .join("");
    const done = row.completed_at ? `<p class="status status-installed">Completed ${esc(nzWhen(row.completed_at))}</p>` : visitForms(row.job_id, row.id);
    return `<article class="visit" style="border-left:6px solid ${meta.color}">
      <p class="mine-kind">${esc(meta.label)} · ${esc(nzWhen(row.starts_at))}–${esc(row.ends_at.slice(11, 16))}</p>
      <p><a href="/app/jobs/${row.job_id}">${esc(row.number)} ${esc(row.job_title)}</a></p>
      <p>${esc(row.customer_name)}</p>
      ${row.address ? `<p>${esc(row.address)}</p><p><a class="button" href="${esc(mapsUrl(row.address))}">Open in maps</a></p>` : ""}
      ${phone ? `<p>${tel(phone)}</p>` : ""}
      ${row.access_notes ? `<p><strong>Access.</strong> ${esc(row.access_notes)}</p>` : ""}
      ${row.job_notes ? `<p>${esc(row.job_notes)}</p>` : ""}
      ${row.notes ? `<p class="muted">${esc(row.notes)}</p>` : ""}
      ${design ? `<h2>Design</h2><ul>${design}</ul>` : `<p class="muted">No design lines on this job yet.</p>`}
      ${done}
    </article>`;
  }).join("");
  return `<h1>Today</h1><p class="muted">Your visits for the next two weeks. Photos stay on this phone until the save finishes.</p>${cards}${FIELD_SCRIPT}`;
}

function visitForms(jobId: number, bookingId: number): string {
  const categories = SNAG_CATEGORIES.map(([code, label]) => `<option value="${code}">${label}</option>`).join("");
  return `<form class="field-form card" method="post" action="/app/schedule/${bookingId}/complete" enctype="multipart/form-data">
      <h2>Mark complete</h2>
      <label>Photos</label><input type="file" name="photos" accept="image/*" multiple>
      <p class="muted">Use the camera or choose from the gallery. Several photos are fine.</p>
      <label>Note, optional</label><textarea name="note" placeholder="What was finished"></textarea>
      <p><button type="submit">Mark this visit complete</button></p>
      <p class="save-state muted"></p>
    </form>
    <form class="field-form card" method="post" action="/app/jobs/${jobId}/snags" enctype="multipart/form-data">
      <input type="hidden" name="booking_id" value="${bookingId}">
      <h2>Report a snag</h2>
      <label>Category</label><select name="category">${categories}</select>
      <label>Severity</label><select name="severity"><option value="low">Low</option><option value="normal" selected>Normal</option><option value="high">High</option></select>
      <label>What is wrong</label><textarea name="description" required></textarea>
      <label>Photos</label><input type="file" name="photos" accept="image/*" multiple>
      <p><button class="danger" type="submit">Log snag</button></p>
      <p class="save-state muted"></p>
    </form>`;
}

export function snagList(
  snags: Array<{ id: number; job_id: number; number: string; category: string; severity: string; description: string; created_at: string; reported_name: string | null; status: string; resolution_note: string | null }>,
  canResolve: boolean,
): string {
  if (!snags.length) return `<h2>Open snags</h2><p class="muted">No open snags.</p>`;
  const rows = snags.map((snag) => {
    const resolve = canResolve && snag.status === "open"
      ? `<form method="post" action="/app/jobs/${snag.job_id}/snags/${snag.id}/resolve" class="grid">
          <div class="span-2"><label>Resolution</label><textarea name="resolution" required></textarea></div>
          <div><button type="submit">Resolve</button></div>
        </form>
        <form method="post" action="/app/jobs/${snag.job_id}/snags/${snag.id}/return" class="row">
          <input type="date" name="date" required><input type="time" name="start" value="08:00" required><input type="time" name="end" value="10:00" required>
          <button class="ghost" type="submit">Schedule return visit</button>
        </form>`
      : "";
    const badge = snag.status === "open" ? `<span class="status status-quote_sent">Open</span>` : `<span class="status status-installed">Resolved</span>`;
    return `<article class="card"><p><a href="/app/jobs/${snag.job_id}">${esc(snag.number)}</a> ${badge} ${esc(labelOf(snag.category))} · ${esc(snag.severity)}</p>
      <p>${esc(snag.description)}</p>
      <p class="muted">${esc(snag.reported_name ?? "")} · ${esc(nzWhen(snag.created_at))}</p>
      ${snag.resolution_note ? `<p>Resolved: ${esc(snag.resolution_note)}</p>` : ""}
      ${resolve}</article>`;
  }).join("");
  return `<h2>Open snags</h2>${rows}`;
}

export { labelOf };
