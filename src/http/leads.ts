import { timingSafeEqualString, LOGIN_WINDOW_MINUTES } from "./auth";
import { one, run, nextNumber } from "./db";
import { aucklandToday } from "./dashboard";
import { regionFromAddress } from "./region";

const MAX_BODY = 20_000;
const LEAD_LIMIT = 40;

export interface LeadInput {
  name: string;
  email: string;
  phone: string;
  address: string;
  suburb: string;
  message: string;
  product: string;
  source: string;
  pageUrl: string;
  /** Left out, it is worked out from the product. */
  jobType?: string;
}

function clip(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export function readLead(body: unknown): LeadInput | null {
  if (!body || typeof body !== "object") return null;
  const row = body as Record<string, unknown>;
  const lead: LeadInput = {
    name: clip(row.name, 200),
    email: clip(row.email, 200),
    phone: clip(row.phone, 60),
    address: clip(row.address, 300),
    suburb: clip(row.suburb, 120),
    message: clip(row.message, 8000),
    product: clip(row.product, 200),
    source: clip(row.source, 40),
    pageUrl: clip(row.page_url, 500),
  };
  if (!lead.name || (!lead.email && !lead.phone)) return null;
  if (lead.email && !/^[^\s@]+@[^\s@]+$/.test(lead.email)) return null;
  return lead;
}

function digits(value: string): string {
  return value.replace(/\D/g, "");
}

/** Last 8 digits, so 09 and +64 forms of the same number can match. */
function phoneKey(value: string): string {
  const raw = digits(value);
  return raw.length >= 8 ? raw.slice(-8) : "";
}

export function leadAuthorised(header: string | undefined, secret: string | undefined): boolean {
  const expected = secret?.trim() ?? "";
  const given = header?.trim() ?? "";
  if (!expected || !given) return false;
  return timingSafeEqualString(given, expected);
}

export async function leadRateLimited(db: D1Database, ip: string, kind: "lead" | "design" = "lead"): Promise<boolean> {
  const bucket = `${kind}:${ip.slice(0, 80)}`;
  const row = await one<{ n: number }>(
    db,
    `SELECT COUNT(*) AS n FROM login_attempts WHERE bucket = ? AND attempted_at > datetime('now', ?)`,
    bucket,
    `-${LOGIN_WINDOW_MINUTES} minutes`,
  );
  if ((row?.n ?? 0) >= LEAD_LIMIT) return true;
  await db.prepare("DELETE FROM login_attempts WHERE attempted_at <= datetime('now', '-1 day')").run();
  await db.prepare("INSERT INTO login_attempts (bucket) VALUES (?)").bind(bucket).run();
  return false;
}

async function customerForLead(db: D1Database, lead: LeadInput): Promise<number> {
  if (lead.email) {
    const match = await one<{ id: number }>(db, "SELECT id FROM customers WHERE lower(email) = lower(?) ORDER BY id LIMIT 1", lead.email);
    if (match) return match.id;
  } else {
    const key = phoneKey(lead.phone);
    if (key) {
      const rows = await db
        .prepare("SELECT id, phone, mobile FROM customers WHERE phone LIKE ? OR mobile LIKE ? ORDER BY id LIMIT 20")
        .bind(`%${key}`, `%${key}`)
        .all<{ id: number; phone: string | null; mobile: string | null }>();
      const found = (rows.results ?? []).find((row) => phoneKey(row.phone ?? "") === key || phoneKey(row.mobile ?? "") === key);
      if (found) return found.id;
    }
  }
  const id = await run(
    db,
    `INSERT INTO customers (code, name, kind, class_code, phone, email, address, account_type)
     VALUES (NULL, ?, 'person', 'home_owner', ?, ?, ?, 'cash')`,
    lead.name,
    lead.phone || null,
    lead.email || null,
    [lead.address, lead.suburb].filter(Boolean).join(", ") || null,
  );
  await run(db, "UPDATE customers SET code = ? WHERE id = ? AND (code IS NULL OR code = '')", `C${String(id).padStart(5, "0")}`, id);
  return id;
}

export async function createLead(db: D1Database, lead: LeadInput): Promise<number> {
  const customerId = await customerForLead(db, lead);
  const siteAddress = [lead.address, lead.suburb].filter(Boolean).join(", ");
  const title = lead.product || "Website enquiry";
  let siteId: number | null = null;
  if (siteAddress) {
    siteId = await run(db, "INSERT INTO sites (customer_id, name, address) VALUES (?, ?, ?)", customerId, title, siteAddress);
  }
  const note = [lead.message, lead.pageUrl ? `Page: ${lead.pageUrl}` : ""].filter(Boolean).join("\n\n");
  const number = await nextNumber(db, "job_counter", "BC-");
  const id = await run(
    db,
    `INSERT INTO jobs (
      number, customer_id, title, status, occupancy, children_present, job_type_code, lead_source, priority,
      notes, region, enquiry_date, site_contact_name, site_contact_phone, site_contact_email, site_id, styles
    ) VALUES (?, ?, ?, 'lead', 'housing', 1, ?, 'website', 'normal', ?, ?, ?, ?, ?, ?, ?, ?)`,
    number,
    customerId,
    title,
    lead.jobType ?? (lead.product.toLowerCase().includes("heat") ? "heat_pump" : "residential"),
    note || null,
    regionFromAddress(siteAddress) || null,
    aucklandToday(),
    lead.name,
    lead.phone || null,
    lead.email || null,
    siteId,
    lead.product || null,
  );
  await run(
    db,
    "INSERT INTO job_events (job_id, status, note, actor_name) VALUES (?, 'lead', ?, 'Website')",
    id,
    (lead.message || "Website enquiry").slice(0, 2000),
  );
  return id;
}

export function leadTooLarge(text: string): boolean {
  return text.length > MAX_BODY;
}
