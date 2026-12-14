import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { app } from "../src/app";
import { hashPassword, signSession } from "../src/http/auth";
import { dashboardHtml } from "../src/http/dashboard";
import { parseJobForm, saveJob, type JobTypeOption } from "../src/http/jobs";
import { emptyPermissions, officePermissions, permissionsJson } from "../src/http/permissions";
import { shiftBooking } from "../src/http/schedule";
import { asD1, memoryDb } from "./sqlite";

const SECRET = "test-session-secret-value";
const types = (): JobTypeOption[] => [
  { code: "residential", name: "Residential", barrier: "housing", active: 1 },
  { code: "commercial", name: "Commercial", barrier: "other", active: 1 },
];

function database() {
  const db = memoryDb();
  for (const file of ["0001_schema.sql", "0002_seed.sql", "0005_auth.sql", "0006_roles_jobs.sql", "0008_schedule.sql", "0009_field.sql"]) {
    db.exec(readFileSync(fileURLToPath(new URL(`../migrations/${file}`, import.meta.url).href), "utf8"));
  }
  return db;
}

async function user(db: ReturnType<typeof database>, email: string, roleId: number) {
  const hash = await hashPassword("not-used-in-this-test-1");
  db.prepare("INSERT INTO staff_users (email, name, role, role_id, password_hash) VALUES (?, ?, 'staff', ?, ?)").run(email, email.split("@")[0], roleId, hash);
  const row = db.prepare("SELECT id FROM staff_users WHERE email = ?").get(email) as { id: number };
  return { id: row.id, cookie: await signSession(row.id, SECRET) };
}

function env(db: ReturnType<typeof database>) {
  return { DB: asD1(db), ENVIRONMENT: "development", SESSION_SECRET: SECRET } as unknown as Env;
}

async function post(db: ReturnType<typeof database>, path: string, cookie: string, fields: Record<string, string>) {
  return app.request(
    `http://example.com${path}`,
    { method: "POST", headers: { cookie: `bcl_session=${cookie}`, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(fields) },
    env(db),
  );
}

async function makeJob(db: ReturnType<typeof database>, name: string) {
  const parsed = parseJobForm({ customer_name: name, job_type_code: "residential", site_address: "12 Takapuna Road" }, types());
  const saved = await saveJob(asD1(db), parsed.draft!, "Tester", null);
  if (!("id" in saved)) throw new Error("job was not saved");
  return saved.id;
}

describe("schedule", () => {
  it("keeps the migration additive", () => {
    const sql = readFileSync(fileURLToPath(new URL("../migrations/0008_schedule.sql", import.meta.url).href), "utf8");
    expect(sql.includes("UPDATE")).toBe(false);
    expect(sql.includes("DELETE")).toBe(false);
    expect(sql.includes("DROP")).toBe(false);
  });

  it("shifts a booking onto another day or hour and keeps the length", () => {
    expect(shiftBooking("2026-12-09 09:30", "2026-12-09 11:00", "2026-12-11", "")).toEqual({
      starts_at: "2026-12-11 09:30",
      ends_at: "2026-12-11 11:00",
    });
    expect(shiftBooking("2026-12-09 09:30", "2026-12-09 11:00", "2026-12-09", "14")).toEqual({
      starts_at: "2026-12-09 14:30",
      ends_at: "2026-12-09 16:00",
    });
  });

  it("books a measure on one job and leaves the other job alone", async () => {
    const db = database();
    const matt = await user(db, "matt@example.com", 1);
    const booked = await makeJob(db, "Ada Homes");
    const other = await makeJob(db, "Other Homes");
    const created = await post(db, "/app/schedule", matt.cookie, {
      job_id: String(booked),
      kind: "measure",
      date: "2026-12-10",
      start: "09:30",
      end: "10:30",
      address: "12 Takapuna Road",
      staff_id: String(matt.id),
    });
    expect(created.status).toBe(302);
    const job = db.prepare("SELECT status, measure_date FROM jobs WHERE id = ?").get(booked) as { status: string; measure_date: string };
    expect(job).toEqual({ status: "measure", measure_date: "2026-12-10" });
    const untouched = db.prepare("SELECT status, measure_date FROM jobs WHERE id = ?").get(other) as { status: string; measure_date: string | null };
    expect(untouched.status).toBe("lead");
    expect(untouched.measure_date).toBeNull();

    db.prepare("UPDATE jobs SET status = 'quote_sent' WHERE id = ?").run(booked);
    const booking = db.prepare("SELECT id FROM schedule_bookings").get() as { id: number };
    const moved = await post(db, `/app/schedule/${booking.id}/move`, matt.cookie, {
      start: "2026-12-10 09:30",
      end: "2026-12-10 10:30",
      date: "2026-12-12",
      hour: "",
    });
    expect(moved.status).toBe(200);
    const after = db.prepare("SELECT status, measure_date, starts_at FROM jobs j JOIN schedule_bookings b ON b.job_id = j.id WHERE j.id = ?").get(booked) as {
      status: string;
      measure_date: string;
      starts_at: string;
    };
    expect(after.status).toBe("quote_sent");
    expect(after.measure_date).toBe("2026-12-12");
    expect(after.starts_at).toBe("2026-12-12 09:30");

    const byNumber = db.prepare("SELECT number FROM jobs WHERE id = ?").get(other) as { number: string };
    const numbered = await post(db, "/app/schedule", matt.cookie, {
      job_number: byNumber.number,
      kind: "delivery",
      date: "2026-12-15",
      start: "13:00",
      end: "14:00",
      staff_id: String(matt.id),
    });
    expect(numbered.status).toBe(302);
    const delivered = db.prepare("SELECT delivery_date FROM jobs WHERE id = ?").get(other) as { delivery_date: string };
    expect(delivered.delivery_date).toBe("2026-12-15");
  });

  it("gives each person a secret calendar feed and hides the token from the feed", async () => {
    const db = database();
    const matt = await user(db, "matt@example.com", 1);
    const office = await user(db, "office@example.com", 2);
    const jobId = await makeJob(db, "Ada Homes");
    await post(db, "/app/schedule", matt.cookie, {
      job_id: String(jobId),
      kind: "install",
      date: "2026-12-10",
      start: "08:00",
      end: "12:00",
      address: "12 Takapuna Road",
      staff_id: String(matt.id),
    });
    const page = await app.request("http://example.com/app/schedule", { headers: { cookie: `bcl_session=${matt.cookie}` } }, env(db));
    const html = await page.text();
    const token = (db.prepare("SELECT calendar_token FROM staff_users WHERE id = ?").get(matt.id) as { calendar_token: string }).calendar_token;
    expect(html.includes(`/cal/${token}.ics`)).toBe(true);
    const feed = await app.request(`http://example.com/cal/${token}.ics`, {}, env(db));
    expect(feed.status).toBe(200);
    expect(feed.headers.get("content-type")).toContain("text/calendar");
    const body = await feed.text();
    expect(body.includes("BEGIN:VEVENT")).toBe(true);
    expect(body.includes("BC-00001")).toBe(true);
    expect(body.includes(token)).toBe(false);
    const missing = await app.request("http://example.com/cal/not-a-real-token.ics", {}, env(db));
    expect(missing.status).toBe(404);
    const mine = await app.request("http://example.com/app/schedule/mine", { headers: { cookie: `bcl_session=${office.cookie}` } }, env(db));
    expect((await mine.text()).includes("BC-00001")).toBe(false);
    const install = db.prepare("SELECT status, install_date FROM jobs WHERE id = ?").get(jobId) as { status: string; install_date: string };
    expect(install.status).toBe("in_production");
    expect(install.install_date).toBe("2026-12-10");
  });
});

describe("dashboard", () => {
  it("shows sell totals to office and hides cost and margin", async () => {
    const db = database();
    const admin = await user(db, "matt@example.com", 1);
    const office = await user(db, "office@example.com", 2);
    db.prepare("INSERT INTO roles (name, permissions) VALUES ('Empty', ?)").run(permissionsJson(emptyPermissions()));
    const emptyRole = db.prepare("SELECT id FROM roles WHERE name = 'Empty'").get() as { id: number };
    const blank = await user(db, "blank@example.com", emptyRole.id);
    const quotedId = await makeJob(db, "Ada Homes");
    const glassId = await makeJob(db, "Glass Job");
    db.prepare("UPDATE jobs SET status = 'quote_sent', quote_due = '2026-12-01', updated_at = '2026-12-09 09:00:00' WHERE id = ?").run(quotedId);
    db.prepare("INSERT INTO quotes (job_id, number) VALUES (?, 'Q-00001')").run(quotedId);
    const quote = db.prepare("SELECT id FROM quotes").get() as { id: number };
    db.prepare(
      "INSERT INTO quote_versions (quote_id, version_no, status, sell_total, cost_total, nett_total, created_at) VALUES (?, 1, 'sent', 2222, 1111, 1932.17, '2026-12-01 09:00:00')",
    ).run(quote.id);
    db.prepare("UPDATE jobs SET status = 'in_production', updated_at = '2026-12-09 09:00:00' WHERE id = ?").run(glassId);
    db.prepare("INSERT INTO systems (code, name, active, completeness, uses_glass, definition_json) VALUES ('avon', 'Avon', 1, 'complete', 1, '{}')").run();
    db.prepare("INSERT INTO quotes (job_id, number) VALUES (?, 'Q-00002')").run(glassId);
    const glassQuote = db.prepare("SELECT id FROM quotes WHERE job_id = ?").get(glassId) as { id: number };
    db.prepare("INSERT INTO quote_versions (quote_id, version_no, status, created_at) VALUES (?, 1, 'accepted', '2026-12-02 09:00:00')").run(glassQuote.id);
    db.prepare("INSERT INTO quote_items (version_id, system_code, input_json) VALUES (?, 'avon', '{}')").run(
      (db.prepare("SELECT id FROM quote_versions WHERE quote_id = ?").get(glassQuote.id) as { id: number }).id,
    );
    db.prepare("INSERT INTO purchase_orders (job_id, number, supplier_name, status) VALUES (?, 'PO-00001', 'Unex', 'draft')").run(glassId);
    db.prepare(
      "INSERT INTO schedule_bookings (job_id, kind, title, starts_at, ends_at, address) VALUES (?, 'measure', 'Measure', '2026-12-10 09:00', '2026-12-10 10:00', '12 Takapuna Road')",
    ).run(quotedId);

    const adminUser = {
      id: admin.id,
      email: "matt@example.com",
      name: "matt",
      role: "Admin",
      admin: true,
      permissions: { invoicing: true, financials: true, costs: true, pricing_rules: true, settings: true, staff: true },
    };
    const officeUser = { id: office.id, email: "office@example.com", name: "office", role: "Office", admin: false, permissions: officePermissions() };
    const blankUser = { id: blank.id, email: "blank@example.com", name: "blank", role: "Empty", admin: false, permissions: emptyPermissions() };
    const adminHtml = await dashboardHtml(asD1(db), adminUser, "2026-12-09");
    const officeHtml = await dashboardHtml(asD1(db), officeUser, "2026-12-09");
    const blankHtml = await dashboardHtml(asD1(db), blankUser, "2026-12-09");
    expect(adminHtml.includes("Margin")).toBe(true);
    expect(adminHtml.includes("1,111.00")).toBe(true);
    expect(officeHtml.includes("2,222.00")).toBe(true);
    expect(officeHtml.includes("Margin")).toBe(false);
    expect(officeHtml.includes("1,111.00")).toBe(false);
    expect(blankHtml.includes("Margin")).toBe(false);
    expect(blankHtml.includes("$")).toBe(false);
    expect(officeHtml.includes("Follow-up due")).toBe(true);
    expect(officeHtml.includes("PO-00001")).toBe(true);
    expect(officeHtml.includes("BC-00001")).toBe(true);
    expect(officeHtml.includes("12 Takapuna Road")).toBe(true);
  });
});

describe("site measure handover", () => {
  it("keeps accepted work visible until a visit is booked or completed", async () => {
    const db = database();
    const id = await makeJob(db, "Sample site");
    const office = { id: 1, email: "office@example.com", name: "Office", role: "Office", admin: false, permissions: officePermissions() };
    const show = () => dashboardHtml(asD1(db), office, "2026-12-14");
    const link = `/app/schedule/new?job=${id}`;
    db.prepare("UPDATE jobs SET status='quote_sent' WHERE id=?").run(id);
    expect(await show()).not.toContain(link);
    db.prepare("UPDATE jobs SET status='accepted' WHERE id=?").run(id);
    expect(await show()).toContain(link);
    db.prepare("INSERT INTO schedule_bookings (job_id,kind,starts_at,ends_at) VALUES (?,'measure','2026-12-15 09:00','2026-12-15 10:00')").run(id);
    expect(await show()).not.toContain(link);
    db.exec("UPDATE schedule_bookings SET starts_at='2026-12-13 09:00', ends_at='2026-12-13 10:00'");
    expect(await show()).toContain(link);
    db.exec("UPDATE schedule_bookings SET completed_at='2026-12-13 10:00'");
    expect(await show()).not.toContain(link);
    db.exec("UPDATE jobs SET status='deposit_paid'");
    expect(await show()).not.toContain(link);
  });
});
