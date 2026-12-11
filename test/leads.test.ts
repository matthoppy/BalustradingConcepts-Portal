import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { app } from "../src/app";
import { hashPassword, signSession } from "../src/http/auth";
import { asD1, memoryDb } from "./sqlite";

const SECRET = "test-session-secret-value";
const TOKEN = "lead-test-token-value";

function database() {
  const db = memoryDb();
  for (const file of ["0001_schema.sql", "0002_seed.sql", "0005_auth.sql", "0006_roles_jobs.sql", "0008_schedule.sql"]) {
    db.exec(readFileSync(fileURLToPath(new URL(`../migrations/${file}`, import.meta.url).href), "utf8"));
  }
  return db;
}

function env(db: ReturnType<typeof database>, token: string | undefined = TOKEN) {
  return { DB: asD1(db), ENVIRONMENT: "development", SESSION_SECRET: SECRET, LEAD_INTAKE_TOKEN: token } as unknown as Env;
}

function post(db: ReturnType<typeof database>, body: unknown, token: string | undefined = TOKEN, origin?: string) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token) headers["x-lead-token"] = token;
  if (origin) headers.origin = origin;
  return app.request("http://example.com/api/leads", { method: "POST", headers, body: JSON.stringify(body) }, env(db, token === undefined ? undefined : TOKEN));
}

const sample = {
  name: "Harbour Demo",
  email: "harbour@example.com",
  phone: "09 828 8858",
  address: "14 Demo Wharf",
  suburb: "Avondale",
  message: "Need a balustrade along the deck.",
  product: "Balustrade",
  source: "website",
  page_url: "https://www.balustrading.co.nz/contact",
};

describe("website lead intake", () => {
  it("creates a lead job and reuses the customer on the same email", async () => {
    const db = database();
    const created = await post(db, sample);
    expect(created.status).toBe(201);
    const payload = (await created.json()) as { id: number };
    const job = db.prepare("SELECT number, status, lead_source, title, notes, job_type_code, region FROM jobs WHERE id = ?").get(payload.id) as {
      number: string;
      status: string;
      lead_source: string;
      title: string;
      notes: string;
      job_type_code: string;
      region: string;
    };
    expect(job.status).toBe("lead");
    expect(job.lead_source).toBe("website");
    expect(job.title).toBe("Balustrade");
    expect(job.notes).toContain("deck");
    expect(job.notes).toContain("https://www.balustrading.co.nz/contact");
    expect(job.region).toBe("West Auckland");
    expect(job.number.startsWith("BC-")).toBe(true);
    const event = db.prepare("SELECT actor_name, note FROM job_events WHERE job_id = ?").get(payload.id) as { actor_name: string; note: string };
    expect(event.actor_name).toBe("Website");
    expect(event.note).toContain("deck");
    const customer = db.prepare("SELECT id, name, code FROM customers WHERE email = ?").get("harbour@example.com") as { id: number; name: string; code: string };
    expect(customer.code).toBe(`C${String(customer.id).padStart(5, "0")}`);

    db.prepare("UPDATE customers SET name = 'Harbour Existing' WHERE id = ?").run(customer.id);
    const again = await post(db, { ...sample, name: "Someone Else", phone: "021 000 1111", message: "A second enquiry." });
    expect(again.status).toBe(201);
    const second = (await again.json()) as { id: number };
    expect(second.id).not.toBe(payload.id);
    const still = db.prepare("SELECT name FROM customers WHERE id = ?").get(customer.id) as { name: string };
    expect(still.name).toBe("Harbour Existing");
    expect((db.prepare("SELECT COUNT(*) AS n FROM jobs WHERE customer_id = ?").get(customer.id) as { n: number }).n).toBe(2);
  });

  it("rejects a missing or wrong token and a cross-origin login, and accepts a website origin on the lead route", async () => {
    const db = database();
    expect((await post(db, sample, "")).status).toBe(401);
    const wrong = await app.request(
      "http://example.com/api/leads",
      { method: "POST", headers: { "content-type": "application/json", "x-lead-token": "not-the-token" }, body: JSON.stringify(sample) },
      env(db),
    );
    expect(wrong.status).toBe(401);
    const unset = await app.request(
      "https://portal.balustrading.co.nz/api/leads",
      { method: "POST", headers: { origin: "https://www.balustrading.co.nz", "content-type": "application/json" }, body: "{}" },
      { ENVIRONMENT: "production", SESSION_SECRET: SECRET } as unknown as Env,
    );
    expect(unset.status).toBe(401);
    const allowed = await app.request(
      "https://portal.balustrading.co.nz/api/leads",
      {
        method: "POST",
        headers: { origin: "https://www.balustrading.co.nz", "content-type": "application/json", "x-lead-token": TOKEN },
        body: JSON.stringify(sample),
      },
      { ...env(db), ENVIRONMENT: "production" } as unknown as Env,
    );
    expect(allowed.status).toBe(201);
    const blocked = await app.request(
      "https://portal.balustrading.co.nz/app/login",
      { method: "POST", headers: { origin: "https://www.balustrading.co.nz" } },
      { ENVIRONMENT: "production", SESSION_SECRET: SECRET } as unknown as Env,
    );
    expect(blocked.status).toBe(403);
  });

  it("shows the new website lead on the dashboard", async () => {
    const db = database();
    await post(db, { ...sample, product: "Heat pump cover (Asko)" });
    const hash = await hashPassword("not-used-in-this-test-1");
    db.prepare("INSERT INTO staff_users (email, name, role, role_id, password_hash) VALUES ('office@example.com', 'Office', 'staff', 2, ?)").run(hash);
    const staff = db.prepare("SELECT id FROM staff_users WHERE email = 'office@example.com'").get() as { id: number };
    const cookie = await signSession(staff.id, SECRET);
    const page = await app.request("http://example.com/app", { headers: { cookie: `bcl_session=${cookie}` } }, env(db));
    const html = await page.text();
    expect(html).toContain("Website leads");
    expect(html).toContain("Heat pump cover (Asko)");
    expect(html).toContain("/app/jobs?status=lead");
    const job = db.prepare("SELECT job_type_code FROM jobs WHERE title = ?").get("Heat pump cover (Asko)") as { job_type_code: string };
    expect(job.job_type_code).toBe("heat_pump");
  });
});
