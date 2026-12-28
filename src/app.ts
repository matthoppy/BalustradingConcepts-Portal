import { capStockMm } from "./designer/unex";
import { design as workshopDesign } from "./designer/engine";
import { getSystem as workshopSystem } from "./designer/catalogue";
import { profileImages } from "./http/section-assets";
import { workshopSheet } from "./http/workshop";
import { WORKSHOP_CSS } from "./http/workshop-style";
import { reportVersion, designCheck, measureAction, missingDesign } from "./http/quote-review";
import { Hono, type Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { optimiseCuts } from "./cutting";
import { applyBarrier } from "./designer/checks";
import { applyStyleDefaults } from "./designer/form";
import { render3d, renderElevation, renderFinCorners, renderPlan, renderSwitchedCorner } from "./designer/svg";
import orbitJs from "./http/orbit-draw.txt";
import { dashboardHtml, aucklandToday } from "./http/dashboard";
import { assignedToJob, createSnag, finishVisit, resolveSnag, saveFieldFile, scheduleReturn, snagList, todayHtml, SNAG_CATEGORIES } from "./http/field";
import { jobsPage, moveJobStage } from "./http/pipeline";
import {
  bookingDetail,
  bookingFormHtml,
  bookingsBetween,
  calendarHtml,
  defaultAddress,
  ensureCalendarToken,
  feedUrl,
  icalForToken,
  jobChoices,
  kindMeta,
  moveBooking,
  resolveJobNumber,
  readBookingForm,
  saveBooking,
  shiftBooking,
  staffChoices,
  viewRange,
} from "./http/schedule";
import { hostAllowed, originAllowed, secureCookie, sessionSecret } from "./env";
import { FAVICON_PNG, LOGO_PNG } from "./http/brand-assets";
import { hashInviteToken, inviteTokensMatch, newInviteToken } from "./http/invites";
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
  buildLookup,
  designItem,
  loadSettings,
  markupsOf,
  loadSystem,
  parseDesignForm,
  priceDesign,
  resolveDiscount,
  type SettingsRow,
} from "./http/calc";
import { many, manyOrEmpty, nextNumber, one, run } from "./http/db";
import { esc, JOB_STATUSES, money, nzWhen, page, statusLabel, statusPill } from "./http/html";
import {
  contactsHtml,
  customerFieldsFromBody,
  customerFormHtml,
  emailProblem,
  jobFormHtml,
  loadContacts,
  loadCustomer,
  loadJobRecord,
  loadParties,
  parseJobForm,
  phoneProblem,
  saveJob,
  upsertCustomerRecord,
  type JobRecord,
  type JobTypeOption,
} from "./http/jobs";
import { can, parsePermissions, permissionsFromForm, permissionsJson, PERMISSIONS, type PermissionKey } from "./http/permissions";
import { customerDesignHtml, MAX_DESIGN_BYTES, readDesignIntake, saveDesign, storeDesignFiles } from "./http/designs";
import { createLead, leadAuthorised, leadRateLimited, leadTooLarge, readLead } from "./http/leads";
import { cutGroups, cutListHtml, CUTLIST_CSS } from "./http/cutlist";
import { setupSheet } from "./http/jig-sheet";
import { designerView, printBar, quoteLinks } from "./http/views";
import { siteCapLengths, type FullLengths } from "./http/mitre-picture";
import { SITE_CSS, siteSheet } from "./http/site-sheet";
import { handrailPage, parseHandrailQuery } from "./http/handrail";
import { designHandrail, HANDRAIL_FIXED_SELL, withTubeBendCost } from "./handrail/engine";
import { fencePage, parseFenceQuery } from "./http/fence";
import { designFence, FENCE_SUPPLY_MARKUP } from "./fence/engine";
import { applyFixedSell, priceBom } from "./pricing";
import type { BarrierRule, BomLine, DesignInput, DesignResult } from "./designer/types";
import type { PricedQuote } from "./pricing";
import { buildXeroInvoice, depositLines, quoteLines, xeroAuthorizeUrl } from "./xero";

type AppVars = { Bindings: Env; Variables: { user: SessionUser } };

export const app = new Hono<AppVars>();

app.use("*", async (c, next) => {
  if (!hostAllowed(c.req.url, c.env)) return c.text("This host is not allowed.", 421);
  // The public site posts leads from its own host. Every other route still requires a matching Origin.
  if (c.req.path !== "/api/leads" && !originAllowed(c.req.url, c.req.header("origin"), c.env)) return c.text("This origin is not allowed.", 403);
  await next();
});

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

function pngBytes(encoded: string): Response {
  const raw = atob(encoded);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return new Response(bytes, { headers: { "content-type": "image/png", "cache-control": "public, max-age=86400" } });
}

app.get("/favicon.ico", () => pngBytes(FAVICON_PNG));
app.get("/brand/logo.png", () => pngBytes(LOGO_PNG));

app.post("/api/leads", async (c) => {
  if (!c.env.LEAD_INTAKE_TOKEN?.trim()) {
    console.error("LEAD_INTAKE_TOKEN is not set");
    return c.json({ error: "Unauthorized" }, 401);
  }
  if (await leadRateLimited(c.env.DB, clientIp(c))) return c.json({ error: "Too many requests" }, 429);
  if (!leadAuthorised(c.req.header("x-lead-token"), c.env.LEAD_INTAKE_TOKEN)) return c.json({ error: "Unauthorized" }, 401);
  const raw = await c.req.text();
  if (leadTooLarge(raw)) return c.json({ error: "Too large" }, 413);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return c.json({ error: "Invalid JSON" }, 400);
  }
  const lead = readLead(body);
  if (!lead) return c.json({ error: "A name and an email or phone are required." }, 400);
  const id = await createLead(c.env.DB, lead);
  return c.json({ id }, 201);
});

/** A design a customer sent from SetOut or the website, server to server: a "payload" of JSON, with "drawing" and "photo" files beside it. */
app.post("/api/designs", async (c) => {
  if (!c.env.DESIGN_INTAKE_TOKEN?.trim()) {
    console.error("DESIGN_INTAKE_TOKEN is not set");
    return c.json({ error: "Unauthorized" }, 401);
  }
  // Only wrong tokens are counted, so a busy day never turns a real design away.
  if (!leadAuthorised(c.req.header("x-design-token"), c.env.DESIGN_INTAKE_TOKEN)) {
    const limited = await leadRateLimited(c.env.DB, clientIp(c), "design");
    return limited ? c.json({ error: "Too many requests" }, 429) : c.json({ error: "Unauthorized" }, 401);
  }
  if (Number(c.req.header("content-length") ?? 0) > MAX_DESIGN_BYTES) return c.json({ error: "Too large" }, 413);
  const form = await c.req.formData().catch(() => null);
  const payload = form?.get("payload");
  const intake = typeof payload === "string" ? readDesignIntake(payload) : null;
  if (!form || !intake) return c.json({ error: "A design, an id, a name and an email or phone are required." }, 400);
  const saved = await saveDesign(c.env.DB, intake);
  if (saved.state === "busy") return c.json({ error: "This design is being saved. Try again in a few minutes." }, 409);
  if (saved.state === "made" && saved.versionId) await recalcVersion(c.env.DB, saved.versionId);
  const files = (name: string) => form.getAll(name).filter((part): part is File => typeof part !== "string");
  // A design sent again brings its pictures only if they didn't make it the first time.
  if (!saved.filesKept) await storeDesignFiles(c.env, saved, files("drawing"), files("photo"));
  return c.json({ id: saved.jobId, number: saved.number }, saved.state === "made" ? 201 : 200);
});

app.use("/app/*", async (c, next) => {
  if (c.req.path === "/app/login" || c.req.path === "/app/logout") return next();
  const secret = sessionSecret(c.env);
  if (!secret) return c.text("Set SESSION_SECRET before running in production.", 500);
  const userId = await readSession(getCookie(c, "bcl_session"), secret);
  if (!userId) return c.redirect("/app/login");
  const row = await one<{ id: number; email: string; name: string; role_name: string; built_in: string | null; permissions: string | null }>(
    c.env.DB,
    `SELECT u.id, u.email, u.name, COALESCE(r.name, u.role) AS role_name, r.built_in AS built_in, r.permissions AS permissions
     FROM staff_users u LEFT JOIN roles r ON r.id = u.role_id WHERE u.id = ?`,
    userId,
  );
  if (!row) return c.redirect("/app/login");
  const admin = row.built_in === "admin";
  c.set("user", {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role_name,
    admin,
    installer: row.built_in === "installer",
    permissions: parsePermissions(row.permissions, admin),
  });
  await next();
});

app.use("/app/*", async (c, next) => {
  if (c.req.path === "/app/login" || c.req.path === "/app/logout") return next();
  const user = c.get("user");
  if (!user?.installer) return next();
  const path = c.req.path;
  if (/^\/app\/(customers|pricebook|systems|settings|staff|reports|orders|designer)/.test(path)) return c.text("Not allowed", 403);
  if (path === "/app/jobs/new" || path.includes("/quotes")) return c.text("Not allowed", 403);
  await next();
});

function html(c: Context<AppVars>, title: string, body: string, status: 200 | 400 | 403 | 500 | 502 = 200) {
  return c.html(page(title, body, c.get("user"), c.req.query("notice")), status);
}

function go(path: string, notice?: string): string {
  if (!notice) return path;
  const join = path.includes("?") ? "&" : "?";
  return `${path}${join}notice=${encodeURIComponent(notice)}`;
}

async function formParts(c: { req: { parseBody: (options?: { all?: boolean }) => Promise<Record<string, string | File | Array<string | File>>> } }): Promise<{ fields: Record<string, string>; files: File[] }> {
  const body = await c.req.parseBody({ all: true });
  const fields: Record<string, string> = {};
  const files: File[] = [];
  for (const [key, value] of Object.entries(body)) {
    const list = Array.isArray(value) ? value : [value];
    for (const item of list) {
      if (typeof item === "string") fields[key] = item;
      else if (item instanceof File && item.size > 0) files.push(item);
    }
  }
  return { fields, files };
}

async function formOf(c: { req: { parseBody: (options?: { all?: boolean }) => Promise<Record<string, string | File | Array<string | File>>> } }): Promise<Record<string, string>> {
  return (await formParts(c)).fields;
}

function contactProblems(body: Record<string, string>): string | null {
  return phoneProblem(body.phone || "") || phoneProblem(body.mobile || "") || emailProblem(body.email || "");
}

async function staffOptions(db: D1Database): Promise<Array<{ id: number; name: string }>> {
  return many(db, "SELECT id, name FROM staff_users ORDER BY name");
}

async function jobTypes(db: D1Database): Promise<JobTypeOption[]> {
  return many<JobTypeOption>(db, "SELECT code, name, barrier, active FROM job_types ORDER BY sort_order, name");
}

function barrierOfJob(value: string | null | undefined): BarrierRule {
  if (value === "other" || value === "pool" || value === "none" || value === "housing") return value;
  return "housing";
}

async function jobEditor(c: Context<AppVars>, job: JobRecord | null, errors: string[]): Promise<string> {
  const customers = await many<{ id: number; name: string }>(c.env.DB, "SELECT id, name FROM customers ORDER BY name");
  const customer = job ? await loadCustomer(c.env.DB, job.customer_id) : null;
  const parties = job ? await loadParties(c.env.DB, job.id) : {};
  return jobFormHtml({
    action: job ? `/app/jobs/${job.id}` : "/app/jobs",
    customers,
    staff: await staffOptions(c.env.DB),
    jobTypes: await jobTypes(c.env.DB),
    job,
    customer,
    parties,
    errors,
  });
}

async function renderJobForm(c: Context<AppVars>, job: JobRecord | null, errors: string[], status: 200 | 400 = 200): Promise<Response> {
  return html(c, job ? job.number : "New job", `<h1>${job ? esc(job.number) : "New job"}</h1>${await jobEditor(c, job, errors)}`, status);
}

const MAX_UPLOADS = 8;
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

async function storeUploads(env: Env, jobId: number, files: File[]): Promise<string | null> {
  const accepted = files.filter((file) => file.size > 0 && file.size <= MAX_UPLOAD_BYTES && (file.type.startsWith("image/") || file.type === "application/pdf")).slice(0, MAX_UPLOADS);
  if (!accepted.length) return null;
  if (!env.FILES) return "The job was saved. File storage is not connected, so the photos were not kept.";
  for (const file of accepted) {
    const safe = file.name.replace(/[^\w.\-]+/g, "_").slice(0, 80) || "file";
    const key = `jobs/${jobId}/${crypto.randomUUID()}-${safe}`;
    await env.FILES.put(key, await file.arrayBuffer(), { httpMetadata: { contentType: file.type } });
    await run(env.DB, "INSERT INTO job_files (job_id, r2_key, filename, content_type, size_bytes) VALUES (?, ?, ?, ?, ?)", jobId, key, file.name, file.type, file.size);
  }
  return null;
}

async function storeFieldPhotos(env: Env, jobId: number, files: File[], kind: string, snagId: number | null, bookingId: number | null): Promise<string | null> {
  const accepted = files.filter((file) => file.size > 0 && file.size <= MAX_UPLOAD_BYTES && file.type.startsWith("image/")).slice(0, MAX_UPLOADS);
  if (!accepted.length) return null;
  if (!env.FILES) return "The note was saved. File storage is not connected, so the photos were not kept.";
  for (const file of accepted) {
    const safe = file.name.replace(/[^\w.\-]+/g, "_").slice(0, 80) || "photo";
    const key = `jobs/${jobId}/${crypto.randomUUID()}-${safe}`;
    await env.FILES.put(key, await file.arrayBuffer(), { httpMetadata: { contentType: file.type } });
    await saveFieldFile(env.DB, { jobId, key, name: file.name, type: file.type, size: file.size, kind, snagId, bookingId });
  }
  return null;
}

async function saveJobRequest(c: Context<AppVars>, jobId: number | null): Promise<Response> {
  if (c.get("user").installer) return c.text("Not allowed", 403);
  const { fields, files } = await formParts(c);
  const types = await jobTypes(c.env.DB);
  const parsed = parseJobForm(fields, types);
  if (!parsed.draft) {
    const job = jobId ? await loadJob(c.env.DB, jobId) : null;
    if (jobId && !job) return c.notFound();
    return renderJobForm(c, job, parsed.errors, 400);
  }
  const saved = await saveJob(c.env.DB, parsed.draft, c.get("user").name, jobId);
  if ("errors" in saved) {
    const job = jobId ? await loadJob(c.env.DB, jobId) : null;
    return renderJobForm(c, job, saved.errors);
  }
  const uploadNote = await storeUploads(c.env, saved.id, files);
  return c.redirect(go(`/app/jobs/${saved.id}`, uploadNote || "Saved."));
}

function clientIp(c: { req: { header: (name: string) => string | undefined } }): string {
  return c.req.header("cf-connecting-ip") || c.req.header("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

function deny(c: Context<AppVars>, key: PermissionKey): Response | null {
  if (can(c.get("user"), key)) return null;
  return c.html(page("Not allowed", `<h1>Not allowed</h1><p>Your role does not include this.</p>`, c.get("user")), 403);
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
    `<div class="login-card"><img src="/brand/logo.png" alt="Balustrading Concepts"><h1>Create the first admin</h1>
    <p>This page works once. The token is the Worker secret <code>SETUP_TOKEN</code>. After a successful save it is rejected.</p>
    <form method="post" action="/setup" class="card grid">
      <div><label>Setup token</label><input name="token" type="password" autocomplete="off" required></div>
      <div><label>Your name</label><input name="name" autocomplete="name" required></div>
      <div><label>Email</label><input name="email" type="email" autocomplete="username" required></div>
      <div><label>Password</label><input name="password" type="password" autocomplete="new-password" required></div>
      <div><label>Confirm password</label><input name="confirm" type="password" autocomplete="new-password" required></div>
      <div><button type="submit">Create admin</button></div>
    </form>
    <p class="muted">Use at least 12 characters. The password is stored as a PBKDF2 hash.</p></div>`,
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
      `<div class="login-card"><img src="/brand/logo.png" alt="Balustrading Concepts"><h1>Staff login</h1>
      <form method="post" action="/app/login" class="card grid">
        <div><label>Email</label><input name="email" type="email" autocomplete="username" required></div>
        <div><label>Password</label><input name="password" type="password" autocomplete="current-password" required></div>
        <div><button type="submit">Log in</button></div>
      </form>
      ${firstRun ? `<p class="muted">No staff account exists yet. An admin creates the first one at <a href="/setup">/setup</a>.</p>` : ""}</div>`,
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
    secure: secureCookie(c.req.url, c.env),
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
  return c.redirect("/app");
});

app.get("/app/logout", (c) => {
  deleteCookie(c, "bcl_session", { path: "/", secure: secureCookie(c.req.url, c.env) });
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
    "INSERT INTO staff_users (email, name, role, role_id, password_hash, is_demo) SELECT ?, ?, 'admin', id, ?, 0 FROM roles WHERE built_in = 'admin'",
    email,
    name,
    passwordHash,
  );
  await run(c.env.DB, "UPDATE bootstrap SET used_at = datetime('now') WHERE id = 1 AND used_at IS NULL");
  return c.redirect(go("/app/login", "Admin account created. Sign in with that email and password."));
});

app.get("/cal/:token", async (c) => {
  const ip = clientIp(c);
  if (await isLocked(c.env.DB, [`cal:${ip}`])) return c.text("Too many attempts. Wait 15 minutes and try again.", 429);
  const raw = c.req.param("token");
  const token = raw.endsWith(".ics") ? raw.slice(0, -4) : raw;
  const body = await icalForToken(c.env.DB, token);
  if (!body) {
    await recordAttempt(c.env.DB, [`cal:${ip}`]);
    return c.text("This calendar link is not valid.", 404);
  }
  return c.body(body, 200, { "content-type": "text/calendar; charset=utf-8" });
});

app.get("/invite/:token", async (c) => {
  const invite = await findInvite(c.env.DB, c.req.param("token"));
  if (!invite || invite.state !== "open") return c.html(inviteClosed(invite?.state ?? "missing"), 200);
  return c.html(inviteForm(c.req.param("token"), invite.name), 200);
});

app.post("/invite/:token", async (c) => {
  const token = c.req.param("token");
  const ip = clientIp(c);
  if (await isLocked(c.env.DB, [`invite:${ip}`])) {
    return c.html(inviteForm(token, "", "Too many attempts. Wait 15 minutes and try again."), 200);
  }
  const invite = await findInvite(c.env.DB, token);
  if (!invite || invite.state !== "open") {
    await recordAttempt(c.env.DB, [`invite:${ip}`]);
    return c.html(inviteClosed(invite?.state ?? "missing"), 200);
  }
  const body = await formOf(c);
  const problem = passwordProblem(body.password || "");
  if (problem) return c.html(inviteForm(token, invite.name, problem), 200);
  if (body.password !== body.confirm) return c.html(inviteForm(token, invite.name, "The two passwords do not match."), 200);
  const existing = await one<{ id: number }>(c.env.DB, "SELECT id FROM staff_users WHERE email = ?", invite.email);
  if (existing) return c.html(inviteForm(token, invite.name, "That email already has an account. Sign in instead."), 200);
  const role = await one<{ id: number; built_in: string | null }>(c.env.DB, "SELECT id, built_in FROM roles WHERE id = ?", invite.role_id);
  if (!role) return c.html(inviteClosed("missing"), 200);
  const passwordHash = await hashPassword(body.password || "");
  await run(
    c.env.DB,
    "INSERT INTO staff_users (email, name, role, role_id, password_hash, is_demo) VALUES (?, ?, ?, ?, ?, 0)",
    invite.email,
    invite.name,
    role.built_in === "admin" ? "admin" : "staff",
    role.id,
    passwordHash,
  );
  await run(c.env.DB, "UPDATE staff_invites SET accepted_at = datetime('now') WHERE id = ? AND accepted_at IS NULL", invite.id);
  return c.redirect(go("/app/login", "Password saved. Sign in with your email."));
});

// Read-only review snapshot. Never creates an approved run or modifies the quote.
app.get("/app/workshop/suntory", (c) => {
  if (c.get("user").installer) return c.text("Not allowed", 403);
  const sample: DesignInput = {
  wallEnds: 0, gapMm: 115, plaMm: 200, glassLaminated: false, glassInterlayer: "none", finishGroup: "PC1", occupancy: "housing",
  childrenPresent: true, edgework: "flat polish", posts: 3, glassCode: "", glassThicknessMm: 0,
  heightMm: 950, heightDatum: "cap", baseAbovePitchMm: 70, fixing: "top", substrate: "timber", capProfile: "VRE", postProfile: "VPH2",
  colourName: "Black", startEnd: "post", finishEnd: "edge", plateClearanceMm: 0,
  sections: [
    { lengthMm: 275, lengthKind: "horizontal", pitchDeg: 0, transitionAfter: "mitre", measure: "centres" },
    { lengthMm: 4535, lengthKind: "slope", pitchDeg: -37.5, measure: "centres" },
  ],
};
  const sheet = workshopSheet(workshopDesign(workshopSystem("ascot")!, sample), "Suntory · V6-13094 · Review");
  return html(c, "Suntory stair", `<style>${WORKSHOP_CSS}</style>
    <p class="noprint">Suntory stair · Review example with black finish. Separate from the saved job.</p>
    ${printBar("cutting list")}${sheet}`);
});

app.get("/app/workshop/profile/:code", (c) => {
  const code = c.req.param("code");
  return Object.prototype.hasOwnProperty.call(profileImages,code) ? pngBytes(profileImages[code]!) : c.notFound();
});

app.get("/app", async (c) => {
  return html(c, "Dashboard", await dashboardHtml(c.env.DB, c.get("user"), aucklandToday()));
});

app.get("/app/reports", async (c) => {
  return html(c, "Reports", await dashboardHtml(c.env.DB, c.get("user"), aucklandToday()));
});

app.get("/app/designer", async (c) => {
  const rows = await many<{ id: number; number: string; title: string; version_id: number | null }>(
    c.env.DB,
    `SELECT j.id, j.number, j.title,
            ${reportVersion} AS version_id
     FROM jobs j ORDER BY j.updated_at DESC LIMIT 12`,
  );
  const systems = `<p>${can(c.get("user"), "pricing_rules") ? `<a class="button ghost" href="/app/systems">System rules</a> ` : ""}<a class="button ghost" href="/app/handrail">Handrail calculator</a> <a class="button ghost" href="/app/fencing">Fence calculator</a></p>`;
  return html(
    c,
    "Designer",
    `<h1>Designer</h1>
    <p class="muted">Open a job to draw a run. Prices stay on the quote, and costs stay with the costs permission.</p>
    ${systems}
    <ul>${rows.map((row) => `<li><a href="${row.version_id ? `/app/jobs/${row.id}/quotes/${row.version_id}` : `/app/jobs/${row.id}`}">${esc(row.number)}</a> ${esc(row.title)}</li>`).join("") || "<li class='muted'>No jobs yet.</li>"}</ul>`,
  );
});

app.get("/app/handrail", async (c) => {
  const q = c.req.query();
  const input = parseHandrailQuery(q);
  if (!input.runs.length) return html(c, "Handrail calculator", handrailPage(q, input, null, null, false));
  const result = designHandrail(input);
  const [lookup, settings] = await Promise.all([buildLookup(c.env.DB), loadSettings(c.env.DB)]);
  const markups = markupsOf(settings);
  const priced = applyFixedSell(priceBom(result.lines, withTubeBendCost(lookup, result.lines), markups, 0, input.finishGroup), HANDRAIL_FIXED_SELL, markups.gst);
  return html(c, "Handrail calculator", handrailPage(q, input, result, priced, can(c.get("user"), "costs")));
});

app.get("/app/fencing", async (c) => {
  const q = c.req.query();
  const input = parseFenceQuery(q);
  if (!input.runs.length) return html(c, "Fence calculator", fencePage(q, input, null, null, false));
  const result = designFence(input);
  const [lookup, settings] = await Promise.all([buildLookup(c.env.DB), loadSettings(c.env.DB)]);
  const priced = result.lines.length ? priceBom(result.lines, lookup, { ...markupsOf(settings), hardware: FENCE_SUPPLY_MARKUP }, 0, "PC1") : null;
  return html(c, "Fence calculator", fencePage(q, input, result, priced, can(c.get("user"), "costs")));
});

app.get("/app/orders", async (c) => {
  const pos = await many<{ id: number; number: string; title: string; po_number: string }>(
    c.env.DB,
    `SELECT j.id, j.number, j.title, po.number AS po_number FROM purchase_orders po JOIN jobs j ON j.id = po.job_id WHERE po.status = 'draft' ORDER BY po.id DESC LIMIT 40`,
  );
  const glass = await many<{ id: number; number: string; title: string }>(
    c.env.DB,
    `SELECT DISTINCT j.id, j.number, j.title FROM jobs j
     WHERE j.status IN ('accepted', 'deposit_paid', 'in_production')
       AND ((j.glass_spec IS NOT NULL AND trim(j.glass_spec) != '')
         OR EXISTS (SELECT 1 FROM quotes q JOIN quote_versions v ON v.quote_id = q.id JOIN quote_items i ON i.version_id = v.id JOIN systems s ON s.code = i.system_code AND s.uses_glass = 1 WHERE q.job_id = j.id))
     ORDER BY j.number LIMIT 40`,
  );
  return html(
    c,
    "Orders",
    `<h1>Orders</h1>
    <h2>Draft purchase orders</h2>
    ${pos.length ? `<ul>${pos.map((row) => `<li><a href="/app/jobs/${row.id}">${esc(row.number)}</a> ${esc(row.po_number)} ${esc(row.title)}</li>`).join("")}</ul>` : `<div class="empty"><strong>No draft orders</strong><p>Purchase orders appear here while they are still drafts.</p></div>`}
    <h2>Waiting on glass</h2>
    ${glass.length ? `<ul>${glass.map((row) => `<li><a href="/app/jobs/${row.id}">${esc(row.number)}</a> ${esc(row.title)}</li>`).join("")}</ul>` : `<p class="muted">Nothing is waiting on glass.</p>`}`,
  );
});

app.get("/app/search", async (c) => {
  const q = (c.req.query("q") || "").trim();
  const user = c.get("user");
  if (q.length < 2) return html(c, "Search", `<h1>Search</h1><p class="muted">Type at least two characters.</p>`);
  const like = `%${q.replaceAll("%", "")}%`;
  const assigned = user.installer
    ? `AND EXISTS (SELECT 1 FROM schedule_bookings b JOIN schedule_assignees a ON a.booking_id = b.id WHERE b.job_id = j.id AND a.staff_id = ?)`
    : "";
  const jobBinds = user.installer ? [like, like, like, user.id] : [like, like, like];
  const jobs = await many<{ id: number; number: string; title: string }>(
    c.env.DB,
    `SELECT j.id, j.number, j.title FROM jobs j
     WHERE (j.number LIKE ? OR j.title LIKE ? OR EXISTS (SELECT 1 FROM job_parties p WHERE p.job_id = j.id AND p.address LIKE ?))
     ${assigned} ORDER BY j.updated_at DESC LIMIT 20`,
    ...jobBinds,
  );
  const customers = user.installer
    ? []
    : await many<{ id: number; name: string; address: string | null }>(
        c.env.DB,
        "SELECT id, name, address FROM customers WHERE name LIKE ? OR code LIKE ? OR address LIKE ? OR email LIKE ? ORDER BY name LIMIT 20",
        like,
        like,
        like,
        like,
      );
  return html(
    c,
    "Search",
    `<h1>Search</h1>
    <h2>Jobs</h2>
    ${jobs.length ? `<ul>${jobs.map((job) => `<li><a href="/app/jobs/${job.id}">${esc(job.number)}</a> ${esc(job.title)}</li>`).join("")}</ul>` : `<p class="muted">No jobs.</p>`}
    ${user.installer ? "" : `<h2>Customers</h2>${customers.length ? `<ul>${customers.map((row) => `<li><a href="/app/customers/${row.id}">${esc(row.name)}</a> ${esc(row.address ?? "")}</li>`).join("")}</ul>` : `<p class="muted">No customers.</p>`}`}`,
  );
});

app.get("/app/jobs", async (c) => {
  return html(c, "Jobs", await jobsPage(c.env.DB, c.get("user"), new URL(c.req.url).searchParams));
});

app.post("/app/jobs/:id/stage", async (c) => {
  const user = c.get("user");
  if (user.installer) return c.text("Not allowed", 403);
  const body = await formOf(c);
  const problem = await moveJobStage(c.env.DB, Number(c.req.param("id")), body.status || "", user.name);
  if (problem) return c.text(problem, 400);
  return c.body("ok");
});

async function bookingBody(c: { req: { parseBody: (options?: { all?: boolean }) => Promise<Record<string, string | File | Array<string | File>>> } }): Promise<Record<string, string | string[]>> {
  const body = await c.req.parseBody({ all: true });
  const out: Record<string, string | string[]> = {};
  for (const [key, value] of Object.entries(body)) {
    const list = (Array.isArray(value) ? value : [value]).filter((item): item is string => typeof item === "string");
    out[key] = key === "staff_id" ? list : (list[0] ?? "");
  }
  return out;
}

app.get("/app/schedule/mine", async (c) => {
  return html(c, "Today", await todayHtml(c.env.DB, c.get("user"), aucklandToday()));
});

app.post("/app/schedule/:id/complete", async (c) => {
  const user = c.get("user");
  const { fields, files } = await formParts(c);
  const result = await finishVisit(c.env.DB, Number(c.req.param("id")), user.id, user.name, fields.note || "", files.length, Boolean(user.installer));
  if ("error" in result) return c.redirect(go("/app/schedule/mine", result.error));
  const photoNote = await storeFieldPhotos(c.env, result.jobId, files, "completion", null, Number(c.req.param("id")));
  return c.redirect(go(`/app/jobs/${result.jobId}`, photoNote || "Visit marked complete."));
});

app.get("/app/schedule/new", async (c) => {
  const date = c.req.query("date") || aucklandToday();
  const jobId = Number(c.req.query("job") || 0);
  const kind = c.req.query("kind") || "measure";
  const q = c.req.query("q") || "";
  const meta = kindMeta(kind);
  const address = jobId ? await defaultAddress(c.env.DB, jobId) : "";
  const endHour = String(9 + Math.floor(meta.minutes / 60)).padStart(2, "0");
  const endMin = String(meta.minutes % 60).padStart(2, "0");
  return html(
    c,
    "New booking",
    `<h1>New booking</h1>
    <form method="get" action="/app/schedule/new" class="row"><input name="q" value="${esc(q)}" placeholder="Find a job by number or title"><input type="hidden" name="date" value="${esc(date)}"><input type="hidden" name="job" value="${jobId || ""}"><button class="ghost" type="submit">Find</button></form>
    ${bookingFormHtml("/app/schedule", await jobChoices(c.env.DB, jobId, q), await staffChoices(c.env.DB), { jobId, kind, date, start: "09:00", end: `${endHour}:${endMin}`, address, notes: "", staffIds: [c.get("user").id] }, [])}`,
  );
});

app.post("/app/schedule", async (c) => {
  const body = await bookingBody(c);
  await resolveJobNumber(c.env.DB, body);
  const parsed = readBookingForm(body);
  if (!parsed.draft) {
    return html(c, "New booking", `<h1>New booking</h1>${bookingFormHtml("/app/schedule", await jobChoices(c.env.DB), await staffChoices(c.env.DB), { jobId: 0, kind: "measure", date: aucklandToday(), start: "09:00", end: "10:00", address: "", notes: "", staffIds: [] }, parsed.errors)}`);
  }
  const saved = await saveBooking(c.env.DB, parsed.draft, c.get("user").name, c.get("user").id, null);
  if ("errors" in saved) return html(c, "New booking", `<h1>New booking</h1><div class="warn">${saved.errors.map((error) => esc(error)).join("<br>")}</div>`, 200);
  return c.redirect(`/app/schedule/${saved.id}`);
});

app.post("/app/schedule/:id/move", async (c) => {
  const body = await formOf(c);
  const booking = await bookingDetail(c.env.DB, Number(c.req.param("id")));
  if (!booking) return c.text("That booking was not found.", 404);
  const shifted = shiftBooking(body.start || booking.booking.starts_at, body.end || booking.booking.ends_at, body.date || "", body.hour || "");
  if (!shifted) return c.text("That time is not valid.", 400);
  const moved = await moveBooking(c.env.DB, booking.booking.id, shifted.starts_at, shifted.ends_at, c.get("user").name);
  if ("errors" in moved) return c.text(moved.errors.join(" "), 400);
  return c.body("ok");
});

app.get("/app/schedule/:id", async (c) => {
  const detail = await bookingDetail(c.env.DB, Number(c.req.param("id")));
  if (!detail) return c.notFound();
  const { booking, staffIds } = detail;
  return html(
    c,
    "Booking",
    `<h1>${esc(kindMeta(booking.kind).label)}</h1>${bookingFormHtml(`/app/schedule/${booking.id}`, await jobChoices(c.env.DB, booking.job_id), await staffChoices(c.env.DB), { jobId: booking.job_id, kind: booking.kind, date: booking.starts_at.slice(0, 10), start: booking.starts_at.slice(11, 16), end: booking.ends_at.slice(11, 16), address: booking.address || "", notes: booking.notes || "", staffIds }, [])}`,
  );
});

app.post("/app/schedule/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const body = await bookingBody(c);
  await resolveJobNumber(c.env.DB, body);
  const parsed = readBookingForm(body);
  if (!parsed.draft) return c.redirect(go(`/app/schedule/${id}`, parsed.errors[0] || "Check the booking."));
  const saved = await saveBooking(c.env.DB, parsed.draft, c.get("user").name, c.get("user").id, id);
  if ("errors" in saved) return c.redirect(go(`/app/schedule/${id}`, saved.errors[0]));
  return c.redirect("/app/schedule");
});

app.get("/app/schedule", async (c) => {
  const user = c.get("user");
  const requested = c.req.query("view");
  const view = requested === "day" || requested === "month" ? requested : "week";
  const anchor = /^\d{4}-\d{2}-\d{2}$/.test(c.req.query("date") || "") ? c.req.query("date")! : aucklandToday();
  const range = viewRange(view, anchor);
  const people = user.installer ? [] : await staffChoices(c.env.DB);
  const staffId = user.installer ? user.id : Number(c.req.query("staff") || 0) || 0;
  const token = await ensureCalendarToken(c.env.DB, user.id);
  const rows = await bookingsBetween(c.env.DB, range.start, range.end, staffId);
  return html(c, "Schedule", calendarHtml(rows, view, anchor, feedUrl(new URL(c.req.url).origin, token), people, staffId));
});

app.get("/app/customers", async (c) => {
  const q = (c.req.query("q") || "").trim();
  const rows = await many<{ id: number; code: string | null; name: string; class_code: string; email: string | null }>(
    c.env.DB,
    q
      ? "SELECT id, code, name, class_code, email FROM customers WHERE name LIKE ? OR email LIKE ? OR code LIKE ? ORDER BY name LIMIT 50"
      : "SELECT id, code, name, class_code, email FROM customers ORDER BY name LIMIT 50",
    ...(q ? [`%${q}%`, `%${q}%`, `%${q}%`] : []),
  );
  return html(
    c,
    "Customers",
    `<h1>Customers</h1>
    <form class="row noprint" method="get"><input name="q" value="${esc(q)}" placeholder="Search"><button type="submit">Search</button> <a class="button" href="/app/customers/new">New customer</a></form>
    <table><thead><tr><th>Code</th><th>Name</th><th>Class</th><th>Email</th></tr></thead><tbody>
    ${rows.map((row) => `<tr><td>${esc(row.code ?? "")}</td><td><a href="/app/customers/${row.id}">${esc(row.name)}</a></td><td>${esc(row.class_code)}</td><td>${esc(row.email ?? "")}</td></tr>`).join("")}
    </tbody></table>`,
  );
});

app.get("/app/customers/new", async (c) => {
  const staff = await staffOptions(c.env.DB);
  return html(c, "New customer", `<h1>New customer</h1>${customerFormHtml("/app/customers", null, staff)}`);
});

app.post("/app/customers", async (c) => {
  const body = await formOf(c);
  const parsed = customerFieldsFromBody(body);
  if (!("values" in parsed)) return html(c, "New customer", `<h1>New customer</h1><div class="warn">${parsed.errors.map((error) => `<div>${esc(error)}</div>`).join("")}</div>${customerFormHtml("/app/customers", null, await staffOptions(c.env.DB))}`, 200);
  const saved = await upsertCustomerRecord(c.env.DB, null, parsed.values);
  if ("error" in saved) return html(c, "New customer", `<div class="warn">${esc(saved.error)}</div>${customerFormHtml("/app/customers", null, await staffOptions(c.env.DB))}`);
  return c.redirect(`/app/customers/${saved.id}`);
});

app.get("/app/customers/:id", async (c) => {
  const customer = await loadCustomer(c.env.DB, Number(c.req.param("id")));
  if (!customer) return c.notFound();
  const contacts = await loadContacts(c.env.DB, customer.id);
  const staff = await staffOptions(c.env.DB);
  const history = await many<{ id: number; number: string; title: string; status: string }>(
    c.env.DB,
    "SELECT id, number, title, status FROM jobs WHERE customer_id = ? ORDER BY updated_at DESC LIMIT 20",
    customer.id,
  );
  const timeline = await many<{ created_at: string; note: string | null; actor_name: string | null; number: string }>(
    c.env.DB,
    `SELECT e.created_at, e.note, e.actor_name, j.number FROM job_events e JOIN jobs j ON j.id = e.job_id
     WHERE j.customer_id = ? ORDER BY e.id DESC LIMIT 20`,
    customer.id,
  );
  return html(
    c,
    customer.name,
    `<h1>${esc(customer.name)}</h1>
    <nav class="tabs"><a href="#details">Details</a><a href="#jobs">Jobs</a><a href="#notes">Notes</a></nav>
    <section id="details">${customerFormHtml(`/app/customers/${customer.id}`, customer, staff)}${contactsHtml(customer.id, contacts)}</section>
    <section id="jobs"><h2>Jobs</h2>${history.length ? `<ul>${history.map((job) => `<li><a href="/app/jobs/${job.id}">${esc(job.number)}</a> ${esc(job.title)} ${statusPill(job.status)}</li>`).join("")}</ul>` : `<div class="empty"><strong>No jobs yet</strong><p>Jobs for this customer will be listed here.</p></div>`}</section>
    <section id="notes"><h2>Notes</h2>${customer.notes ? `<p>${esc(customer.notes)}</p>` : ""}${timeline.length ? `<ul>${timeline.map((event) => `<li>${esc(nzWhen(event.created_at))} · ${esc(event.number)} · ${esc(event.actor_name ?? "")} ${esc(event.note ?? "")}</li>`).join("")}</ul>` : `<p class="muted">No notes yet.</p>`}</section>`,
  );
});

app.post("/app/customers/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const body = await formOf(c);
  const parsed = customerFieldsFromBody(body);
  if (!("values" in parsed)) {
    const customer = await loadCustomer(c.env.DB, id);
    if (!customer) return c.notFound();
    return html(c, "Customer", `<div class="warn">${parsed.errors.map((error) => `<div>${esc(error)}</div>`).join("")}</div>${customerFormHtml(`/app/customers/${id}`, customer, await staffOptions(c.env.DB))}`);
  }
  const saved = await upsertCustomerRecord(c.env.DB, id, parsed.values);
  if ("error" in saved) return c.redirect(go(`/app/customers/${id}`, saved.error));
  return c.redirect(go(`/app/customers/${id}`, "Saved."));
});

app.post("/app/customers/:id/contacts", async (c) => {
  const id = Number(c.req.param("id"));
  const body = await formOf(c);
  const problem = contactProblems(body);
  if (problem) return c.redirect(go(`/app/customers/${id}`, problem));
  await run(
    c.env.DB,
    "INSERT INTO contacts (customer_id, name, role, phone, mobile, email, use_for_email) VALUES (?, ?, ?, ?, ?, ?, ?)",
    id,
    body.name || "Contact",
    body.role || null,
    body.phone || null,
    body.mobile || null,
    body.email || null,
    body.use_for_email === "1" ? 1 : 0,
  );
  return c.redirect(`/app/customers/${id}`);
});

app.post("/app/customers/:id/contacts/:contactId", async (c) => {
  const id = Number(c.req.param("id"));
  const contactId = Number(c.req.param("contactId"));
  const body = await formOf(c);
  const problem = contactProblems(body);
  if (problem) return c.redirect(go(`/app/customers/${id}`, problem));
  await run(
    c.env.DB,
    "UPDATE contacts SET name = ?, role = ?, phone = ?, mobile = ?, email = ?, use_for_email = ? WHERE id = ? AND customer_id = ?",
    body.name || "Contact",
    body.role || null,
    body.phone || null,
    body.mobile || null,
    body.email || null,
    body.use_for_email === "1" ? 1 : 0,
    contactId,
    id,
  );
  return c.redirect(go(`/app/customers/${id}`, "Contact saved."));
});

app.post("/app/customers/:id/contacts/:contactId/delete", async (c) => {
  const id = Number(c.req.param("id"));
  await run(c.env.DB, "DELETE FROM contacts WHERE id = ? AND customer_id = ?", Number(c.req.param("contactId")), id);
  return c.redirect(go(`/app/customers/${id}`, "Contact deleted."));
});

app.get("/app/jobs/new", async (c) => renderJobForm(c, null, []));

app.post("/app/jobs", async (c) => saveJobRequest(c, null));

app.post("/app/jobs/:id/snags", async (c) => {
  const user = c.get("user");
  const jobId = Number(c.req.param("id"));
  if (user.installer && !(await assignedToJob(c.env.DB, user.id, jobId))) return c.notFound();
  const { fields, files } = await formParts(c);
  const created = await createSnag(c.env.DB, {
    jobId,
    bookingId: Number(fields.booking_id) || null,
    category: fields.category || "other",
    severity: fields.severity || "normal",
    description: fields.description || "",
    staffId: user.id,
    actor: user.name,
  });
  if ("error" in created) return c.redirect(go(`/app/jobs/${jobId}`, created.error));
  const photoNote = await storeFieldPhotos(c.env, jobId, files, "snag", created.id, Number(fields.booking_id) || null);
  return c.redirect(go(`/app/jobs/${jobId}`, photoNote || "Snag logged."));
});

app.post("/app/jobs/:id/snags/:snagId/resolve", async (c) => {
  const user = c.get("user");
  if (user.installer) return c.text("Not allowed", 403);
  const jobId = Number(c.req.param("id"));
  const body = await formOf(c);
  const problem = await resolveSnag(c.env.DB, Number(c.req.param("snagId")), jobId, user.name, user.id, body.resolution || "");
  return c.redirect(go(`/app/jobs/${jobId}`, problem || "Snag resolved."));
});

app.post("/app/jobs/:id/snags/:snagId/return", async (c) => {
  const user = c.get("user");
  const jobId = Number(c.req.param("id"));
  if (user.installer && !(await assignedToJob(c.env.DB, user.id, jobId))) return c.notFound();
  const body = await formOf(c);
  const problem = await scheduleReturn(c.env.DB, Number(c.req.param("snagId")), jobId, user.name, user.id, {
    date: body.date || "",
    start: body.start || "",
    end: body.end || "",
    assignee: user.installer ? user.id : Number(body.assignee) || user.id,
  });
  return c.redirect(go(`/app/jobs/${jobId}`, problem || "Return visit booked."));
});

app.get("/app/jobs/:id", async (c) => {
  const job = await loadJob(c.env.DB, Number(c.req.param("id")));
  if (!job) return c.notFound();
  if (c.get("user").installer && !(await assignedToJob(c.env.DB, c.get("user").id, job.id))) return c.notFound();
  const quotes = await many<{ id: number; number: string; option_name: string | null; version_id: number; version_no: number; status: string; sell_total: number | null; locked_by_name: string | null }>(
    c.env.DB,
    `SELECT q.id, q.number, q.option_name, v.id AS version_id, v.version_no, v.status, v.sell_total, v.locked_by_name
     FROM quotes q JOIN quote_versions v ON v.quote_id = q.id
     WHERE q.job_id = ? ORDER BY q.id, v.version_no`,
    job.id,
  );
  const events = await many<{ status: string; note: string | null; actor_name: string | null; created_at: string }>(
    c.env.DB,
    "SELECT status, note, actor_name, created_at FROM job_events WHERE job_id = ? ORDER BY id DESC LIMIT 20",
    job.id,
  );
  const files = await many<{ id: number; filename: string; content_type: string | null }>(c.env.DB, "SELECT id, filename, content_type FROM job_files WHERE job_id = ? ORDER BY id", job.id);
  const bookings = await many<{ id: number; kind: string; starts_at: string; completed_at?: string | null; address: string | null }>(
    c.env.DB,
    "SELECT * FROM schedule_bookings WHERE job_id = ? ORDER BY starts_at",
    job.id,
  );
  const contacts = await loadContacts(c.env.DB, job.customer_id);
  const user = c.get("user");
  const seeMoney = can(user, "financials") && !user.installer;
  const selected = await one<{ version_id: number | null }>(c.env.DB,
    `SELECT ${reportVersion} AS version_id FROM jobs j WHERE j.id = ?`, job.id);
  const latest = quotes.find((row) => row.version_id === selected?.version_id);
  const measure = ["accepted", "deposit_paid"].includes(job.status)
    ? measureAction(bookings.some((b) => b.kind === "measure" && b.completed_at),
        bookings.some((b) => b.kind === "measure" && !b.completed_at && b.starts_at.slice(0, 10) >= aucklandToday())
          || !!(job.measure_date && job.measure_date >= aucklandToday()), job.number.startsWith("V6-"))
    : "";
  const items = await many<{ description: string | null; system_code: string | null }>(
    c.env.DB,
    `SELECT i.description, i.system_code FROM quote_items i
     JOIN quote_versions v ON v.id = i.version_id JOIN quotes q ON q.id = v.quote_id
     WHERE v.id = ? ORDER BY i.sort_order, i.id LIMIT 40`,
    latest?.version_id ?? -1,
  );
  const snags = await manyOrEmpty<{ id: number; job_id: number; number: string; category: string; severity: string; description: string; created_at: string; reported_name: string | null; status: string; resolution_note: string | null }>(
    c.env.DB,
    `SELECT s.id, s.job_id, j.number, s.category, s.severity, s.description, s.created_at, s.reported_name, s.status, s.resolution_note
     FROM job_snags s JOIN jobs j ON j.id = s.job_id WHERE s.job_id = ? ORDER BY s.id DESC`,
    job.id,
  );
  const orders = await many<{ id: number; number: string; status: string }>(c.env.DB, "SELECT id, number, status FROM purchase_orders WHERE job_id = ? ORDER BY id DESC", job.id);

  const value = seeMoney && latest ? money(latest.sell_total) : "";
  const header = `<header class="card"><p class="muted">${esc(job.number)}</p><h1>${esc(job.title)}</h1>
    <p>${user.installer ? esc(job.customer) : `<a href="/app/customers/${job.customer_id}">${esc(job.customer)}</a>`} · ${statusPill(job.status)} · ${esc(job.job_type_name)}${value ? ` · ${value} incl GST` : ""}</p>
    ${measure ? `<p><strong>${measure}</strong></p>` : ""}
    ${latest?.status === "accepted" && !items.length ? `<div class="warn">${missingDesign}</div>` : ""}
    <p class="row noprint">${user.installer ? "" : `<a class="button" href="/app/schedule/new?job=${job.id}">Book</a>`}${latest && !user.installer ? `<a class="button ghost" href="/app/jobs/${job.id}/quotes/${latest.version_id}">Open design</a>` : ""}${latest && items.length ? `<a class="button ghost" href="/app/jobs/${job.id}/site">Site install sheet</a>` : ""}</p></header>`;
  const schedule = `<h2>Schedule</h2><ul>${bookings.map((booking) => `<li><a href="/app/schedule/${booking.id}">${esc(kindMeta(booking.kind).label)}</a> ${esc(nzWhen(booking.starts_at))} ${esc(booking.address ?? "")}</li>`).join("") || "<li class='muted'>No bookings yet</li>"}</ul>`;
  const view3d = latest ? await jobOrbit(c.env.DB, job.id, latest.version_id) : "";
  // Model previews are private job files, not customer-specific source code or quote items.
  const combinedModel = files.filter((file) => file.content_type === "application/vnd.bcl.job-model+html").at(-1);
  const modelPreview = combinedModel
    ? `<section class="card" aria-label="Combined job design"><h2 style="margin-top:0">Job design · 3D model</h2>
      <iframe title="Combined job 3D model" sandbox="allow-scripts" referrerpolicy="no-referrer" src="/app/jobs/${job.id}/files/${combinedModel.id}" style="width:100%;height:740px;border:0;display:block;background:white" loading="eager"></iframe>
      <p class="muted">Concept design preview. Existing quote and approved manufacturing drawings remain separate.</p></section>`
    : "";
  const design = `<h2>Design</h2>${view3d}${items.length ? `<ul>${items.map((item) => `<li>${esc(item.system_code ?? "")} ${esc(item.description ?? "")}</li>`).join("")}</ul>` : `<div class="empty"><strong>No design yet</strong><p>Lines appear here after a quote is drawn.</p></div>`}`;
  const pricing = user.installer
    ? ""
    : `<h2>Pricing</h2><p class="noprint"><form method="post" action="/app/jobs/${job.id}/quotes"><button type="submit">New quote</button></form></p>
    <table><thead><tr><th>Quote</th><th>Option</th><th>Revision</th><th>Status</th>${seeMoney ? "<th>Total incl GST</th>" : ""}</tr></thead><tbody>
    ${quotes.map((row) => `<tr><td><a href="/app/jobs/${job.id}/quotes/${row.version_id}">${esc(row.number)}</a></td><td>${esc(row.option_name ?? "")}</td><td>${revLabel(row.version_no)}</td><td>${statusPill(row.status)}${row.locked_by_name ? ` <span class="muted">Locked by ${esc(row.locked_by_name)}</span>` : ""}</td>${seeMoney ? `<td>${money(row.sell_total)}</td>` : ""}</tr>`).join("")}
    </tbody></table>`;
  const fileList = `<h2>Files and photos</h2><ul>${files.map((file) => `<li><a href="/app/jobs/${job.id}/files/${file.id}">${esc(file.filename)}</a></li>`).join("") || "<li class='muted'>None yet</li>"}</ul>`;
  const activity = `<h2>Activity</h2><ul>${events.map((event) => `<li>${esc(nzWhen(event.created_at))} · ${esc(event.actor_name ?? "")} · ${esc(statusLabel(event.status))} ${esc(event.note ?? "")}</li>`).join("") || "<li class='muted'>No activity yet</li>"}</ul>
    <form method="post" action="/app/jobs/${job.id}/notes" class="card noprint"><label>Add a note</label><textarea name="note"></textarea><p><button type="submit">Add note</button></p></form>`;
  const orderList = `<h2>Orders</h2>${orders.length ? `<ul>${orders.map((order) => `<li><a href="/app/purchase-orders/${order.id}">${esc(order.number)}</a> ${esc(order.status)}</li>`).join("")}</ul>` : `<p class="muted">No purchase orders yet. Glass files stay on the quote.</p>`}`;
  const snagHtml = snagList(snags, !user.installer);
  const categories = SNAG_CATEGORIES.map(([code, label]) => `<option value="${code}">${label}</option>`).join("");
  const snagForm = `<form class="field-form card noprint" method="post" action="/app/jobs/${job.id}/snags" enctype="multipart/form-data">
    <h2>Report a snag</h2><label>Category</label><select name="category">${categories}</select>
    <label>Severity</label><select name="severity"><option value="low">Low</option><option value="normal" selected>Normal</option><option value="high">High</option></select>
    <label>What is wrong</label><textarea name="description" required></textarea>
    <label>Photos</label><input type="file" name="photos" accept="image/*" multiple>
    <p><button class="danger" type="submit">Log snag</button></p><p class="save-state muted"></p></form>`;
  if (user.installer) {
    return html(c, job.number, `${header}<nav class="tabs"><a href="#overview">Overview</a><a href="#design">Design</a><a href="#files">Photos</a><a href="#activity">Activity</a></nav>
      ${modelPreview}<section id="overview">${schedule}${snagHtml}${snagForm}</section><section id="design">${design}</section><section id="files">${fileList}</section><section id="activity">${activity}</section>`);
  }
  const form = await jobEditor(c, job, []);
  const customerDesign = await customerDesignHtml(c.env.DB, job.id);
  return html(
    c,
    job.number,
    `${header}
    <nav class="tabs"><a href="#overview">Overview</a><a href="#design">Design</a><a href="#pricing">Pricing</a><a href="#files">Files</a><a href="#activity">Activity</a><a href="#orders">Orders</a></nav>
    ${modelPreview}${customerDesign}<section id="overview">${schedule}${form}${contactsHtml(job.customer_id, contacts)}</section>
    <section id="design">${design}</section>
    <section id="pricing">${pricing}</section>
    <section id="files">${fileList}</section>
    <section id="activity">${activity}${snagHtml}</section>
    <section id="orders">${orderList}</section>`,
  );
});

app.post("/app/jobs/:id", async (c) => saveJobRequest(c, Number(c.req.param("id"))));

/** For the installers: what gets cut on site. No prices. Kept off /quotes, which installers can't open. */
app.get("/app/jobs/:id/site", async (c) => {
  const job = await loadJob(c.env.DB, Number(c.req.param("id")));
  if (!job) return c.notFound();
  const user = c.get("user");
  if (user.installer && !(await assignedToJob(c.env.DB, user.id, job.id))) return c.notFound();
  const selected = await one<{ version_id: number | null }>(c.env.DB, `SELECT ${reportVersion} AS version_id FROM jobs j WHERE j.id = ?`, job.id);
  const versionId = (!user.installer && Number(c.req.query("quote"))) || selected?.version_id || -1;
  const items = await many<{ description: string | null; result_json: string; number: string; version_no: number }>(
    c.env.DB,
    `SELECT i.description, i.result_json, q.number, v.version_no FROM quote_items i
     JOIN quote_versions v ON v.id = i.version_id JOIN quotes q ON q.id = v.quote_id
     WHERE v.id = ? AND q.job_id = ? AND i.result_json IS NOT NULL ORDER BY i.sort_order, i.id`,
    versionId, job.id,
  );
  const sheets = items.map((item, i) => siteSheet(JSON.parse(item.result_json) as DesignResult, `${job.number} · ${item.number} ${revLabel(item.version_no)}`, item.description || `Run ${i + 1}`, i + 1)).join("");
  return html(c, "Site install sheet", `<style>${SITE_CSS}</style>${sheets ? printBar("site sheet") : ""}${sheets || "<h1>Site install sheet</h1><p>No design on this job yet.</p>"}
    <p class="noprint"><a class="button ghost" href="/app/jobs/${job.id}">Back to the job</a></p>`);
});

app.post("/app/jobs/:id/notes", async (c) => {
  const id = Number(c.req.param("id"));
  if (c.get("user").installer && !(await assignedToJob(c.env.DB, c.get("user").id, id))) return c.notFound();
  const job = await loadJob(c.env.DB, id);
  if (!job) return c.notFound();
  const body = await formOf(c);
  const note = (body.note || "").trim();
  if (note) await run(c.env.DB, "INSERT INTO job_events (job_id, status, note, actor_name) VALUES (?, ?, ?, ?)", id, job.status, note, c.get("user").name);
  return c.redirect(`/app/jobs/${id}`);
});

app.get("/app/jobs/:id/files/:fileId", async (c) => {
  if (c.get("user").installer && !(await assignedToJob(c.env.DB, c.get("user").id, Number(c.req.param("id"))))) return c.notFound();
  const file = await one<{ r2_key: string; filename: string; content_type: string | null }>(
    c.env.DB,
    "SELECT r2_key, filename, content_type FROM job_files WHERE id = ? AND job_id = ?",
    Number(c.req.param("fileId")),
    Number(c.req.param("id")),
  );
  if (!file) return c.notFound();
  const bucket = c.env.FILES;
  if (!bucket) return c.text("File storage is not connected.", 404);
  const object = await bucket.get(file.r2_key);
  if (!object) return c.notFound();
  // Only dedicated model files may render as HTML. A sandboxed unique origin and
  // explicit CSP prevent access to the session, parent DOM, network, or forms.
  if (file.content_type === "application/vnd.bcl.job-model+html") {
    return new Response(object.body, { headers: {
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'self'; base-uri 'none'; form-action 'none'",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      "cache-control": "private, no-store",
      "content-disposition": "inline",
    } });
  }
  return new Response(object.body, {
    headers: {
      "content-type": object.httpMetadata?.contentType || file.content_type || "application/octet-stream",
      "content-disposition": `inline; filename="${file.filename.replaceAll('"', "")}"`,
    },
  });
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
  const seeMoney = can(c.get("user"), "financials");
  const seeCost = can(c.get("user"), "costs");
  const canInvoice = can(c.get("user"), "invoicing");
  const ready = await hasDesign(c.env.DB, ctx.version.id);
  const canIssue = ready && Number(ctx.version.sell_total) > 0;
  return html(
    c,
    ctx.quote.number,
    `<h1>${esc(ctx.quote.number)} · ${revLabel(ctx.version.version_no)}${ctx.quote.option_name ? ` · ${esc(ctx.quote.option_name)}` : ""}</h1>
    ${ready && !canIssue ? `<div class="warn">Review the price before sending or accepting this quote.</div>` : ""}
    ${ready ? "" : `<div class="warn">${items.length || ctx.version.status !== "draft" ? missingDesign : "Add a run to prepare drawings, a cutting list and orders."}</div>`}
    ${ctx.version.locked_by_name ? `<div class="warn">Design locked by ${esc(ctx.version.locked_by_name)}${ctx.version.locked_at ? ` on ${esc(new Date(ctx.version.locked_at.replace(" ", "T") + "Z").toLocaleString("en-NZ", { timeZone: "Pacific/Auckland", day: "2-digit", month: "2-digit", year: "numeric", hour: "numeric", minute: "2-digit" }))}` : ""}. ${designBlocked(ctx, c.get("user")) ? "Only they or an admin can unlock it." : "You can still edit it."}</div>` : ""}
    <p><a href="/app/jobs/${ctx.job.id}">${esc(ctx.job.number)}</a> · ${esc(ctx.customer.name)}${seeMoney ? ` · class discount ${(ctx.classPct * 100).toFixed(0)}%` : ""} · <span class="status">${esc(statusLabel(ctx.version.status))}</span></p>
    ${seeMoney ? (discount.error ? `<div class="warn">${esc(discount.error)}</div>` : `<p>Discount applied: ${(discount.pct * 100).toFixed(1)}%${ctx.version.manual_discount ? " (manual, replaces the class discount)" : " (customer class)"}</p>`) : ""}
    ${seeMoney && ctx.version.status === "draft" ? `<form method="post" action="/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}/discount" class="row noprint"><label>Manual discount %</label><input name="discount" value="${ctx.version.manual_discount ? String((ctx.version.discount_pct ?? 0) * 100) : ""}" placeholder="blank = class" style="max-width:8rem"><button type="submit">Save discount</button></form>` : ""}
    <table><thead><tr><th>Run</th><th>System</th>${seeMoney ? "<th>Sell ex GST</th>" : ""}</tr></thead><tbody>
    ${items
      .map((item) => {
        const priced = item.price_json ? (JSON.parse(item.price_json) as PricedQuote) : null;
        return `<tr><td><a href="/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}/items/${item.id}">${esc(item.description || "Run")}</a></td><td>${esc(item.system_code)}</td>${seeMoney ? `<td>${money(priced?.nett ?? null)}</td>` : ""}</tr>`;
      })
      .join("")}
    </tbody></table>
    ${seeMoney || seeCost ? `<p class="card">${seeCost ? `Cost ${money(ctx.version.cost_total)} · ` : ""}${seeMoney ? `Sell ${money(ctx.version.gross_total)} · Nett ${money(ctx.version.nett_total)} · GST ${money(ctx.version.gst_total)} · <strong>Total ${money(ctx.version.sell_total)}</strong>` : ""}</p>` : ""}
    ${ctx.version.status === "draft" && !designBlocked(ctx, c.get("user")) ? `<form method="post" action="/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}/items" class="row noprint"><select name="system">${systems.map((row) => `<option value="${esc(row.code)}">${esc(row.name)}</option>`).join("")}</select><button type="submit">Add run</button></form>` : ""}
    <p class="noprint row">
      ${canIssue && ctx.version.status === "draft" ? `<form method="post" action="/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}/send"><button type="submit">Mark sent</button></form>` : ""}
      ${designBlocked(ctx, c.get("user")) ? "" : `<form method="post" action="/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}/copy"><button class="quiet" type="submit">New revision</button></form>`}
      ${ctx.version.locked_by_name
        ? (designBlocked(ctx, c.get("user")) ? "" : `<form method="post" action="/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}/unlock"><button class="quiet" type="submit">Unlock design</button></form>`)
        : `<form method="post" action="/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}/lock"><button class="quiet" type="submit" title="Only you (or an admin) can change it until you unlock it">Lock design</button></form>`}
      ${canIssue && (ctx.version.status === "draft" || ctx.version.status === "sent") ? `<form method="post" action="/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}/accept"><button type="submit">Accept</button></form>` : ""}
      ${canInvoice ? `<form method="post" action="/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}/xero"><input type="hidden" name="kind" value="invoice"><button class="quiet" type="submit">Draft Xero invoice</button></form>
      <form method="post" action="/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}/xero"><input type="hidden" name="kind" value="deposit"><button class="quiet" type="submit">Deposit invoice</button></form>` : ""}
      ${ready ? `<form method="post" action="/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}/po"><button class="quiet" type="submit">Purchase order</button></form>` : ""}
    </p>
    ${ready ? quoteLinks(ctx.job.id, ctx.version.id, ctx.version.status) : ""}
    <form method="post" action="/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}/option" class="card noprint">
      <label>Quote another style as a separate option</label>
      <p class="muted">Copies these runs into a new quote with its own number and revisions, so you can change the style and the customer can compare.</p>
      <p class="row"><input name="option_name" placeholder="e.g. Option B: Avon in Black" required style="max-width:22rem"><button class="quiet" type="submit">New option</button></p>
    </form>
    <p class="muted">${esc(ctx.version.notes ?? "")}</p>`,
  );
});

app.post("/app/jobs/:jobId/quotes/:versionId/items", async (c) => {
  const ctx = await loadVersion(c.env.DB, Number(c.req.param("jobId")), Number(c.req.param("versionId")));
  if (!ctx || ctx.version.status !== "draft") return c.redirect(go(`/app/jobs/${c.req.param("jobId")}`, "Only a draft can be edited."));
  if (designBlocked(ctx, c.get("user"))) return c.redirect(go(`/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}`, `Design locked by ${ctx.version.locked_by_name}.`));
  const body = await formOf(c);
  const system = await loadSystem(c.env.DB, body.system || "ascot");
  const input = applyBarrier(
    {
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
      occupancy: "housing",
      childrenPresent: true,
      edgework: "flat polish",
      glassInterlayer: system.code === "vetro" ? "SGP" : "none",
      glassLaminated: system.code === "vetro",
      slatCode: system.code === "safa-slat" ? "SAF" : undefined,
      slatAxis: system.code === "safa-slat" ? "horizontal" : undefined,
      sections: [{ lengthMm: 3000 }],
    },
    barrierOfJob(ctx.job.barrier),
  );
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
  const denied = deny(c, "financials");
  if (denied) return denied;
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
  if (ctx.version.status !== "draft") return c.redirect(go(`/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}`, "Only drafts can be marked sent."));
  await recalcVersion(c.env.DB, ctx.version.id);
  if (!(await hasDesign(c.env.DB, ctx.version.id))) return c.redirect(go(`/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}`, missingDesign));
  const priced = await one<{ sell_total: number | null }>(c.env.DB, "SELECT sell_total FROM quote_versions WHERE id = ?", ctx.version.id);
  if (!(Number(priced?.sell_total) > 0)) return c.redirect(go(`/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}`, "Review pricing before sending or accepting a zero-value quote."));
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
  if (!["draft", "sent"].includes(ctx.version.status)) return c.redirect(go(`/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}`, "Choose a draft or sent revision."));
  if (ctx.version.status === "draft") await recalcVersion(c.env.DB, ctx.version.id);
  if (!(await hasDesign(c.env.DB, ctx.version.id))) return c.redirect(go(`/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}`, missingDesign));
  const priced = await one<{ sell_total: number | null }>(c.env.DB, "SELECT sell_total FROM quote_versions WHERE id = ?", ctx.version.id);
  if (!(Number(priced?.sell_total) > 0)) return c.redirect(go(`/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}`, "Review pricing before sending or accepting a zero-value quote."));
  await run(c.env.DB, "UPDATE quote_versions SET status = 'superseded' WHERE quote_id = ? AND id != ? AND status != 'superseded'", ctx.quote.id, ctx.version.id);
  await run(c.env.DB, "UPDATE quote_versions SET status = 'accepted' WHERE id = ?", ctx.version.id);
  await run(c.env.DB, "UPDATE jobs SET status = 'accepted', updated_at = datetime('now') WHERE id = ?", ctx.job.id);
  await run(c.env.DB, "INSERT INTO job_events (job_id, status, note) VALUES (?, 'accepted', ?)", ctx.job.id, ctx.quote.number);
  return c.redirect(go(`/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}`, "Accepted."));
});

app.post("/app/jobs/:jobId/quotes/:versionId/copy", async (c) => {
  const ctx = await loadVersion(c.env.DB, Number(c.req.param("jobId")), Number(c.req.param("versionId")));
  if (!ctx) return c.notFound();
  if (designBlocked(ctx, c.get("user"))) return c.redirect(go(`/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}`, `Design locked by ${ctx.version.locked_by_name}. Ask them to unlock it first.`));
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

/** Lock the design (e.g. after the final measure) so only the person who locked it, or an admin, can change it. */
app.post("/app/jobs/:jobId/quotes/:versionId/lock", async (c) => {
  const ctx = await loadVersion(c.env.DB, Number(c.req.param("jobId")), Number(c.req.param("versionId")));
  if (!ctx) return c.notFound();
  const user = c.get("user");
  if (user.installer) return c.text("Not allowed", 403);
  if (!ctx.version.locked_by_id) {
    await run(c.env.DB, "UPDATE quote_versions SET locked_by_id = ?, locked_by_name = ?, locked_at = datetime('now') WHERE id = ?", user.id, user.name, ctx.version.id);
    await run(c.env.DB, "INSERT INTO job_events (job_id, status, note, actor_name) VALUES (?, ?, ?, ?)", ctx.job.id, ctx.job.status, `Design locked: ${ctx.quote.number} ${revLabel(ctx.version.version_no)}`, user.name);
  }
  return c.redirect(go(`/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}`, "Design locked. Only you or an admin can change it now."));
});

app.post("/app/jobs/:jobId/quotes/:versionId/unlock", async (c) => {
  const ctx = await loadVersion(c.env.DB, Number(c.req.param("jobId")), Number(c.req.param("versionId")));
  if (!ctx) return c.notFound();
  const user = c.get("user");
  if (designBlocked(ctx, user)) return c.redirect(go(`/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}`, `Only ${ctx.version.locked_by_name} or an admin can unlock this design.`));
  await run(c.env.DB, "UPDATE quote_versions SET locked_by_id = NULL, locked_by_name = NULL, locked_at = NULL WHERE id = ?", ctx.version.id);
  await run(c.env.DB, "INSERT INTO job_events (job_id, status, note, actor_name) VALUES (?, ?, ?, ?)", ctx.job.id, ctx.job.status, `Design unlocked: ${ctx.quote.number} ${revLabel(ctx.version.version_no)}`, user.name);
  return c.redirect(go(`/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}`, "Design unlocked."));
});

/** A separate quote for another style: copies the runs into a new quote number, Rev A. */
app.post("/app/jobs/:jobId/quotes/:versionId/option", async (c) => {
  const ctx = await loadVersion(c.env.DB, Number(c.req.param("jobId")), Number(c.req.param("versionId")));
  if (!ctx) return c.notFound();
  if (c.get("user").installer) return c.text("Not allowed", 403);
  const body = await formOf(c);
  const settings = await loadSettings(c.env.DB);
  const optionName = (body.option_name || "").trim().slice(0, 120) || null;
  if (!ctx.quote.option_name) await run(c.env.DB, "UPDATE quotes SET option_name = ? WHERE id = ?", "Option A", ctx.quote.id);
  const number = await nextNumber(c.env.DB, "quote_counter", "Q-");
  const quoteId = await run(c.env.DB, "INSERT INTO quotes (job_id, number, option_name) VALUES (?, ?, ?)", ctx.job.id, number, optionName);
  const versionId = await run(
    c.env.DB,
    "INSERT INTO quote_versions (quote_id, version_no, status, discount_pct, manual_discount, valid_days, notes) VALUES (?, 1, 'draft', ?, ?, ?, ?)",
    quoteId,
    ctx.version.discount_pct,
    ctx.version.manual_discount,
    ctx.version.valid_days ?? settings.quote_valid_days,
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
  return c.redirect(go(`/app/jobs/${ctx.job.id}/quotes/${versionId}`, `${number} created. Change the style on each run.`));
});

/** Drawings for the customer and the team: each run in its colour, no prices. */
app.get("/app/jobs/:jobId/quotes/:versionId/drawings", async (c) => {
  const ctx = await loadVersion(c.env.DB, Number(c.req.param("jobId")), Number(c.req.param("versionId")));
  if (!ctx) return c.notFound();
  if (ctx.version.status === "draft") await recalcVersion(c.env.DB, ctx.version.id);
  if (!(await hasDesign(c.env.DB, ctx.version.id))) return c.redirect(go(`/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}`, missingDesign));
  const items = await many<{ id: number; description: string | null; result_json: string | null }>(
    c.env.DB,
    "SELECT id, description, result_json FROM quote_items WHERE version_id = ? ORDER BY sort_order, id",
    ctx.version.id,
  );
  const printed = new Date().toLocaleDateString("en-NZ", { timeZone: "Pacific/Auckland" });
  const titleBlock = (title: string) =>
    `<header class="sheet-title"><h2>${esc(title)}</h2><div class="sheet-meta"><b>${esc(ctx.job.number)}</b>${ctx.job.title ? ` · ${esc(ctx.job.title)}` : ""} · ${esc(ctx.customer.name)}<br>${esc(ctx.quote.number)} · ${revLabel(ctx.version.version_no)} · ${esc(printed)}</div></header>`;
  const sheets = items
    .map((item, index) => {
      const title = `${index + 1}. ${item.description || "Run"}`;
      if (!item.result_json) return `<section class="sheet">${titleBlock(title)}<p class="muted">Open this run and press Calculate and save to draw it.</p></section>`;
      const result = JSON.parse(item.result_json) as DesignResult;
      const plan = renderSwitchedCorner(result.drawing) + renderPlan(result.drawing) + renderFinCorners(result.drawing) + render3d(result.drawing);
      return `<section class="sheet">${titleBlock(title)}<div class="sheet-body"><div class="sheet-drawing">${renderElevation(result.drawing)}</div>${plan ? `<div class="sheet-plan">${plan}</div>` : ""}</div></section>`;
    })
    .join("");
  return html(
    c,
    `Drawings ${ctx.quote.number}`,
    `<style>
      .sheet { margin:0 0 1.5rem; }
      .sheet-title { display:flex; justify-content:space-between; align-items:flex-end; gap:1rem; border-bottom:2px solid #222; padding-bottom:.3rem; margin-bottom:.5rem; }
      .sheet-title h2 { margin:0; }
      .sheet-meta { text-align:right; font-size:.85rem; color:#444; }
      .sheet-drawing svg.elevation { width:100%; height:auto; max-height:none; border:1px solid var(--line); border-radius:10px; }
      .sheet-plan svg { width:49%; height:auto; vertical-align:top; margin-top:.6rem; border:1px solid var(--line); border-radius:10px; }
      @media print {
        @page { size: A4 landscape; margin: 8mm; }
        .drawings-head { display:none; }
        main, .workspace { padding:0 !important; margin:0 !important; }
        .sheet { height:182mm; margin:0; display:flex; flex-direction:column; overflow:hidden; break-inside:avoid; page-break-inside:avoid; }
        .sheet + .sheet { break-before:page; page-break-before:always; }
        .sheet-body { flex:1; min-height:0; display:flex; gap:4mm; }
        .sheet-drawing { flex:3; min-width:0; min-height:0; display:flex; }
        .sheet-drawing svg.elevation { width:100%; height:100%; max-height:none; }
        .sheet-plan { flex:2; min-width:0; min-height:0; display:flex; flex-direction:column; gap:4mm; }
        .sheet-plan svg { width:100%; height:auto; flex:1; min-height:0; margin:0; }
        .sheet .chip.edit rect { fill:#fff; }
      }
    </style>
    <div class="drawings-head"><h1>${esc(ctx.quote.number)} · ${revLabel(ctx.version.version_no)} drawings</h1>
    <p>${esc(ctx.customer.name)} · ${esc(ctx.job.number)}${ctx.job.title ? ` · ${esc(ctx.job.title)}` : ""}</p></div>
    ${printBar("drawings")}
    <p class="muted noprint">Print or save a PDF for the customer. Prices are not shown. Colours on screen are a guide only.</p>
    ${sheets || "<p>No runs on this quote yet.</p>"}
    ${quoteLinks(ctx.job.id, ctx.version.id, ctx.version.status)}`,
  );
});

app.get("/app/jobs/:jobId/quotes/:versionId/cutting", async (c) => {
  const ctx = await loadVersion(c.env.DB, Number(c.req.param("jobId")), Number(c.req.param("versionId")));
  if (!ctx) return c.notFound();
  if (ctx.version.status === "draft") await recalcVersion(c.env.DB, ctx.version.id);
  if (!(await hasDesign(c.env.DB, ctx.version.id))) return c.redirect(go(`/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}`, missingDesign));
  const settings = await loadSettings(c.env.DB);
  const scheduled = await many<{ result_json: string; system_code: string; description: string | null }>(
    c.env.DB, "SELECT result_json, system_code, description FROM quote_items WHERE version_id = ? ORDER BY sort_order, id", ctx.version.id,
  );
  const results = scheduled.map(item => JSON.parse(item.result_json) as DesignResult);
  const finishes = Array.from(new Set(results.map(r => [r.drawing?.colourName, r.drawing?.finishGroup].filter(Boolean).join(" / ") || "Finish unconfirmed")));
  const mixed = finishes.length > 1;
  const finish = finishes.join(" · ");
  const runOf = results.length > 1 ? new Map(results.flatMap((result, i) => result.lines.map(line => [line, i + 1] as const))) : undefined;
  const groups = cutGroups(results.flatMap(result => result.lines), runOf);
  const runKey = results.length > 1 ? scheduled.map((item, i) => `Run ${i + 1}: ${item.description || "Run"}`).join(" · ") : "";
  const panes = results.reduce((sum, r) => sum + r.lines.filter(l => l.category === "glass" && l.widthMm).reduce((n, l) => n + l.qty, 0), 0);
  const plans = mixed ? [] : await cutPlans(c.env.DB, ctx.version.id, settings);
  const ref = [ctx.job.number, ctx.quote.number, revLabel(ctx.version.version_no), ctx.version.status.toUpperCase()].join(" · ");
  const holds = [
    ...(ctx.version.status !== "accepted" ? ["Review copy only · This revision has not been accepted for cutting."] : []),
    ...Array.from(new Set(scheduled.map((item) => workshopSystem(item.system_code)).filter((s) => s?.completeness === "partial").map((s) => `HOLD · ${s!.name} is not fully set up in the Portal yet.`))),
    ...(mixed ? ["HOLD · Multiple finishes. Separate the runs by finish before planning stock."] : []),
    ...Array.from(new Set(results.flatMap(r => (r.warnings ?? []).filter(w => w.severity === "warning").map(w => w.message)))),
  ];
  const full = mixed ? [] : await siteCapping(c.env.DB, results.flatMap(r => r.lines), settings);
  const workshop = results.map((r,i)=>workshopSheet(r,ref,i+1,{lengths:full,runs:results.length}));
  if (!mixed && workshop.length && workshop.every(Boolean)) {
    return html(c,"Cutting list",`<style>${WORKSHOP_CSS}</style>
      ${printBar("cutting list")}
      ${workshop.join("")}
      <div class="noprint"><details><summary>Stock and offcuts</summary>
        <style>@media screen {${CUTLIST_CSS}}</style>
        <div class="sheet">${cutListHtml(groups,plans,ref,finish,settings.kerf_mm,full)}</div></details>
    ${!mixed && plans.length && !plans.some(p => p.plan.unplaced.length) ? `<form method="post" action="/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}/offcuts" class="noprint"><button type="submit">Save reusable offcuts and mark used ones</button></form>` : ""}
      ${quoteLinks(ctx.job.id,ctx.version.id,ctx.version.status)}</div>`);
  }
  return html(c, "Cutting list", `<style>${CUTLIST_CSS}</style>
    ${printBar("cutting list")}
    <div class="sheet">
      <div class="sheet-head"><small>Balustrading Concepts &nbsp; / &nbsp; Workshop &nbsp; · &nbsp; ${esc(new Date().toLocaleDateString("en-NZ",{timeZone:"Pacific/Auckland"}))}</small>
      <h1>Cutting list &nbsp; ${esc(ctx.job.number)}</h1>
      <b>${esc(ref)} · ${esc(finish)}</b>
      <p>All lengths in mm · Saw angles from square · Keep offcuts ≥ ${settings.min_offcut_mm} mm</p>
      <p>Sections are schematic. Match the stock code before cutting. Use the table for dimensions.</p>
      ${runKey ? `<p><b>${esc(runKey)}</b></p>` : ""}
      ${panes ? `<p><b>Aluminium only.</b> The ${panes} glass pane${panes === 1 ? " is" : "s are"} on the Glass PDF.</p>` : ""}
      ${holds.map(message => `<div class="hold">${esc(message)}</div>`).join("")}</div>
      ${mixed ? "" : cutListHtml(groups, plans, ref, finish, settings.kerf_mm, full)}
      ${mixed ? "" : results.map((r,i) => setupSheet(r,ref,i+1,scheduled[i]?.system_code ?? "")).join("")}
    </div>
    ${!mixed && plans.length && !plans.some(p => p.plan.unplaced.length) ? `<form method="post" action="/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}/offcuts" class="noprint"><button type="submit">Save reusable offcuts and mark used ones</button></form>` : ""}
    ${quoteLinks(ctx.job.id,ctx.version.id,ctx.version.status)}`);
});

app.post("/app/jobs/:jobId/quotes/:versionId/offcuts", async (c) => {
  const ctx = await loadVersion(c.env.DB, Number(c.req.param("jobId")), Number(c.req.param("versionId")));
  if (!ctx) return c.notFound();
  if (!(await hasDesign(c.env.DB, ctx.version.id))) return c.redirect(go(`/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}`, missingDesign));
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
  if (file.panes.length === 0) return c.redirect(go(`/app/jobs/${file.jobId}/quotes/${file.versionId}`, file.incomplete ? missingDesign : "This quote has no glass panes."));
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
  if (file.panes.length === 0) return c.redirect(go(`/app/jobs/${file.jobId}/quotes/${file.versionId}`, file.incomplete ? missingDesign : "This quote has no glass panes."));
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
  if (!(await hasDesign(c.env.DB, ctx.version.id))) return c.redirect(go(`/app/jobs/${ctx.job.id}/quotes/${ctx.version.id}`, missingDesign));
  const settings = await loadSettings(c.env.DB);
  const plans = await cutPlans(c.env.DB, ctx.version.id, settings);
  const number = await nextNumber(c.env.DB, "po_counter", "PO-");
  // Matt (12 Dec): once it goes off to be cut the design is final, so ordering locks it to whoever ordered it.
  if (!ctx.version.locked_by_id) {
    const user = c.get("user");
    await run(c.env.DB, "UPDATE quote_versions SET locked_by_id = ?, locked_by_name = ?, locked_at = datetime('now') WHERE id = ?", user.id, user.name, ctx.version.id);
    await run(c.env.DB, "INSERT INTO job_events (job_id, status, note, actor_name) VALUES (?, ?, ?, ?)", ctx.job.id, ctx.job.status, `Design locked for cutting: ${ctx.quote.number} ${revLabel(ctx.version.version_no)} (${number})`, user.name);
  }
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
  for (const full of await siteCapping(c.env.DB, items.flatMap((item) => (JSON.parse(item.result_json) as DesignResult).lines), settings)) {
    await run(
      c.env.DB,
      "INSERT INTO purchase_order_lines (po_id, code, description, qty, unit, length_mm, notes) VALUES (?, ?, ?, ?, 'bar', ?, ?)",
      poId, full.code, "Corner capping, full lengths", full.bars, full.stockMm, "Sent to site in full lengths and cut there.",
    );
  }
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
  const showCosts = can(c.get("user"), "costs");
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
  const unitCosts = new Map<string, string>();
  if (showCosts) {
    for (const line of lines) {
      const profile = await one<{ cost_per_m: number | null }>(
        c.env.DB,
        `SELECT pp.cost_per_m FROM profile_prices pp JOIN profiles p ON p.id = pp.profile_id
         WHERE p.code = ? ORDER BY pp.effective_from DESC LIMIT 1`,
        line.code,
      );
      const component = profile
        ? null
        : await one<{ cost_each: number | null }>(
            c.env.DB,
            `SELECT cp.cost_each FROM component_prices cp JOIN components c ON c.id = cp.component_id
             WHERE c.code = ? ORDER BY cp.effective_from DESC LIMIT 1`,
            line.code,
          );
      const amount = profile?.cost_per_m != null && line.length_mm ? (profile.cost_per_m * line.length_mm) / 1000 : component?.cost_each;
      if (amount != null) unitCosts.set(line.code, money(amount));
    }
  }
  return html(
    c,
    po.number,
    `<h1>${esc(po.number)}</h1>
    <p>${esc(po.supplier_name)} · job ${esc(po.job_number ?? "")}</p>
    <p>${esc(po.notes ?? "")}</p>
    <table><thead><tr><th>Code</th><th>Description</th><th>Qty</th><th>Unit</th><th>Length</th>${showCosts ? "<th>Unit cost</th>" : ""}</tr></thead><tbody>
    ${lines.map((line) => `<tr><td>${esc(line.code)}</td><td>${esc(line.description ?? "")}<div class="muted">${esc(line.notes ?? "")}</div></td><td>${line.qty}</td><td>${esc(line.unit)}</td><td>${line.length_mm ?? ""}</td>${showCosts ? `<td>${unitCosts.get(line.code) ?? ""}</td>` : ""}</tr>`).join("")}
    </tbody></table>
    <p class="muted noprint">Print this page. Nothing is emailed.</p>`,
  );
});

app.get("/app/pricebook", async (c) => {
  const denied = deny(c, "costs");
  if (denied) return denied;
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
  const denied = deny(c, "pricing_rules");
  if (denied) return denied;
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
  const denied = deny(c, "pricing_rules");
  if (denied) return denied;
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
      ${can(c.get("user"), "pricing_rules") ? `<div><button type="submit">Save parameters</button></div>` : ""}
    </form>
    <p class="muted">Stair infill length stays the vertical formula. Post top cuts follow the steeper adjacent bay while stairPostTopFollowsPitch is 1. These are the assumptions pending Matt.</p>`,
  );
});

app.post("/app/systems/:code", async (c) => {
  const denied = deny(c, "pricing_rules");
  if (denied) return denied;
  const code = c.req.param("code");
  const system = await loadSystem(c.env.DB, code);
  const body = await formOf(c);
  const catalogue = workshopSystem(code);
  const edits: Record<string, number> = { ...(system.parameterEdits ?? {}) };
  for (const [key, value] of Object.entries(body)) {
    if (key.startsWith("p_") && key.slice(2) in system.parameters) {
      const name = key.slice(2);
      const num = Number(value);
      system.parameters[name] = num;
      // Keep only what differs from the catalogue, so later catalogue changes still show.
      if (catalogue && catalogue.parameters[name] === num) delete edits[name];
      else edits[name] = num;
    }
    if (key.startsWith("g_") && system.glassHeightByCap && key.slice(2) in system.glassHeightByCap) {
      system.glassHeightByCap[key.slice(2)] = Number(value);
    }
  }
  system.parameterEdits = edits;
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
  const user = c.get("user");
  if (!can(user, "settings") && !can(user, "invoicing") && !can(user, "pricing_rules")) {
    return c.html(page("Not allowed", `<h1>Not allowed</h1><p>Your role does not include this.</p>`, user), 403);
  }
  const settings = await loadSettings(c.env.DB);
  const seeCosts = can(user, "costs");
  const seeRules = can(user, "pricing_rules");
  const labour = seeRules
    ? await many<{ area: string; name: string; rate_per_hour: number; placeholder: number }>(
        c.env.DB,
        "SELECT area, name, rate_per_hour, placeholder FROM labour_rates ORDER BY area",
      )
    : [];
  const types = can(user, "settings") ? await jobTypes(c.env.DB) : [];
  const xero = can(user, "invoicing") ? await one<{ tenant_name: string | null }>(c.env.DB, "SELECT tenant_name FROM xero_tokens WHERE id = 1") : null;
  const company = can(user, "settings")
    ? `<form method="post" action="/app/settings" class="card grid">
      <div><label>GST</label><input name="gst" value="${settings.gst}"></div>
      ${seeCosts ? `<div><label>Aluminium markup</label><input name="markup_aluminium" value="${settings.markup_aluminium}"></div>
      <div><label>Hardware markup</label><input name="markup_hardware" value="${settings.markup_hardware}"></div>
      <div><label>Glass markup</label><input name="markup_glass" value="${settings.markup_glass}"></div>
      <div><label>Labour markup</label><input name="markup_labour" value="${settings.markup_labour}"></div>
      <div><label>Max manual discount</label><input name="max_discount" value="${settings.max_discount}"></div>` : ""}
      <div><label>Saw kerf mm</label><input name="kerf_mm" value="${settings.kerf_mm}"></div>
      <div><label>Minimum reusable offcut mm</label><input name="min_offcut_mm" value="${settings.min_offcut_mm}"></div>
      <div><label>Extrusion cost</label><select name="extrusion_cost_basis"><option ${settings.extrusion_cost_basis === "cut_length" ? "selected" : ""}>cut_length</option><option ${settings.extrusion_cost_basis === "full_bars" ? "selected" : ""}>full_bars</option></select></div>
      <div><label>Edge polish $ / m (0 until set)</label><input name="edge_polish_per_m" value="${settings.edge_polish_per_m}"></div>
      <div><label>Quote valid days</label><input name="quote_valid_days" value="${settings.quote_valid_days}"></div>
      <div><label>Xero sales account</label><input name="xero_sales_account" value="${esc(settings.xero_sales_account)}"></div>
      <div><label>Deposit fraction</label><input name="deposit_pct" value="${settings.deposit_pct}"></div>
      <div><button type="submit">Save settings</button></div>
    </form>
    <h2>Job types</h2>
    <form method="post" action="/app/job-types">
      <table><thead><tr><th>Name</th><th>Compliance</th><th>In the list</th></tr></thead><tbody>
      ${types
        .map(
          (row) => `<tr>
            <td><input name="name_${esc(row.code)}" value="${esc(row.name)}"></td>
            <td><select name="barrier_${esc(row.code)}">${barrierOptions(row.barrier)}</select></td>
            <td><input type="checkbox" name="active_${esc(row.code)}" value="1" ${row.active ? "checked" : ""}></td>
          </tr>`,
        )
        .join("")}
      </tbody></table>
      <div class="card grid">
        <div><label>New job type</label><input name="new_name" placeholder="Name"></div>
        <div><label>Compliance rule</label><select name="new_barrier">${barrierOptions("housing")}</select></div>
        <div><button type="submit">Save job types</button></div>
      </div>
    </form>`
    : "";
  const rates = seeRules
    ? `<h2>Labour rates</h2>
      <div class="placeholder">Labour rates are placeholders for Matt. They are not from payroll.</div>
      <form method="post" action="/app/settings/labour" class="card grid">
        ${labour.map((row) => `<div><label>${esc(row.name)} $/h${row.placeholder ? " · placeholder" : ""}</label><input name="labour_${esc(row.area)}" value="${row.rate_per_hour}"></div>`).join("")}
        <div><button type="submit">Save labour rates</button></div>
      </form>`
    : "";
  const xeroBlock = can(user, "invoicing")
    ? `<h2>Xero</h2>
      <p>${xero?.tenant_name ? `Connected to ${esc(xero.tenant_name)}.` : "Not connected."} Invoices are created as drafts. Nothing is sent to a customer from here.</p>
      <p class="noprint"><a class="button quiet" href="/app/settings/xero/connect">Connect Xero</a></p>
      <p class="muted">Needs XERO_CLIENT_ID, XERO_CLIENT_SECRET and XERO_REDIRECT_URI in the worker environment. Scopes: offline_access, accounting.transactions, accounting.contacts.</p>`
    : "";
  return html(c, "Settings", `<h1>Settings</h1>${company}${rates}${xeroBlock}`);
});

function barrierOptions(selected: string): string {
  return [
    ["housing", "Housing F4"],
    ["other", "Commercial F4"],
    ["pool", "Pool F9"],
    ["none", "No barrier check"],
  ]
    .map(([value, label]) => `<option value="${value}" ${value === selected ? "selected" : ""}>${label}</option>`)
    .join("");
}

app.post("/app/job-types", async (c) => {
  const denied = deny(c, "settings");
  if (denied) return denied;
  const body = await formOf(c);
  const types = await jobTypes(c.env.DB);
  for (const row of types) {
    const name = (body[`name_${row.code}`] || row.name).trim() || row.name;
    const barrier = ["housing", "other", "pool", "none"].includes(body[`barrier_${row.code}`] || "") ? body[`barrier_${row.code}`] : row.barrier;
    const active = body[`active_${row.code}`] === "1" ? 1 : 0;
    await run(c.env.DB, "UPDATE job_types SET name = ?, barrier = ?, active = ? WHERE code = ?", name, barrier, active, row.code);
  }
  const fresh = (body.new_name || "").trim();
  if (fresh) {
    const code = fresh.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40) || `type_${Date.now()}`;
    const barrier = ["housing", "other", "pool", "none"].includes(body.new_barrier || "") ? body.new_barrier : "housing";
    const taken = await one<{ code: string }>(c.env.DB, "SELECT code FROM job_types WHERE code = ?", code);
    if (!taken) {
      const sort = await one<{ n: number }>(c.env.DB, "SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM job_types");
      await run(c.env.DB, "INSERT INTO job_types (code, name, barrier, sort_order, active) VALUES (?, ?, ?, ?, 1)", code, fresh, barrier, sort?.n ?? 5);
    }
  }
  return c.redirect(go("/app/settings", "Job types saved."));
});

app.post("/app/settings/labour", async (c) => {
  const denied = deny(c, "pricing_rules");
  if (denied) return denied;
  const body = await formOf(c);
  const labour = await many<{ area: string }>(c.env.DB, "SELECT area FROM labour_rates");
  for (const row of labour) {
    if (body[`labour_${row.area}`] != null) {
      await run(c.env.DB, "UPDATE labour_rates SET rate_per_hour = ? WHERE area = ?", num(body[`labour_${row.area}`], 0), row.area);
    }
  }
  return c.redirect(go("/app/settings", "Labour rates saved."));
});

app.get("/app/staff", async (c) => {
  const denied = deny(c, "staff");
  if (denied) return denied;
  return html(c, "Staff", await staffPage(c, ""));
});

app.post("/app/staff", async (c) => {
  const denied = deny(c, "staff");
  if (denied) return denied;
  const body = await formOf(c);
  const email = (body.email || "").trim().toLowerCase();
  const name = (body.name || "").trim();
  if (emailProblem(email) || !email || !name) return html(c, "Staff", await staffPage(c, "Name and a proper email are required."));
  const existing = await one<{ id: number }>(c.env.DB, "SELECT id FROM staff_users WHERE email = ?", email);
  if (existing) return html(c, "Staff", await staffPage(c, "That email already has an account."));
  const open = await one<{ id: number }>(
    c.env.DB,
    `SELECT id FROM staff_invites
     WHERE email = ? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > datetime('now')`,
    email,
  );
  if (open) return html(c, "Staff", await staffPage(c, "That email already has an open invite. Resend or revoke it."));
  const role = await one<{ id: number }>(c.env.DB, "SELECT id FROM roles WHERE id = ?", Number(body.role_id));
  if (!role) return html(c, "Staff", await staffPage(c, "Choose a role."));
  await storeInvite(c.env.DB, { name, email, roleId: role.id, createdBy: c.get("user").id });
  return c.redirect(go("/app/staff", "Invite created. Copy the link and send it yourself. It expires in 7 days."));
});

app.post("/app/staff/invites/:id/resend", async (c) => {
  const denied = deny(c, "staff");
  if (denied) return denied;
  const id = Number(c.req.param("id"));
  const row = await one<{ accepted_at: string | null }>(c.env.DB, "SELECT accepted_at FROM staff_invites WHERE id = ?", id);
  if (!row) return c.redirect(go("/app/staff", "That invite is gone."));
  if (row.accepted_at) return c.redirect(go("/app/staff", "That invite was already used."));
  const token = newInviteToken();
  await run(
    c.env.DB,
    `UPDATE staff_invites
     SET token = ?, token_hash = ?, expires_at = datetime('now', '+7 days'), revoked_at = NULL
     WHERE id = ?`,
    token,
    await hashInviteToken(token),
    id,
  );
  return c.redirect(go("/app/staff", "New link ready. The previous link no longer works."));
});

app.post("/app/staff/invites/:id/revoke", async (c) => {
  const denied = deny(c, "staff");
  if (denied) return denied;
  const id = Number(c.req.param("id"));
  await run(
    c.env.DB,
    "UPDATE staff_invites SET revoked_at = datetime('now') WHERE id = ? AND accepted_at IS NULL AND revoked_at IS NULL",
    id,
  );
  return c.redirect(go("/app/staff", "Invite revoked."));
});

app.post("/app/staff/:id", async (c) => {
  const denied = deny(c, "staff");
  if (denied) return denied;
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.notFound();
  const body = await formOf(c);
  const role = await one<{ id: number; built_in: string | null }>(c.env.DB, "SELECT id, built_in FROM roles WHERE id = ?", Number(body.role_id));
  if (!role) return c.redirect(go("/app/staff", "Choose a role."));
  const current = await one<{ role_id: number | null }>(c.env.DB, "SELECT role_id FROM staff_users WHERE id = ?", id);
  if (!current) return c.notFound();
  const currentRole = await one<{ built_in: string | null }>(c.env.DB, "SELECT built_in FROM roles WHERE id = ?", current.role_id ?? 0);
  if (currentRole?.built_in === "admin" && role.built_in !== "admin") {
    const admins = await one<{ n: number }>(c.env.DB, "SELECT COUNT(*) AS n FROM staff_users u JOIN roles r ON r.id = u.role_id WHERE r.built_in = 'admin'");
    if ((admins?.n ?? 0) <= 1) return c.redirect(go("/app/staff", "Keep at least one admin."));
  }
  await run(c.env.DB, "UPDATE staff_users SET role = ?, role_id = ? WHERE id = ?", role.built_in === "admin" ? "admin" : "staff", role.id, id);
  return c.redirect(go("/app/staff", "Staff updated."));
});

app.post("/app/roles", async (c) => {
  const denied = deny(c, "staff");
  if (denied) return denied;
  const body = await formOf(c);
  const name = (body.name || "").trim();
  if (!name) return c.redirect(go("/app/staff", "A role needs a name."));
  const flags = permissionsFromForm(body);
  await run(c.env.DB, "INSERT INTO roles (name, permissions) VALUES (?, ?)", name, permissionsJson(flags));
  return c.redirect(go("/app/staff", "Role created."));
});

app.post("/app/roles/:id", async (c) => {
  const denied = deny(c, "staff");
  if (denied) return denied;
  const id = Number(c.req.param("id"));
  const role = await one<{ built_in: string | null }>(c.env.DB, "SELECT built_in FROM roles WHERE id = ?", id);
  if (!role) return c.notFound();
  if (role.built_in === "admin") return c.redirect(go("/app/staff", "The Admin role stays full access."));
  const body = await formOf(c);
  const name = (body.name || "").trim();
  if (!name) return c.redirect(go("/app/staff", "A role needs a name."));
  await run(c.env.DB, "UPDATE roles SET name = ?, permissions = ? WHERE id = ?", name, permissionsJson(permissionsFromForm(body)), id);
  return c.redirect(go("/app/staff", "Role saved."));
});

async function staffPage(c: Context<AppVars>, notice: string): Promise<string> {
  const people = await many<{ id: number; name: string; email: string; role_id: number | null; role_name: string }>(
    c.env.DB,
    `SELECT u.id, u.name, u.email, u.role_id, COALESCE(r.name, u.role) AS role_name
     FROM staff_users u LEFT JOIN roles r ON r.id = u.role_id ORDER BY u.name`,
  );
  const roles = await many<{ id: number; name: string; built_in: string | null; permissions: string }>(
    c.env.DB,
    "SELECT id, name, built_in, permissions FROM roles ORDER BY id",
  );
  const roleOptions = (selected: number | null) =>
    roles.map((role) => `<option value="${role.id}" ${role.id === selected ? "selected" : ""}>${esc(role.name)}</option>`).join("");
  const rows = people
    .map(
      (person) => `<form method="post" action="/app/staff/${person.id}" class="card grid">
        <div><label>Name</label><input value="${esc(person.name)}" disabled></div>
        <div><label>Email</label><input value="${esc(person.email)}" disabled></div>
        <div><label>Role</label><select name="role_id">${roleOptions(person.role_id)}</select></div>
        <div><button type="submit">Save</button></div>
      </form>`,
    )
    .join("");
  const roleForms = roles
    .map((role) => {
      const flags = parsePermissions(role.permissions, role.built_in === "admin");
      const locked = role.built_in === "admin";
      const ticks = PERMISSIONS.map(
        (item) =>
          `<label class="check"><input type="checkbox" name="perm_${item.key}" value="1" ${flags[item.key] ? "checked" : ""} ${locked ? "disabled" : ""}> ${esc(item.label)}</label>`,
      ).join("");
      return `<form method="post" action="/app/roles/${role.id}" class="card">
        <div class="grid">
          <div><label>Role name</label><input name="name" value="${esc(role.name)}" ${locked ? "disabled" : ""}></div>
        </div>
        ${ticks}
        ${locked ? `<p class="muted">Admin always has every permission.</p>` : `<p><button type="submit">Save role</button></p>`}
      </form>`;
    })
    .join("");
  const newTicks = PERMISSIONS.map((item) => `<label class="check"><input type="checkbox" name="perm_${item.key}" value="1"> ${esc(item.label)} <span class="muted">${esc(item.detail)}</span></label>`).join("");
  const invites = await many<{
    id: number;
    name: string;
    email: string;
    token: string;
    role_name: string;
    expired: number;
    revoked_at: string | null;
  }>(
    c.env.DB,
    `SELECT i.id, i.name, i.email, i.token, r.name AS role_name,
            CASE WHEN i.expires_at <= datetime('now') THEN 1 ELSE 0 END AS expired,
            i.revoked_at
     FROM staff_invites i JOIN roles r ON r.id = i.role_id
     WHERE i.accepted_at IS NULL
     ORDER BY i.id DESC`,
  );
  const origin = new URL(c.req.url).origin;
  const pending = invites
    .map((invite) => {
      const link = `${origin}/invite/${invite.token}`;
      const state = invite.revoked_at ? "Revoked" : invite.expired ? "Expired" : "Pending";
      const copy =
        state === "Pending"
          ? `<div class="span-2"><label>Invite link</label><input id="invite-${invite.id}" readonly value="${esc(link)}"></div>
             <div><button type="button" onclick="navigator.clipboard.writeText(document.getElementById('invite-${invite.id}').value)">Copy</button></div>`
          : `<p class="muted">${state}. Resend to make a new link. The old one stays dead.</p>`;
      return `<div class="card">
        <p><strong>${esc(invite.name)}</strong> · ${esc(invite.email)} · ${esc(invite.role_name)} · ${state}</p>
        ${copy}
        <div class="row">
          <form method="post" action="/app/staff/invites/${invite.id}/resend"><button type="submit">Resend</button></form>
          ${state === "Pending" ? `<form method="post" action="/app/staff/invites/${invite.id}/revoke"><button class="quiet" type="submit">Revoke</button></form>` : ""}
        </div>
      </div>`;
    })
    .join("");
  return `${notice ? `<div class="warn">${esc(notice)}</div>` : ""}
    <h1>Staff</h1>
    ${rows || `<p class="muted">No one has accepted an invite yet.</p>`}
    <h2>Pending invites</h2>
    ${pending || `<p class="muted">No invites waiting.</p>`}
    <h2>Invite a person</h2>
    <form method="post" action="/app/staff" class="card grid">
      <div><label>Name</label><input name="name" required></div>
      <div><label>Email</label><input name="email" type="email" required></div>
      <div><label>Role</label><select name="role_id">${roleOptions(roles.find((role) => role.name === "Office")?.id ?? null)}</select></div>
      <div><button type="submit">Create invite</button></div>
    </form>
    <p class="muted">They set their own password from the link. It works once and expires after 7 days. Nothing is emailed from here.</p>
    <h2>Roles</h2>
    ${roleForms}
    <h2>New role</h2>
    <form method="post" action="/app/roles" class="card">
      <div><label>Name</label><input name="name" required></div>
      ${newTicks}
      <p><button type="submit">Create role</button></p>
    </form>`;
}

type InviteState = "open" | "expired" | "revoked" | "used" | "missing";

async function storeInvite(
  db: D1Database,
  invite: { name: string; email: string; roleId: number; createdBy: number | null },
): Promise<void> {
  const token = newInviteToken();
  await run(
    db,
    `INSERT INTO staff_invites (name, email, role_id, token, token_hash, expires_at, created_by)
     VALUES (?, ?, ?, ?, ?, datetime('now', '+7 days'), ?)`,
    invite.name,
    invite.email,
    invite.roleId,
    token,
    await hashInviteToken(token),
    invite.createdBy,
  );
}

async function findInvite(
  db: D1Database,
  token: string,
): Promise<{ id: number; name: string; email: string; role_id: number; state: InviteState } | null> {
  const hash = await hashInviteToken(token);
  const row = await one<{
    id: number;
    name: string;
    email: string;
    role_id: number;
    token_hash: string;
    expired: number;
    revoked_at: string | null;
    accepted_at: string | null;
  }>(
    db,
    `SELECT id, name, email, role_id, token_hash,
            CASE WHEN expires_at <= datetime('now') THEN 1 ELSE 0 END AS expired,
            revoked_at, accepted_at
     FROM staff_invites WHERE token_hash = ?`,
    hash,
  );
  if (!row || !inviteTokensMatch(row.token_hash, hash)) return null;
  const state: InviteState = row.accepted_at ? "used" : row.revoked_at ? "revoked" : row.expired ? "expired" : "open";
  return { id: row.id, name: row.name, email: row.email, role_id: row.role_id, state };
}

function inviteForm(token: string, name: string, notice?: string): string {
  return page(
    "Set your password",
    `<div class="login-card"><img src="/brand/logo.png" alt="Balustrading Concepts"><h1>Set your password</h1>
    ${name ? `<p>${esc(name)}, choose a password for your staff account. This link works once.</p>` : ""}
    <form method="post" action="/invite/${esc(token)}" class="card grid">
      <div><label>Password</label><input name="password" type="password" autocomplete="new-password" required></div>
      <div><label>Confirm password</label><input name="confirm" type="password" autocomplete="new-password" required></div>
      <div><button type="submit">Save password</button></div>
    </form>
    <p class="muted">At least 12 characters. The password is stored as a PBKDF2 hash.</p></div>`,
    null,
    notice,
  );
}

function inviteClosed(state: InviteState): string {
  const message =
    state === "used"
      ? "This invite was already used. Sign in with the password you chose."
      : state === "expired"
        ? "This invite has expired. Ask an admin to resend it."
        : state === "revoked"
          ? "This invite was revoked. Ask an admin if you still need access."
          : "This invite link is not valid.";
  return page(
    "Invite",
    `<div class="login-card"><img src="/brand/logo.png" alt="Balustrading Concepts"><h1>Invite</h1><p>${message}</p><p><a href="/app/login">Staff login</a></p></div>`,
    null,
  );
}

app.post("/app/settings", async (c) => {
  const denied = deny(c, "settings");
  if (denied) return denied;
  const body = await formOf(c);
  const current = await loadSettings(c.env.DB);
  const seeCosts = can(c.get("user"), "costs");
  await run(
    c.env.DB,
    `UPDATE settings SET gst=?, markup_aluminium=?, markup_hardware=?, markup_glass=?, markup_labour=?, max_discount=?, kerf_mm=?, min_offcut_mm=?, extrusion_cost_basis=?, edge_polish_per_m=?, quote_valid_days=?, xero_sales_account=?, deposit_pct=? WHERE id = 1`,
    num(body.gst, current.gst),
    seeCosts ? num(body.markup_aluminium, current.markup_aluminium) : current.markup_aluminium,
    seeCosts ? num(body.markup_hardware, current.markup_hardware) : current.markup_hardware,
    seeCosts ? num(body.markup_glass, current.markup_glass) : current.markup_glass,
    seeCosts ? num(body.markup_labour, current.markup_labour) : current.markup_labour,
    seeCosts ? num(body.max_discount, current.max_discount) : current.max_discount,
    num(body.kerf_mm, current.kerf_mm),
    num(body.min_offcut_mm, current.min_offcut_mm),
    body.extrusion_cost_basis === "full_bars" ? "full_bars" : body.extrusion_cost_basis === "cut_length" ? "cut_length" : current.extrusion_cost_basis,
    num(body.edge_polish_per_m, current.edge_polish_per_m),
    num(body.quote_valid_days, current.quote_valid_days),
    body.xero_sales_account || current.xero_sales_account,
    num(body.deposit_pct, current.deposit_pct),
  );
  return c.redirect(go("/app/settings", "Settings saved."));
});

app.get("/app/settings/xero/connect", (c) => {
  const denied = deny(c, "invoicing");
  if (denied) return denied;
  const clientId = c.env.XERO_CLIENT_ID?.trim();
  const redirectUri = c.env.XERO_REDIRECT_URI?.trim();
  if (!clientId || !redirectUri) return c.redirect(go("/app/settings", "Set XERO_CLIENT_ID and XERO_REDIRECT_URI first."));
  const state = crypto.randomUUID();
  setCookie(c, "xero_state", state, { httpOnly: true, sameSite: "Lax", secure: secureCookie(c.req.url, c.env), path: "/", maxAge: 600 });
  return c.redirect(xeroAuthorizeUrl({ clientId, redirectUri, state }));
});

app.get("/app/settings/xero/callback", async (c) => {
  const denied = deny(c, "invoicing");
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
  const denied = deny(c, "invoicing");
  if (denied) return denied;
  const ctx = await loadVersion(c.env.DB, Number(c.req.param("jobId")), Number(c.req.param("versionId")));
  if (!ctx) return c.notFound();
  const body = await formOf(c);
  const settings = await loadSettings(c.env.DB);
  const kind = body.kind === "deposit" ? "deposit" : "invoice";
  const today = new Date().toISOString().slice(0, 10);
  const due = new Date(Date.now() + (ctx.version.valid_days || settings.quote_valid_days) * 86400000).toISOString().slice(0, 10);
  const reference = `${ctx.job.number} ${ctx.quote.number} ${revLabel(ctx.version.version_no)}`;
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

async function loadJob(db: D1Database, id: number): Promise<JobRecord | null> {
  return loadJobRecord(db, id);
}

interface VersionCtx {
  job: JobRecord;
  customer: { name: string; email: string | null; class_code: string };
  quote: { id: number; number: string; option_name: string | null };
  version: {
    id: number;
    locked_by_id: number | null;
    locked_by_name: string | null;
    locked_at: string | null;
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

async function hasDesign(db: D1Database, versionId: number): Promise<boolean> {
  const counts = await one<{ runs: number; ready: number }>(db, designCheck, versionId);
  return !!counts && counts.runs > 0 && counts.ready === counts.runs;
}

async function loadVersion(db: D1Database, jobId: number, versionId: number): Promise<VersionCtx | null> {
  const job = await loadJob(db, jobId);
  if (!job) return null;
  const version = await one<VersionCtx["version"]>(
    db,
    `SELECT v.id, v.quote_id, v.version_no, v.status, v.discount_pct, v.manual_discount, v.valid_days, v.notes,
            v.locked_by_id, v.locked_by_name, v.locked_at, v.cost_total, v.gross_total, v.nett_total, v.gst_total, v.sell_total
     FROM quote_versions v JOIN quotes q ON q.id = v.quote_id
     WHERE v.id = ? AND q.job_id = ?`,
    versionId,
    jobId,
  );
  if (!version) return null;
  const quote = await one<{ id: number; number: string; option_name: string | null }>(db, "SELECT id, number, option_name FROM quotes WHERE id = ?", version.quote_id);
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
  const job = quote
    ? await one<{ customer_id: number; barrier: string | null }>(
        db,
        `SELECT j.customer_id, t.barrier FROM jobs j LEFT JOIN job_types t ON t.code = j.job_type_code WHERE j.id = ?`,
        quote.job_id,
      )
    : null;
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
      const input = applyBarrier(JSON.parse(item.input_json) as DesignInput, barrierOfJob(job?.barrier));
      const result = designItem(system, input);
      const priced = await priceDesign(db, result, settings, input.finishGroup, resolved.pct, item.manual_sell);
      await run(db, "UPDATE quote_items SET input_json = ?, result_json = ?, price_json = ? WHERE id = ?", JSON.stringify(input), JSON.stringify(result), JSON.stringify(priced), item.id);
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
  const editable = ctx.version.status === "draft" && !designBlocked(ctx, c.get("user"));
  let error: string | undefined;
  let systemCode = item.system_code;
  let description = item.description ?? "";
  let manualSell = item.manual_sell;
  let input = JSON.parse(item.input_json) as DesignInput;
  if (saving) {
    if (!editable) return c.redirect(go(`/app/jobs/${jobId}/quotes/${versionId}`, ctx.version.locked_by_name && ctx.version.status === "draft" ? `Design locked by ${ctx.version.locked_by_name}.` : "This version is frozen."));
    const body = await formOf(c);
    const parsed = parseDesignForm(body);
    if (parsed.error) error = parsed.error;
    else {
      systemCode = body.system || systemCode;
      description = parsed.description || description;
      manualSell = parsed.manualSell;
      const previous = systemCode === item.system_code ? null : await loadSystem(c.env.DB, item.system_code);
      const chosen = systemCode === item.system_code ? null : await loadSystem(c.env.DB, systemCode);
      const styled = chosen ? applyStyleDefaults(parsed.input, chosen, previous) : parsed.input;
      input = applyBarrier(styled, barrierOfJob(ctx.job.barrier));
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
  const shownInput = applyBarrier(fresh ? (JSON.parse(fresh.input_json) as DesignInput) : input, barrierOfJob(ctx.job.barrier));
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
      showSell: can(c.get("user"), "financials"),
      showCost: can(c.get("user"), "costs"),
      error,
      extraLinks: quoteLinks(jobId, versionId, ctx.version.status) + `<p class="noprint"><form method="post" action="/app/jobs/${jobId}/quotes/${versionId}/po"><button type="submit">Create purchase order</button></form></p>`,
    }),
  );
}

/** Corner capping leaves the factory in full lengths, so it is counted apart from the factory's cutting. */
async function siteCapping(db: D1Database, lines: BomLine[], settings: SettingsRow): Promise<FullLengths[]> {
  const stock = new Map<string, number>();
  for (const { code } of siteCapLengths(lines)) {
    const profile = await one<{ stock_length_mm: number }>(db, "SELECT stock_length_mm FROM profiles WHERE code = ?", code);
    if (profile?.stock_length_mm) stock.set(code, profile.stock_length_mm);
  }
  return siteCapLengths(lines, settings.kerf_mm, (code) => stock.get(code) ?? capStockMm(code));
}

async function cutPlans(db: D1Database, versionId: number, settings: SettingsRow) {
  const items = await many<{ result_json: string }>(db, "SELECT result_json FROM quote_items WHERE version_id = ? AND result_json IS NOT NULL ORDER BY sort_order, id", versionId);
  const lines = items.flatMap((item) => (JSON.parse(item.result_json) as DesignResult).lines);
  const groups = new Map<string, { description: string; pieces: Array<{ lengthMm: number; qty: number; label?: string; endAngleDeg?: number }> }>();
  for (const group of cutGroups(lines)) {
    groups.set(group.code, {
      description: group.name,
      pieces: group.rows.map((row) => ({ lengthMm: row.lengthMm, qty: row.qty, label: row.mark, endAngleDeg: row.rightDeg || row.leftDeg })),
    });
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
      stockLengthMm: profile?.stock_length_mm ?? capStockMm(code),
      kerfMm: settings.kerf_mm,
      minOffcutMm: settings.min_offcut_mm,
      offcuts: offcuts.map((row) => ({ id: row.id, lengthMm: row.length_mm })),
      pieces: group.pieces,
    });
    plans.push({ code, assumed: !profile?.stock_length_mm, description: profile?.description || group.description, stock: profile?.stock_length_mm ?? capStockMm(code), plan });
  }
  return plans;
}

async function glassFile(db: D1Database, jobId: number, versionId: number) {
  const ctx = await loadVersion(db, jobId, versionId);
  if (!ctx) return null;
  if (ctx.version.status === "draft") await recalcVersion(db, versionId);
  if (!(await hasDesign(db, versionId))) return { jobNumber: ctx.job.number, jobId, versionId, panes: [], incomplete: true };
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
  return { jobNumber: ctx.job.number, jobId, versionId, panes, incomplete: false };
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

/** Revisions read as letters, like drawings: 1 = Rev A, 2 = Rev B, 27 = Rev AA. */
export function revLabel(versionNo: number): string {
  let n = Math.max(1, Math.floor(versionNo));
  let out = "";
  while (n > 0) {
    n -= 1;
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26);
  }
  return `Rev ${out}`;
}

/** True when the design is locked by someone else and this user is not an admin. */
function designBlocked(ctx: VersionCtx, user: SessionUser): boolean {
  return ctx.version.locked_by_id != null && ctx.version.locked_by_id !== user.id && !user.admin;
}

/**
 * The job page 3D view (Matt, 12 Dec): the accepted quote's runs, else the latest revision's,
 * each drawn in 3D that you can drag round, tilt and zoom.
 */
async function jobOrbit(db: D1Database, jobId: number, versionId: number): Promise<string> {
  const version = await one<{ id: number; number: string; version_no: number; option_name: string | null }>(
    db,
    `SELECT v.id, q.number, v.version_no, q.option_name FROM quote_versions v JOIN quotes q ON q.id = v.quote_id
     WHERE q.job_id = ? AND v.id = ?`,
    jobId, versionId,
  );
  if (!version) return "";
  const items = await many<{ description: string | null; result_json: string | null }>(
    db,
    "SELECT description, result_json FROM quote_items WHERE version_id = ? AND result_json IS NOT NULL ORDER BY sort_order, id",
    version.id,
  );
  const views = items
    .map((item, index) => {
      const result = JSON.parse(item.result_json!) as DesignResult;
      if (!result.drawing || result.drawing.bare || !result.drawing.sections?.length) return "";
      const json = JSON.stringify(result.drawing).replaceAll("<", "\\u003c");
      return `<figure class="orbit3d card"><figcaption>${index + 1}. ${esc(item.description || "Run")}<button type="button" class="quiet orbit-reset">Reset view</button></figcaption>
        <div class="orbit-canvas" title="Drag to turn, scroll or pinch to zoom, double-click to reset"></div>
        <script type="application/json">${json}</script></figure>`;
    })
    .filter(Boolean)
    .join("");
  if (!views) return "";
  return `<p class="muted">3D from ${esc(version.number)} ${revLabel(version.version_no)}${version.option_name ? ` (${esc(version.option_name)})` : ""}. Drag to turn it, scroll or pinch to zoom.</p>${views}<script>${orbitJs}</script>`;
}
