import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { app } from "../src/app";
import { hashPassword, signSession } from "../src/http/auth";
import { loadJobRecord, loadParties, parseJobForm, saveJob, type JobTypeOption } from "../src/http/jobs";
import { asD1, memoryDb } from "./sqlite";

const SECRET = "test-session-secret-value";

function database() {
  const db = memoryDb();
  for (const file of ["0001_schema.sql", "0002_seed.sql", "0005_auth.sql", "0006_roles_jobs.sql", "0008_schedule.sql", "0009_field.sql", "0011_quote_options_lock.sql", "0025_job_planner.sql"]) {
    db.exec(readFileSync(fileURLToPath(new URL(`../migrations/${file}`, import.meta.url).href), "utf8"));
  }
  return db;
}

const types = (): JobTypeOption[] => [
  { code: "residential", name: "Residential", barrier: "housing", active: 1 },
  { code: "commercial", name: "Commercial", barrier: "other", active: 1 },
  { code: "pool", name: "Pool fence", barrier: "pool", active: 1 },
  { code: "heat_pump", name: "Heat pump cover", barrier: "none", active: 1 },
];

describe("jobs", () => {
  it("requires a customer and a job type, and rejects a bad email or phone", () => {
    const missing = parseJobForm({ customer_id: "", job_type_code: "residential" }, types());
    expect(missing.errors.join(" ")).toContain("customer");
    const badType = parseJobForm({ customer_name: "Ada", job_type_code: "" }, types());
    expect(badType.errors.join(" ")).toContain("job type");
    const bad = parseJobForm(
      { customer_name: "Ada", job_type_code: "residential", email: "not-an-email", phone: "12" },
      types(),
    );
    expect(bad.errors.length).toBe(2);
  });

  it("saves from a customer name and job type, then keeps an edited ship-to and region", async () => {
    const db = database();
    const d1 = asD1(db);
    const parsed = parseJobForm(
      {
        customer_name: "Ada Homes",
        job_type_code: "residential",
        phone: "09 555 1234",
        email: "ada@example.com",
        site_address: "12 Takapuna Road",
        ship_source: "custom",
        ship_name: "Site office",
        ship_address: "12 Takapuna Road",
      },
      types(),
    );
    expect(parsed.errors).toEqual([]);
    const saved = await saveJob(d1, parsed.draft!, "Matt", null);
    expect("id" in saved).toBe(true);
    if (!("id" in saved)) return;
    const job = await loadJobRecord(d1, saved.id);
    expect(job?.number).toBe("BC-00001");
    expect(job?.title).toBe("Ada Homes");
    expect(job?.region).toBe("North Shore");
    expect(job?.barrier).toBe("housing");
    expect(job?.children_present).toBe(1);
    const customer = db.prepare("SELECT code, email FROM customers").get() as { code: string; email: string };
    expect(customer.code).toBe("C00001");
    expect(customer.email).toBe("ada@example.com");
    const parties = await loadParties(d1, saved.id);
    expect(parties.ship?.source).toBe("custom");
    expect(parties.ship?.name).toBe("Site office");

    const edited = parseJobForm(
      {
        customer_id: String(job?.customer_id),
        customer_name: "Ada Homes",
        job_type_code: "commercial",
        title: "Ada balustrade",
        site_address: "12 Takapuna Road",
        region: "Waikato",
        ship_source: "custom",
        ship_name: "Gate 2",
        status: "quote_sent",
        phone: "09 555 1234",
      },
      types(),
    );
    const again = await saveJob(d1, edited.draft!, "Matt", saved.id);
    expect("id" in again).toBe(true);
    const updated = await loadJobRecord(d1, saved.id);
    expect(updated?.title).toBe("Ada balustrade");
    expect(updated?.region).toBe("Waikato");
    expect(updated?.job_type_code).toBe("commercial");
    expect(updated?.barrier).toBe("other");
    expect(updated?.status).toBe("quote_sent");
    const ship = await loadParties(d1, saved.id);
    expect(ship.ship?.name).toBe("Gate 2");
    expect(db.prepare("SELECT COUNT(*) AS n FROM jobs").get()).toMatchObject({ n: 1 });
  });
});

describe("permission gates", () => {
  it("stops Office opening costs, pricing rules and staff, and stops a settings user changing markups", async () => {
    const db = database();
    const hash = await hashPassword("not-used-in-this-test-1");
    db.prepare("INSERT INTO staff_users (email, name, role, role_id, password_hash) VALUES (?, ?, 'staff', 2, ?)").run(
      "office@example.com",
      "Office",
      hash,
    );
    db.prepare(
      "INSERT INTO roles (name, permissions) VALUES ('Settings only', '{\"settings\":1,\"costs\":0,\"invoicing\":0,\"financials\":0,\"pricing_rules\":0,\"staff\":0}')",
    ).run();
    const settingsRole = db.prepare("SELECT id FROM roles WHERE name = 'Settings only'").get() as { id: number };
    db.prepare("INSERT INTO staff_users (email, name, role, role_id, password_hash) VALUES (?, ?, 'staff', ?, ?)").run(
      "settings@example.com",
      "Settings",
      settingsRole.id,
      hash,
    );
    const officeId = (db.prepare("SELECT id FROM staff_users WHERE email = 'office@example.com'").get() as { id: number }).id;
    const settingsId = (db.prepare("SELECT id FROM staff_users WHERE email = 'settings@example.com'").get() as { id: number }).id;
    const office = await signSession(officeId, SECRET);
    const settings = await signSession(settingsId, SECRET);
    const bound = { DB: asD1(db), ENVIRONMENT: "development", SESSION_SECRET: SECRET } as Env;

    for (const path of ["/app/pricebook", "/app/systems", "/app/staff"]) {
      const response = await app.request(`http://example.com${path}`, { headers: { cookie: `bcl_session=${office}` } }, bound);
      expect(response.status).toBe(403);
    }

    db.prepare("INSERT INTO customers (name, class_code) VALUES ('Ada Homes', 'retail')").run();
    const customerId = Number(db.prepare("SELECT id FROM customers WHERE name = 'Ada Homes'").get() && (db.prepare("SELECT id FROM customers WHERE name = 'Ada Homes'").get() as { id: number }).id);
    db.prepare("INSERT INTO jobs (number, customer_id, title, status) VALUES ('BC-00009', ?, 'Ada', 'lead')").run(customerId);
    const jobId = (db.prepare("SELECT id FROM jobs WHERE number = 'BC-00009'").get() as { id: number }).id;
    db.prepare("INSERT INTO quotes (job_id, number) VALUES (?, 'Q-00009')").run(jobId);
    const quoteId = (db.prepare("SELECT id FROM quotes WHERE number = 'Q-00009'").get() as { id: number }).id;
    db.prepare(
      "INSERT INTO quote_versions (quote_id, version_no, status, cost_total, gross_total, nett_total, gst_total, sell_total) VALUES (?, 1, 'draft', 77.77, 1234.56, 1234.56, 185.18, 1419.74)",
    ).run(quoteId);
    const versionId = (db.prepare("SELECT id FROM quote_versions").get() as { id: number }).id;
    const quote = await app.request(
      `http://example.com/app/jobs/${jobId}/quotes/${versionId}`,
      { headers: { cookie: `bcl_session=${office}` } },
      bound,
    );
    expect(quote.status).toBe(200);
    const quoteHtml = await quote.text();
    expect(quoteHtml.includes("1,234.56")).toBe(true);
    expect(quoteHtml.includes("Draft Xero invoice")).toBe(true);
    expect(quoteHtml.includes("77.77")).toBe(false);
    expect(quoteHtml.includes("Aluminium markup")).toBe(false);

    const settingsPage = await app.request("http://example.com/app/settings", { headers: { cookie: `bcl_session=${office}` } }, bound);
    const settingsHtml = await settingsPage.text();
    expect(settingsPage.status).toBe(200);
    expect(settingsHtml.includes("Connect Xero")).toBe(true);
    expect(settingsHtml.includes("Aluminium markup")).toBe(false);
    expect(settingsHtml.includes("Labour rates")).toBe(false);

    db.prepare("INSERT INTO roles (name, permissions) VALUES ('Empty', '{}')").run();
    const emptyRole = (db.prepare("SELECT id FROM roles WHERE name = 'Empty'").get() as { id: number }).id;
    db.prepare("INSERT INTO staff_users (email, name, role, role_id, password_hash) VALUES ('empty@example.com', 'Empty', 'staff', ?, ?)").run(emptyRole, hash);
    const emptyId = (db.prepare("SELECT id FROM staff_users WHERE email = 'empty@example.com'").get() as { id: number }).id;
    const empty = await signSession(emptyId, SECRET);
    const deniedSettings = await app.request("http://example.com/app/settings", { headers: { cookie: `bcl_session=${empty}` } }, bound);
    expect(deniedSettings.status).toBe(403);
    const noInvoice = await app.request(
      `http://example.com/app/jobs/${jobId}/quotes/${versionId}`,
      { headers: { cookie: `bcl_session=${empty}` } },
      bound,
    );
    const noInvoiceHtml = await noInvoice.text();
    expect(noInvoiceHtml.includes("Draft Xero invoice")).toBe(false);
    expect(noInvoiceHtml.includes("1,234.56")).toBe(false);

    const before = (db.prepare("SELECT markup_aluminium FROM settings WHERE id = 1").get() as { markup_aluminium: number }).markup_aluminium;
    const blocked = await app.request(
      "http://example.com/app/settings",
      {
        method: "POST",
        headers: { cookie: `bcl_session=${office}`, "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ markup_aluminium: "9", gst: "0.15" }),
      },
      bound,
    );
    expect(blocked.status).toBe(403);
    const kept = await app.request(
      "http://example.com/app/settings",
      {
        method: "POST",
        headers: { cookie: `bcl_session=${settings}`, "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ markup_aluminium: "9", gst: "0.15" }),
      },
      bound,
    );
    expect(kept.status).toBe(302);
    const after = db.prepare("SELECT markup_aluminium, gst FROM settings WHERE id = 1").get() as {
      markup_aluminium: number;
      gst: number;
    };
    expect(after.markup_aluminium).toBe(before);
    expect(after.gst).toBe(0.15);
  });
});

describe("design lock, revisions and options (Matt, 12 Dec 2026)", () => {
  it("labels revisions with letters", async () => {
    const { revLabel } = await import("../src/app");
    expect([1, 2, 26, 27].map(revLabel)).toEqual(["Rev A", "Rev B", "Rev Z", "Rev AA"]);
  });

  it("lets only the locker or an admin change a locked design, and copies runs into a new option", async () => {
    const db = database();
    const hash = await hashPassword("not-used-in-this-test-1");
    const add = (email: string, name: string, role: string, roleId: number) => {
      db.prepare("INSERT INTO staff_users (email, name, role, role_id, password_hash) VALUES (?, ?, ?, ?, ?)").run(email, name, role, roleId, hash);
      return (db.prepare("SELECT id FROM staff_users WHERE email = ?").get(email) as { id: number }).id;
    };
    const kim = await signSession(add("kim@example.com", "Kim", "staff", 2), SECRET);
    const sam = await signSession(add("sam@example.com", "Sam", "staff", 2), SECRET);
    const boss = await signSession(add("boss@example.com", "Boss", "admin", 1), SECRET);
    const bound = { DB: asD1(db), ENVIRONMENT: "development", SESSION_SECRET: SECRET } as Env;
    db.prepare("INSERT INTO customers (name, class_code) VALUES ('Ada Homes', 'retail')").run();
    const customerId = (db.prepare("SELECT id FROM customers").get() as { id: number }).id;
    db.prepare("INSERT INTO jobs (number, customer_id, title, status) VALUES ('BC-00010', ?, 'Ada', 'measure')").run(customerId);
    const jobId = (db.prepare("SELECT id FROM jobs").get() as { id: number }).id;
    db.prepare("INSERT INTO quotes (job_id, number) VALUES (?, 'Q-00010')").run(jobId);
    const quoteId = (db.prepare("SELECT id FROM quotes").get() as { id: number }).id;
    db.prepare("INSERT INTO quote_versions (quote_id, version_no, status) VALUES (?, 1, 'draft')").run(quoteId);
    const versionId = (db.prepare("SELECT id FROM quote_versions").get() as { id: number }).id;
    db.prepare("INSERT INTO quote_items (version_id, sort_order, system_code, description, input_json) VALUES (?, 0, 'zz-none', 'Deck', '{}')").run(versionId);
    const base = `http://example.com/app/jobs/${jobId}/quotes/${versionId}`;
    const post = (path: string, who: string, body = "") =>
      app.request(`${base}${path}`, { method: "POST", headers: { cookie: `bcl_session=${who}`, "content-type": "application/x-www-form-urlencoded" }, body }, bound);
    const view = async (who: string) => (await app.request(base, { headers: { cookie: `bcl_session=${who}` } }, bound)).text();

    await post("/lock", kim);
    const locked = db.prepare("SELECT locked_by_name FROM quote_versions WHERE id = ?").get(versionId) as { locked_by_name: string };
    expect(locked.locked_by_name).toBe("Kim");
    expect(await view(kim)).toContain("Add run");
    const samView = await view(sam);
    expect(samView).toContain("Design locked by Kim");
    expect(samView).not.toContain("Add run");
    expect(samView).not.toContain("Unlock design");

    await post("/items", sam, "system=ascot");
    await post("/copy", sam);
    await post("/unlock", sam);
    expect((db.prepare("SELECT COUNT(*) AS n FROM quote_items").get() as { n: number }).n).toBe(1);
    expect((db.prepare("SELECT COUNT(*) AS n FROM quote_versions").get() as { n: number }).n).toBe(1);
    expect((db.prepare("SELECT locked_by_name FROM quote_versions WHERE id = ?").get(versionId) as { locked_by_name: string | null }).locked_by_name).toBe("Kim");

    await post("/unlock", boss);
    expect((db.prepare("SELECT locked_by_name FROM quote_versions WHERE id = ?").get(versionId) as { locked_by_name: string | null }).locked_by_name).toBeNull();

    await post("/option", sam, "option_name=Option+B%3A+Avon+black");
    const quotes = db.prepare("SELECT number, option_name FROM quotes ORDER BY id").all() as Array<{ number: string; option_name: string }>;
    expect(quotes.map((q) => q.option_name)).toEqual(["Option A", "Option B: Avon black"]);
    expect((db.prepare("SELECT COUNT(*) AS n FROM quote_items").get() as { n: number }).n).toBe(2);
    const jobHtml = await (await app.request(`http://example.com/app/jobs/${jobId}`, { headers: { cookie: `bcl_session=${kim}` } }, bound)).text();
    expect(jobHtml).toContain("Option B: Avon black");
    expect(jobHtml).toContain("Rev A");
  });
});

it("saves a mixed planner, rejects stale and frozen edits and issues only complete prices", async () => {
    const db = database();
    const hash = await hashPassword("not-used-in-this-test-1");
    const add = (email: string, name: string, role: string, roleId: number) => {
      db.prepare("INSERT INTO staff_users (email, name, role, role_id, password_hash) VALUES (?, ?, ?, ?, ?)").run(email, name, role, roleId, hash);
      return (db.prepare("SELECT id FROM staff_users WHERE email = ?").get(email) as { id: number }).id;
    };
    const kim = await signSession(add("kim@example.com", "Kim", "staff", 2), SECRET);
    const sam = await signSession(add("sam@example.com", "Sam", "staff", 2), SECRET);
    const boss = await signSession(add("boss@example.com", "Boss", "admin", 1), SECRET);
    const bound = { DB: asD1(db), ENVIRONMENT: "development", SESSION_SECRET: SECRET } as Env;
    db.prepare("INSERT INTO customers (name, class_code) VALUES ('Ada Homes', 'retail')").run();
    const customerId = (db.prepare("SELECT id FROM customers").get() as { id: number }).id;
    db.prepare("INSERT INTO jobs (number, customer_id, title, status) VALUES ('BC-00010', ?, 'Ada', 'measure')").run(customerId);
    const jobId = (db.prepare("SELECT id FROM jobs").get() as { id: number }).id;
    db.prepare("INSERT INTO quotes (job_id, number) VALUES (?, 'Q-00010')").run(jobId);
    const quoteId = (db.prepare("SELECT id FROM quotes").get() as { id: number }).id;
    db.prepare("INSERT INTO quote_versions (quote_id, version_no, status) VALUES (?, 1, 'draft')").run(quoteId);
    const versionId = (db.prepare("SELECT id FROM quote_versions").get() as { id: number }).id;
    const base = `http://example.com/app/jobs/${jobId}/quotes/${versionId}`;
    const post = (path: string, who: string, body = "") =>
      app.request(`${base}${path}`, { method: "POST", headers: { cookie: `bcl_session=${who}`, "content-type": "application/x-www-form-urlencoded" }, body }, bound);
    const view = async (who: string) => (await app.request(base, { headers: { cookie: `bcl_session=${who}` } }, bound)).text();


    const save = (who:string, revision:number, rate:number|null) => app.request(base+"/planner",{
      method:"POST",headers:{cookie:"bcl_session="+who,"content-type":"application/json"},
      body:JSON.stringify({revision,areas:[{kind:"run",name:"Fencing",w:7400,h:1200,d:100,angle:0,x:0,y:0,z:0,
        colour:"#000000",finish:"Black",rise:0,qty:1,note:"",edges:[{style:"DuraPanel Delta",family:"Fencing",
        unit:"m",rate:100,gate:"Pedestrian gate",width:1000,gateRate:rate}]}]})},bound);
    const version = () => db.prepare("SELECT status,sell_total FROM quote_versions WHERE id=?").get(versionId) as {status:string;sell_total:number|null};
    await post("/lock",kim);
    expect((await save(sam,0,100)).status).toBe(409);
    expect((await save(kim,0,null)).status).toBe(200);
    expect(version().sell_total).toBeNull();
    await post("/send",kim);
    expect(version().status).toBe("draft");
    expect((await save(kim,0,100)).status).toBe(409);
    expect((await save(kim,1,100)).status).toBe(200);
    expect(version().sell_total).toBeGreaterThan(0);
    expect(await view(kim)).toContain("Pedestrian gate");
    await post("/copy",kim);
    expect((db.prepare("SELECT COUNT(*) AS n FROM quote_versions WHERE planner_json IS NOT NULL").get() as {n:number}).n).toBe(2);
    await post("/send",kim);
    expect(version().status).toBe("sent");
    expect((await save(kim,2,800)).status).toBe(409);
});
