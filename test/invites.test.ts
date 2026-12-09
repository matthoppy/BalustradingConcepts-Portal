import { describe, expect, it } from "vitest";
import { app } from "../src/app";
import { hashPassword, signSession } from "../src/http/auth";
import { asD1, memoryDb } from "./sqlite";

const SECRET = "test-session-secret-value";

function schema() {
  const db = memoryDb();
  db.exec(`
    CREATE TABLE staff_users (
      id INTEGER PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'staff',
      password_hash TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      role_id INTEGER
    );
    CREATE TABLE roles (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      built_in TEXT,
      permissions TEXT NOT NULL
    );
    INSERT INTO roles (id, name, built_in, permissions) VALUES
      (1, 'Admin', 'admin', '{"invoicing":1,"financials":1,"costs":1,"pricing_rules":1,"settings":1,"staff":1}'),
      (2, 'Office', NULL, '{"invoicing":1,"financials":1,"costs":0,"pricing_rules":0,"settings":0,"staff":0}');
    CREATE TABLE login_attempts (
      id INTEGER PRIMARY KEY,
      bucket TEXT NOT NULL,
      attempted_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE bootstrap (id INTEGER PRIMARY KEY CHECK (id = 1), used_at TEXT);
    INSERT INTO bootstrap (id, used_at) VALUES (1, datetime('now'));
    CREATE TABLE staff_invites (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      role_id INTEGER NOT NULL,
      token TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_by INTEGER,
      revoked_at TEXT,
      accepted_at TEXT
    );
  `);
  return db;
}

async function seedUser(db: ReturnType<typeof schema>, email: string, roleId: number) {
  const hash = await hashPassword("not-used-in-this-test-1");
  db.prepare("INSERT INTO staff_users (email, name, role, role_id, password_hash) VALUES (?, ?, ?, ?, ?)").run(
    email,
    email.split("@")[0],
    roleId === 1 ? "admin" : "staff",
    roleId,
    hash,
  );
  const row = db.prepare("SELECT id FROM staff_users WHERE email = ?").get(email) as { id: number };
  return signSession(row.id, SECRET);
}

function env(db: ReturnType<typeof schema>) {
  return { DB: asD1(db), ENVIRONMENT: "development", SESSION_SECRET: SECRET } as Env;
}

async function post(path: string, cookie: string, fields: Record<string, string>, db: ReturnType<typeof schema>) {
  const body = new URLSearchParams(fields);
  return app.request(
    `http://example.com${path}`,
    { method: "POST", headers: { cookie: `bcl_session=${cookie}`, "content-type": "application/x-www-form-urlencoded" }, body },
    env(db),
  );
}

describe("staff invites", () => {
  it("lets an admin invite someone who then sets their own password, once", async () => {
    const db = schema();
    const admin = await seedUser(db, "matt@example.com", 1);
    const created = await post("/app/staff", admin, { name: "Kevin", email: "kevin@example.com", role_id: "1" }, db);
    expect(created.status).toBe(302);
    expect(db.prepare("SELECT COUNT(*) AS n FROM staff_users").get() as { n: number }).toMatchObject({ n: 1 });
    const invite = db.prepare("SELECT token, token_hash FROM staff_invites").get() as { token: string; token_hash: string };
    expect(invite.token_hash).not.toBe(invite.token);

    const page = await app.request(`http://example.com/app/staff`, { headers: { cookie: `bcl_session=${admin}` } }, env(db));
    const html = await page.text();
    expect(html.includes("Pending invites")).toBe(true);
    expect(html.includes(`/invite/${invite.token}`)).toBe(true);
    expect(html.includes('type="password"')).toBe(false);

    const form = await app.request(`http://example.com/invite/${invite.token}`, {}, env(db));
    expect(form.status).toBe(200);
    expect((await form.text()).includes("Set your password")).toBe(true);

    const saved = await app.request(
      `http://example.com/invite/${invite.token}`,
      {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ password: "kevin-chooses-this", confirm: "kevin-chooses-this" }),
      },
      env(db),
    );
    expect(saved.status).toBe(302);
    expect(saved.headers.get("location")).toContain("/app/login");
    const user = db.prepare("SELECT role_id, password_hash FROM staff_users WHERE email = ?").get("kevin@example.com") as {
      role_id: number;
      password_hash: string;
    };
    expect(user.role_id).toBe(1);
    expect(user.password_hash.startsWith("pbkdf2")).toBe(true);
    expect(db.prepare("SELECT accepted_at FROM staff_invites").get() as { accepted_at: string }).toMatchObject({
      accepted_at: expect.any(String),
    });

    const again = await app.request(`http://example.com/invite/${invite.token}`, {}, env(db));
    expect((await again.text()).includes("already used")).toBe(true);
    expect(db.prepare("SELECT COUNT(*) AS n FROM staff_users").get() as { n: number }).toMatchObject({ n: 2 });
  });

  it("rejects an expired or revoked link, and a resend kills the old one", async () => {
    const db = schema();
    const admin = await seedUser(db, "matt@example.com", 1);
    await post("/app/staff", admin, { name: "Maureen", email: "admin@example.com", role_id: "1" }, db);
    const first = db.prepare("SELECT id, token FROM staff_invites").get() as { id: number; token: string };
    db.prepare("UPDATE staff_invites SET expires_at = datetime('now', '-1 day') WHERE id = ?").run(first.id);
    const stale = await app.request(`http://example.com/invite/${first.token}`, {}, env(db));
    expect((await stale.text()).includes("expired")).toBe(true);

    await post(`/app/staff/invites/${first.id}/resend`, admin, {}, db);
    const next = db.prepare("SELECT token FROM staff_invites WHERE id = ?").get(first.id) as { token: string };
    expect(next.token === first.token).toBe(false);
    const dead = await app.request(`http://example.com/invite/${first.token}`, {}, env(db));
    expect((await dead.text()).includes("not valid")).toBe(true);
    const live = await app.request(`http://example.com/invite/${next.token}`, {}, env(db));
    expect((await live.text()).includes("Set your password")).toBe(true);

    await post(`/app/staff/invites/${first.id}/revoke`, admin, {}, db);
    const revoked = await app.request(`http://example.com/invite/${next.token}`, {}, env(db));
    expect((await revoked.text()).includes("revoked")).toBe(true);
  });

  it("hides invites from a role without staff permission", async () => {
    const db = schema();
    const admin = await seedUser(db, "matt@example.com", 1);
    const office = await seedUser(db, "office@example.com", 2);
    await post("/app/staff", admin, { name: "Kevin", email: "kevin@example.com", role_id: "2" }, db);
    const blocked = await app.request(`http://example.com/app/staff`, { headers: { cookie: `bcl_session=${office}` } }, env(db));
    expect(blocked.status).toBe(403);
    const body = await blocked.text();
    expect(body.includes("/invite/")).toBe(false);
    const refused = await post("/app/staff", office, { name: "Other", email: "other@example.com", role_id: "1" }, db);
    expect(refused.status).toBe(403);
    expect(db.prepare("SELECT COUNT(*) AS n FROM staff_invites").get() as { n: number }).toMatchObject({ n: 1 });
  });
});
