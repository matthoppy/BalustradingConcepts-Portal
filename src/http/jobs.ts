import type { BarrierRule } from "../designer/types";
import { many, nextNumber, one, run } from "./db";
import { esc, JOB_STATUSES, statusLabel } from "./html";
import { mapsUrl, regionFromAddress } from "./region";

export const CLASS_OPTIONS = [
  ["retail", "Retail"],
  ["builder", "Builder"],
  ["unex", "Unex"],
  ["construction", "Construction"],
  ["project", "Project"],
  ["special_project", "Special"],
  ["home_owner", "Home owner"],
  ["maintenance", "Maintenance"],
] as const;

export const LEAD_SOURCES = [
  ["", ""],
  ["website", "Website"],
  ["referral", "Referral"],
  ["builder", "Builder"],
  ["unex", "Unex"],
  ["repeat", "Repeat"],
  ["other", "Other"],
] as const;

export const SUBSTRATES = ["", "concrete", "timber", "steel", "double joist", "triple joist"];
export const FIXINGS = ["", "top fix", "face fix", "core drilled", "channel"];

const DATE_FIELDS = ["enquiry_date", "rfq_date", "quote_date", "quote_due", "quote_closed", "measure_date", "install_date"] as const;

export interface PartyDraft {
  source: "customer" | "site" | "custom";
  name: string;
  address: string;
  contact_name: string;
  phone: string;
  email: string;
}

export interface JobDraft {
  customer_id: number | null;
  customer_name: string;
  customer_code: string;
  kind: "person" | "company";
  class_code: string;
  main_contact: string;
  phone: string;
  mobile: string;
  email: string;
  customer_address: string;
  account_type: "cash" | "account";
  credit_limit: number | null;
  tax_exempt: boolean;
  tax_exemption_code: string;
  salesperson_id: number | null;
  customer_notes: string;
  title: string;
  job_type_code: string;
  status: string;
  lead_source: string;
  assignee_id: number | null;
  priority: "low" | "normal" | "high";
  tags: string;
  customer_ref: string;
  variation_code: string;
  region: string;
  comments: string;
  notes: string;
  site_address: string;
  access_notes: string;
  floor_level: string;
  substrate: string;
  fixing: string;
  consent: "" | "yes" | "no";
  consent_number: string;
  styles: string;
  approx_metres: number | null;
  glass_spec: string;
  finish_colour: string;
  scope: string;
  enquiry_date: string;
  rfq_date: string;
  quote_date: string;
  quote_due: string;
  quote_closed: string;
  measure_date: string;
  install_date: string;
  lead_time_days: number | null;
  builder_name: string;
  architect_name: string;
  site_contact_name: string;
  site_contact_phone: string;
  site_contact_email: string;
  sell: PartyDraft;
  ship: PartyDraft;
  charge: PartyDraft;
}

export interface JobRecord {
  id: number;
  number: string;
  title: string;
  status: string;
  occupancy: string;
  children_present: number;
  notes: string | null;
  customer_id: number;
  customer: string;
  job_type_code: string;
  job_type_name: string;
  barrier: BarrierRule;
  lead_source: string | null;
  assignee_id: number | null;
  priority: string;
  tags: string | null;
  customer_ref: string | null;
  variation_code: string | null;
  region: string | null;
  comments: string | null;
  access_notes: string | null;
  floor_level: string | null;
  substrate: string | null;
  fixing: string | null;
  consent_required: number | null;
  consent_number: string | null;
  styles: string | null;
  approx_metres: number | null;
  glass_spec: string | null;
  finish_colour: string | null;
  scope: string | null;
  enquiry_date: string | null;
  rfq_date: string | null;
  quote_date: string | null;
  quote_due: string | null;
  quote_closed: string | null;
  measure_date: string | null;
  install_date: string | null;
  lead_time_days: number | null;
  builder_name: string | null;
  architect_name: string | null;
  site_contact_name: string | null;
  site_contact_phone: string | null;
  site_contact_email: string | null;
  site_id: number | null;
  site_address: string | null;
}

export interface CustomerRecord {
  id: number;
  code: string | null;
  name: string;
  kind: string;
  class_code: string;
  phone: string | null;
  mobile: string | null;
  email: string | null;
  address: string | null;
  main_contact: string | null;
  account_type: string;
  credit_limit: number | null;
  tax_exempt: number;
  tax_exemption_code: string | null;
  salesperson_id: number | null;
  notes: string | null;
}

export interface ContactRecord {
  id: number;
  name: string;
  role: string | null;
  phone: string | null;
  mobile: string | null;
  email: string | null;
  use_for_email: number;
}

export interface StaffOption {
  id: number;
  name: string;
}

export interface JobTypeOption {
  code: string;
  name: string;
  barrier: string;
  active: number;
}

const PHONE_CHARS = /^[0-9+\-().\s]+$/;

export function phoneProblem(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!PHONE_CHARS.test(trimmed)) return "Phone can use digits, spaces, +, -, brackets and dots.";
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return "Phone needs 7 to 15 digits.";
  return null;
}

export function emailProblem(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return "Email needs a name, an @ and a domain.";
  return null;
}

function cleanDate(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : "";
}

function optNumber(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

function partyFrom(body: Record<string, string>, prefix: string): PartyDraft {
  const source = body[`${prefix}_source`];
  return {
    source: source === "site" || source === "custom" ? source : "customer",
    name: (body[`${prefix}_name`] || "").trim(),
    address: (body[`${prefix}_address`] || "").trim(),
    contact_name: (body[`${prefix}_contact`] || "").trim(),
    phone: (body[`${prefix}_phone`] || "").trim(),
    email: (body[`${prefix}_email`] || "").trim(),
  };
}

export function parseJobForm(
  body: Record<string, string>,
  jobTypes: JobTypeOption[],
): { draft?: JobDraft; errors: string[] } {
  const errors: string[] = [];
  const customerId = Number(body.customer_id);
  const customerName = (body.customer_name || "").trim();
  if (!(customerId > 0) && !customerName) errors.push("Choose a customer, or type a new customer name.");
  const type = jobTypes.find((row) => row.code === body.job_type_code && row.active);
  if (!type) errors.push("Choose a job type.");
  for (const field of ["phone", "mobile", "site_contact_phone", "sell_phone", "ship_phone", "charge_phone"]) {
    const problem = phoneProblem(body[field] || "");
    if (problem) errors.push(problem);
  }
  for (const field of ["email", "site_contact_email", "sell_email", "ship_email", "charge_email"]) {
    const problem = emailProblem(body[field] || "");
    if (problem) errors.push(problem);
  }
  for (const field of DATE_FIELDS) {
    const raw = (body[field] || "").trim();
    if (raw && !cleanDate(raw)) errors.push("Dates use the calendar, or stay blank.");
  }
  const metres = (body.approx_metres || "").trim();
  if (metres && (optNumber(metres) == null || (optNumber(metres) ?? -1) < 0)) errors.push("Approximate metres is a number, or blank.");
  const lead = (body.lead_time_days || "").trim();
  if (lead && (!Number.isInteger(Number(lead)) || Number(lead) < 0)) errors.push("Lead time is a whole number of days, or blank.");
  const credit = (body.credit_limit || "").trim();
  if (credit && (optNumber(credit) == null || (optNumber(credit) ?? -1) < 0)) errors.push("Credit limit is a number, or blank.");
  const status = JOB_STATUSES.includes(body.status as (typeof JOB_STATUSES)[number]) ? body.status : "lead";
  const sources = LEAD_SOURCES.map(([code]) => code);
  const leadSource = sources.includes(body.lead_source as (typeof sources)[number]) ? body.lead_source : "";
  const priority = body.priority === "low" || body.priority === "high" ? body.priority : "normal";
  const classCodes = CLASS_OPTIONS.map(([code]) => code);
  const classCode = classCodes.includes(body.class_code as (typeof classCodes)[number]) ? body.class_code : "retail";
  const consent = body.consent === "yes" || body.consent === "no" ? body.consent : "";
  if (errors.length) return { errors: [...new Set(errors)] };
  const salesperson = Number(body.salesperson_id);
  const assignee = Number(body.assignee_id);
  const draft: JobDraft = {
    customer_id: customerId > 0 ? customerId : null,
    customer_name: customerName,
    customer_code: (body.customer_code || "").trim(),
    kind: body.kind === "company" ? "company" : "person",
    class_code: classCode,
    main_contact: (body.main_contact || "").trim(),
    phone: (body.phone || "").trim(),
    mobile: (body.mobile || "").trim(),
    email: (body.email || "").trim(),
    customer_address: (body.customer_address || "").trim(),
    account_type: body.account_type === "account" ? "account" : "cash",
    credit_limit: optNumber(body.credit_limit || ""),
    tax_exempt: body.tax_exempt === "1",
    tax_exemption_code: (body.tax_exemption_code || "").trim(),
    salesperson_id: salesperson > 0 ? salesperson : null,
    customer_notes: (body.customer_notes || "").trim(),
    title: (body.title || "").trim(),
    job_type_code: type!.code,
    status,
    lead_source: leadSource,
    assignee_id: assignee > 0 ? assignee : null,
    priority,
    tags: (body.tags || "").trim(),
    customer_ref: (body.customer_ref || "").trim(),
    variation_code: (body.variation_code || "").trim(),
    region: (body.region || "").trim(),
    comments: (body.comments || "").trim(),
    notes: (body.notes || "").trim(),
    site_address: (body.site_address || "").trim(),
    access_notes: (body.access_notes || "").trim(),
    floor_level: (body.floor_level || "").trim(),
    substrate: SUBSTRATES.includes(body.substrate || "") ? body.substrate || "" : "",
    fixing: FIXINGS.includes(body.fixing || "") ? body.fixing || "" : "",
    consent,
    consent_number: (body.consent_number || "").trim(),
    styles: (body.styles || "").trim(),
    approx_metres: optNumber(body.approx_metres || ""),
    glass_spec: (body.glass_spec || "").trim(),
    finish_colour: (body.finish_colour || "").trim(),
    scope: (body.scope || "").trim(),
    enquiry_date: cleanDate(body.enquiry_date || ""),
    rfq_date: cleanDate(body.rfq_date || ""),
    quote_date: cleanDate(body.quote_date || ""),
    quote_due: cleanDate(body.quote_due || ""),
    quote_closed: cleanDate(body.quote_closed || ""),
    measure_date: cleanDate(body.measure_date || ""),
    install_date: cleanDate(body.install_date || ""),
    lead_time_days: lead ? Number(lead) : null,
    builder_name: (body.builder_name || "").trim(),
    architect_name: (body.architect_name || "").trim(),
    site_contact_name: (body.site_contact_name || "").trim(),
    site_contact_phone: (body.site_contact_phone || "").trim(),
    site_contact_email: (body.site_contact_email || "").trim(),
    sell: partyFrom(body, "sell"),
    ship: partyFrom(body, "ship"),
    charge: partyFrom(body, "charge"),
  };
  return { draft, errors: [] };
}

function empty(value: string): string | null {
  return value.trim() ? value.trim() : null;
}

async function uniqueCode(db: D1Database, code: string, exceptId: number | null): Promise<boolean> {
  const row = await one<{ id: number }>(db, "SELECT id FROM customers WHERE code = ? AND id != ?", code, exceptId ?? 0);
  return !row;
}

async function saveCustomer(db: D1Database, draft: JobDraft): Promise<{ id: number } | { error: string }> {
  if (draft.customer_code) {
    const free = await uniqueCode(db, draft.customer_code, draft.customer_id);
    if (!free) return { error: "That customer code is already used." };
  }
  let name = draft.customer_name;
  if (!name && draft.customer_id) {
    const existing = await one<{ name: string }>(db, "SELECT name FROM customers WHERE id = ?", draft.customer_id);
    name = existing?.name || "Customer";
  }
  if (!name) name = "Customer";
  const binds = [
    draft.customer_code || null,
    name,
    draft.kind,
    draft.class_code,
    empty(draft.phone),
    empty(draft.mobile),
    empty(draft.email),
    empty(draft.customer_address),
    empty(draft.main_contact),
    draft.account_type,
    draft.credit_limit,
    draft.tax_exempt ? 1 : 0,
    empty(draft.tax_exemption_code),
    draft.salesperson_id,
    empty(draft.customer_notes),
  ] as Array<string | number | null>;
  if (draft.customer_id) {
    await run(
      db,
      `UPDATE customers SET code = COALESCE(?, code), name = ?, kind = ?, class_code = ?, phone = ?, mobile = ?, email = ?,
        address = ?, main_contact = ?, account_type = ?, credit_limit = ?, tax_exempt = ?, tax_exemption_code = ?,
        salesperson_id = ?, notes = ? WHERE id = ?`,
      ...binds,
      draft.customer_id,
    );
    if (!draft.customer_code) {
      const current = await one<{ code: string | null }>(db, "SELECT code FROM customers WHERE id = ?", draft.customer_id);
      if (current && !current.code) {
        const generated = `C${String(draft.customer_id).padStart(5, "0")}`;
        await run(db, "UPDATE customers SET code = ? WHERE id = ? AND (code IS NULL OR code = '')", generated, draft.customer_id);
      }
    }
    return { id: draft.customer_id };
  }
  const id = await run(
    db,
    `INSERT INTO customers (code, name, kind, class_code, phone, mobile, email, address, main_contact, account_type, credit_limit, tax_exempt, tax_exemption_code, salesperson_id, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ...binds,
  );
  if (!draft.customer_code) {
    await run(db, "UPDATE customers SET code = ? WHERE id = ?", `C${String(id).padStart(5, "0")}`, id);
  }
  return { id };
}

async function saveParties(db: D1Database, jobId: number, draft: JobDraft): Promise<void> {
  for (const [role, party] of [
    ["sell", draft.sell],
    ["ship", draft.ship],
    ["charge", draft.charge],
  ] as const) {
    await run(
      db,
      `INSERT INTO job_parties (job_id, role, source, name, address, contact_name, phone, email)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(job_id, role) DO UPDATE SET
         source = excluded.source, name = excluded.name, address = excluded.address,
         contact_name = excluded.contact_name, phone = excluded.phone, email = excluded.email`,
      jobId,
      role,
      party.source,
      empty(party.name),
      empty(party.address),
      empty(party.contact_name),
      empty(party.phone),
      empty(party.email),
    );
  }
}

export async function saveJob(
  db: D1Database,
  draft: JobDraft,
  actor: string,
  jobId: number | null,
): Promise<{ id: number } | { errors: string[] }> {
  const customer = await saveCustomer(db, draft);
  if ("error" in customer) return { errors: [customer.error] };
  const region = draft.region || regionFromAddress(draft.site_address);
  const title = draft.title || draft.customer_name || "Job";
  const occupancy = draft.job_type_code === "commercial" ? "other" : draft.job_type_code === "pool" ? "pool" : "housing";
  const consent = draft.consent === "yes" ? 1 : draft.consent === "no" ? 0 : null;
  let siteId: number | null = null;
  if (jobId) {
    const existing = await one<{ site_id: number | null }>(db, "SELECT site_id FROM jobs WHERE id = ?", jobId);
    siteId = existing?.site_id ?? null;
  }
  if (draft.site_address) {
    if (siteId) {
      await run(db, "UPDATE sites SET address = ?, name = ? WHERE id = ?", draft.site_address, title, siteId);
    } else {
      siteId = await run(db, "INSERT INTO sites (customer_id, name, address) VALUES (?, ?, ?)", customer.id, title, draft.site_address);
    }
  }
  const assignee = jobId ? draft.assignee_id : draft.assignee_id ?? draft.salesperson_id;
  const values = [
    customer.id,
    title,
    draft.status,
    occupancy,
    draft.job_type_code,
    empty(draft.lead_source),
    assignee,
    draft.priority,
    empty(draft.tags),
    empty(draft.customer_ref),
    empty(draft.variation_code),
    empty(region),
    empty(draft.comments),
    empty(draft.notes),
    empty(draft.access_notes),
    empty(draft.floor_level),
    empty(draft.substrate),
    empty(draft.fixing),
    consent,
    empty(draft.consent_number),
    empty(draft.styles),
    draft.approx_metres,
    empty(draft.glass_spec),
    empty(draft.finish_colour),
    empty(draft.scope),
    empty(draft.enquiry_date),
    empty(draft.rfq_date),
    empty(draft.quote_date),
    empty(draft.quote_due),
    empty(draft.quote_closed),
    empty(draft.measure_date),
    empty(draft.install_date),
    draft.lead_time_days,
    empty(draft.builder_name),
    empty(draft.architect_name),
    empty(draft.site_contact_name),
    empty(draft.site_contact_phone),
    empty(draft.site_contact_email),
    siteId,
  ] as Array<string | number | null>;
  if (!jobId) {
    const number = await nextNumber(db, "job_counter", "BC-");
    const id = await run(
      db,
      `INSERT INTO jobs (
        number, customer_id, title, status, occupancy, children_present, job_type_code, lead_source, assignee_id, priority, tags,
        customer_ref, variation_code, region, comments, notes, access_notes, floor_level, substrate, fixing, consent_required, consent_number,
        styles, approx_metres, glass_spec, finish_colour, scope, enquiry_date, rfq_date, quote_date, quote_due, quote_closed, measure_date,
        install_date, lead_time_days, builder_name, architect_name, site_contact_name, site_contact_phone, site_contact_email, site_id
      ) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      number,
      ...values,
    );
    await saveParties(db, id, draft);
    await run(db, "INSERT INTO job_events (job_id, status, note, actor_name) VALUES (?, ?, 'Created', ?)", id, draft.status, actor);
    return { id };
  }
  const before = await one<{ status: string }>(db, "SELECT status FROM jobs WHERE id = ?", jobId);
  await run(
    db,
    `UPDATE jobs SET customer_id=?, title=?, status=?, occupancy=?, children_present=1, job_type_code=?, lead_source=?, assignee_id=?, priority=?, tags=?,
      customer_ref=?, variation_code=?, region=?, comments=?, notes=?, access_notes=?, floor_level=?, substrate=?, fixing=?, consent_required=?, consent_number=?,
      styles=?, approx_metres=?, glass_spec=?, finish_colour=?, scope=?, enquiry_date=?, rfq_date=?, quote_date=?, quote_due=?, quote_closed=?, measure_date=?,
      install_date=?, lead_time_days=?, builder_name=?, architect_name=?, site_contact_name=?, site_contact_phone=?, site_contact_email=?, site_id=?,
      updated_at=datetime('now') WHERE id=?`,
    ...values,
    jobId,
  );
  await saveParties(db, jobId, draft);
  if (before && before.status !== draft.status) {
    await run(db, "INSERT INTO job_events (job_id, status, note, actor_name) VALUES (?, ?, 'Status change', ?)", jobId, draft.status, actor);
  }
  return { id: jobId };
}

export async function loadJobRecord(db: D1Database, id: number): Promise<JobRecord | null> {
  return one<JobRecord>(
    db,
    `SELECT j.id, j.number, j.title, j.status, j.occupancy, j.children_present, j.notes, j.customer_id, c.name AS customer,
            j.job_type_code, COALESCE(t.name, j.job_type_code) AS job_type_name, COALESCE(t.barrier, 'housing') AS barrier,
            j.lead_source, j.assignee_id, j.priority, j.tags, j.customer_ref, j.variation_code, j.region, j.comments,
            j.access_notes, j.floor_level, j.substrate, j.fixing, j.consent_required, j.consent_number, j.styles, j.approx_metres,
            j.glass_spec, j.finish_colour, j.scope, j.enquiry_date, j.rfq_date, j.quote_date, j.quote_due, j.quote_closed,
            j.measure_date, j.install_date, j.lead_time_days, j.builder_name, j.architect_name,
            j.site_contact_name, j.site_contact_phone, j.site_contact_email, j.site_id, s.address AS site_address
     FROM jobs j
     JOIN customers c ON c.id = j.customer_id
     LEFT JOIN job_types t ON t.code = j.job_type_code
     LEFT JOIN sites s ON s.id = j.site_id
     WHERE j.id = ?`,
    id,
  );
}

export async function loadCustomer(db: D1Database, id: number): Promise<CustomerRecord | null> {
  return one<CustomerRecord>(
    db,
    `SELECT id, code, name, kind, class_code, phone, mobile, email, address, main_contact, account_type, credit_limit,
            tax_exempt, tax_exemption_code, salesperson_id, notes FROM customers WHERE id = ?`,
    id,
  );
}

export async function loadContacts(db: D1Database, customerId: number): Promise<ContactRecord[]> {
  return many<ContactRecord>(
    db,
    "SELECT id, name, role, phone, mobile, email, use_for_email FROM contacts WHERE customer_id = ? ORDER BY id",
    customerId,
  );
}

export async function loadParties(db: D1Database, jobId: number): Promise<Record<string, PartyDraft>> {
  const rows = await many<PartyDraft & { role: string }>(
    db,
    "SELECT role, source, name, address, contact_name, phone, email FROM job_parties WHERE job_id = ?",
    jobId,
  );
  const out: Record<string, PartyDraft> = {};
  for (const row of rows) {
    out[row.role] = {
      source: row.source === "site" || row.source === "custom" ? row.source : "customer",
      name: row.name || "",
      address: row.address || "",
      contact_name: row.contact_name || "",
      phone: row.phone || "",
      email: row.email || "",
    };
  }
  return out;
}

function options(pairs: Array<[string, string]>, selected: string): string {
  return pairs.map(([value, label]) => `<option value="${esc(value)}" ${value === selected ? "selected" : ""}>${esc(label || "—")}</option>`).join("");
}

function field(label: string, inner: string, wide = false): string {
  return `<div class="${wide ? "span-2" : ""}"><label>${label}</label>${inner}</div>`;
}

function text(name: string, value: string, extra = ""): string {
  return `<input name="${name}" value="${esc(value)}" ${extra}>`;
}

function partyBlock(prefix: string, title: string, hint: string, party: PartyDraft | undefined, allowSite: boolean): string {
  const source = party?.source ?? "customer";
  const choices: Array<[string, string]> = [
    ["customer", "Same as the customer"],
    ...(allowSite ? [["site", "Same as the site"] as [string, string]] : []),
    ["custom", "Different details"],
  ];
  return `<fieldset>
    <legend>${esc(title)}</legend>
    <p class="muted">${esc(hint)}</p>
    <div class="grid">
      ${field("Use", `<select name="${prefix}_source">${options(choices, source)}</select>`)}
      ${field("Name", text(`${prefix}_name`, party?.name ?? ""))}
      ${field("Address", text(`${prefix}_address`, party?.address ?? ""), true)}
      ${field("Contact", text(`${prefix}_contact`, party?.contact_name ?? ""))}
      ${field("Phone", text(`${prefix}_phone`, party?.phone ?? ""))}
      ${field("Email", text(`${prefix}_email`, party?.email ?? "", 'type="email"'))}
    </div>
  </fieldset>`;
}

export function jobFormHtml(opts: {
  action: string;
  customers: CustomerRecord[];
  staff: StaffOption[];
  jobTypes: JobTypeOption[];
  job: JobRecord | null;
  customer: CustomerRecord | null;
  parties: Record<string, PartyDraft>;
  errors: string[];
}): string {
  const job = opts.job;
  const customer = opts.customer;
  const derived = regionFromAddress(job?.site_address ?? "");
  const region = job?.region ?? "";
  const staffPairs: Array<[string, string]> = [["", "—"], ...opts.staff.map((person) => [String(person.id), person.name] as [string, string])];
  const typePairs = opts.jobTypes.filter((row) => row.active || row.code === job?.job_type_code).map((row) => [row.code, row.name] as [string, string]);
  const consent = job?.consent_required == null ? "" : job.consent_required ? "yes" : "no";
  return `<form method="post" action="${esc(opts.action)}" enctype="multipart/form-data">
    ${opts.errors.length ? `<div class="warn">${opts.errors.map((error) => `<div>${esc(error)}</div>`).join("")}</div>` : ""}
    <fieldset>
      <legend>Job</legend>
      <div class="grid">
        ${field("Customer", `<div class="typeahead">
          <input name="customer_name" id="customer_search" value="${esc(customer?.name ?? "")}" placeholder="Start typing a name, phone, email or code" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="customer_list">
          <input type="hidden" name="customer_id" id="customer_id" value="${customer ? customer.id : ""}">
          <div class="ta-list" id="customer_list" role="listbox" hidden></div>
        </div><p class="muted ta-state" id="customer_state">${customer ? `Existing customer${customer.code ? ` ${esc(customer.code)}` : ""}` : "New customer"}</p>`)}
        ${field("Job type", `<select name="job_type_code">${options(typePairs, job?.job_type_code || "residential")}</select>`)}
        ${field("Job name", text("title", job?.title ?? "", 'placeholder="Blank uses the customer name"'))}
        ${field("Phone", text("phone", customer?.phone ?? ""))}
        ${field("Mobile", text("mobile", customer?.mobile ?? ""))}
        ${field("Email", text("email", customer?.email ?? "", 'type="email"'))}
        ${field("Site address", text("site_address", job?.site_address ?? "", 'id="site_address"'), true)}
        <div class="span-2"><a id="maps_link" href="#" target="_blank" rel="noopener">Open this address in Google Maps</a></div>
        ${field("Description of works", `<textarea name="scope">${esc(job?.scope ?? "")}</textarea>`, true)}
      </div>
    </fieldset>
    <details ${job || opts.errors.length ? "open" : ""}>
      <summary class="button ghost">More details · customer, site, dates and billing</summary>
      <fieldset>
        <legend>Job details</legend>
        <div class="grid">
        ${field("Status", `<select name="status">${JOB_STATUSES.map((code) => `<option value="${code}" ${code === (job?.status || "lead") ? "selected" : ""}>${esc(statusLabel(code))}</option>`).join("")}</select>`)}
        ${field("Lead source", `<select name="lead_source">${options(LEAD_SOURCES.map(([code, label]) => [code, label || "—"]), job?.lead_source || "")}</select>`)}
        ${field("Salesperson", `<select name="assignee_id">${options(staffPairs, job?.assignee_id ? String(job.assignee_id) : "")}</select>`)}
        <input type="hidden" name="tags" value="${esc(job?.tags ?? "")}"><input type="hidden" name="priority" value="${esc(job?.priority || "normal")}">
        ${field("Customer's own PO number", text("customer_ref", job?.customer_ref ?? "", 'placeholder="Optional, only if the customer gives you one"'))}
        ${field("Variation", text("variation_code", job?.variation_code ?? ""))}
        ${field("Region", text("region", region, 'placeholder="Leave blank to take it from the site"'))}
      </div>
      ${region && derived && region !== derived ? `<p class="muted">From the address: ${esc(derived)}</p>` : ""}
      ${job ? `<p class="muted">Job number ${esc(job.number)}</p>` : `<p class="muted">The job number (BC-00001 style) and customer code are given automatically when you save. Quote and purchase order numbers are given automatically too.</p>`}
    </fieldset>
    <fieldset>
      <legend>Customer</legend>
      <div class="grid">
        ${field("Customer code", text("customer_code", customer?.code ?? "", 'readonly class="readonly" placeholder="Assigned automatically" title="Given automatically when the customer is saved"'))}
        ${field("Company or person", `<select name="kind">${options([["person", "Person"], ["company", "Company"]], customer?.kind === "company" ? "company" : "person")}</select>`)}
        ${field("Class", `<select name="class_code">${options(CLASS_OPTIONS.map(([code, label]) => [code, label]), customer?.class_code || "retail")}</select>`)}
        ${field("Main contact", text("main_contact", customer?.main_contact ?? ""))}

        ${field("Address", text("customer_address", customer?.address ?? ""), true)}
        ${field("Account", `<select name="account_type">${options([["cash", "Cash"], ["account", "Account"]], customer?.account_type === "account" ? "account" : "cash")}</select>`)}
        ${field("Credit limit", text("credit_limit", customer?.credit_limit == null ? "" : String(customer.credit_limit), 'inputmode="decimal"'))}
        ${field("Default salesperson", `<select name="salesperson_id">${options(staffPairs, customer?.salesperson_id ? String(customer.salesperson_id) : "")}</select>`)}
        <div class="check"><label><input type="checkbox" name="tax_exempt" value="1" ${customer?.tax_exempt ? "checked" : ""}> Tax exempt</label></div>
        ${field("Exemption code", text("tax_exemption_code", customer?.tax_exemption_code ?? ""))}
        ${field("Customer notes", `<textarea name="customer_notes">${esc(customer?.notes ?? "")}</textarea>`, true)}
      </div>
    </fieldset>
    ${partyBlock("sell", "Sell to", "Who the quote is for. Defaults to the customer. Type different details only when Use is Different details.", opts.parties.sell, false)}
    <fieldset>
      <legend>Site</legend>
      <div class="grid">

        ${field("Access notes", `<textarea name="access_notes" placeholder="Parking, stairs, gate codes, dogs">${esc(job?.access_notes ?? "")}</textarea>`, true)}
        ${field("Floor", text("floor_level", job?.floor_level ?? ""))}
        ${field("Substrate", `<select name="substrate">${options(SUBSTRATES.map((name) => [name, name || "—"]), job?.substrate || "")}</select>`)}
        ${field("Fixing", `<select name="fixing">${options(FIXINGS.map((name) => [name, name || "—"]), job?.fixing || "")}</select>`)}
        ${field("Consent", `<select name="consent">${options([["", "—"], ["yes", "Yes"], ["no", "No"]], consent)}</select>`)}
        ${field("Consent number", text("consent_number", job?.consent_number ?? ""))}
        ${field("Site contact", text("site_contact_name", job?.site_contact_name ?? ""))}
        ${field("Site phone", text("site_contact_phone", job?.site_contact_phone ?? ""))}
        ${field("Site email", text("site_contact_email", job?.site_contact_email ?? "", 'type="email"'))}
        ${field("Builder or main contractor", text("builder_name", job?.builder_name ?? ""))}
        ${field("Architect or designer", text("architect_name", job?.architect_name ?? ""))}
      </div>
    </fieldset>
    ${partyBlock("ship", "Ship to", "Site or delivery. Defaults to the customer. Same as the site copies the site address when you leave the fields blank.", opts.parties.ship, true)}
    ${partyBlock("charge", "Charge to", "Billing. Defaults to the customer.", opts.parties.charge, false)}
    <fieldset>
      <legend>Scope</legend>
      <div class="grid">
        ${field("Styles of interest", text("styles", job?.styles ?? "", 'placeholder="Ascot, Avon, pool fence"'), true)}
        ${field("Approximate metres", text("approx_metres", job?.approx_metres == null ? "" : String(job.approx_metres), 'inputmode="decimal"'))}
        ${field("Glass", text("glass_spec", job?.glass_spec ?? ""))}
        ${field("Finish or powdercoat", text("finish_colour", job?.finish_colour ?? ""))}

      </div>
    </fieldset>
    <fieldset>
      <legend>Dates</legend>
      <div class="grid">
        ${field("Enquiry", `<input type="date" name="enquiry_date" value="${esc(job?.enquiry_date ?? "")}">`)}
        ${field("RFQ received", `<input type="date" name="rfq_date" value="${esc(job?.rfq_date ?? "")}">`)}
        ${field("Measure booked", `<input type="date" name="measure_date" value="${esc(job?.measure_date ?? "")}">`)}
        ${field("Quote date", `<input type="date" name="quote_date" value="${esc(job?.quote_date ?? "")}">`)}
        ${field(job?.status === "quote_sent" ? "Follow-up date" : "Quote due", `<input type="date" name="quote_due" value="${esc(job?.quote_due ?? "")}">`)}
        ${field("Quote closed", `<input type="date" name="quote_closed" value="${esc(job?.quote_closed ?? "")}">`)}
        ${field("Delivery or install", `<input type="date" name="install_date" value="${esc(job?.install_date ?? "")}">`)}
        ${field("Lead time, days", text("lead_time_days", job?.lead_time_days == null ? "" : String(job.lead_time_days), 'inputmode="numeric"'))}
      </div>
    </fieldset>
    </details>
    <fieldset>
      <legend>Notes</legend>
      <div class="grid">
        ${field("Comments", `<textarea name="comments">${esc(job?.comments ?? "")}</textarea>`, true)}
        ${field("Internal notes", `<textarea name="notes">${esc(job?.notes ?? "")}</textarea>`, true)}
        ${field("Photos or files", `<input type="file" name="files" multiple accept="image/*,application/pdf">`, true)}
      </div>
      <p><button type="submit">${job ? "Save job" : "Create job"}</button></p>
    </fieldset>
  </form>
  <script>
    (function () {
      var input = document.getElementById("site_address");
      var link = document.getElementById("maps_link");
      function refresh() {
        var q = (input && input.value || "").trim();
        if (!q) { link.removeAttribute("href"); return; }
        link.href = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q);
      }
      if (input && link) { input.addEventListener("input", refresh); refresh(); }
    })();
  </script>
  <script type="application/json" id="customers_json">${JSON.stringify(opts.customers).replaceAll("<", "\\u003c")}</script>
  <script>${CUSTOMER_TYPEAHEAD}</script>`;
}

/**
 * Customer type-ahead (Matt, 12 Dec): type a name, phone, email or code and matching customers come up.
 * Picking one fills the Customer section with what is on file, so saving doesn't blank it.
 * Typing a name that isn't picked makes a new customer.
 */
const CUSTOMER_TYPEAHEAD = `(function () {
  var box = document.getElementById("customer_search");
  var idField = document.getElementById("customer_id");
  var list = document.getElementById("customer_list");
  var state = document.getElementById("customer_state");
  var data = document.getElementById("customers_json");
  if (!box || !idField || !list || !data) return;
  var customers = JSON.parse(data.textContent || "[]");
  var picked = customers.find(function (c) { return String(c.id) === idField.value; }) || null;
  var shown = [];
  var active = -1;
  var form = box.form;
  var FIELDS = { customer_code: "code", kind: "kind", class_code: "class_code", main_contact: "main_contact", phone: "phone", mobile: "mobile",
    email: "email", customer_address: "address", account_type: "account_type", credit_limit: "credit_limit",
    tax_exemption_code: "tax_exemption_code", salesperson_id: "salesperson_id", customer_notes: "notes" };
  function norm(v) { return String(v == null ? "" : v).toLowerCase(); }
  function digits(v) { return String(v == null ? "" : v).replace(/\\D/g, ""); }
  function esc(v) { return String(v == null ? "" : v).replace(/[&<>"]/g, function (ch) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]; }); }
  function setState() {
    if (picked) state.textContent = "Existing customer" + (picked.code ? " " + picked.code : "") + (picked.phone || picked.mobile ? " · " + (picked.phone || picked.mobile) : "");
    else state.textContent = box.value.trim() ? "New customer: saving creates " + box.value.trim() : "New customer";
  }
  function fill(c) {
    Object.keys(FIELDS).forEach(function (name) {
      var el = form && form.elements.namedItem(name);
      if (el && "value" in el) el.value = c[FIELDS[name]] == null ? "" : String(c[FIELDS[name]]);
    });
    var tax = form && form.elements.namedItem("tax_exempt");
    if (tax && "checked" in tax) tax.checked = !!c.tax_exempt;
  }
  function close() { list.hidden = true; box.setAttribute("aria-expanded", "false"); active = -1; }
  function render() {
    list.innerHTML = shown.map(function (c, i) {
      var extra = [c.code, c.phone || c.mobile, c.email].filter(Boolean).join(" · ");
      return '<div class="ta-item' + (i === active ? " active" : "") + '" role="option" data-i="' + i + '"><strong>' + esc(c.name) + "</strong>" + (extra ? '<span class="muted">' + esc(extra) + "</span>" : "") + "</div>";
    }).join("") || '<div class="ta-empty muted">No match. Saving creates a new customer.</div>';
    list.hidden = false;
    box.setAttribute("aria-expanded", "true");
  }
  function search() {
    var q = norm(box.value).trim();
    if (!q) { shown = []; close(); return; }
    var words = q.split(/\\s+/);
    var qd = digits(q);
    shown = customers.filter(function (c) {
      var hay = norm([c.name, c.code, c.email, c.main_contact].join(" "));
      var phones = digits(c.phone) + " " + digits(c.mobile);
      return words.every(function (w) { return hay.indexOf(w) >= 0; }) || (qd.length >= 3 && phones.indexOf(qd) >= 0);
    }).sort(function (a, b) {
      return (norm(a.name).indexOf(q) === 0 ? 0 : 1) - (norm(b.name).indexOf(q) === 0 ? 0 : 1) || norm(a.name).localeCompare(norm(b.name));
    }).slice(0, 8);
    active = shown.length ? 0 : -1;
    render();
  }
  function choose(c) {
    picked = c;
    box.value = c.name;
    idField.value = String(c.id);
    fill(c);
    close();
    setState();
  }
  box.addEventListener("input", function () {
    if (picked && box.value !== picked.name) { picked = null; idField.value = ""; fill({ kind: "person", class_code: "retail", account_type: "cash" }); }
    search();
    setState();
  });
  box.addEventListener("focus", function () { if (box.value.trim() && !picked) search(); });
  box.addEventListener("keydown", function (e) {
    if (list.hidden) return;
    if (e.key === "ArrowDown") { e.preventDefault(); active = Math.min(shown.length - 1, active + 1); render(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); active = Math.max(0, active - 1); render(); }
    else if (e.key === "Enter" && active >= 0 && shown[active]) { e.preventDefault(); choose(shown[active]); }
    else if (e.key === "Escape") close();
  });
  list.addEventListener("mousedown", function (e) {
    var item = e.target.closest(".ta-item");
    if (!item) return;
    e.preventDefault();
    choose(shown[Number(item.getAttribute("data-i"))]);
  });
  box.addEventListener("blur", function () { setTimeout(close, 120); });
  setState();
})();`;

export function contactsHtml(customerId: number, contacts: ContactRecord[]): string {
  const rows = contacts
    .map(
      (contact) => `<form method="post" action="/app/customers/${customerId}/contacts/${contact.id}" class="card grid">
        <div><label>Name</label><input name="name" value="${esc(contact.name)}" required></div>
        <div><label>Role</label><input name="role" value="${esc(contact.role ?? "")}"></div>
        <div><label>Phone</label><input name="phone" value="${esc(contact.phone ?? "")}"></div>
        <div><label>Mobile</label><input name="mobile" value="${esc(contact.mobile ?? "")}"></div>
        <div><label>Email</label><input name="email" type="email" value="${esc(contact.email ?? "")}"></div>
        <div class="check"><label><input type="checkbox" name="use_for_email" value="1" ${contact.use_for_email ? "checked" : ""}> Use for emailed quotes and reports</label></div>
        <div class="row"><button type="submit">Save contact</button>
          <button class="ghost" type="submit" formaction="/app/customers/${customerId}/contacts/${contact.id}/delete">Delete</button></div>
      </form>`,
    )
    .join("");
  return `<h2>Contacts</h2>
    ${rows || `<p class="muted">No extra contacts yet.</p>`}
    <form method="post" action="/app/customers/${customerId}/contacts" class="card grid">
      <div><label>Name</label><input name="name" required></div>
      <div><label>Role</label><input name="role"></div>
      <div><label>Phone</label><input name="phone"></div>
      <div><label>Mobile</label><input name="mobile"></div>
      <div><label>Email</label><input name="email" type="email"></div>
      <div class="check"><label><input type="checkbox" name="use_for_email" value="1"> Use for emailed quotes and reports</label></div>
      <div><button type="submit">Add contact</button></div>
    </form>`;
}

export function customerFieldsFromBody(body: Record<string, string>): { errors: string[]; values: Omit<JobDraft, "sell" | "ship" | "charge"> & { name: string } } | { errors: string[] } {
  const phone = phoneProblem(body.phone || "");
  const mobile = phoneProblem(body.mobile || "");
  const email = emailProblem(body.email || "");
  const errors = [phone, mobile, email].filter((item): item is string => !!item);
  const credit = (body.credit_limit || "").trim();
  if (credit && (optNumber(credit) == null || (optNumber(credit) ?? -1) < 0)) errors.push("Credit limit is a number, or blank.");
  if (!(body.name || "").trim()) errors.push("Customer name is required.");
  if (errors.length) return { errors };
  const salesperson = Number(body.salesperson_id);
  const classCodes = CLASS_OPTIONS.map(([code]) => code);
  return {
    errors: [],
    values: {
      name: body.name.trim(),
      customer_id: null,
      customer_name: body.name.trim(),
      customer_code: (body.customer_code || "").trim(),
      kind: body.kind === "company" ? "company" : "person",
      class_code: classCodes.includes(body.class_code as (typeof classCodes)[number]) ? body.class_code : "retail",
      main_contact: (body.main_contact || "").trim(),
      phone: (body.phone || "").trim(),
      mobile: (body.mobile || "").trim(),
      email: (body.email || "").trim(),
      customer_address: (body.address || body.customer_address || "").trim(),
      account_type: body.account_type === "account" ? "account" : "cash",
      credit_limit: optNumber(credit),
      tax_exempt: body.tax_exempt === "1",
      tax_exemption_code: (body.tax_exemption_code || "").trim(),
      salesperson_id: salesperson > 0 ? salesperson : null,
      customer_notes: (body.notes || "").trim(),
      title: "",
      job_type_code: "residential",
      status: "lead",
      lead_source: "",
      assignee_id: null,
      priority: "normal",
      tags: "",
      customer_ref: "",
      variation_code: "",
      region: "",
      comments: "",
      notes: "",
      site_address: "",
      access_notes: "",
      floor_level: "",
      substrate: "",
      fixing: "",
      consent: "",
      consent_number: "",
      styles: "",
      approx_metres: null,
      glass_spec: "",
      finish_colour: "",
      scope: "",
      enquiry_date: "",
      rfq_date: "",
      quote_date: "",
      quote_due: "",
      quote_closed: "",
      measure_date: "",
      install_date: "",
      lead_time_days: null,
      builder_name: "",
      architect_name: "",
      site_contact_name: "",
      site_contact_phone: "",
      site_contact_email: "",
    },
  };
}

export function customerFormHtml(action: string, customer: CustomerRecord | null, staff: StaffOption[]): string {
  const staffPairs: Array<[string, string]> = [["", "—"], ...staff.map((person) => [String(person.id), person.name] as [string, string])];
  return `<form method="post" action="${esc(action)}" class="card grid">
    ${field("Name", text("name", customer?.name ?? "", "required"))}
    ${field("Customer code", text("customer_code", customer?.code ?? "", 'readonly class="readonly" placeholder="Assigned automatically"'))}
    ${field("Company or person", `<select name="kind">${options([["person", "Person"], ["company", "Company"]], customer?.kind === "company" ? "company" : "person")}</select>`)}
    ${field("Class", `<select name="class_code">${options(CLASS_OPTIONS.map(([code, label]) => [code, label]), customer?.class_code || "retail")}</select>`)}
    ${field("Main contact", text("main_contact", customer?.main_contact ?? ""))}
    ${field("Phone", text("phone", customer?.phone ?? ""))}
    ${field("Mobile", text("mobile", customer?.mobile ?? ""))}
    ${field("Email", text("email", customer?.email ?? "", 'type="email"'))}
    ${field("Address", text("address", customer?.address ?? ""), true)}
    ${field("Account", `<select name="account_type">${options([["cash", "Cash"], ["account", "Account"]], customer?.account_type === "account" ? "account" : "cash")}</select>`)}
    ${field("Credit limit", text("credit_limit", customer?.credit_limit == null ? "" : String(customer.credit_limit)))}
    ${field("Default salesperson", `<select name="salesperson_id">${options(staffPairs, customer?.salesperson_id ? String(customer.salesperson_id) : "")}</select>`)}
    <div class="check"><label><input type="checkbox" name="tax_exempt" value="1" ${customer?.tax_exempt ? "checked" : ""}> Tax exempt</label></div>
    ${field("Exemption code", text("tax_exemption_code", customer?.tax_exemption_code ?? ""))}
    ${field("Notes", `<textarea name="notes">${esc(customer?.notes ?? "")}</textarea>`, true)}
    <div><button type="submit">${customer ? "Save customer" : "Create customer"}</button></div>
  </form>`;
}

export async function upsertCustomerRecord(
  db: D1Database,
  id: number | null,
  values: { name: string } & Partial<JobDraft>,
): Promise<{ id: number } | { error: string }> {
  const draft: JobDraft = {
    customer_id: id,
    customer_name: values.name,
    customer_code: values.customer_code || "",
    kind: values.kind === "company" ? "company" : "person",
    class_code: values.class_code || "retail",
    main_contact: values.main_contact || "",
    phone: values.phone || "",
    mobile: values.mobile || "",
    email: values.email || "",
    customer_address: values.customer_address || "",
    account_type: values.account_type === "account" ? "account" : "cash",
    credit_limit: values.credit_limit ?? null,
    tax_exempt: !!values.tax_exempt,
    tax_exemption_code: values.tax_exemption_code || "",
    salesperson_id: values.salesperson_id ?? null,
    customer_notes: values.customer_notes || "",
    title: "",
    job_type_code: "residential",
    status: "lead",
    lead_source: "",
    assignee_id: null,
    priority: "normal",
    tags: "",
    customer_ref: "",
    variation_code: "",
    region: "",
    comments: "",
    notes: "",
    site_address: "",
    access_notes: "",
    floor_level: "",
    substrate: "",
    fixing: "",
    consent: "",
    consent_number: "",
    styles: "",
    approx_metres: null,
    glass_spec: "",
    finish_colour: "",
    scope: "",
    enquiry_date: "",
    rfq_date: "",
    quote_date: "",
    quote_due: "",
    quote_closed: "",
    measure_date: "",
    install_date: "",
    lead_time_days: null,
    builder_name: "",
    architect_name: "",
    site_contact_name: "",
    site_contact_phone: "",
    site_contact_email: "",
    sell: { source: "customer", name: "", address: "", contact_name: "", phone: "", email: "" },
    ship: { source: "customer", name: "", address: "", contact_name: "", phone: "", email: "" },
    charge: { source: "customer", name: "", address: "", contact_name: "", phone: "", email: "" },
  };
  return saveCustomer(db, draft);
}

export { mapsUrl };
