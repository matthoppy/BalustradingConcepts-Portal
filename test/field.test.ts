import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { app } from "../src/app";
import { getSystem } from "../src/designer/catalogue";
import { design } from "../src/designer/engine";
import { hashPassword, signSession } from "../src/http/auth";
import { aucklandToday } from "../src/http/dashboard";
import { parseJobForm, saveJob, type JobTypeOption } from "../src/http/jobs";
import { asD1, memoryDb } from "./sqlite";

const SECRET = "test-session-secret-value";
const types = (): JobTypeOption[] => [{ code: "residential", name: "Residential", barrier: "housing", active: 1 }];

function database() {
  const db = memoryDb();
  for (const file of ["0001_schema.sql", "0002_seed.sql", "0005_auth.sql", "0006_roles_jobs.sql", "0008_schedule.sql", "0009_field.sql", "0011_quote_options_lock.sql"]) {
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

async function get(db: ReturnType<typeof database>, path: string, cookie: string) {
  return app.request(`http://example.com${path}`, { headers: { cookie: `bcl_session=${cookie}` } }, env(db));
}

async function makeJob(db: ReturnType<typeof database>, name: string) {
  const parsed = parseJobForm(
    { customer_name: name, job_type_code: "residential", site_address: "14 Demo Wharf", site_contact_phone: "021 000 0000" },
    types(),
  );
  const saved = await saveJob(asD1(db), parsed.draft!, "Tester", null);
  if (!("id" in saved)) throw new Error("job was not saved");
  return saved.id;
}

describe("installer field work", () => {
  it("keeps the field migration additive and leaves Admin and Office alone", () => {
    const sql = readFileSync(fileURLToPath(new URL("../migrations/0009_field.sql", import.meta.url).href), "utf8");
    expect(sql.includes("UPDATE")).toBe(false);
    expect(sql.includes("DELETE")).toBe(false);
    expect(sql.includes("DROP")).toBe(false);
    const db = database();
    const roles = db.prepare("SELECT name, built_in, permissions FROM roles ORDER BY id").all() as Array<{ name: string; built_in: string | null; permissions: string }>;
    expect(roles.map((role) => role.built_in)).toEqual(["admin", null, "installer"]);
    expect(JSON.parse(roles[1].permissions).costs).toBe(0);
    expect(JSON.parse(roles[1].permissions).financials).toBe(1);
    expect(JSON.parse(roles[2].permissions).financials).toBe(0);
    expect(JSON.parse(roles[2].permissions).costs).toBe(0);
  });

  it("shows an installer only their jobs, and a completion or snag stays on that job", async () => {
    const db = database();
    const office = await user(db, "office@example.com", 2);
    const installerRole = db.prepare("SELECT id FROM roles WHERE built_in = 'installer'").get() as { id: number };
    const installer = await user(db, "guy@example.com", installerRole.id);
    const mine = await makeJob(db, "Harbour Demo");
    const other = await makeJob(db, "Other Homes");
    const day = aucklandToday();
    expect((await post(db, "/app/schedule", office.cookie, { job_id: String(mine), kind: "install", date: day, start: "09:00", end: "12:00", staff_id: String(installer.id), address: "14 Demo Wharf" })).status).toBe(302);
    expect((await post(db, "/app/schedule", office.cookie, { job_id: String(other), kind: "install", date: day, start: "13:00", end: "15:00", staff_id: String(office.id), address: "8 Sample Crescent" })).status).toBe(302);

    // The site sheet is the installer's: on their own job, with no prices, and only for that job's design.
    const ascot = getSystem("ascot")!;
    const drawn = design(ascot, { ...ascot.defaults, heightMm: 1000, sections: [{ lengthMm: 2000, bays: 2, cornerAfter: true }, { lengthMm: 1000, bays: 1 }] } as never);
    const quote = Number(db.prepare("INSERT INTO quotes (job_id, number) VALUES (?, 'Q-1')").run(mine).lastInsertRowid);
    const version = Number(db.prepare("INSERT INTO quote_versions (quote_id, version_no, status) VALUES (?, 1, 'accepted')").run(quote).lastInsertRowid);
    db.prepare("INSERT INTO quote_items (version_id, sort_order, system_code, description, input_json, result_json) VALUES (?, 1, 'ascot', 'Deck', '{}', ?)").run(version, JSON.stringify(drawn));
    const site = await (await get(db, `/app/jobs/${mine}/site`, installer.cookie)).text();
    expect(site).toContain("House at the top.");
    expect(site).not.toContain("$");
    expect((await get(db, `/app/jobs/${other}/site`, installer.cookie)).status).toBe(404);
    expect(await (await get(db, `/app/jobs/${other}/site?quote=${version}`, office.cookie)).text()).toContain("No design on this job yet");

    const mineNumber = (db.prepare("SELECT number FROM jobs WHERE id = ?").get(mine) as { number: string }).number;
    const otherNumber = (db.prepare("SELECT number FROM jobs WHERE id = ?").get(other) as { number: string }).number;
    const list = await (await get(db, "/app/jobs", installer.cookie)).text();
    expect(list).toContain(mineNumber);
    expect(list).not.toContain(otherNumber);
    expect(list).not.toContain("$");
    expect((await get(db, "/app/customers", installer.cookie)).status).toBe(403);
    expect((await get(db, "/app/pricebook", installer.cookie)).status).toBe(403);
    expect((await get(db, `/app/jobs/${other}`, installer.cookie)).status).toBe(404);

    const jobPage = await (await get(db, `/app/jobs/${mine}`, installer.cookie)).text();
    expect(jobPage).not.toContain("$");
    expect(jobPage).toContain("14 Demo Wharf");
    const today = await (await get(db, "/app/schedule/mine", installer.cookie)).text();
    expect(today).toContain(mineNumber);
    expect(today).not.toContain(otherNumber);
    expect(today).toContain("Open in maps");
    expect(today).toContain("tel:");

    const booking = db.prepare("SELECT id FROM schedule_bookings WHERE job_id = ?").get(mine) as { id: number };
    const done = await post(db, `/app/schedule/${booking.id}/complete`, installer.cookie, { note: "Rails are in and the site is tidy" });
    expect(done.status).toBe(302);
    expect((db.prepare("SELECT status FROM jobs WHERE id = ?").get(mine) as { status: string }).status).toBe("installed");
    expect((db.prepare("SELECT status FROM jobs WHERE id = ?").get(other) as { status: string }).status).toBe("in_production");
    const event = db.prepare("SELECT note, actor_name FROM job_events WHERE job_id = ? ORDER BY id DESC").get(mine) as { note: string; actor_name: string };
    expect(event.note).toContain("Rails are in");
    expect(event.actor_name).toBe("guy");

    const snag = await post(db, `/app/jobs/${mine}/snags`, installer.cookie, { category: "damaged_glass", severity: "high", description: "Pane cracked on the top rail" });
    expect(snag.status).toBe(302);
    const officeHome = await (await get(db, "/app", office.cookie)).text();
    expect(officeHome).toContain("Open snags");
    expect(officeHome).toContain("Pane cracked on the top rail");
    expect(officeHome).not.toContain("Margin");
    const installerHome = await (await get(db, "/app", installer.cookie)).text();
    expect(installerHome).not.toContain("$");

    const snagId = (db.prepare("SELECT id FROM job_snags WHERE job_id = ?").get(mine) as { id: number }).id;
    await post(db, `/app/jobs/${mine}/snags/${snagId}/resolve`, office.cookie, { resolution: "no" });
    expect((db.prepare("SELECT status FROM job_snags WHERE id = ?").get(snagId) as { status: string }).status).toBe("open");
    const returned = await post(db, `/app/jobs/${mine}/snags/${snagId}/return`, office.cookie, { date: day, start: "15:00", end: "16:00", assignee: String(installer.id) });
    expect(returned.status).toBe(302);
    await post(db, `/app/jobs/${mine}/snags/${snagId}/resolve`, office.cookie, { resolution: "Replacement pane ordered" });
    expect((db.prepare("SELECT status, resolution_note FROM job_snags WHERE id = ?").get(snagId) as { status: string; resolution_note: string }).resolution_note).toContain("Replacement");
    const linked = db.prepare("SELECT return_booking_id FROM job_snags WHERE id = ?").get(snagId) as { return_booking_id: number };
    expect(linked.return_booking_id).toBeGreaterThan(0);
    expect((db.prepare("SELECT status FROM jobs WHERE id = ?").get(mine) as { status: string }).status).toBe("installed");
    expect((await post(db, `/app/jobs/${mine}/snags/${snagId}/resolve`, installer.cookie, { resolution: "I fixed it myself" })).status).toBe(403);
  });
});
