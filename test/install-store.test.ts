import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { app } from "../src/app";
import { hashPassword, signSession } from "../src/http/auth";
import { parseJobForm, saveJob, type JobTypeOption } from "../src/http/jobs";
import { choosePedestal, heardNumber, pedestalHeight, STACK_DEFAULTS, viewRdLongBalcony } from "../src/install/setout";
import { asD1, memoryDb } from "./sqlite";

const SECRET = "test-session-secret-value";
const types = (): JobTypeOption[] => [{ code: "residential", name: "Residential", barrier: "housing", active: 1 }];

function database() {
  const db = memoryDb();
  for (const file of ["0001_schema.sql", "0002_seed.sql", "0005_auth.sql", "0006_roles_jobs.sql", "0008_schedule.sql", "0009_field.sql", "0011_quote_options_lock.sql", "0015_install_guide.sql"]) {
    db.exec(readFileSync(fileURLToPath(new URL(`../migrations/${file}`, import.meta.url).href), "utf8"));
  }
  return db;
}

async function setup() {
  const db = database();
  const hash = await hashPassword("not-used-in-this-test-1");
  db.prepare("INSERT INTO staff_users (email, name, role, role_id, password_hash) VALUES (?, ?, 'staff', ?, ?)").run("office@example.com", "office", 2, hash);
  const row = db.prepare("SELECT id FROM staff_users WHERE email = ?").get("office@example.com") as { id: number };
  const cookie = await signSession(row.id, SECRET);
  const parsed = parseJobForm({ customer_name: "Install Test", job_type_code: "residential", site_address: "43 View Rd", site_contact_phone: "021 000 0000" }, types());
  const saved = await saveJob(asD1(db), parsed.draft!, "Tester", null);
  if (!("id" in saved)) throw new Error("job was not saved");
  const env = { DB: asD1(db), ENVIRONMENT: "development", SESSION_SECRET: SECRET } as unknown as Env;
  const call = (path: string, body?: unknown) =>
    app.request(
      `http://example.com${path}`,
      body === undefined
        ? { headers: { cookie: `bcl_session=${cookie}` } }
        : { method: "POST", headers: { cookie: `bcl_session=${cookie}`, "content-type": "application/json", origin: "http://example.com" }, body: JSON.stringify(body) },
      env,
    );
  return { db, jobId: saved.id, call };
}

describe("pedestal heights", () => {
  it("takes the stack off the drop below finished floor", () => {
    // Staff reads 1,450 at the door FFL and 1,560 at the pedestal: 110 below FFL, less the 113 stack.
    expect(pedestalHeight(1450, 1560, STACK_DEFAULTS)).toBe(-3);
    expect(pedestalHeight(1450, 1650, STACK_DEFAULTS)).toBe(87);
  });

  it("picks the pedestal and flags the gap the order doesn't cover", () => {
    expect(choosePedestal(28)).toMatchObject({ code: "KJD2-033", ok: true });
    expect(choosePedestal(50)).toMatchObject({ code: "KJD2-068", ok: false });
    expect(choosePedestal(87)).toMatchObject({ code: "KJD2-157", ok: true });
    expect(choosePedestal(12).ok).toBe(false);
    expect(choosePedestal(180).ok).toBe(false);
  });

  it("hears staff readings said as digits or words", () => {
    expect(heardNumber("1,560")).toBe(1560);
    expect(heardNumber("one five six oh")).toBe(1560);
    expect(heardNumber("next")).toBeNull();
  });
});

describe("install guide saved on the job", () => {
  it("saves the set-out, readings and progress, and reset clears progress", async () => {
    const { jobId, call } = await setup();
    expect(await (await call(`/app/jobs/${jobId}/install/data`)).json()).toMatchObject({ setout: null, records: [] });

    const setout = viewRdLongBalcony();
    expect((await call(`/app/jobs/${jobId}/install/setout`, { setout, stack: STACK_DEFAULTS, ffl: 1450 })).status).toBe(200);
    expect((await call(`/app/jobs/${jobId}/install/record`, { label: "B1/J1", kind: "pedestal", done: true, reading: 1650, height: 87, pedestal: "KJD2-157" })).status).toBe(200);
    expect((await call(`/app/jobs/${jobId}/install/record`, { label: "B1/J1", kind: "pedestal", done: true, reading: 1652, height: 89, pedestal: "KJD2-157" })).status).toBe(200);

    const data = (await (await call(`/app/jobs/${jobId}/install/data`)).json()) as { setout: { name: string }; ffl: number; records: Array<Record<string, unknown>> };
    expect(data.setout.name).toBe(setout.name);
    expect(data.ffl).toBe(1450);
    expect(data.records).toHaveLength(1);
    expect(data.records[0]).toMatchObject({ label: "B1/J1", done: 1, reading_mm: 1652, height_mm: 89, pedestal: "KJD2-157", updated_by: "office" });

    await call(`/app/jobs/${jobId}/install/setout`, { setout, stack: STACK_DEFAULTS, ffl: 1450, reset: true });
    expect(((await (await call(`/app/jobs/${jobId}/install/data`)).json()) as { records: unknown[] }).records).toEqual([]);
  });

  it("rejects bad input and unknown jobs", async () => {
    const { jobId, call } = await setup();
    expect((await call(`/app/jobs/${jobId}/install/setout`, { setout: { points: "no" } })).status).toBe(400);
    expect((await call(`/app/jobs/${jobId}/install/record`, { kind: "pedestal" })).status).toBe(400);
    expect((await call(`/app/jobs/999999/install/data`)).status).toBe(404);
  });

  it("shows the page with the job id for saving", async () => {
    const { jobId, call } = await setup();
    const page = await (await call(`/app/jobs/${jobId}/install`)).text();
    expect(page).toContain(`data-job="${jobId}"`);
  });
});
