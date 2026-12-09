import { Hono, type Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { optimiseCuts } from "./cutting";
import { isProduction, sessionSecret } from "./env";
import { dxfFilename, paneToDxf } from "./glass/dxf";
import { glassOrderPdf, pdfFilename } from "./glass/pdf";
import { zipStore } from "./glass/zip";
import {
  hashPassword,
  LOGIN_WINDOW_MINUTES,
  passwordProblem,
  readSession,
  SESSION_DAYS,
  signSession,
  timingSafeEqualString,
  tooManyAttempts,
  verifyPassword,
  type SessionUser,
} from "./http/auth";
import {
  designItem,
  loadSettings,
  loadSystem,
  parseDesignForm,
  priceDesign,
  resolveDiscount,
  type SettingsRow,
} from "./http/calc";
import { many, nextNumber, one, run } from "./http/db";
import { esc, JOB_STATUSES, money, page, statusLabel } from "./http/html";
import { designerView, quoteLinks } from "./http/views";
import type { DesignInput, DesignResult } from "./designer/types";
import type { PricedQuote } from "./pricing";
import { buildXeroInvoice, depositLines, quoteLines, xeroAuthorizeUrl } from "./xero";

type AppVars = { Bindings: Env; Variables: { user: SessionUser } };

export const app = new Hono<AppVars>();

app.onError((err, c) => {
  console.error(JSON.stringify({ message: err.message, path: c.req.path }));
  let user: SessionUser | null = null;
  try {
    user = c.get("user");
  } catch {
    user = null;
  }
  return c.html(page("Error", `<h1>Something went wrong</h1><p>${esc(err.message)}</p>`, user), 500);
});

app.get("/", (c) => c.redirect("/app"));

app.use("/app/*", async (c, next) => {
  if (c.req.path === "/app/login" || c.req.path === "/app/logout") return next();
  const secret = sessionSecret(c.env);
  if (!secret) return c.text("Set SESSION_SECRET before running in production.", 500);
  const userId = await readSession(getCookie(c, "bcl_session"), secret);
  if (!userId) return c.redirect("/app/login");
  const user = await one<SessionUser>(c.env.DB, "SELECT id, email, name, role FROM staff_users WHERE id = ?", userId);
  if (!user) return c.redirect("/app/login");
  c.set("user", user);
  await next();
});

function html(c: Context<AppVars>, title: string, body: string, status: 200 | 403 | 500 | 502 = 200) {
  return c.html(page(title, body, c.get("user"), c.req.query("notice")), status);
}

function go(path: string, notice?: string): string {
  if (!notice) return path;
  const join = path.includes("?") ? "&" : "?";
  return `${path}${join}notice=${encodeURIComponent(notice)}`;
}

function secureCookie(c: { req: { url: string }; env: Env }): boolean {
  return c.req.url.startsWith("https:") || isProduction(c.env);
}

async function formOf(c: { req: { parseBody: () => Promise<Record<string, string | File>> } }): Promise<Record<string, string>> {
  const body = await c.req.parseBody();
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(body)) if (typeof value === "string") out[key] = value;
  return out;
}

function clientIp(c: { req: { header: (name: string) => string | undefined } }): string {
  return c.req.header("cf-connecting-ip") || c.req.header("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

function requireAdmin(c: Context<AppVars>): Response | null {
  if (c.get("user").role === "admin") return null;
  return c.html(page("Not allowed", `<h1>Admin only</h1><p>This action needs an admin role.</p>`, c.get("user")), 403);
}

async function bootstrapClosed(db: D1Database): Promise<boolean> {
  const row = await one<{ used_at: string | null; staff: number }>(
    db,
    "SELECT b.used_at AS used_at, (SELECT COUNT(*) FROM staff_users) AS staff FROM bootstrap b WHERE b.id = 1",
  );
  return !row || row.used_at != null || row.staff > 0;
}

async function isLocked(db: D1Database, buckets: string[]): Promise<boolean> {
  for (const bucket of buckets) {
    const row = await one<{ n: number }>(
      db,
      `SELECT COUNT(*) AS n FROM login_attempts WHERE bucket = ? AND attempted_at > datetime('now', ?)`,
      bucket,
      `-${LOGIN_WINDOW_MINUTES} minutes`,
    );
    if (tooManyAttempts(row?.n ?? 0)) return true;
  }
  return false;
}

async function recordAttempt(db: D1Database, buckets: string[]): Promise<void> {
  await db.prepare("DELETE FROM login_attempts WHERE attempted_at <= datetime('now', '-1 day')").run();
  for (const bucket of buckets) {
    await db.prepare("INSERT INTO login_attempts (bucket) VALUES (?)").bind(bucket).run();
  }
}

function setupPage(notice?: string): string {
  return page(
    "Set up admin",
    `<h1>Create the first admin</h1>
    <p>This page works once. The token is the Worker secret <code>SETUP_TOKEN</code>. After a successful save it is rejected.</p>
    <form method="post" action="/setup" class="card grid">
      <div><label>Setup token</label><input name="token" type="password" autocomplete="off" required></div>
      <div><label>Your name</label><input name="name" autocomplete="name" required></div>
      <div><label>Email</label><input name="email" type="email" autocomplete="username" required></div>
      <div><label>Password</label><input name="password" type="password" autocomplete="new-password" required></div>
      <div><label>Confirm password</label><input name="confirm" type="password" autocomplete="new-password" required></div>
      <div><button type="submit">Create admin</button></div>
    </form>
    <p class="muted">Use at least 12 characters. The password is stored as a PBKDF2 hash.</p>`,
    null,
    notice,
  );
}

app.get("/app/login", async (c) => {
  const staff = await one<{ n: number }>(c.env.DB, "SELECT COUNT(*) AS n FROM staff_users");
  const firstRun = (staff?.n ?? 0) === 0;
  return c.html(
    page(
      "Log in",
      `<h1>Staff login</h1>
      <form method="post" action="/app/login" class="card grid">
        <div><label>Email</label><input name="email" type="email" autocomplete="username" required></div>
        <div><label>Password</label><input name="password" type="password" autocomplete="current-password" required></div>
        <div><button type="submit">Log in</button></div>
      </form>
      ${firstRun ? `<p class="muted">No staff account exists yet. An admin creates the first one at <a href="/setup">/setup</a>.</p>` : ""}`,
      null,
      c.req.query("notice"),
    ),
  );
});

app.post("/app/login", async (c) => {
  const secret = sessionSecret(c.env);
  if (!secret) return c.text("Set SESSION_SECRET before running in production.", 500);
  const body = await formOf(c);
  const email = (body.email || "").trim().toLowerCase();
  const ip = clientIp(c);
  if (await isLocked(c.env.DB, [`ip:${ip}`, `email:${email}`])) {
    return c.redirect(go("/app/login", "Too many attempts. Wait 15 minutes and try again."));
  }
  const user = await one<{ id: number; password_hash: string }>(
    c.env.DB,
    "SELECT id, password_hash FROM staff_users WHERE email = ?",
    email,
  );
  if (!user || !(await verifyPassword(body.password || "", user.password_hash))) {
    await recordAttempt(c.env.DB, [`ip:${ip}`, `email:${email || "blank"}`]);
    return c.redirect(go("/app/login", "Email or password is wrong."));
  }
  await c.env.DB.prepare("DELETE FROM login_attempts WHERE bucket = ? OR bucket = ?").bind(`ip:${ip}`, `email:${email}`).run();
  setCookie(c, "bcl_session", await signSession(user.id, secret), {
    httpOnly: true,
    sameSite: "Lax",
    secure: secureCookie(c),
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
  return c.redirect("/app");
});

app.get("/app/logout", (c) => {
  deleteCookie(c, "bcl_session", { path: "/", secure: secureCookie(c) });
  return c.redirect("/app/login");
});

app.get("/setup", async (c) => {
  if (await bootstrapClosed(c.env.DB)) return c.text("Setup is closed.", 404);
  return c.html(setupPage(c.req.query("notice")), 200);
});

app.post("/setup", async (c) => {
  if (await bootstrapClosed(c.env.DB)) return c.text("Setup is closed.", 404);
  const ip = clientIp(c);
  if (await isLocked(c.env.DB, [`setup:${ip}`])) {
    return c.redirect(go("/setup", "Too many attempts. Wait 15 minutes and try again."));
  }
  const expected = c.env.SETUP_TOKEN?.trim() ?? "";
  if (!expected) return c.html(setupPage("SETUP_TOKEN is not set on this Worker."), 200);
  const body = await formOf(c);
  const token = body.token || "";
  if (!timingSafeEqualString(token, expected)) {
    await recordAttempt(c.env.DB, [`setup:${ip}`]);
    return c.redirect(go("/setup", "Setup token was not accepted."));
  }
  const problem = passwordProblem(body.password || "");
  if (problem) return c.redirect(go("/setup", problem));
  if (body.password !== body.confirm) return c.redirect(go("/setup", "The two passwords do not match."));
  const email = (body.email || "").trim().toLowerCase();
  const name = (body.name || "").trim();
  if (!email.includes("@") || !name) return c.redirect(go("/setup", "Name and email are required."));
  if (await bootstrapClosed(c.env.DB)) return c.text("Setup is closed.", 404);
  const passwordHash = await hashPassword(body.password || "");
  await run(
    c.env.DB,
    "INSERT INTO staff_users (email, name, role, password_hash, is_demo) VALUES (?, ?, 'admin', ?, 0)",
    email,
    name,
    passwordHash,
  );
  await run(c.env.DB, "UPDATE bootstrap SET used_at = datetime('now') WHERE id = 1 AND used_at IS NULL");
  return c.redirect(go("/app/login", "Admin account created. Sign in with that email and password."));
});

app.get("/app", async (c) => {
  const jobs = await many<{ id: number; number: string; title: string; status: string; customer: string }>(
    c.env.DB,
    `SELECT j.id, j.number, j.title, j.status, c.name AS customer
     FROM jobs j JOIN customers c ON c.id = j.customer_id
     ORDER BY j.updated_at DESC LIMIT 40`,
  );
  const counts = await many<{ status: string; n: number }>(c.env.DB, "SELECT status, COUNT(*) AS n FROM jobs GROUP BY status");
  return html(
    c,
    "Jobs",
    `<h1>Jobs</h1>
    <p class="row">${JOB_STATUSES.map((status) => {
      const n = counts.find((row) => row.status === status)?.n ?? 0;
      return `<a class="status" href="/app?status=${status}">${esc(statusLabel(status))} ${n}</a>`;
    }).join("")}</p>
    <p class="noprint"><a class="button" href="/app/jobs/new">New job</a></p>
    <table><thead><tr><th>Job</th><th>Customer</th><th>Title</th><th>Status</th></tr></thead>
    <tbody>${jobs
      .filter((job) => !c.req.query("status") || job.status === c.req.query("status"))
      .map(
        (job) =>
          `<tr><td><a href="/app/jobs/${job.id}">${esc(job.number)}</a></td><td>${esc(job.customer)}</td><td>${esc(job.title)}</td><td>${esc(statusLabel(job.status))}</td></tr>`,
      )
      .join("")}</tbody></table>`,
  );
});

app.get("/app/customers", async (c) => {
  const q = (c.req.query("q") || "").trim();
  const rows = await many<{ id: number; name: string; class_code: string; email: string | null }>(
    c.env.DB,
    q
      ? "SELECT id, name, class_code, email FROM customers WHERE name LIKE ? OR email LIKE ? ORDER BY name LIMIT 50"
      : "SELECT id, name, class_code, email FROM customers ORDER BY name LIMIT 50",
    ...(q ? [`%${q}%`, `%${q}%`] : []),
  );
  return html(
    c,
    "Customers",
    `<h1>Customers</h1>
    <form class="row noprint" method="get"><input name="q" value="${esc(q)}" placeholder="Search"><button type="submit">Search</button> <a class="button" href="/app/customers/new">New customer</a></form>
    <table><thead><tr><th>Name</th><th>Class</th><th>Email</th></tr></thead><tbody>
    ${rows.map((row) => `<tr><td><a href="/app/customers/${row.id}">${esc(row.name)}</a></td><td>${esc(row.class_code)}</td><td>${esc(row.email ?? "")}</td></tr>`).join("")}
    </tbody></table>`,
  );
});

app.get("/app/customers/new", async (c) => html(c, "New customer", customerForm("/app/customers", null)));

app.post("/app/customers", async (c) => {
  const body = await formOf(c);
  const id = await run(
    c.env.DB,
    "INSERT INTO customers (name, class_code, phone, email, notes) VALUES (?, ?, ?, ?, ?)",
    body.name || "Unnamed",
    body.class_code || "home_owner",
    body.phone || null,
    body.email || null,
    body.notes || null,
  );
  return c.redirect(`/app/customers/${id}`);
});

app.get("/app/customers/:id", async (c) => {
  const customer = await one<{ id: number; name: string; class_code: string; phone: string | null; email: string | null; notes: string | null }>(
    c.env.DB,
    "SELECT id, name, class_code, phone, email, notes FROM customers WHERE id = ?",
    Number(c.req.param("id")),
  );
  if (!customer) return c.notFound();
  const contacts = await many<{ name: string; role: string | null; phone: string | null; email: string | null }>(
    c.env.DB,
    "SELECT name, role, phone, email FROM contacts WHERE customer_id = ?",
    customer.id,
  );
  const sites = await many<{ id: number; name: string; address: string | null }>(
    c.env.DB,
    "SELECT id, name, address FROM sites WHERE customer_id = ?",
    customer.id,
  );
  return html(
    c,
    customer.name,
    `<h1>${esc(customer.name)}</h1>
    ${customerForm(`/app/customers/${customer.id}`, customer)}
    <h2>Contacts</h2>
    <ul>${contacts.map((row) => `<li>${esc(row.name)} ${esc(row.role ?? "")} ${esc(row.phone ?? "")} ${esc(row.email ?? "")}</li>`).join("") || "<li class='muted'>None yet</li>"}</ul>
    <form method="post" action="/app/customers/${customer.id}/contacts" class="card grid">
      <div><label>Name</label><input name="name" required></div>
      <div><label>Role</label><input name="role"></div>
      <div><label>Phone</label><input name="phone"></div>
      <div><label>Email</label><input name="email"></div>
      <div><button type="submit">Add contact</button></div>
    </form>
    <h2>Sites</h2>
    <ul>${sites.map((row) => `<li>${esc(row.name)} — ${esc(row.address ?? "")}</li>`).join("") || "<li class='muted'>None yet</li>"}</ul>
    <form method="post" action="/app/customers/${customer.id}/sites" class="card grid">
      <div><label>Name</label><input name="name" required></div>
      <div><label>Address</label><input name="address"></div>
      <div><button type="submit">Add site</button></div>
    </form>`,
  );
});

app.post("/app/customers/:id", async (c) => {
  const body = await formOf(c);
  const id = Number(c.req.param("id"));
  await run(
    c.env.DB,
    "UPDATE customers SET name = ?, class_code = ?, phone = ?, email = ?, notes = ? WHERE id = ?",
    body.name || "Unnamed",
    body.class_code || "home_owner",
    body.phone || null,
    body.email || null,
    body.notes || null,
    id,
  );
  return c.redirect(go(`/app/customers/${id}`, "Saved."));
});

app.post("/app/customers/:id/contacts", async (c) => {
  const body = await formOf(c);
  const id = Number(c.req.param("id"));
  await run(c.env.DB, "INSERT INTO contacts (customer_id, name, role, phone, email) VALUES (?, ?, ?, ?, ?)", id, body.name || "Contact", body.role || null, body.phone || null, body.email || null);
  return c.redirect(`/app/customers/${id}`);
});

app.post("/app/customers/:id/sites", async (c) => {
  const body = await formOf(c);
  const id = Number(c.req.param("id"));
  await run(c.env.DB, "INSERT INTO sites (customer_id, name, address) VALUES (?, ?, ?)", id, body.name || "Site", body.address || null);
  return c.redirect(`/app/customers/${id}`);
});

function customerForm(
  action: string,
  customer: { name: string; class_code: string; phone: string | null; email: string | null; notes: string | null } | null,
): string {
  const classes = ["home_owner", "maintenance", "builder", "construction", "project", "special_project"];
  return `<form method="post" action="${action}" class="card grid">
    <div><label>Name</label><input name="name" required value="${esc(customer?.name ?? "")}"></div>
    <div><label>Class</label><select name="class_code">${classes.map((code) => `<option ${code === (customer?.class_code ?? "home_owner") ? "selected" : ""}>${code}</option>`).join("")}</select></div>
    <div><label>Phone</label><input name="phone" value="${esc(customer?.phone ?? "")}"></div>
    <div><label>Email</label><input name="email" value="${esc(customer?.email ?? "")}"></div>
    <div><label>Notes</label><input name="notes" value="${esc(customer?.notes ?? "")}"></div>
    <div><button type="submit">${customer ? "Save" : "Create"}</button></div>
  </form>`;
}

app.get("/app/jobs/new", async (c) => {
  const customers = await many<{ id: number; name: string }>(c.env.DB, "SELECT id, name FROM customers ORDER BY name");
  return html(
    c,
    "New job",
    `<h1>New job</h1>
    <form method="post" action="/app/jobs" class="card grid">
      <div><label>Customer</label><select name="customer_id">${customers.map((row) => `<option value="${row.id}">${esc(row.name)}</option>`).join("")}</select></div>
      <div><label>Title</label><input name="title" required></div>
      <div><label>Occupancy</label><select name="occupancy"><option value="housing">Housing</option><option value="other">Other building</option><option value="pool">Pool</option></select></div>
      <div><label>Children present</label><select name="children"><option value="1">Yes</option><option value="0">No</option></select></div>
      <div><label>Notes</label><input name="notes"></div>
      <div><button type="submit">Create job</button></div>
    </form>`,
  );
});

app.post("/app/jobs", async (c) => {
  const body = await formOf(c);
  const number = await nextNumber(c.env.DB, "job_counter", "BC-");
  const id = await run(
    c.env.DB,
    "INSERT INTO jobs (number, customer_id, title, status, occupancy, children_present, notes) VALUES (?, ?, ?, 'lead', ?, ?, ?)",
    number,
    Number(body.customer_id),
    body.title || "Balustrade",
    body.occupancy || "housing",
    body.children === "0" ? 0 : 1,
    body.notes || null,
  );
  await run(c.env.DB, "INSERT INTO job_events (job_id, status, note) VALUES (?, 'lead', 'Created')", id);
  return c.redirect(`/app/jobs/${id}`);
});

app.get("/app/jobs/:id", async (c) => {
  const job = await loadJob(c.env.DB, Number(c.req.param("id")));
  if (!job) return c.notFound();
  const quotes = await many<{ id: number; number: string; version_id: number; version_no: number; status: string; sell_total: number | null }>(
    c.env.DB,
    `SELECT q.id, q.number, v.id AS version_id, v.version_no, v.status, v.sell_total
     FROM quotes q JOIN quote_versions v ON v.quote_id = q.id
     WHERE q.job_id = ? ORDER BY q.id, v.version_no`,
    job.id,
  );
  const events = await many<{ status: string; note: string | null; created_at: string }>(
    c.env.DB,
    "SELECT status, note, created_at FROM job_events WHERE job_id = ? ORDER BY id DESC LIMIT 12",
    job.id,
  );
  return html(
    c,
    job.number,
    `<h1>${esc(job.number)} · ${esc(job.title)}</h1>
    <p>${esc(job.customer)} · <span class="status">${esc(statusLabel(job.status))}</span> · ${esc(job.occupancy)}${job.children_present ? " · children" : ""}</p>
    <p class="muted">${esc(job.notes ?? "")}</p>
    <form method="post" action="/app/jobs/${job.id}/status" class="row noprint">
      <select name="status">${JOB_STATUSES.map((status) => `<option ${status === job.status ? "selected" : ""}>${status}</option>`).join("")}</select>
      <button type="submit">Update status</button>
    </form>
    <h2>Quotes</h2>
    <p class="noprint"><form method="post" action="/app/jobs/${job.id}/quotes"><button type="submit">New quote</button></form></p>
    <table><thead><tr><th>Quote</th><th>Version</th><th>Status</th><th>Total incl GST</th></tr></thead><tbody>
    ${quotes
      .map(
        (row) =>
          `<tr><td><a href="/app/jobs/${job.id}/quotes/${row.version_id}">${esc(row.number)}</a></td><td>${row.version_no}</td><td>${esc(statusLabel(row.status))}</td><td>${money(row.sell_total)}</td></tr>`,
      )
      .join("")}
    </tbody></table>
    <h2>History</h2>
    <ul>${events.map((event) => `<li>${esc(event.created_at)} · ${esc(statusLabel(event.status))} ${esc(event.note ?? "")}</li>`).join("")}</ul>`,
  );
});

app.post("/app/jobs/:id/status", async (c) => {
  const body = await formOf(c);
  const id = Number(c.req.param("id"));
  const status = JOB_STATUSES.includes(body.status as (typeof JOB_STATUSES)[number]) ? body.status : "lead";
  await run(c.env.DB, "UPDATE jobs SET status = ?, updated_at = datetime('now') WHERE id = ?", status, id);
  await run(c.env.DB, "INSERT INTO job_events (job_id, status, note) VALUES (?, ?, 'Status change')", id, status);
  return c.redirect(`/app/jobs/${id}`);
});

app.post("/app/jobs/:id/quotes", async (c) => {
  const jobId = Number(c.req.param("id"));
  const settings = await loadSettings(c.env.DB);
  const number = await nextNumber(c.env.DB, "quote_counter", "Q-");
  const quoteId = await run(c.env.DB, "INSERT INTO quotes (job_id, number) VALUES (?, ?)", jobId, number);
  const versionId = await run(
    c.env.DB,
    "INSERT INTO quote_versions (quote_id, version_no, status, valid_days) VALUES (?, 1, 'draft', ?)",
    quoteId,
    settings.quote_valid_days,
  );
  return c.redirect(`/app/jobs/${jobId}/quotes/${versionId}`);
});

app.get("/app/jobs/:jobId/quotes/:versionId", async (c) => {
  const ctx = await loadVersion(c.env.DB, Number(c.req.param("jobId")), Number(c.req.param("versionId")));
  if (!ctx) return c.notFound();
  const items = await many<{ id: number; description: string | null; system_code: string; price_json: string | null }>(
    c.env.DB,
    "SELECT id, description, system_code, price_json FROM quote_items WHERE version_id = ? ORDER BY sort_order, id",
    ctx.version.id,
  );
  const systems = await many<{ code: string; name: string }>(c.env.DB, "SELECT code, name FROM systems WHERE active = 1 ORDER BY name");
  const discount = await discountFor(c.env.DB, ctx);
  return html(
    c,
    ctx.quote.number,
    `<h1>${esc(ctx.quote.number)} · v${ctx.version.version_no}</h1>
    <p><a href="/app/jobs/${ctx.job.id}">${esc(ctx.job.number)}</a> · ${esc(ctx.customer.name)} · class discount ${(ctx.classPct * 100).toFixed(0)}% · <span class="status">${esc(statusLabel(ctx.version.status))}</span></p>
    ${discount.error ? `<div class="warn">${esc(discount.error)}</div>` : `<p>Discount applied: ${(discount.pct * 100).toFixed(1)}%${ctx.version.manual_discount ? " (manual, replaces the class discount)" : " (customer class)"}</p>`}
    ${ctx.version.status === "draft" ? `<form method="post" action="/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}/discount" class="row noprint"><label>Manual discount %</label><input name="discount" value="${ctx.version.manual_discount ? String((ctx.version.discount_pct ?? 0) * 100) : ""}" placeholder="blank = class" style="max-width:8rem"><button type="submit">Save discount</button></form>` : ""}
    <table><thead><tr><th>Run</th><th>System</th><th>Sell ex GST</th></tr></thead><tbody>
    ${items
      .map((item) => {
        const priced = item.price_json ? (JSON.parse(item.price_json) as PricedQuote) : null;
        return `<tr><td><a href="/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}/items/${item.id}">${esc(item.description || "Run")}</a></td><td>${esc(item.system_code)}</td><td>${money(priced?.nett ?? null)}</td></tr>`;
      })
      .join("")}
    </tbody></table>
    <p class="card">Cost ${money(ctx.version.cost_total)} · Sell ${money(ctx.version.gross_total)} · Nett ${money(ctx.version.nett_total)} · GST ${money(ctx.version.gst_total)} · <strong>Total ${money(ctx.version.sell_total)}</strong></p>
    ${ctx.version.status === "draft" ? `<form method="post" action="/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}/items" class="row noprint"><select name="system">${systems.map((row) => `<option value="${esc(row.code)}">${esc(row.name)}</option>`).join("")}</select><button type="submit">Add run</button></form>` : ""}
    <p class="noprint row">
      ${ctx.version.status === "draft" ? `<form method="post" action="/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}/send"><button type="submit">Mark sent</button></form>` : ""}
      <form method="post" action="/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}/copy"><button class="quiet" type="submit">New version</button></form>
      ${ctx.version.status !== "accepted" ? `<form method="post" action="/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}/accept"><button type="submit">Accept</button></form>` : ""}
      <form method="post" action="/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}/xero"><input type="hidden" name="kind" value="invoice"><button class="quiet" type="submit">Draft Xero invoice</button></form>
      <form method="post" action="/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}/xero"><input type="hidden" name="kind" value="deposit"><button class="quiet" type="submit">Deposit invoice</button></form>
      <form method="post" action="/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}/po"><button class="quiet" type="submit">Purchase order</button></form>
    </p>
    ${quoteLinks(ctx.job.id, ctx.version.id, ctx.version.status)}
    <p class="muted">${esc(ctx.version.notes ?? "")}</p>`,
  );
});

app.post("/app/jobs/:jobId/quotes/:versionId/items", async (c) => {
  const ctx = await loadVersion(c.env.DB, Number(c.req.param("jobId")), Number(c.req.param("versionId")));
  if (!ctx || ctx.version.status !== "draft") return c.redirect(go(`/app/jobs/${c.req.param("jobId")}`, "Only a draft can be edited."));
  const body = await formOf(c);
  const system = await loadSystem(c.env.DB, body.system || "ascot");
  const input: DesignInput = {
    heightMm: system.defaults.heightMm,
    fixing: system.defaults.fixing,
    substrate: system.defaults.substrate,
    posts: system.defaults.posts,
    wallEnds: system.defaults.wallEnds,
    gapMm: system.defaults.gapMm,
    plaMm: system.defaults.plaMm,
    capProfile: system.defaults.capProfile,
    postProfile: system.defaults.postProfile,
    glassCode: system.defaults.glassCode,
    glassThicknessMm: system.defaults.glassThicknessMm,
    finishGroup: system.defaults.finishGroup,
    occupancy: ctx.job.occupancy === "pool" || ctx.job.occupancy === "other" ? ctx.job.occupancy : "housing",
    childrenPresent: !!ctx.job.children_present,
    edgework: "flat polish",
    glassInterlayer: system.code === "vetro" ? "SGP" : "none",
    glassLaminated: system.code === "vetro",
    sections: [{ lengthMm: 3000 }],
  };
  const sort = await one<{ n: number }>(c.env.DB, "SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM quote_items WHERE version_id = ?", ctx.version.id);
  const id = await run(
    c.env.DB,
    "INSERT INTO quote_items (version_id, sort_order, system_code, description, input_json) VALUES (?, ?, ?, ?, ?)",
    ctx.version.id,
    sort?.n ?? 1,
    system.code,
    system.name,
    JSON.stringify(input),
  );
  return c.redirect(`/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}/items/${id}`);
});

app.get("/app/jobs/:jobId/quotes/:versionId/items/:itemId", async (c) => renderItem(c, false));

app.post("/app/jobs/:jobId/quotes/:versionId/items/:itemId", async (c) => renderItem(c, true));

app.post("/app/jobs/:jobId/quotes/:versionId/discount", async (c) => {
  const ctx = await loadVersion(c.env.DB, Number(c.req.param("jobId")), Number(c.req.param("versionId")));
  if (!ctx || ctx.version.status !== "draft") return c.redirect(go(`/app/jobs/${c.req.param("jobId")}`, "Only a draft can be edited."));
  const body = await formOf(c);
  const settings = await loadSettings(c.env.DB);
  const raw = (body.discount || "").trim();
  if (!raw) {
    await run(c.env.DB, "UPDATE quote_versions SET discount_pct = NULL, manual_discount = 0 WHERE id = ?", ctx.version.id);
  } else {
    const pct = Number(raw) / 100;
    const check = resolveDiscount(ctx.classPct, pct, settings.max_discount);
    if (check.error) return c.redirect(go(`/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}`, check.error));
    await run(c.env.DB, "UPDATE quote_versions SET discount_pct = ?, manual_discount = 1 WHERE id = ?", pct, ctx.version.id);
  }
  await recalcVersion(c.env.DB, ctx.version.id);
  return c.redirect(go(`/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}`, "Discount saved."));
});

app.post("/app/jobs/:jobId/quotes/:versionId/send", async (c) => {
  const ctx = await loadVersion(c.env.DB, Number(c.req.param("jobId")), Number(c.req.param("versionId")));
  if (!ctx) return c.notFound();
  await recalcVersion(c.env.DB, ctx.version.id);
  await run(c.env.DB, "UPDATE quote_versions SET status = 'sent' WHERE id = ?", ctx.version.id);
  if (ctx.job.status === "lead" || ctx.job.status === "measure") {
    await run(c.env.DB, "UPDATE jobs SET status = 'quote_sent', updated_at = datetime('now') WHERE id = ?", ctx.job.id);
    await run(c.env.DB, "INSERT INTO job_events (job_id, status, note) VALUES (?, 'quote_sent', ?)", ctx.job.id, ctx.quote.number);
  }
  return c.redirect(go(`/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}`, "Marked sent. Prices are now frozen."));
});

app.post("/app/jobs/:jobId/quotes/:versionId/accept", async (c) => {
  const ctx = await loadVersion(c.env.DB, Number(c.req.param("jobId")), Number(c.req.param("versionId")));
  if (!ctx) return c.notFound();
  if (ctx.version.status === "draft") await recalcVersion(c.env.DB, ctx.version.id);
  await run(c.env.DB, "UPDATE quote_versions SET status = 'superseded' WHERE quote_id = ? AND id != ? AND status != 'superseded'", ctx.quote.id, ctx.version.id);
  await run(c.env.DB, "UPDATE quote_versions SET status = 'accepted' WHERE id = ?", ctx.version.id);
  await run(c.env.DB, "UPDATE jobs SET status = 'accepted', updated_at = datetime('now') WHERE id = ?", ctx.job.id);
  await run(c.env.DB, "INSERT INTO job_events (job_id, status, note) VALUES (?, 'accepted', ?)", ctx.job.id, ctx.quote.number);
  return c.redirect(go(`/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}`, "Accepted."));
});

app.post("/app/jobs/:jobId/quotes/:versionId/copy", async (c) => {
  const ctx = await loadVersion(c.env.DB, Number(c.req.param("jobId")), Number(c.req.param("versionId")));
  if (!ctx) return c.notFound();
  const latest = await one<{ n: number }>(c.env.DB, "SELECT MAX(version_no) AS n FROM quote_versions WHERE quote_id = ?", ctx.quote.id);
  const versionId = await run(
    c.env.DB,
    "INSERT INTO quote_versions (quote_id, version_no, status, discount_pct, manual_discount, valid_days, notes) VALUES (?, ?, 'draft', ?, ?, ?, ?)",
    ctx.quote.id,
    (latest?.n ?? 1) + 1,
    ctx.version.discount_pct,
    ctx.version.manual_discount,
    ctx.version.valid_days,
    ctx.version.notes,
  );
  const items = await many<{ system_code: string; description: string | null; input_json: string; manual_sell: number | null; sort_order: number }>(
    c.env.DB,
    "SELECT system_code, description, input_json, manual_sell, sort_order FROM quote_items WHERE version_id = ?",
    ctx.version.id,
  );
  for (const item of items) {
    await run(
      c.env.DB,
      "INSERT INTO quote_items (version_id, sort_order, system_code, description, input_json, manual_sell) VALUES (?, ?, ?, ?, ?, ?)",
      versionId,
      item.sort_order,
      item.system_code,
      item.description,
      item.input_json,
      item.manual_sell,
    );
  }
  await recalcVersion(c.env.DB, versionId);
  return c.redirect(`/app/jobs/${ctx.job.id}/quotes/${versionId}`);
});

app.get("/app/jobs/:jobId/quotes/:versionId/cutting", async (c) => {
  const ctx = await loadVersion(c.env.DB, Number(c.req.param("jobId")), Number(c.req.param("versionId")));
  if (!ctx) return c.notFound();
  if (ctx.version.status === "draft") await recalcVersion(c.env.DB, ctx.version.id);
  const settings = await loadSettings(c.env.DB);
  const plans = await cutPlans(c.env.DB, ctx.version.id, settings);
  const blocks = plans
    .map((plan) => {
      const rows = plan.plan.bars
        .map(
          (bar, index) =>
            `<tr><td>${index + 1}</td><td>${bar.source === "offcut" ? "offcut" : "new bar"}</td><td>${bar.stockMm}</td><td>${bar.pieces.map((piece) => `${piece.lengthMm} mm${piece.endAngleDeg ? ` @ ${piece.endAngleDeg}°` : ""}`).join(", ")}</td><td>${Math.round(bar.leftoverMm)}${bar.reusable ? " reusable" : ""}</td></tr>`,
        )
        .join("");
      return `<h2>${esc(plan.code)} · stock ${plan.stock} mm</h2>
        <p>${plan.plan.bars.filter((bar) => bar.source === "bar").length} new bars · waste ${plan.plan.wasteMm.toFixed(0)} mm (${plan.plan.wastePercent.toFixed(1)}%) · kerf ${settings.kerf_mm} mm</p>
        <table><thead><tr><th>#</th><th>Source</th><th>Stock</th><th>Cuts</th><th>Left</th></tr></thead><tbody>${rows}</tbody></table>
        ${plan.plan.unplaced.length ? `<div class="warn">${plan.plan.unplaced.length} pieces longer than the stock and the offcuts.</div>` : ""}`;
    })
    .join("");
  return html(
    c,
    "Cutting list",
    `<h1>Cutting list ${esc(ctx.job.number)}</h1>
    <p class="muted">Offcuts of at least ${settings.min_offcut_mm} mm are offered back to the store and are used before a new bar. This page does not include a customer name so it can be printed for the workshop.</p>
    ${blocks || "<p>No extrusion cuts on this quote.</p>"}
    <form method="post" action="/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}/offcuts" class="noprint"><button type="submit">Save reusable offcuts and mark used ones</button></form>
    ${quoteLinks(ctx.job.id, ctx.version.id, ctx.version.status)}`,
  );
});

app.post("/app/jobs/:jobId/quotes/:versionId/offcuts", async (c) => {
  const ctx = await loadVersion(c.env.DB, Number(c.req.param("jobId")), Number(c.req.param("versionId")));
  if (!ctx) return c.notFound();
  const settings = await loadSettings(c.env.DB);
  const plans = await cutPlans(c.env.DB, ctx.version.id, settings);
  for (const plan of plans) {
    for (const id of plan.plan.consumedOffcutIds) {
      await run(c.env.DB, "UPDATE offcuts SET status = 'used' WHERE id = ? AND status = 'available'", id);
    }
    for (const offcut of plan.plan.newOffcuts) {
      await run(c.env.DB, "INSERT INTO offcuts (profile_code, length_mm, status, source_job) VALUES (?, ?, 'available', ?)", plan.code, Math.round(offcut.lengthMm), ctx.job.number);
    }
  }
  return c.redirect(go(`/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}/cutting`, "Offcut store updated."));
});

app.get("/app/jobs/:jobId/quotes/:versionId/glass.pdf", async (c) => {
  const file = await glassFile(c.env.DB, Number(c.req.param("jobId")), Number(c.req.param("versionId")));
  if (!file) return c.notFound();
  if (file.panes.length === 0) return c.redirect(go(`/app/jobs/${file.jobId}/quotes/${file.versionId}`, "This quote has no glass panes."));
  const date = new Date().toISOString().slice(0, 10);
  const bytes = glassOrderPdf({ jobNumber: file.jobNumber, orderDate: date, panes: file.panes });
  return new Response(bytes, {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="${pdfFilename(file.jobNumber, date)}"`,
    },
  });
});

app.get("/app/jobs/:jobId/quotes/:versionId/glass.zip", async (c) => {
  const file = await glassFile(c.env.DB, Number(c.req.param("jobId")), Number(c.req.param("versionId")));
  if (!file) return c.notFound();
  if (file.panes.length === 0) return c.redirect(go(`/app/jobs/${file.jobId}/quotes/${file.versionId}`, "This quote has no glass panes."));
  const zip = zipStore(file.panes.map((pane) => ({ name: dxfFilename(file.jobNumber, pane), data: paneToDxf(pane, `${file.jobNumber}_${pane.id}`) })));
  return new Response(zip, {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="${file.jobNumber}_Glass_DXF.zip"`,
    },
  });
});

app.post("/app/jobs/:jobId/quotes/:versionId/po", async (c) => {
  const ctx = await loadVersion(c.env.DB, Number(c.req.param("jobId")), Number(c.req.param("versionId")));
  if (!ctx) return c.notFound();
  if (ctx.version.status === "draft") await recalcVersion(c.env.DB, ctx.version.id);
  const settings = await loadSettings(c.env.DB);
  const plans = await cutPlans(c.env.DB, ctx.version.id, settings);
  const number = await nextNumber(c.env.DB, "po_counter", "PO-");
  const poId = await run(
    c.env.DB,
    "INSERT INTO purchase_orders (job_id, quote_version_id, number, supplier_name, notes) VALUES (?, ?, ?, ?, ?)",
    ctx.job.id,
    ctx.version.id,
    number,
    "Price book suppliers",
    "Extrusions are full bars from the cutting list. Glass is the separate Glasslines order, not this PO.",
  );
  for (const plan of plans) {
    const bars = plan.plan.bars.filter((bar) => bar.source === "bar").length;
    if (bars > 0) {
      await run(
        c.env.DB,
        "INSERT INTO purchase_order_lines (po_id, code, description, qty, unit, length_mm, notes) VALUES (?, ?, ?, ?, 'bar', ?, ?)",
        poId,
        plan.code,
        plan.description,
        bars,
        plan.stock,
        `Saw kerf ${settings.kerf_mm} mm included in the cutting list.`,
      );
    }
  }
  const items = await many<{ result_json: string }>(c.env.DB, "SELECT result_json FROM quote_items WHERE version_id = ? AND result_json IS NOT NULL", ctx.version.id);
  const hardware = new Map<string, { qty: number; description: string; unit: string }>();
  for (const item of items) {
    const result = JSON.parse(item.result_json) as DesignResult;
    for (const line of result.lines) {
      if (line.category !== "hardware") continue;
      const current = hardware.get(line.code) ?? { qty: 0, description: line.description, unit: line.unit };
      current.qty += line.qty;
      hardware.set(line.code, current);
    }
  }
  for (const [code, line] of hardware) {
    await run(
      c.env.DB,
      "INSERT INTO purchase_order_lines (po_id, code, description, qty, unit) VALUES (?, ?, ?, ?, ?)",
      poId,
      code,
      line.description,
      Math.round(line.qty * 100) / 100,
      line.unit,
    );
  }
  return c.redirect(`/app/purchase-orders/${poId}`);
});

app.get("/app/purchase-orders/:id", async (c) => {
  const po = await one<{ id: number; number: string; supplier_name: string; notes: string | null; job_number: string | null }>(
    c.env.DB,
    `SELECT po.id, po.number, po.supplier_name, po.notes, j.number AS job_number
     FROM purchase_orders po LEFT JOIN jobs j ON j.id = po.job_id WHERE po.id = ?`,
    Number(c.req.param("id")),
  );
  if (!po) return c.notFound();
  const lines = await many<{ code: string; description: string | null; qty: number; unit: string; length_mm: number | null; notes: string | null }>(
    c.env.DB,
    "SELECT code, description, qty, unit, length_mm, notes FROM purchase_order_lines WHERE po_id = ? ORDER BY id",
    po.id,
  );
  return html(
    c,
    po.number,
    `<h1>${esc(po.number)}</h1>
    <p>${esc(po.supplier_name)} · job ${esc(po.job_number ?? "")}</p>
    <p>${esc(po.notes ?? "")}</p>
    <table><thead><tr><th>Code</th><th>Description</th><th>Qty</th><th>Unit</th><th>Length</th></tr></thead><tbody>
    ${lines.map((line) => `<tr><td>${esc(line.code)}</td><td>${esc(line.description ?? "")}<div class="muted">${esc(line.notes ?? "")}</div></td><td>${line.qty}</td><td>${esc(line.unit)}</td><td>${line.length_mm ?? ""}</td></tr>`).join("")}
    </tbody></table>
    <p class="muted noprint">Print this page. Nothing is emailed.</p>`,
  );
});

app.get("/app/pricebook", async (c) => {
  const q = (c.req.query("q") || "").trim();
  const like = `%${q.replaceAll("%", "")}%`;
  const profiles = q
    ? await many<{ code: string; description: string | null; stock_length_mm: number }>(
        c.env.DB,
        "SELECT code, description, stock_length_mm FROM profiles WHERE code LIKE ? OR description LIKE ? ORDER BY code LIMIT 30",
        like,
        like,
      )
    : [];
  const components = q
    ? await many<{ code: string; description: string | null }>(
        c.env.DB,
        "SELECT code, description FROM components WHERE code LIKE ? OR description LIKE ? ORDER BY code LIMIT 30",
        like,
        like,
      )
    : [];
  const fills = q
    ? await many<{ code: string; description: string | null; cost_per_m2: number | null; legacy: number; preferred: number }>(
        c.env.DB,
        "SELECT code, description, cost_per_m2, legacy, preferred FROM fills WHERE code LIKE ? OR description LIKE ? ORDER BY preferred DESC, code LIMIT 30",
        like,
        like,
      )
    : await many<{ code: string; description: string | null; cost_per_m2: number | null; legacy: number; preferred: number }>(
        c.env.DB,
        "SELECT code, description, cost_per_m2, legacy, preferred FROM fills WHERE preferred = 1 ORDER BY thickness_mm LIMIT 40",
      );
  return html(
    c,
    "Price book",
    `<h1>Price book</h1>
    <form class="row" method="get"><input name="q" value="${esc(q)}" placeholder="Code or description"><button type="submit">Search</button></form>
    <h2>Preferred glass</h2>
    <table><thead><tr><th>Code</th><th>Description</th><th>$/m²</th></tr></thead><tbody>
    ${fills.map((row) => `<tr><td>${esc(row.code)}</td><td>${esc(row.description ?? "")}${row.legacy ? " · legacy" : ""}${row.preferred ? "" : ""}</td><td>${row.cost_per_m2 == null ? "confirm" : money(row.cost_per_m2)}</td></tr>`).join("")}
    </tbody></table>
    ${
      q
        ? `<h2>Extrusions</h2><table><tbody>${profiles.map((row) => `<tr><td>${esc(row.code)}</td><td>${esc(row.description ?? "")}</td><td>stock ${row.stock_length_mm} mm</td></tr>`).join("")}</tbody></table>
           <h2>Components</h2><table><tbody>${components.map((row) => `<tr><td>${esc(row.code)}</td><td>${esc(row.description ?? "")}</td></tr>`).join("")}</tbody></table>`
        : `<p class="muted">Search for an extrusion or component. The glass list above is the preferred clear-glass sheet, plus the SentryGlas placeholders.</p>`
    }`,
  );
});

app.get("/app/systems", async (c) => {
  const rows = await many<{ code: string; name: string; active: number; completeness: string; family: string }>(
    c.env.DB,
    "SELECT code, name, active, completeness, family FROM systems ORDER BY active DESC, name",
  );
  return html(
    c,
    "Systems",
    `<h1>Systems</h1>
    <p class="muted">Inactive styles stay out of the quote dropdown. Wilton is not in this list. Rules are data: open a system to change a deduction.</p>
    <table><thead><tr><th>System</th><th>Family</th><th>State</th><th>Rules</th></tr></thead><tbody>
    ${rows.map((row) => `<tr><td><a href="/app/systems/${esc(row.code)}">${esc(row.name)}</a></td><td>${esc(row.family)}</td><td>${row.active ? "active" : "inactive"}</td><td>${esc(row.completeness)}</td></tr>`).join("")}
    </tbody></table>`,
  );
});

app.get("/app/systems/:code", async (c) => {
  const system = await loadSystem(c.env.DB, c.req.param("code"));
  const params = Object.entries(system.parameters)
    .map(
      ([key, value]) =>
        `<div><label>${esc(key)}</label><input name="p_${esc(key)}" value="${value}" inputmode="decimal"></div>`,
    )
    .join("");
  const caps = Object.entries(system.glassHeightByCap ?? {})
    .map(([key, value]) => `<div><label>Glass height drop, ${esc(key)}</label><input name="g_${esc(key)}" value="${value}" inputmode="decimal"></div>`)
    .join("");
  return html(
    c,
    system.name,
    `<h1>${esc(system.name)}</h1>
    <p>${esc(system.summary)}</p>
    <div class="info">${esc(system.decisionNotes)}</div>
    <form method="post" action="/app/systems/${esc(system.code)}" class="card grid">
      ${params}${caps}
      ${c.get("user").role === "admin" ? `<div><button type="submit">Save parameters</button></div>` : `<p>Changing rules needs an admin.</p>`}
    </form>
    <p class="muted">Stair infill length stays the vertical formula. Post top cuts follow the steeper adjacent bay while stairPostTopFollowsPitch is 1. These are the assumptions pending Matt.</p>`,
  );
});

app.post("/app/systems/:code", async (c) => {
  const denied = requireAdmin(c);
  if (denied) return denied;
  const code = c.req.param("code");
  const system = await loadSystem(c.env.DB, code);
  const body = await formOf(c);
  for (const [key, value] of Object.entries(body)) {
    if (key.startsWith("p_") && key.slice(2) in system.parameters) system.parameters[key.slice(2)] = Number(value);
    if (key.startsWith("g_") && system.glassHeightByCap && key.slice(2) in system.glassHeightByCap) {
      system.glassHeightByCap[key.slice(2)] = Number(value);
    }
  }
  await run(
    c.env.DB,
    "UPDATE systems SET definition_json = ?, name = ?, summary = ?, decision_notes = ?, active = ?, completeness = ? WHERE code = ?",
    JSON.stringify(system),
    system.name,
    system.summary,
    system.decisionNotes,
    system.active ? 1 : 0,
    system.completeness,
    code,
  );
  return c.redirect(go(`/app/systems/${code}`, "Parameters saved. New calculations use these values."));
});

app.get("/app/settings", async (c) => {
  const settings = await loadSettings(c.env.DB);
  const labour = await many<{ area: string; name: string; rate_per_hour: number; placeholder: number }>(
    c.env.DB,
    "SELECT area, name, rate_per_hour, placeholder FROM labour_rates ORDER BY area",
  );
  const xero = await one<{ tenant_name: string | null }>(c.env.DB, "SELECT tenant_name FROM xero_tokens WHERE id = 1");
  return html(
    c,
    "Settings",
    `<h1>Settings</h1>
    <div class="placeholder">Labour rates are placeholders for Matt. They are not from payroll.</div>
    <form method="post" action="/app/settings" class="card grid">
      <div><label>GST</label><input name="gst" value="${settings.gst}"></div>
      <div><label>Aluminium markup</label><input name="markup_aluminium" value="${settings.markup_aluminium}"></div>
      <div><label>Hardware markup</label><input name="markup_hardware" value="${settings.markup_hardware}"></div>
      <div><label>Glass markup</label><input name="markup_glass" value="${settings.markup_glass}"></div>
      <div><label>Labour markup</label><input name="markup_labour" value="${settings.markup_labour}"></div>
      <div><label>Max manual discount</label><input name="max_discount" value="${settings.max_discount}"></div>
      <div><label>Saw kerf mm</label><input name="kerf_mm" value="${settings.kerf_mm}"></div>
      <div><label>Minimum reusable offcut mm</label><input name="min_offcut_mm" value="${settings.min_offcut_mm}"></div>
      <div><label>Extrusion cost</label><select name="extrusion_cost_basis"><option ${settings.extrusion_cost_basis === "cut_length" ? "selected" : ""}>cut_length</option><option ${settings.extrusion_cost_basis === "full_bars" ? "selected" : ""}>full_bars</option></select></div>
      <div><label>Edge polish $ / m (0 until set)</label><input name="edge_polish_per_m" value="${settings.edge_polish_per_m}"></div>
      <div><label>Quote valid days</label><input name="quote_valid_days" value="${settings.quote_valid_days}"></div>
      <div><label>Xero sales account</label><input name="xero_sales_account" value="${esc(settings.xero_sales_account)}"></div>
      <div><label>Deposit fraction</label><input name="deposit_pct" value="${settings.deposit_pct}"></div>
      ${labour.map((row) => `<div><label>${esc(row.name)} $/h${row.placeholder ? " · placeholder" : ""}</label><input name="labour_${esc(row.area)}" value="${row.rate_per_hour}"></div>`).join("")}
      ${c.get("user").role === "admin" ? `<div><button type="submit">Save settings</button></div>` : `<p>Settings can be viewed by staff. Saving them needs an admin.</p>`}
    </form>
    <h2>Xero</h2>
    <p>${xero?.tenant_name ? `Connected to ${esc(xero.tenant_name)}.` : "Not connected."} Invoices are created as drafts. Nothing is sent to a customer from here.</p>
    ${c.get("user").role === "admin" ? `<p class="noprint"><a class="button quiet" href="/app/settings/xero/connect">Connect Xero</a></p>` : ""}
    <p class="muted">Needs XERO_CLIENT_ID, XERO_CLIENT_SECRET and XERO_REDIRECT_URI in the worker environment. Scopes: offline_access, accounting.transactions, accounting.contacts.</p>
    ${await staffSection(c)}`,
  );
});

async function staffSection(c: Context<AppVars>): Promise<string> {
  const people = await many<{ name: string; email: string; role: string }>(
    c.env.DB,
    "SELECT name, email, role FROM staff_users ORDER BY name",
  );
  const rows = people
    .map((person) => `<tr><td>${esc(person.name)}</td><td>${esc(person.email)}</td><td>${esc(person.role)}</td></tr>`)
    .join("");
  const form =
    c.get("user").role === "admin"
      ? `<form method="post" action="/app/staff" class="card grid">
      <div><label>Name</label><input name="name" required></div>
      <div><label>Email</label><input name="email" type="email" required></div>
      <div><label>Role</label><select name="role"><option value="staff">staff</option><option value="admin">admin</option></select></div>
      <div><label>Password</label><input name="password" type="password" autocomplete="new-password" required></div>
      <div><button type="submit">Add staff</button></div>
    </form>`
      : `<p>Adding a person needs an admin.</p>`;
  return `<h2>Staff</h2>
    <table><tr><th>Name</th><th>Email</th><th>Role</th></tr>${rows}</table>
    ${form}
    <p class="muted">Passwords are stored as PBKDF2 hashes. At least 12 characters.</p>`;
}

app.post("/app/staff", async (c) => {
  const denied = requireAdmin(c);
  if (denied) return denied;
  const body = await formOf(c);
  const problem = passwordProblem(body.password || "");
  if (problem) return c.redirect(go("/app/settings", problem));
  const email = (body.email || "").trim().toLowerCase();
  const name = (body.name || "").trim();
  if (!email.includes("@") || !name) return c.redirect(go("/app/settings", "Name and email are required."));
  const role = body.role === "admin" ? "admin" : "staff";
  const existing = await one<{ id: number }>(c.env.DB, "SELECT id FROM staff_users WHERE email = ?", email);
  if (existing) return c.redirect(go("/app/settings", "That email already has an account."));
  await run(
    c.env.DB,
    "INSERT INTO staff_users (email, name, role, password_hash, is_demo) VALUES (?, ?, ?, ?, 0)",
    email,
    name,
    role,
    await hashPassword(body.password || ""),
  );
  return c.redirect(go("/app/settings", "Staff account created."));
});

app.post("/app/settings", async (c) => {
  const denied = requireAdmin(c);
  if (denied) return denied;
  const body = await formOf(c);
  await run(
    c.env.DB,
    `UPDATE settings SET gst=?, markup_aluminium=?, markup_hardware=?, markup_glass=?, markup_labour=?, max_discount=?, kerf_mm=?, min_offcut_mm=?, extrusion_cost_basis=?, edge_polish_per_m=?, quote_valid_days=?, xero_sales_account=?, deposit_pct=? WHERE id = 1`,
    num(body.gst, 0.15),
    num(body.markup_aluminium, 2),
    num(body.markup_hardware, 2),
    num(body.markup_glass, 2.5),
    num(body.markup_labour, 2),
    num(body.max_discount, 0.35),
    num(body.kerf_mm, 3.5),
    num(body.min_offcut_mm, 500),
    body.extrusion_cost_basis === "full_bars" ? "full_bars" : "cut_length",
    num(body.edge_polish_per_m, 0),
    num(body.quote_valid_days, 30),
    body.xero_sales_account || "200",
    num(body.deposit_pct, 0.5),
  );
  const labour = await many<{ area: string }>(c.env.DB, "SELECT area FROM labour_rates");
  for (const row of labour) {
    if (body[`labour_${row.area}`] != null) {
      await run(c.env.DB, "UPDATE labour_rates SET rate_per_hour = ? WHERE area = ?", num(body[`labour_${row.area}`], 0), row.area);
    }
  }
  return c.redirect(go("/app/settings", "Settings saved."));
});

app.get("/app/settings/xero/connect", (c) => {
  const denied = requireAdmin(c);
  if (denied) return denied;
  const clientId = c.env.XERO_CLIENT_ID?.trim();
  const redirectUri = c.env.XERO_REDIRECT_URI?.trim();
  if (!clientId || !redirectUri) return c.redirect(go("/app/settings", "Set XERO_CLIENT_ID and XERO_REDIRECT_URI first."));
  const state = crypto.randomUUID();
  setCookie(c, "xero_state", state, { httpOnly: true, sameSite: "Lax", secure: secureCookie(c), path: "/", maxAge: 600 });
  return c.redirect(xeroAuthorizeUrl({ clientId, redirectUri, state }));
});

app.get("/app/settings/xero/callback", async (c) => {
  const denied = requireAdmin(c);
  if (denied) return denied;
  const state = c.req.query("state");
  const code = c.req.query("code");
  if (!state || state !== getCookie(c, "xero_state") || !code) {
    return c.redirect(go("/app/settings", "Xero returned no matching state."));
  }
  const clientId = c.env.XERO_CLIENT_ID?.trim() ?? "";
  const secret = c.env.XERO_CLIENT_SECRET?.trim() ?? "";
  const redirectUri = c.env.XERO_REDIRECT_URI?.trim() ?? "";
  const tokenRes = await fetch("https://identity.xero.com/connect/token", {
    method: "POST",
    headers: {
      authorization: `Basic ${btoa(`${clientId}:${secret}`)}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirectUri }),
  });
  if (!tokenRes.ok) return c.redirect(go("/app/settings", "Xero token exchange failed."));
  const token = (await tokenRes.json()) as { access_token?: string; refresh_token?: string; expires_in?: number };
  if (!token.access_token || !token.refresh_token) return c.redirect(go("/app/settings", "Xero did not return tokens."));
  const connections = await fetch("https://api.xero.com/connections", { headers: { authorization: `Bearer ${token.access_token}` } });
  const tenants = (await connections.json()) as Array<{ tenantId?: string; tenantName?: string }>;
  const tenant = Array.isArray(tenants) ? tenants[0] : undefined;
  const expires = new Date(Date.now() + (token.expires_in ?? 1800) * 1000).toISOString();
  await c.env.DB.prepare(
    `INSERT INTO xero_tokens (id, access_token, refresh_token, expires_at, tenant_id, tenant_name)
     VALUES (1, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       access_token = excluded.access_token,
       refresh_token = excluded.refresh_token,
       expires_at = excluded.expires_at,
       tenant_id = excluded.tenant_id,
       tenant_name = excluded.tenant_name`,
  )
    .bind(token.access_token, token.refresh_token, expires, tenant?.tenantId ?? null, tenant?.tenantName ?? null)
    .run();
  deleteCookie(c, "xero_state", { path: "/" });
  return c.redirect(go("/app/settings", tenant?.tenantName ? `Connected to ${tenant.tenantName}.` : "Connected, but Xero returned no organisation."));
});

app.post("/app/jobs/:jobId/quotes/:versionId/xero", async (c) => {
  const ctx = await loadVersion(c.env.DB, Number(c.req.param("jobId")), Number(c.req.param("versionId")));
  if (!ctx) return c.notFound();
  const body = await formOf(c);
  const settings = await loadSettings(c.env.DB);
  const kind = body.kind === "deposit" ? "deposit" : "invoice";
  const today = new Date().toISOString().slice(0, 10);
  const due = new Date(Date.now() + (ctx.version.valid_days || settings.quote_valid_days) * 86400000).toISOString().slice(0, 10);
  const reference = `${ctx.job.number} ${ctx.quote.number} v${ctx.version.version_no}`;
  const items = await many<{ description: string | null; price_json: string | null }>(
    c.env.DB,
    "SELECT description, price_json FROM quote_items WHERE version_id = ? ORDER BY sort_order, id",
    ctx.version.id,
  );
  const lines =
    kind === "deposit"
      ? depositLines(reference, ctx.version.nett_total ?? 0, settings.deposit_pct, settings.xero_sales_account)
      : quoteLines(
          items.map((item) => ({
            description: item.description || "Balustrade",
            sellExGst: item.price_json ? (JSON.parse(item.price_json) as PricedQuote).nett : 0,
          })),
          settings.xero_sales_account,
        );
  const invoice = buildXeroInvoice({
    contactName: ctx.customer.name,
    contactEmail: ctx.customer.email ?? undefined,
    reference,
    date: today,
    dueDate: due,
    accountCode: settings.xero_sales_account,
    lines,
  });
  const auth = await xeroAccess(c.env);
  if ("error" in auth) {
    return html(
      c,
      "Xero draft",
      `<h1>Xero draft, not sent</h1>
      <p>${esc(auth.error)} The payload below is what would be posted. Connect Xero in settings to create the draft.</p>
      <pre>${esc(JSON.stringify({ Invoices: [invoice] }, null, 2))}</pre>`,
    );
  }
  const contactRes = await fetch("https://api.xero.com/api.xro/2.0/Contacts", {
    method: "POST",
    headers: xeroHeaders(auth.token, auth.tenant),
    body: JSON.stringify({ Contacts: [{ Name: ctx.customer.name, EmailAddress: ctx.customer.email }] }),
  });
  if (!contactRes.ok) return html(c, "Xero", `<h1>Contact sync failed</h1><pre>${esc(await contactRes.text())}</pre>`, 502);
  const invoiceRes = await fetch("https://api.xero.com/api.xro/2.0/Invoices", {
    method: "POST",
    headers: xeroHeaders(auth.token, auth.tenant),
    body: JSON.stringify({ Invoices: [invoice] }),
  });
  const payload = (await invoiceRes.json().catch(() => null)) as { Invoices?: Array<{ InvoiceID?: string }> } | null;
  if (!invoiceRes.ok) return html(c, "Xero", `<h1>Invoice was refused</h1><pre>${esc(JSON.stringify(payload))}</pre>`, 502);
  const invoiceId = payload?.Invoices?.[0]?.InvoiceID ?? "";
  await run(
    c.env.DB,
    "INSERT INTO xero_links (job_id, quote_version_id, xero_invoice_id, kind) VALUES (?, ?, ?, ?)",
    ctx.job.id,
    ctx.version.id,
    invoiceId,
    kind,
  );
  return html(c, "Xero", `<h1>Draft ${kind} created</h1><p>Xero invoice ${esc(invoiceId)}. It stays a draft in Xero until someone approves it there.</p>`);
});

app.get("/app/jobs/:jobId/quotes/:versionId/po-link", (c) => c.redirect(`/app/jobs/${c.req.param("jobId")}/quotes/${c.req.param("versionId")}`));

function num(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

interface JobRow {
  id: number;
  number: string;
  title: string;
  status: string;
  occupancy: string;
  children_present: number;
  notes: string | null;
  customer_id: number;
  customer: string;
}

async function loadJob(db: D1Database, id: number): Promise<JobRow | null> {
  return one<JobRow>(
    db,
    `SELECT j.id, j.number, j.title, j.status, j.occupancy, j.children_present, j.notes, j.customer_id, c.name AS customer
     FROM jobs j JOIN customers c ON c.id = j.customer_id WHERE j.id = ?`,
    id,
  );
}

interface VersionCtx {
  job: JobRow;
  customer: { name: string; email: string | null; class_code: string };
  quote: { id: number; number: string };
  version: {
    id: number;
    quote_id: number;
    version_no: number;
    status: string;
    discount_pct: number | null;
    manual_discount: number;
    valid_days: number | null;
    notes: string | null;
    cost_total: number | null;
    gross_total: number | null;
    nett_total: number | null;
    gst_total: number | null;
    sell_total: number | null;
  };
  classPct: number;
}

async function loadVersion(db: D1Database, jobId: number, versionId: number): Promise<VersionCtx | null> {
  const job = await loadJob(db, jobId);
  if (!job) return null;
  const version = await one<VersionCtx["version"]>(
    db,
    `SELECT v.id, v.quote_id, v.version_no, v.status, v.discount_pct, v.manual_discount, v.valid_days, v.notes,
            v.cost_total, v.gross_total, v.nett_total, v.gst_total, v.sell_total
     FROM quote_versions v JOIN quotes q ON q.id = v.quote_id
     WHERE v.id = ? AND q.job_id = ?`,
    versionId,
    jobId,
  );
  if (!version) return null;
  const quote = await one<{ id: number; number: string }>(db, "SELECT id, number FROM quotes WHERE id = ?", version.quote_id);
  const customer = await one<{ name: string; email: string | null; class_code: string }>(
    db,
    "SELECT name, email, class_code FROM customers WHERE id = ?",
    job.customer_id,
  );
  const classRow = await one<{ discount_pct: number }>(db, "SELECT discount_pct FROM customer_classes WHERE code = ?", customer?.class_code ?? "home_owner");
  if (!quote || !customer) return null;
  return { job, customer, quote, version, classPct: classRow?.discount_pct ?? 0 };
}

async function discountFor(db: D1Database, ctx: VersionCtx) {
  const settings = await loadSettings(db);
  const manual = ctx.version.manual_discount ? ctx.version.discount_pct : null;
  return resolveDiscount(ctx.classPct, manual, settings.max_discount);
}

async function recalcVersion(db: D1Database, versionId: number): Promise<void> {
  const version = await one<{ id: number; quote_id: number; manual_discount: number; discount_pct: number | null }>(
    db,
    "SELECT id, quote_id, manual_discount, discount_pct FROM quote_versions WHERE id = ?",
    versionId,
  );
  if (!version) return;
  const quote = await one<{ job_id: number }>(db, "SELECT job_id FROM quotes WHERE id = ?", version.quote_id);
  const job = quote ? await one<{ customer_id: number }>(db, "SELECT customer_id FROM jobs WHERE id = ?", quote.job_id) : null;
  const customer = job ? await one<{ class_code: string }>(db, "SELECT class_code FROM customers WHERE id = ?", job.customer_id) : null;
  const classRow = await one<{ discount_pct: number }>(db, "SELECT discount_pct FROM customer_classes WHERE code = ?", customer?.class_code ?? "home_owner");
  const settings = await loadSettings(db);
  const resolved = resolveDiscount(classRow?.discount_pct ?? 0, version.manual_discount ? version.discount_pct : null, settings.max_discount);
  const items = await many<{ id: number; system_code: string; input_json: string; manual_sell: number | null }>(
    db,
    "SELECT id, system_code, input_json, manual_sell FROM quote_items WHERE version_id = ?",
    versionId,
  );
  let cost = 0;
  let gross = 0;
  let nett = 0;
  let gst = 0;
  let total = 0;
  for (const item of items) {
    try {
      const system = await loadSystem(db, item.system_code);
      const input = JSON.parse(item.input_json) as DesignInput;
      const result = designItem(system, input);
      const priced = await priceDesign(db, result, settings, input.finishGroup, resolved.pct, item.manual_sell);
      await run(db, "UPDATE quote_items SET result_json = ?, price_json = ? WHERE id = ?", JSON.stringify(result), JSON.stringify(priced), item.id);
      cost += priced.cost;
      gross += priced.gross;
      nett += priced.nett;
      gst += priced.gst;
      total += priced.total;
    } catch (error) {
      console.error(JSON.stringify({ message: error instanceof Error ? error.message : "calc failed", item: item.id }));
    }
  }
  await run(
    db,
    "UPDATE quote_versions SET cost_total = ?, gross_total = ?, nett_total = ?, gst_total = ?, sell_total = ? WHERE id = ?",
    round2(cost),
    round2(gross),
    round2(nett),
    round2(gst),
    round2(total),
    versionId,
  );
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

async function renderItem(c: Context<AppVars>, saving: boolean): Promise<Response> {
  const jobId = Number(c.req.param("jobId"));
  const versionId = Number(c.req.param("versionId"));
  const itemId = Number(c.req.param("itemId"));
  const ctx = await loadVersion(c.env.DB, jobId, versionId);
  if (!ctx) return c.notFound();
  const item = await one<{ id: number; system_code: string; description: string | null; input_json: string; result_json: string | null; price_json: string | null; manual_sell: number | null }>(
    c.env.DB,
    "SELECT id, system_code, description, input_json, result_json, price_json, manual_sell FROM quote_items WHERE id = ? AND version_id = ?",
    itemId,
    versionId,
  );
  if (!item) return c.notFound();
  const editable = ctx.version.status === "draft";
  let error: string | undefined;
  let systemCode = item.system_code;
  let description = item.description ?? "";
  let manualSell = item.manual_sell;
  let input = JSON.parse(item.input_json) as DesignInput;
  if (saving) {
    if (!editable) return c.redirect(go(`/app/jobs/${jobId}/quotes/${versionId}`, "This version is frozen."));
    const body = await formOf(c);
    const parsed = parseDesignForm(body);
    if (parsed.error) error = parsed.error;
    else {
      systemCode = body.system || systemCode;
      description = parsed.description || description;
      manualSell = parsed.manualSell;
      input = parsed.input;
      await run(
        c.env.DB,
        "UPDATE quote_items SET system_code = ?, description = ?, input_json = ?, manual_sell = ? WHERE id = ?",
        systemCode,
        description,
        JSON.stringify(input),
        manualSell,
        item.id,
      );
      await recalcVersion(c.env.DB, versionId);
    }
  } else if (editable && !error) {
    await recalcVersion(c.env.DB, versionId);
  }
  const fresh = await one<{ result_json: string | null; price_json: string | null; input_json: string; system_code: string; description: string | null; manual_sell: number | null }>(
    c.env.DB,
    "SELECT result_json, price_json, input_json, system_code, description, manual_sell FROM quote_items WHERE id = ?",
    item.id,
  );
  const system = await loadSystem(c.env.DB, fresh?.system_code ?? systemCode);
  const shownInput = fresh ? (JSON.parse(fresh.input_json) as DesignInput) : input;
  const systems = await many<{ code: string; name: string; active: number; completeness: string }>(
    c.env.DB,
    "SELECT code, name, active, completeness FROM systems WHERE active = 1 OR code = ? ORDER BY name",
    system.code,
  );
  const fills = await many<{ code: string; description: string; thickness_mm: number | null }>(
    c.env.DB,
    "SELECT code, description, thickness_mm FROM fills WHERE (preferred = 1 AND unusable = 0) OR code = ? ORDER BY thickness_mm",
    shownInput.glassCode || "",
  );
  if (shownInput.glassCode && !fills.some((fill) => fill.code === shownInput.glassCode)) {
    fills.unshift({ code: shownInput.glassCode, description: shownInput.glassCode, thickness_mm: shownInput.glassThicknessMm });
  }
  const result = fresh?.result_json ? (JSON.parse(fresh.result_json) as DesignResult) : null;
  const priced = fresh?.price_json ? (JSON.parse(fresh.price_json) as PricedQuote) : null;
  return html(
    c,
    system.name,
    designerView({
      action: `/app/jobs/${jobId}/quotes/${versionId}/items/${itemId}`,
      systems,
      fills,
      system,
      input: shownInput,
      description: fresh?.description ?? description,
      manualSell: fresh?.manual_sell ?? manualSell,
      result,
      priced,
      editable,
      error,
      extraLinks: quoteLinks(jobId, versionId, ctx.version.status) + `<p class="noprint"><form method="post" action="/app/jobs/${jobId}/quotes/${versionId}/po"><button type="submit">Create purchase order</button></form></p>`,
    }),
  );
}

async function cutPlans(db: D1Database, versionId: number, settings: SettingsRow) {
  const items = await many<{ result_json: string }>(db, "SELECT result_json FROM quote_items WHERE version_id = ? AND result_json IS NOT NULL", versionId);
  const groups = new Map<string, { description: string; pieces: Array<{ lengthMm: number; qty: number; endAngleDeg?: number }> }>();
  for (const item of items) {
    const result = JSON.parse(item.result_json) as DesignResult;
    for (const line of result.lines) {
      if (line.category !== "aluminium" || !line.lengthMm) continue;
      const group = groups.get(line.code) ?? { description: line.description, pieces: [] };
      group.pieces.push({ lengthMm: line.lengthMm, qty: line.qty, endAngleDeg: line.endAngle2Deg || line.endAngleDeg });
      groups.set(line.code, group);
    }
  }
  const plans = [];
  for (const [code, group] of groups) {
    const profile = await one<{ stock_length_mm: number; description: string | null }>(db, "SELECT stock_length_mm, description FROM profiles WHERE code = ?", code);
    const offcuts = await many<{ id: number; length_mm: number }>(
      db,
      "SELECT id, length_mm FROM offcuts WHERE profile_code = ? AND status = 'available' ORDER BY length_mm",
      code,
    );
    const plan = optimiseCuts({
      stockLengthMm: profile?.stock_length_mm ?? 6000,
      kerfMm: settings.kerf_mm,
      minOffcutMm: settings.min_offcut_mm,
      offcuts: offcuts.map((row) => ({ id: row.id, lengthMm: row.length_mm })),
      pieces: group.pieces,
    });
    plans.push({ code, description: profile?.description || group.description, stock: profile?.stock_length_mm ?? 6000, plan });
  }
  return plans;
}

async function glassFile(db: D1Database, jobId: number, versionId: number) {
  const ctx = await loadVersion(db, jobId, versionId);
  if (!ctx) return null;
  if (ctx.version.status === "draft") await recalcVersion(db, versionId);
  const items = await many<{ result_json: string | null }>(db, "SELECT result_json FROM quote_items WHERE version_id = ? ORDER BY sort_order, id", versionId);
  const panes = [];
  let n = 1;
  for (const item of items) {
    if (!item.result_json) continue;
    for (const pane of (JSON.parse(item.result_json) as DesignResult).panes) {
      panes.push({ ...pane, id: `P${n}` });
      n += 1;
    }
  }
  return { jobNumber: ctx.job.number, jobId, versionId, panes };
}

function xeroHeaders(token: string, tenant: string): Record<string, string> {
  return {
    authorization: `Bearer ${token}`,
    "xero-tenant-id": tenant,
    accept: "application/json",
    "content-type": "application/json",
  };
}

async function xeroAccess(env: Env): Promise<{ token: string; tenant: string } | { error: string }> {
  const row = await one<{ access_token: string | null; refresh_token: string | null; expires_at: string | null; tenant_id: string | null }>(
    env.DB,
    "SELECT access_token, refresh_token, expires_at, tenant_id FROM xero_tokens WHERE id = 1",
  );
  if (!row?.refresh_token || !row.tenant_id) return { error: "Xero is not connected." };
  const fresh = row.expires_at && Date.parse(row.expires_at) > Date.now() + 30_000;
  if (fresh && row.access_token) return { token: row.access_token, tenant: row.tenant_id };
  const clientId = env.XERO_CLIENT_ID?.trim() ?? "";
  const secret = env.XERO_CLIENT_SECRET?.trim() ?? "";
  if (!clientId || !secret) return { error: "Xero client credentials are missing, so the token cannot be refreshed." };
  const tokenRes = await fetch("https://identity.xero.com/connect/token", {
    method: "POST",
    headers: {
      authorization: `Basic ${btoa(`${clientId}:${secret}`)}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: row.refresh_token }),
  });
  if (!tokenRes.ok) return { error: "Xero token refresh failed. Connect again." };
  const token = (await tokenRes.json()) as { access_token?: string; refresh_token?: string; expires_in?: number };
  if (!token.access_token) return { error: "Xero token refresh returned no access token." };
  const expires = new Date(Date.now() + (token.expires_in ?? 1800) * 1000).toISOString();
  await env.DB.prepare("UPDATE xero_tokens SET access_token = ?, refresh_token = ?, expires_at = ? WHERE id = 1")
    .bind(token.access_token, token.refresh_token || row.refresh_token, expires)
    .run();
  return { token: token.access_token, tenant: row.tenant_id };
}
