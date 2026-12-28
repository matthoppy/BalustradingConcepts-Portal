/**
 * Designs customers send from the balustrade and fence designer, in SetOut or on the website.
 *
 * Either one posts it to /api/designs. It becomes a lead with the customer's details, a draft quote with
 * the runs already in it, and the customer's picture. The sizes are never typed twice, and never trusted
 * for cutting: the job says they are the customer's own.
 */
import { listed, planFromDesign, readCustomerDesign, systemCodesFor, type CustomerDesign, type DesignPlan, type SetOutFigures, type SideUsed } from "../designer/customer-design";
import type { SystemDef } from "../designer/types";
import { loadSettings, loadSystem } from "./calc";
import { many, manyOrEmpty, nextNumber, one, run } from "./db";
import { esc } from "./html";
import { createLead, type LeadInput } from "./leads";

/** The pictures and photos of one design. SetOut takes up to 30 MB of them. */
export const MAX_DESIGN_BYTES = 40 * 1024 * 1024;
const MAX_PAYLOAD = 200_000;
const MAX_FILES = 16;
const MAX_FILE_BYTES = 15 * 1024 * 1024;
const IMAGES = ["image/jpeg", "image/png", "image/webp"];

export interface DesignIntake {
  /** The job or enquiry where it came from, and the design on it. A job in SetOut can have more than one. */
  externalJobId: string;
  externalId: string;
  revision: number;
  reference: string;
  from: "SetOut" | "Website";
  /** The same job where it came from. */
  url: string;
  customer: { name: string; email: string; phone: string; address: string; postcode: string };
  notes: string;
  siteMeasure: boolean;
  /** "Ascot balustrade". */
  name: string;
  document: unknown;
  figures: SetOutFigures;
  /** What the customer chose, a line each. */
  summary: Array<[string, string]>;
  /** How their picture was set out, and what SetOut flagged. */
  setOut: string[];
  warnings: string[];
}

/** What is kept with the design. Who sent it is on the customer. */
type StoredDesign = Pick<DesignIntake, "from" | "notes" | "siteMeasure" | "name" | "document" | "figures" | "summary" | "setOut" | "warnings">;

/** The plan as it was put on the job, with the run each part became. */
interface StoredPlan extends Omit<DesignPlan, "runs"> {
  runs: Array<{ itemId: number; name: string; sides: SideUsed[] }>;
  /** How a plan kept these before a design could have more than one style. */
  fence?: Record<string, string>;
  stairsLeftOut?: boolean;
}

// ---------------------------------------------------------------------------
// Reading what was sent
// ---------------------------------------------------------------------------

type Loose = Record<string, unknown>;
const isObject = (v: unknown): v is Loose => typeof v === "object" && v !== null && !Array.isArray(v);
const clip = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
const mm = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 200_000 ? v : undefined);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v.slice(0, 60) : []);
const lines = (v: unknown): string[] => list(v).map((line) => clip(line, 600)).filter(Boolean);

function link(v: unknown): string {
  const text = clip(v, 500);
  return /^https:\/\/[^\s"'<>]+$/.test(text) ? text : "";
}

function readFigures(v: unknown): SetOutFigures {
  if (!isObject(v)) return {};
  const gates = list(v.gates).flatMap((gate) => {
    if (!isObject(gate)) return [];
    const [side, leftMm, gateMm, rightMm] = [mm(gate.side), mm(gate.leftMm), mm(gate.gateMm), mm(gate.rightMm)];
    return side === undefined || leftMm === undefined || gateMm === undefined || rightMm === undefined ? [] : [{ side, leftMm, gateMm, rightMm }];
  });
  // One for each side, in order.
  const styles = list(v.styles).flatMap((style, i) => (isObject(style) ? [{ side: mm(style.side) ?? i, name: clip(style.name, 80) || undefined, mostMm: mm(style.mostMm) || undefined, lineInMm: mm(style.lineInMm) || undefined, postMm: mm(style.postMm) || undefined }] : []));
  return { mostMm: mm(v.mostMm) || undefined, lineInMm: mm(v.lineInMm) || undefined, gates, panels: list(v.panels).map((n) => mm(n) ?? 0), ...(styles.length ? { styles } : {}) };
}

export function readDesignIntake(raw: string): DesignIntake | null {
  if (!raw || raw.length > MAX_PAYLOAD) return null;
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObject(body) || !isObject(body.customer) || !isObject(body.document)) return null;
  const { customer } = body;
  const intake: DesignIntake = {
    externalJobId: clip(body.job, 80),
    externalId: clip(body.id, 80),
    revision: typeof body.revision === "number" && Number.isInteger(body.revision) && body.revision > 0 ? body.revision : 1,
    reference: clip(body.reference, 40),
    from: body.from === "website" ? "Website" : "SetOut",
    url: link(body.url),
    customer: {
      name: clip(customer.name, 200),
      email: clip(customer.email, 200),
      phone: clip(customer.phone, 60),
      address: clip(customer.address, 300),
      postcode: clip(customer.postcode, 20),
    },
    notes: clip(body.notes, 6000),
    siteMeasure: body.siteMeasure === true,
    name: clip(body.name, 120) || "Online design",
    document: body.document,
    figures: readFigures(body.figures),
    summary: list(body.summary).flatMap((row): Array<[string, string]> => (Array.isArray(row) && clip(row[0], 80) ? [[clip(row[0], 80), clip(row[1], 600)]] : [])),
    setOut: lines(body.setOut),
    warnings: lines(body.warnings),
  };
  const { name, email, phone } = intake.customer;
  if (!intake.externalJobId || !intake.externalId || !name || (!email && !phone)) return null;
  if (email && !/^[^\s@]+@[^\s@]+$/.test(email)) return null;
  return intake;
}

// ---------------------------------------------------------------------------
// Making the job
// ---------------------------------------------------------------------------

export type SavedDesign =
  /** `versionId` is the draft quote to work out, when there are runs. */
  | { state: "made" | "had"; designId: number; jobId: number; number: string; versionId: number | null; filesKept: number }
  /** The same design is being saved right now. */
  | { state: "busy" };

interface DesignRow {
  id: number;
  job_id: number | null;
  version_id: number | null;
  files_kept: number;
  /** The job has been made and filled in. */
  done: number;
}

/** Puts a name on the design before anything is made from it, so one sent twice makes one job. */
async function claim(db: D1Database, intake: DesignIntake, stored: StoredDesign): Promise<{ mine: boolean; row: DesignRow }> {
  const added = await db
    .prepare("INSERT INTO job_designs (external_job_id, external_id, revision, reference, url, payload_json) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (external_id, revision) DO NOTHING")
    .bind(intake.externalJobId, intake.externalId, intake.revision, intake.reference || null, intake.url || null, JSON.stringify(stored))
    .run();
  const row = await one<DesignRow>(db, "SELECT id, job_id, version_id, files_kept, plan_json IS NOT NULL AS done FROM job_designs WHERE external_id = ? AND revision = ?", intake.externalId, intake.revision);
  if (!row) throw new Error("The design was not saved.");
  if (added.meta.changes > 0) return { mine: true, row };
  if (row.done) return { mine: false, row };
  // An earlier try stopped part way. Take it over once it has had time to finish.
  const taken = await db
    .prepare("UPDATE job_designs SET received_at = datetime('now') WHERE id = ? AND plan_json IS NULL AND received_at <= datetime('now', '-2 minutes')")
    .bind(row.id)
    .run();
  return { mine: taken.meta.changes > 0, row };
}

const jobNumber = async (db: D1Database, jobId: number) => (await one<{ number: string }>(db, "SELECT number FROM jobs WHERE id = ?", jobId))?.number ?? "";

/** What the design already says about the job, for the job form. */
async function fillJob(db: D1Database, jobId: number, design: CustomerDesign, summary: Array<[string, string]>, name: string): Promise<void> {
  const metres = design.sides.reduce((sum, side) => sum + side.lengthMm, 0) / 1000;
  const substrate = design.surface === "concrete" || design.surface === "timber" ? design.surface : null;
  await run(
    db,
    "UPDATE jobs SET styles = ?, approx_metres = ?, finish_colour = ?, glass_spec = ?, substrate = ?, fixing = ? WHERE id = ?",
    name,
    Math.round(metres * 100) / 100,
    design.colour || null,
    summary.find(([label]) => label === "Glass")?.[1] || null,
    substrate,
    design.surface === "lawn" ? null : design.fixing === "side" ? "face fix" : "top fix",
    jobId,
  );
}

function jobTypeFor(design: CustomerDesign | null): string {
  if (design?.project === "pool") return "pool";
  // Extreme is made for crowds, so the job is checked as a commercial one.
  return design && systemCodesFor(design).some((code) => code.startsWith("extreme")) ? "commercial" : "residential";
}

/** The draft quote with a run for each part of the design. Prices are worked out after. */
async function addQuote(db: D1Database, jobId: number, plan: DesignPlan, optionName: string | null): Promise<{ versionId: number; runs: StoredPlan["runs"] }> {
  const settings = await loadSettings(db);
  const number = await nextNumber(db, "quote_counter", "Q-");
  const quoteId = await run(db, "INSERT INTO quotes (job_id, number, option_name) VALUES (?, ?, ?)", jobId, number, optionName);
  const versionId = await run(db, "INSERT INTO quote_versions (quote_id, version_no, status, valid_days) VALUES (?, 1, 'draft', ?)", quoteId, settings.quote_valid_days);
  const runs: StoredPlan["runs"] = [];
  for (const [i, part] of plan.runs.entries()) {
    const itemId = await run(
      db,
      "INSERT INTO quote_items (version_id, sort_order, system_code, description, input_json) VALUES (?, ?, ?, ?, ?)",
      versionId,
      i + 1,
      part.system,
      part.name,
      JSON.stringify(part.input),
    );
    runs.push({ itemId, name: part.name, sides: part.sides });
  }
  return { versionId, runs };
}

async function makePlan(db: D1Database, design: CustomerDesign | null, figures: SetOutFigures): Promise<DesignPlan> {
  const byHand = (why: string): DesignPlan => ({ runs: [], byHand: [why], assumed: [] });
  if (!design) return byHand("The Portal couldn't read this design, so there are no runs. Work from the customer's picture and the sizes under it.");
  try {
    const systems = new Map<string, SystemDef>();
    for (const code of systemCodesFor(design)) systems.set(code, await loadSystem(db, code));
    return planFromDesign(design, figures, (code) => systems.get(code));
  } catch (error) {
    // The job matters more than the runs.
    console.error(JSON.stringify({ message: "customer design not set out", error: error instanceof Error ? error.message : String(error) }));
    return byHand("The Portal couldn't set this one out, so there are no runs. Work it out from the customer's sizes.");
  }
}

/** Makes the job, or finds the one already made. A changed design, or another one, goes on the same job as another quote. */
export async function saveDesign(db: D1Database, intake: DesignIntake): Promise<SavedDesign> {
  const { from, notes, siteMeasure, name, document, figures, summary, setOut, warnings, customer } = intake;
  const { mine, row } = await claim(db, intake, { from, notes, siteMeasure, name, document, figures, summary, setOut, warnings });
  if (!mine) {
    if (!row.done || !row.job_id) return { state: "busy" };
    return { state: "had", designId: row.id, jobId: row.job_id, number: await jobNumber(db, row.job_id), versionId: row.version_id, filesKept: row.files_kept };
  }

  const design = readCustomerDesign(document);
  const plan = await makePlan(db, design, figures);
  const earlier = await one<{ job_id: number; status: string; same: number }>(
    db,
    `SELECT d.job_id, j.status, (d.external_id = ?) AS same FROM job_designs d JOIN jobs j ON j.id = d.job_id
     WHERE d.external_job_id = ? AND d.id <> ? ORDER BY same DESC, d.id LIMIT 1`,
    intake.externalId,
    intake.externalJobId,
    row.id,
  );
  let jobId = earlier?.job_id ?? row.job_id ?? 0;
  if (!jobId) {
    const lead: LeadInput = {
      name: customer.name,
      email: customer.email,
      phone: customer.phone,
      address: customer.address,
      suburb: customer.postcode,
      message: [`Sent from the online designer${intake.reference ? `, ${intake.reference}` : ""}.`, siteMeasure ? "They asked for a site measure." : "", notes].filter(Boolean).join("\n\n"),
      product: name,
      source: from === "SetOut" ? "setout" : "online-designer",
      pageUrl: "",
      jobType: jobTypeFor(design),
    };
    jobId = await createLead(db, lead);
    await run(db, "UPDATE job_designs SET job_id = ? WHERE id = ?", jobId, row.id);
    if (design) await fillJob(db, jobId, design, summary, name);
  }

  const quote = plan.runs.length ? await addQuote(db, jobId, plan, !earlier ? null : earlier.same ? `Changed design ${intake.revision}` : name) : null;
  const stored: StoredPlan = { ...plan, runs: quote?.runs ?? [] };
  await run(db, "UPDATE job_designs SET job_id = ?, version_id = ?, plan_json = ? WHERE id = ?", jobId, quote?.versionId ?? null, JSON.stringify(stored), row.id);
  if (earlier) {
    await run(
      db,
      "INSERT INTO job_events (job_id, status, note, actor_name) VALUES (?, ?, ?, ?)",
      jobId,
      earlier.status,
      `${earlier.same ? "The design was changed and sent again" : "Another design was sent"}${intake.reference ? `, ${intake.reference}` : ""}.${quote ? " It is a new quote. The earlier quotes are as they were." : ""}`,
      from,
    );
  }
  return { state: "made", designId: row.id, jobId, number: await jobNumber(db, jobId), versionId: quote?.versionId ?? null, filesKept: 0 };
}

/** Keeps the picture and photos. One that won't store never loses the job. */
export async function storeDesignFiles(env: Env, saved: Extract<SavedDesign, { designId: number }>, pictures: File[], photos: File[]): Promise<number> {
  const bucket = env.FILES;
  if (!bucket) return 0;
  let kept = 0;
  let picture: number | null = null;
  const files = [...pictures.map((file) => ({ file, drawn: true })), ...photos.map((file) => ({ file, drawn: false }))];
  for (const { file, drawn } of files.filter(({ file }) => file.size > 0 && file.size <= MAX_FILE_BYTES && IMAGES.includes(file.type)).slice(0, MAX_FILES)) {
    const name = drawn ? `customer-${file.name}` : file.name;
    const safe = name.replace(/[^\w.\-]+/g, "_").slice(0, 80) || "picture";
    const key = `jobs/${saved.jobId}/${crypto.randomUUID()}-${safe}`;
    try {
      await bucket.put(key, await file.arrayBuffer(), { httpMetadata: { contentType: file.type } });
      const id = await run(env.DB, "INSERT INTO job_files (job_id, r2_key, filename, content_type, size_bytes) VALUES (?, ?, ?, ?, ?)", saved.jobId, key, safe, file.type, file.size);
      if (drawn) picture ??= id;
      kept += 1;
    } catch (error) {
      console.error(JSON.stringify({ message: "design file not stored", job: saved.jobId, error: error instanceof Error ? error.message : String(error) }));
    }
  }
  if (kept) await run(env.DB, "UPDATE job_designs SET files_kept = ?, picture_file_id = ? WHERE id = ?", kept, picture, saved.designId);
  return kept;
}

// ---------------------------------------------------------------------------
// On the job page
// ---------------------------------------------------------------------------

const shownMm = (length: number) => `<span class="mm">${Math.round(length).toLocaleString("en-NZ").replaceAll(",", " ")}</span>`;
/** SQLite keeps UTC. The office reads it in NZ time. */
const nzTime = (utc: string) => new Date(`${utc.replace(" ", "T")}Z`).toLocaleString("en-NZ", { timeZone: "Pacific/Auckland", day: "2-digit", month: "2-digit", year: "numeric", hour: "numeric", minute: "2-digit" });
const bullets = (items: string[]) => `<ul>${items.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>`;

const under = (html: string) => `<br><small class="muted">${html}</small>`;

function sideRows(sides: SideUsed[]): string {
  return sides
    .map((side) => {
      const differs = side.shownPanels !== undefined && side.panels !== undefined && side.shownPanels !== side.panels;
      const count = side.panels === undefined ? "" : `<span class="mm">${differs ? `<strong>${side.panels}</strong>` : side.panels}${side.eachSide ? " each side" : ""}</span>`;
      const small = [side.centresMm ? `${side.centresMm} centres` : "", differs ? `${side.shownPanels} in their picture` : ""].filter(Boolean);
      const panels = `${count}${small.map((text) => under(esc(text))).join("")}`;
      return `<tr><td><span class="mm">${esc(side.label)}</span>${side.part ? under(`${side.part} of the gate`) : ""}</td><td>${side.typed ? `<span class="mm">${esc(side.typed)}</span>` : shownMm(side.typedMm)}${side.ofMm ? under(`of ${shownMm(side.ofMm)}`) : ""}</td><td>${shownMm(side.runMm)}${under(esc(side.why))}</td><td>${panels}</td></tr>`;
    })
    .join("");
}

interface CardRow {
  id: number;
  external_id: string;
  reference: string | null;
  revision: number;
  url: string | null;
  version_id: number | null;
  picture_file_id: number | null;
  payload_json: string;
  plan_json: string | null;
  received_at: string;
}

/** What a changed design says now, and what it said before. */
function changedHtml(now: StoredDesign, before: StoredDesign, quoted: boolean): string {
  const rows = (design: StoredDesign) => new Map(design.summary);
  const [is, was] = [rows(now), rows(before)];
  const labels = [...new Set([...is.keys(), ...was.keys()])].filter((label) => is.get(label) !== was.get(label));
  const items = labels.map((label) => `${label}: ${is.get(label) ?? "none"}. It was ${was.get(label) ?? "none"}.`);
  return `<p><strong>What changed</strong></p>${items.length ? bullets(items) : "<p>Nothing in the list below. Compare the two pictures.</p>"}<p class="muted">${quoted ? "This change has its own draft quote. " : ""}Any earlier quotes are as they were.</p>`;
}

function designCard(jobId: number, row: CardRow, previous: CardRow | undefined, latest: boolean, items: Set<number>): string {
  const sent = JSON.parse(row.payload_json) as StoredDesign;
  const plan = (row.plan_json ? JSON.parse(row.plan_json) : { runs: [], byHand: [], assumed: [] }) as StoredPlan;
  const picture = row.picture_file_id ? `/app/jobs/${jobId}/files/${row.picture_file_id}` : "";
  const more = plan.runs.flatMap((part) => part.sides.filter((side) => side.shownPanels !== undefined && side.panels !== side.shownPanels).map((side) => side.label));
  const runs = plan.runs
    .map((part) => {
      const href = `/app/jobs/${jobId}/quotes/${row.version_id}/items/${part.itemId}`;
      return `<h3>${esc(part.name)}${items.has(part.itemId) ? "" : ` <span class="muted">(taken off the quote)</span>`}</h3>
      <table class="tight sides"><thead><tr><th>Side</th><th>Their size</th><th>In the run</th><th>Panels</th></tr></thead><tbody>${sideRows(part.sides)}</tbody></table>
      ${items.has(part.itemId) ? `<p><a class="button ghost" href="${href}">Open this run</a></p>` : ""}`;
    })
    .join("");
  const fences = plan.fences ?? (plan.fence ? [{ name: "", params: plan.fence }] : []);
  const fence = fences.length
    ? `${fences
        .map(({ name, params }) => `${plan.sides ? `<h3>${esc(name)}</h3>` : ""}<p><a class="button" href="/app/fencing?${esc(new URLSearchParams({ ...params, job: String(jobId) }).toString())}">Open the fence calculator</a></p><p class="muted">Filled in: ${esc(fenceFilledIn(params))}.</p>`)
        .join("")}<p class="muted">${plan.runs.length ? "These sides are priced there, so they are not on the draft quote." : "Fences are priced there, so there is no draft quote."}</p>`
    : "";
  const chosen = plan.sides
    ? `<h3>Style on each side</h3><table class="tight sides"><thead><tr><th>Side</th><th>Style</th><th>Their size</th></tr></thead><tbody>${plan.sides
        .map((side) => `<tr><td class="mm">${esc(side.label)}</td><td>${esc(side.style)}</td><td>${shownMm(side.lengthMm)}${side.gate ? under(`Gate ${esc(side.gate)}`) : ""}</td></tr>`)
        .join("")}</tbody></table>`
    : "";
  const sort = [
    ...sent.warnings,
    ...plan.byHand,
    ...(more.length ? [`${more.join(", ")}: not the same number of panels as the customer's picture. The post spacing here is the one to use.`] : []),
  ];
  const leftOut = plan.leftOut ?? (plan.stairsLeftOut ? ["the stairs"] : []);
  const guide = plan.runs.length ? ` Then put the measured sizes in the runs${fences.length ? " and the fence calculator" : ""} below. Until that is done the price on this job is a guide.${leftOut.length ? ` Not in that price: ${leftOut.join(" and ")}.` : ""}` : "";
  const body = `<div class="warn">These sizes are from the customer's design, in mm. Measure on site before anything is ordered or cut.${guide}</div>
    ${sent.siteMeasure ? "<p><strong>They asked for a site measure.</strong></p>" : ""}
    ${previous ? changedHtml(sent, JSON.parse(previous.payload_json) as StoredDesign, row.version_id !== null) : ""}
    <div class="customer-design">
      ${picture ? `<a class="customer-picture" href="${picture}"><img src="${picture}" alt="The customer's picture of their design" loading="lazy"></a>` : ""}
      <div>
        <table class="tight sides"><tbody>${sent.summary.map(([label, value]) => `<tr><th scope="row">${esc(label)}</th><td>${esc(value)}</td></tr>`).join("")}</tbody></table>
        ${sent.notes ? `<p><strong>They said:</strong> ${esc(sent.notes).replaceAll("\n", "<br>")}</p>` : ""}
      </div>
    </div>
    ${chosen}
    ${sort.length ? `<h3>To sort out</h3>${bullets(sort)}` : ""}
    ${runs}${fence}
    ${plan.assumed.length ? `<h3>Assumed, so confirm on site</h3>${bullets(plan.assumed)}` : ""}
    ${sent.setOut.length ? `<details><summary>How their picture was set out</summary>${bullets(sent.setOut)}</details>` : ""}`;
  const from = [row.reference ? `${sent.from} ${row.reference}` : sent.from, row.revision > 1 ? `version ${row.revision}` : "", nzTime(row.received_at)].filter(Boolean).map(esc).join(" · ");
  const foot = `<p class="muted">${from}${row.url ? ` · <a href="${esc(row.url)}" rel="noreferrer">Open it ${sent.from === "SetOut" ? "in SetOut" : "on the website dashboard"}</a>` : ""}</p>`;
  return latest
    ? `<section class="card" aria-label="Customer's design"><h2 style="margin-top:0">Customer's design · ${esc(sent.name)}</h2>${foot}${body}</section>`
    : `<details class="card"><summary>Earlier design · ${from}</summary>${body}</details>`;
}

/** "1200 high, 1 gate, and their lengths of 3550 and 3550". */
function fenceFilledIn(params: Record<string, string>): string {
  const lengths = Object.entries(params).flatMap(([key, value]) => (/^len\d+$/.test(key) ? [value] : []));
  const gates = Number(params.gates ?? 0);
  return `${params.height} high, ${gates ? `${gates} gate${gates > 1 ? "s" : ""}` : "no gate"}, and their length${lengths.length > 1 ? "s" : ""} of ${listed(lengths)}`;
}

const CARD_CSS = `<style>
  .customer-design { display:grid; grid-template-columns:minmax(0,1.2fr) minmax(0,1fr); gap:1rem; align-items:start; }
  .customer-picture { display:block; max-width:560px; }
  .customer-picture img { display:block; width:100%; height:auto; border:1px solid var(--line); border-radius:8px; background:#fff; }
  .mm { white-space:nowrap; }
  /* These fit a phone, so they fill it instead of scrolling sideways. */
  table.sides { display:table; }
  @media (max-width:900px) { .customer-design { grid-template-columns:minmax(0,1fr); } }
</style>`;

/** The customer's design, for the office. As it stands now is open, and what it was before is folded away. */
export async function customerDesignHtml(db: D1Database, jobId: number): Promise<string> {
  const rows = await manyOrEmpty<CardRow>(
    db,
    "SELECT id, external_id, reference, revision, url, version_id, picture_file_id, payload_json, plan_json, received_at FROM job_designs WHERE job_id = ? ORDER BY revision DESC, id",
    jobId,
  );
  if (!rows.length) return "";
  const items = await many<{ id: number }>(
    db,
    "SELECT i.id FROM quote_items i JOIN quote_versions v ON v.id = i.version_id JOIN quotes q ON q.id = v.quote_id WHERE q.job_id = ?",
    jobId,
  );
  const live = new Set(items.map((item) => item.id));
  const current = rows.filter((row, i) => rows.findIndex((other) => other.external_id === row.external_id) === i);
  const before = rows.filter((row) => !current.includes(row));
  // Newest first, so the next row for the same design is the one it was changed from.
  const card = (row: CardRow, latest: boolean) => designCard(jobId, row, rows.slice(rows.indexOf(row) + 1).find((other) => other.external_id === row.external_id), latest, live);
  return CARD_CSS + [...current.map((row) => card(row, true)), ...before.map((row) => card(row, false))].join("");
}
