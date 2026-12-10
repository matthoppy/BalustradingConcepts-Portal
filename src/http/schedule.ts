import { esc, nzDate } from "./html";
import { many, one, run } from "./db";
import { mapsUrl } from "./region";
import type { SessionUser } from "./auth";

export const BOOKING_KINDS = [
  { code: "measure", label: "Measure", color: "#1364cd", minutes: 60, dateColumn: "measure_date", stage: "measure" },
  { code: "install", label: "Install", color: "#0b3f86", minutes: 240, dateColumn: "install_date", stage: "in_production" },
  { code: "delivery", label: "Delivery", color: "#1f7a4d", minutes: 60, dateColumn: "delivery_date", stage: "in_production" },
  { code: "workshop", label: "Workshop", color: "#8a5a00", minutes: 480, dateColumn: "workshop_date", stage: "in_production" },
  { code: "followup", label: "Follow-up", color: "#7c3aed", minutes: 30, dateColumn: null, stage: null },
] as const;

export type BookingKind = (typeof BOOKING_KINDS)[number]["code"];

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

export interface BookingDraft {
  jobId: number;
  kind: BookingKind;
  startsAt: string;
  endsAt: string;
  address: string;
  notes: string;
  staffIds: number[];
}

export interface BookingRow {
  id: number;
  job_id: number;
  kind: string;
  title: string | null;
  starts_at: string;
  ends_at: string;
  address: string | null;
  notes: string | null;
  number: string;
  job_title: string;
  staff_names: string | null;
}

const STAMP = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/;

export function stampMinutes(value: string): number | null {
  const match = STAMP.exec(value);
  if (!match) return null;
  const [, year, month, day, hour, minute] = match;
  return Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute)) / 60000;
}

export function minutesToStamp(total: number): string {
  const date = new Date(total * 60000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
}

/** Move a booking onto another day, or another hour, keeping its length. */
export function shiftBooking(start: string, end: string, date: string, hour: string): { starts_at: string; ends_at: string } | null {
  const startMin = stampMinutes(start);
  const endMin = stampMinutes(end);
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (startMin == null || endMin == null || endMin <= startMin || !day) return null;
  const match = STAMP.exec(start);
  if (!match) return null;
  const minutes = Number(match[5]);
  const nextHour = hour === "" ? Number(match[4]) : Number(hour);
  if (!Number.isInteger(nextHour) || nextHour < 0 || nextHour > 23) return null;
  const [, year, month, dayNum] = day;
  const next = Date.UTC(Number(year), Number(month) - 1, Number(dayNum), nextHour, minutes) / 60000;
  return { starts_at: minutesToStamp(next), ends_at: minutesToStamp(next + (endMin - startMin)) };
}

export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  return minutesToStamp(Date.UTC(year, month - 1, day + days) / 60000).slice(0, 10);
}

export function startOfWeek(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const delta = weekday === 0 ? -6 : 1 - weekday;
  return addDays(date, delta);
}

export function monthGridStart(date: string): string {
  return startOfWeek(`${date.slice(0, 7)}-01`);
}

export function kindMeta(kind: string) {
  return BOOKING_KINDS.find((item) => item.code === kind) ?? BOOKING_KINDS[0];
}

function newCalendarToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export async function ensureCalendarToken(db: D1Database, staffId: number): Promise<string> {
  const existing = await one<{ calendar_token: string | null }>(db, "SELECT calendar_token FROM staff_users WHERE id = ?", staffId);
  if (existing?.calendar_token) return existing.calendar_token;
  const token = newCalendarToken();
  await run(db, "UPDATE staff_users SET calendar_token = ? WHERE id = ? AND calendar_token IS NULL", token, staffId);
  const row = await one<{ calendar_token: string }>(db, "SELECT calendar_token FROM staff_users WHERE id = ?", staffId);
  return row?.calendar_token || token;
}

export function readBookingForm(body: Record<string, string | string[]>): { draft?: BookingDraft; errors: string[] } {
  const errors: string[] = [];
  const jobId = Number(body.job_id);
  if (!Number.isInteger(jobId) || jobId <= 0) errors.push("Choose a job.");
  const kind = String(body.kind || "");
  if (!BOOKING_KINDS.some((item) => item.code === kind)) errors.push("Choose a booking type.");
  const date = String(body.date || "");
  const start = String(body.start || "");
  const end = String(body.end || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) {
    errors.push("Enter a date and a start and finish time.");
  }
  const startsAt = `${date} ${start}`;
  const endsAt = `${date} ${end}`;
  if (errors.length === 0 && (stampMinutes(endsAt) ?? 0) <= (stampMinutes(startsAt) ?? 0)) errors.push("Finish must be after the start.");
  const rawStaff = body.staff_id;
  const staffIds = (Array.isArray(rawStaff) ? rawStaff : rawStaff ? [rawStaff] : [])
    .map((value) => Number(value))
    .filter((value) => Number.isInteger(value) && value > 0);
  if (staffIds.length === 0) errors.push("Assign at least one person.");
  if (errors.length) return { errors };
  return {
    errors,
    draft: {
      jobId,
      kind: kind as BookingKind,
      startsAt,
      endsAt,
      address: String(body.address || "").trim(),
      notes: String(body.notes || "").trim(),
      staffIds: [...new Set(staffIds)],
    },
  };
}

async function jobExists(db: D1Database, jobId: number): Promise<boolean> {
  const row = await one<{ id: number }>(db, "SELECT id FROM jobs WHERE id = ?", jobId);
  return Boolean(row);
}

/** Write the booking's date onto that one job, and move the stage forward. Other jobs are left alone. */
export async function applyBookingToJob(db: D1Database, jobId: number, kind: string, startsAt: string, actor: string): Promise<void> {
  const meta = BOOKING_KINDS.find((item) => item.code === kind);
  if (!meta?.dateColumn || !meta.stage) return;
  const date = startsAt.slice(0, 10);
  const job = await one<{ status: string }>(db, "SELECT status FROM jobs WHERE id = ?", jobId);
  if (!job) return;
  const column = meta.dateColumn;
  if (job.status === "lost" || job.status === "cancelled") {
    await run(db, `UPDATE jobs SET ${column} = ?, updated_at = datetime('now') WHERE id = ?`, date, jobId);
    return;
  }
  const current = STAGE_RANK[job.status] ?? 0;
  const target = STAGE_RANK[meta.stage] ?? current;
  if (current < target) {
    await run(db, `UPDATE jobs SET ${column} = ?, status = ?, updated_at = datetime('now') WHERE id = ?`, date, meta.stage, jobId);
    await run(db, "INSERT INTO job_events (job_id, status, note, actor_name) VALUES (?, ?, 'Booked on the calendar', ?)", jobId, meta.stage, actor);
    return;
  }
  await run(db, `UPDATE jobs SET ${column} = ?, updated_at = datetime('now') WHERE id = ?`, date, jobId);
}

async function replaceAssignees(db: D1Database, bookingId: number, staffIds: number[]): Promise<void> {
  await run(db, "DELETE FROM schedule_assignees WHERE booking_id = ?", bookingId);
  for (const staffId of staffIds) {
    await run(db, "INSERT INTO schedule_assignees (booking_id, staff_id) VALUES (?, ?)", bookingId, staffId);
  }
}

export async function saveBooking(
  db: D1Database,
  draft: BookingDraft,
  actor: string,
  createdBy: number,
  bookingId: number | null,
): Promise<{ id: number } | { errors: string[] }> {
  if (!(await jobExists(db, draft.jobId))) return { errors: ["That job was not found."] };
  const title = `${kindMeta(draft.kind).label}`;
  let id = bookingId;
  if (id == null) {
    id = await run(
      db,
      `INSERT INTO schedule_bookings (job_id, kind, title, starts_at, ends_at, address, notes, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      draft.jobId,
      draft.kind,
      title,
      draft.startsAt,
      draft.endsAt,
      draft.address,
      draft.notes,
      createdBy,
    );
  } else {
    const existing = await one<{ id: number }>(db, "SELECT id FROM schedule_bookings WHERE id = ?", id);
    if (!existing) return { errors: ["That booking was not found."] };
    await run(
      db,
      `UPDATE schedule_bookings SET job_id = ?, kind = ?, title = ?, starts_at = ?, ends_at = ?, address = ?, notes = ?, updated_at = datetime('now') WHERE id = ?`,
      draft.jobId,
      draft.kind,
      title,
      draft.startsAt,
      draft.endsAt,
      draft.address,
      draft.notes,
      id,
    );
  }
  await replaceAssignees(db, id, draft.staffIds);
  await applyBookingToJob(db, draft.jobId, draft.kind, draft.startsAt, actor);
  return { id };
}

export async function moveBooking(
  db: D1Database,
  bookingId: number,
  startsAt: string,
  endsAt: string,
  actor: string,
): Promise<{ id: number } | { errors: string[] }> {
  if (stampMinutes(startsAt) == null || stampMinutes(endsAt) == null || (stampMinutes(endsAt) ?? 0) <= (stampMinutes(startsAt) ?? 0)) {
    return { errors: ["That time is not valid."] };
  }
  const booking = await one<{ id: number; job_id: number; kind: string }>(db, "SELECT id, job_id, kind FROM schedule_bookings WHERE id = ?", bookingId);
  if (!booking) return { errors: ["That booking was not found."] };
  await run(db, "UPDATE schedule_bookings SET starts_at = ?, ends_at = ?, updated_at = datetime('now') WHERE id = ?", startsAt, endsAt, bookingId);
  await applyBookingToJob(db, booking.job_id, booking.kind, startsAt, actor);
  return { id: bookingId };
}

export async function defaultAddress(db: D1Database, jobId: number): Promise<string> {
  const row = await one<{ address: string }>(
    db,
    `SELECT COALESCE(
       (SELECT address FROM job_parties WHERE job_id = j.id AND role = 'ship' AND address IS NOT NULL AND trim(address) != ''),
       s.address,
       c.address,
       ''
     ) AS address
     FROM jobs j
     JOIN customers c ON c.id = j.customer_id
     LEFT JOIN sites s ON s.id = j.site_id
     WHERE j.id = ?`,
    jobId,
  );
  return row?.address ?? "";
}

export async function bookingsBetween(db: D1Database, startDate: string, endDate: string, staffId = 0): Promise<BookingRow[]> {
  return many<BookingRow>(
    db,
    `SELECT b.id, b.job_id, b.kind, b.title, b.starts_at, b.ends_at, b.address, b.notes, j.number, j.title AS job_title,
            (SELECT group_concat(u.name, ', ') FROM schedule_assignees a JOIN staff_users u ON u.id = a.staff_id WHERE a.booking_id = b.id) AS staff_names
     FROM schedule_bookings b
     JOIN jobs j ON j.id = b.job_id
     WHERE substr(b.starts_at, 1, 10) >= ? AND substr(b.starts_at, 1, 10) < ?
       AND (? = 0 OR EXISTS (SELECT 1 FROM schedule_assignees a WHERE a.booking_id = b.id AND a.staff_id = ?))
     ORDER BY b.starts_at, b.id`,
    startDate,
    endDate,
    staffId,
    staffId,
  );
}

function eventCard(row: BookingRow): string {
  const meta = kindMeta(row.kind);
  const map = row.address ? ` <a href="${esc(mapsUrl(row.address))}">Map</a>` : "";
  return `<a class="cal-event" draggable="true" data-booking="${row.id}" data-start="${esc(row.starts_at)}" data-end="${esc(row.ends_at)}" href="/app/schedule/${row.id}" style="border-left:4px solid ${meta.color}">
    <strong>${esc(meta.label)}</strong> ${esc(row.starts_at.slice(11, 16))}
    <span>${esc(row.number)} ${esc(row.job_title)}</span>
    ${row.address ? `<span>${esc(row.address)}${map}</span>` : ""}
    ${row.staff_names ? `<span class="muted">${esc(row.staff_names)}</span>` : ""}
  </a>`;
}

const DRAG_SCRIPT = `<script>
document.querySelectorAll("[data-booking]").forEach((el) => {
  el.addEventListener("dragstart", (event) => {
    event.dataTransfer.setData("text/plain", el.dataset.booking || "");
    event.dataTransfer.setData("application/x-bcl-start", el.dataset.start || "");
    event.dataTransfer.setData("application/x-bcl-end", el.dataset.end || "");
  });
});
document.querySelectorAll("[data-drop]").forEach((el) => {
  el.addEventListener("dragover", (event) => event.preventDefault());
  el.addEventListener("drop", async (event) => {
    event.preventDefault();
    const id = event.dataTransfer.getData("text/plain");
    const start = event.dataTransfer.getData("application/x-bcl-start");
    const end = event.dataTransfer.getData("application/x-bcl-end");
    const date = el.dataset.date || "";
    const hour = el.dataset.hour || "";
    const body = new URLSearchParams({ start, end, date, hour });
    const response = await fetch("/app/schedule/" + id + "/move", { method: "POST", body, credentials: "same-origin" });
    if (response.ok) window.location.reload();
  });
});
</script>`;

export function calendarHtml(
  rows: BookingRow[],
  view: "day" | "week" | "month",
  anchor: string,
  feedUrl: string,
  people: Array<{ id: number; name: string }> = [],
  staffId = 0,
): string {
  const byDay = new Map<string, BookingRow[]>();
  for (const row of rows) {
    const day = row.starts_at.slice(0, 10);
    byDay.set(day, [...(byDay.get(day) ?? []), row]);
  }
  const legend = BOOKING_KINDS.map((item) => `<span class="cal-key" style="border-left:4px solid ${item.color}"><i style="background:${item.color}"></i>${item.label}</span>`).join("");
  const staffQuery = staffId ? `&staff=${staffId}` : "";
  const step = view === "month" ? 28 : view === "week" ? 7 : 1;
  const peopleFilter = people.length
    ? `<form method="get" class="row"><input type="hidden" name="view" value="${view}"><input type="hidden" name="date" value="${esc(anchor)}"><label>Installer</label><select name="staff" onchange="this.form.submit()"><option value="">Everyone</option>${people
        .map((person) => `<option value="${person.id}" ${person.id === staffId ? "selected" : ""}>${esc(person.name)}</option>`)
        .join("")}</select></form>`
    : "";
  const nav = `<p class="row noprint">
    <a class="button ghost" href="/app/schedule?view=${view}&date=${addDays(anchor, -step)}${staffQuery}">Previous</a>
    <a class="button ghost" href="/app/schedule?view=${view}&date=${addDays(anchor, step)}${staffQuery}">Next</a>
    <a class="button ${view === "day" ? "" : "ghost"}" href="/app/schedule?view=day&date=${anchor}${staffQuery}">Day</a>
    <a class="button ${view === "week" ? "" : "ghost"}" href="/app/schedule?view=week&date=${anchor}${staffQuery}">Week</a>
    <a class="button ${view === "month" ? "" : "ghost"}" href="/app/schedule?view=month&date=${anchor}${staffQuery}">Month</a>
    <a class="button" href="/app/schedule/new?date=${anchor}">New booking</a>
    <a class="button ghost" href="/app/schedule/mine">Today</a>
  </p>
  ${peopleFilter}
  <p class="cal-legend">${legend}</p>
  <p class="muted">Drag a booking to another day, or to an hour on the day view. The job date moves with it.</p>
  <details class="noprint"><summary>Calendar feed for this login</summary><p><input readonly value="${esc(feedUrl)}"></p><p class="muted">This link is a secret. Anyone with it can see your bookings.</p></details>`;

  if (view === "day") {
    const hours = Array.from({ length: 12 }, (_, index) => index + 7);
    const body = hours
      .map((hour) => {
        const label = String(hour).padStart(2, "0") + ":00";
        const events = (byDay.get(anchor) ?? []).filter((row) => Number(row.starts_at.slice(11, 13)) === hour);
        return `<div class="cal-hour" data-drop data-date="${anchor}" data-hour="${hour}"><span>${label}</span><div>${events.map(eventCard).join("")}</div></div>`;
      })
      .join("");
    return `${nav}<h1>${esc(nzDate(anchor))}</h1><div class="cal-day">${body}</div>${DRAG_SCRIPT}`;
  }

  if (view === "week") {
    const start = startOfWeek(anchor);
    const days = Array.from({ length: 7 }, (_, index) => addDays(start, index));
    const body = days
      .map((day) => `<div class="cal-col" data-drop data-date="${day}"><strong>${esc(day.slice(8))} ${esc(weekday(day))}</strong>${(byDay.get(day) ?? []).map(eventCard).join("")}</div>`)
      .join("");
    return `${nav}<h1>Week of ${esc(nzDate(start))}</h1><div class="cal-week">${body}</div>${DRAG_SCRIPT}`;
  }

  const start = monthGridStart(anchor);
  const cells = Array.from({ length: 42 }, (_, index) => addDays(start, index));
  const body = cells
    .map((day) => {
      const outside = day.slice(0, 7) !== anchor.slice(0, 7) ? " cal-out" : "";
      return `<div class="cal-cell${outside}" data-drop data-date="${day}"><a href="/app/schedule?view=day&date=${day}">${Number(day.slice(8))}</a>${(byDay.get(day) ?? []).map(eventCard).join("")}</div>`;
    })
    .join("");
  const [year, month] = anchor.split("-").map(Number);
  const monthName = new Date(Date.UTC(year, month - 1, 1)).toLocaleString("en-NZ", { month: "long", year: "numeric", timeZone: "UTC" });
  return `${nav}<h1>${esc(monthName)}</h1><div class="cal-month">${body}</div>${DRAG_SCRIPT}`;
}

function weekday(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
}

export function myScheduleHtml(rows: BookingRow[]): string {
  if (rows.length === 0) return `<h1>My schedule</h1><p class="muted">Nothing assigned to you in the next two months.</p><p><a href="/app/schedule">Full calendar</a></p>`;
  let last = "";
  const blocks: string[] = [];
  for (const row of rows) {
    const day = row.starts_at.slice(0, 10);
    if (day !== last) {
      blocks.push(`<h2>${esc(day)} ${esc(weekday(day))}</h2>`);
      last = day;
    }
    const meta = kindMeta(row.kind);
    const map = row.address ? `<a class="button" href="${esc(mapsUrl(row.address))}">Map</a>` : "";
    blocks.push(`<article class="mine-card" style="border-left:6px solid ${meta.color}">
      <p class="mine-kind">${esc(meta.label)} · ${esc(row.starts_at.slice(11, 16))}–${esc(row.ends_at.slice(11, 16))}</p>
      <p><a href="/app/jobs/${row.job_id}">${esc(row.number)} ${esc(row.job_title)}</a></p>
      ${row.address ? `<p>${esc(row.address)}</p>` : ""}
      <p class="row">${map} <a class="button ghost" href="/app/schedule/${row.id}">Open</a></p>
    </article>`);
  }
  return `<h1>My schedule</h1><p><a href="/app/schedule">Full calendar</a></p>${blocks.join("")}`;
}

export async function myBookings(db: D1Database, staffId: number, fromDate: string): Promise<BookingRow[]> {
  const until = addDays(fromDate, 62);
  return many<BookingRow>(
    db,
    `SELECT b.id, b.job_id, b.kind, b.title, b.starts_at, b.ends_at, b.address, b.notes, j.number, j.title AS job_title, NULL AS staff_names
     FROM schedule_bookings b
     JOIN jobs j ON j.id = b.job_id
     JOIN schedule_assignees a ON a.booking_id = b.id AND a.staff_id = ?
     WHERE substr(b.starts_at, 1, 10) >= ? AND substr(b.starts_at, 1, 10) < ?
     ORDER BY b.starts_at, b.id`,
    staffId,
    fromDate,
    until,
  );
}

export function bookingFormHtml(
  action: string,
  jobs: Array<{ id: number; number: string; title: string }>,
  staff: Array<{ id: number; name: string }>,
  value: { jobId: number; kind: string; date: string; start: string; end: string; address: string; notes: string; staffIds: number[] },
  errors: string[],
): string {
  const jobOptions = jobs
    .map((job) => `<option value="${job.id}" ${job.id === value.jobId ? "selected" : ""}>${esc(job.number)} ${esc(job.title)}</option>`)
    .join("");
  const kinds = BOOKING_KINDS.map((item) => `<option value="${item.code}" ${item.code === value.kind ? "selected" : ""}>${item.label}</option>`).join("");
  const people = staff
    .map(
      (person) =>
        `<label class="check"><input type="checkbox" name="staff_id" value="${person.id}" ${value.staffIds.includes(person.id) ? "checked" : ""}> ${esc(person.name)}</label>`,
    )
    .join("");
  return `<form method="post" action="${esc(action)}" class="card grid">
    ${errors.map((error) => `<div class="warn span-2">${esc(error)}</div>`).join("")}
    <div class="span-2"><label>Job</label><select name="job_id"><option value="">Choose a recent job</option>${jobOptions}</select></div>
    <div class="span-2"><label>Or job number</label><input name="job_number" placeholder="BC-00001"></div>
    <div><label>Type</label><select name="kind">${kinds}</select></div>
    <div><label>Date</label><input type="date" name="date" value="${esc(value.date)}" required></div>
    <div><label>Start</label><input type="time" name="start" value="${esc(value.start)}" required></div>
    <div><label>Finish</label><input type="time" name="end" value="${esc(value.end)}" required></div>
    <div class="span-2"><label>Site address</label><input name="address" value="${esc(value.address)}"></div>
    <div class="span-2"><label>Notes</label><textarea name="notes">${esc(value.notes)}</textarea></div>
    <div class="span-2"><label>Assigned staff</label><div class="row">${people}</div></div>
    <div><button type="submit">Save booking</button></div>
  </form>`;
}

/** Recent jobs for the dropdown, plus the job already on the form, or a search. */
export async function jobChoices(
  db: D1Database,
  includeId = 0,
  query = "",
): Promise<Array<{ id: number; number: string; title: string }>> {
  const q = query.trim();
  const rows = q
    ? await many<{ id: number; number: string; title: string }>(
        db,
        "SELECT id, number, title FROM jobs WHERE number LIKE ? OR title LIKE ? ORDER BY number LIMIT 50",
        `%${q}%`,
        `%${q}%`,
      )
    : await many<{ id: number; number: string; title: string }>(
        db,
        "SELECT id, number, title FROM jobs ORDER BY updated_at DESC LIMIT 80",
      );
  if (includeId > 0 && !rows.some((row) => row.id === includeId)) {
    const extra = await one<{ id: number; number: string; title: string }>(db, "SELECT id, number, title FROM jobs WHERE id = ?", includeId);
    if (extra) rows.unshift(extra);
  }
  return rows;
}

/** A typed job number books that job when the dropdown does not include it. */
export async function resolveJobNumber(db: D1Database, body: Record<string, string | string[]>): Promise<void> {
  const current = Number(body.job_id);
  if (Number.isInteger(current) && current > 0) return;
  const number = String(body.job_number || "").trim();
  if (!number) return;
  const row = await one<{ id: number }>(db, "SELECT id FROM jobs WHERE number = ? COLLATE NOCASE", number);
  if (row) body.job_id = String(row.id);
}

export async function staffChoices(db: D1Database): Promise<Array<{ id: number; name: string }>> {
  return many(db, "SELECT id, name FROM staff_users ORDER BY name");
}

export async function bookingDetail(db: D1Database, id: number) {
  const booking = await one<{ id: number; job_id: number; kind: string; starts_at: string; ends_at: string; address: string | null; notes: string | null }>(
    db,
    "SELECT id, job_id, kind, starts_at, ends_at, address, notes FROM schedule_bookings WHERE id = ?",
    id,
  );
  if (!booking) return null;
  const staff = await many<{ staff_id: number }>(db, "SELECT staff_id FROM schedule_assignees WHERE booking_id = ?", id);
  return { booking, staffIds: staff.map((row) => row.staff_id) };
}

function icsEscape(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll("\n", "\\n").replaceAll(",", "\\,").replaceAll(";", "\\;");
}

export async function icalForToken(db: D1Database, token: string): Promise<string | null> {
  const user = await one<{ id: number; name: string }>(db, "SELECT id, name FROM staff_users WHERE calendar_token = ?", token);
  if (!user) return null;
  const rows = await many<BookingRow>(
    db,
    `SELECT b.id, b.job_id, b.kind, b.title, b.starts_at, b.ends_at, b.address, b.notes, j.number, j.title AS job_title, NULL AS staff_names
     FROM schedule_bookings b
     JOIN jobs j ON j.id = b.job_id
     JOIN schedule_assignees a ON a.booking_id = b.id AND a.staff_id = ?
     ORDER BY b.starts_at`,
    user.id,
  );
  const events = rows.map((row) => {
    const summary = `${kindMeta(row.kind).label}: ${row.number} ${row.job_title}`;
    const description = [row.notes || "", row.number].filter(Boolean).join("\\n");
    return `BEGIN:VEVENT\r\nUID:booking-${row.id}@balustrading.co.nz\r\nDTSTART:${icsDate(row.starts_at)}\r\nDTEND:${icsDate(row.ends_at)}\r\nSUMMARY:${icsEscape(summary)}\r\nLOCATION:${icsEscape(row.address || "")}\r\nDESCRIPTION:${icsEscape(description)}\r\nEND:VEVENT`;
  });
  return `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Balustrading Concepts//Portal//EN\r\nX-WR-CALNAME:${icsEscape(user.name)} BCL\r\n${events.join("\r\n")}\r\nEND:VCALENDAR\r\n`;
}

function icsDate(stamp: string): string {
  const match = STAMP.exec(stamp);
  if (!match) return "";
  return `${match[1]}${match[2]}${match[3]}T${match[4]}${match[5]}00`;
}

export function feedUrl(origin: string, token: string): string {
  return `${origin}/cal/${token}.ics`;
}

export function viewRange(view: "day" | "week" | "month", anchor: string): { start: string; end: string } {
  if (view === "day") return { start: anchor, end: addDays(anchor, 1) };
  if (view === "week") {
    const start = startOfWeek(anchor);
    return { start, end: addDays(start, 7) };
  }
  const start = monthGridStart(anchor);
  return { start, end: addDays(start, 42) };
}

export type { SessionUser };
