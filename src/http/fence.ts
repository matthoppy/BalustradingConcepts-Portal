import {
  FENCE_COMPANIES,
  FENCE_RANGES,
  findRange,
  maxCentresMm,
  type BarrierLoad,
  type FenceInput,
  type FenceRangeDef,
  type FenceResult,
  type FenceUse,
  type PostFixing,
} from "../fence/engine";
import type { PricedQuote } from "../pricing";
import { esc, money } from "./html";

const USES: Array<[FenceUse, string]> = [
  ["boundary", "Boundary / privacy fence"],
  ["pool", "Pool fence (F9)"],
  ["balustrade", "Balustrade (F4, stops a fall)"],
];
const LOADS: Array<[BarrierLoad, string]> = [
  ["deck", "Deck or balcony (0.75 kN/m)"],
  ["path", "One house: path, stair or wall (0.35 kN/m)"],
];
const FIXINGS: Array<[PostFixing, string]> = [
  ["ground", "In the ground"],
  ["plate", "Base plated"],
];
/** Rows to type in. More show when a customer's design fills them: eight sides, each with a gate in it, is sixteen. */
const RUN_ROWS = 4;
const MAX_RUNS = 16;

function num(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return value !== undefined && value !== "" && Number.isFinite(n) ? n : fallback;
}

function pick<T extends string>(value: string | undefined, allowed: Array<[T, string]>, fallback: T): T {
  return allowed.some(([v]) => v === value) ? (value as T) : fallback;
}

export function parseFenceQuery(q: Record<string, string>): FenceInput & { company: string } {
  const runs = [];
  for (let i = 0; i < MAX_RUNS; i++) {
    const lengthMm = num(q[`len${i}`], 0);
    if (lengthMm > 0) runs.push({ lengthMm: Math.min(lengthMm, 200000) });
  }
  const company = (FENCE_COMPANIES as readonly string[]).includes(q.company) ? q.company : FENCE_COMPANIES[0];
  const ofCompany = FENCE_RANGES.filter((r) => r.company === company);
  const range = ofCompany.find((r) => r.id === q.range) ?? ofCompany[0];
  const asked = num(q.height, 1200);
  // Styles come in different heights, so changing style can leave a height it isn't made in.
  const heightMm = range.heights.includes(asked) ? asked : range.heights.includes(1200) ? 1200 : range.heights[0];
  return {
    company,
    rangeId: range.id,
    heightMm,
    use: pick(q.use, USES, "boundary"),
    load: pick(q.load, LOADS, "deck"),
    fixing: pick(q.fixing, FIXINGS, "ground"),
    runs,
    gates: Math.max(0, Math.min(20, Math.round(num(q.gates, 0)))),
    install: q.install === "1",
  };
}

function options(pairs: Array<[string, string]>, current: string): string {
  return pairs.map(([v, label]) => `<option value="${esc(v)}"${v === current ? " selected" : ""}>${esc(label)}</option>`).join("");
}

/** "1875", with "1150 plated" under it where base plated posts sit closer. */
function centresCell(range: FenceRangeDef, use: FenceUse, load: BarrierLoad, heightMm: number): string {
  const ground = maxCentresMm(range, use, load, heightMm, "ground");
  if (ground == null) return `<span class="muted">No</span>`;
  const plate = maxCentresMm(range, use, load, heightMm, "plate");
  if (use === "balustrade" && load === "deck" && range.plated?.deck) return `${ground} plated`;
  return plate != null && plate !== ground ? `${ground}<br>${plate} plated` : String(ground);
}

/** Why a height in the style isn't rated, for uses the style is otherwise good for. */
function heightGaps(range: FenceRangeDef): string[] {
  const missing = (use: FenceUse) => (range.uses.includes(use) ? range.heights.filter((h) => maxCentresMm(range, use, "path", h) == null) : []);
  const low = missing("pool").filter((h) => h < 1200);
  const pool = missing("pool").filter((h) => h >= 1200);
  const gaps = [];
  if (low.length) gaps.push(`${low.join(" and ")} is too low for a pool fence, which must be at least 1200 (NZBC F9).`);
  if (pool.length) gaps.push(`Not in Urban's ${range.basis ?? "PS1"} at ${pool.join(" or ")} high, so those are plain fences only.`);
  return gaps;
}

/** What the supplier's sheets say about the chosen style. `shown` is what the page has already warned about. */
function styleCard(range: FenceRangeDef, shown: string[]): string {
  const { spec, notRated } = range;
  if (!spec) return "";
  const codes = Object.entries(spec.panelCodes ?? {}).map(([h, code]) => `${h}: ${code}`).join(", ");
  const order = [codes, spec.codeNote].filter(Boolean).join(". ");
  const facts: Array<[string, string | undefined]> = [
    ["Infill", spec.infill],
    ["Colours", spec.colours],
    ["Posts", spec.posts],
    ["Gate", spec.gate],
    ["On a slope", spec.rake],
    ["Wind", spec.wind],
    ["Order codes", order],
    ["Check first", spec.check],
  ];
  const held = [notRated?.pool, notRated?.balustrade, notRated?.deck].filter((w): w is string => Boolean(w));
  const reasons = Array.from(new Set([...heightGaps(range), ...held.map((why) => `${range.name} ${why}.`)]))
    .filter((why) => !shown.includes(why))
    .map((why) => `<li>${esc(why)}</li>`)
    .join("");
  return `<section class="card">
    <h2>${esc(range.name)}</h2>
    <table class="tight"><tbody>${facts
      .filter(([, text]) => text)
      .map(([label, text]) => `<tr><th scope="row">${esc(label)}</th><td>${esc(text ?? "")}</td></tr>`)
      .join("")}</tbody></table>
    <h3>Furthest apart the posts can be, mm</h3>
    <table class="tight"><thead><tr><th>Height</th><th>Fence, in ground</th><th>Pool</th><th>Path, stair, wall at one house</th><th>Deck</th></tr></thead><tbody>${range.heights
      .map(
        (h) =>
          `<tr><td>${h}</td><td>${range.panelMm}</td><td>${centresCell(range, "pool", "path", h)}</td><td>${centresCell(range, "balustrade", "path", h)}</td><td>${centresCell(range, "balustrade", "deck", h)}</td></tr>`,
      )
      .join("")}</tbody></table>
    ${reasons ? `<ul>${reasons}</ul>` : ""}
  </section>`;
}

/** "PS1", "PS1, 1200 and 1500 only", "Data sheet, not decks", "Held back" or "No". */
function ratedLabel(range: FenceRangeDef, use: "pool" | "balustrade"): string {
  if (!range.uses.includes(use)) return range.notRated?.[use] ? "Held back" : "No";
  const heights = range.heights.filter((h) => maxCentresMm(range, use, "path", h) != null);
  const only = heights.length < range.heights.length ? `, ${heights.join(", ")} only` : "";
  const deck = use === "balustrade" ? (range.deckCentresMm == null ? ", not decks" : ", decks too") : "";
  return `${range.basis ?? "Yes"}${deck}${only}`;
}

/** The whole range at a glance. Only for suppliers whose sheets are entered as `spec`. */
function rangeTable(company: string, rangeId: string): string {
  const ranges = FENCE_RANGES.filter((r) => r.company === company && r.spec);
  if (!ranges.length) return "";
  return `<section class="card" id="range">
    <h2>${esc(company)} range</h2>
    <table class="tight"><thead><tr><th>Style and heights, mm</th><th>Pool</th><th>Balustrade</th></tr></thead><tbody>${ranges
      .map((r) => {
        const link = `/app/fencing?company=${encodeURIComponent(company)}&range=${encodeURIComponent(r.id)}`;
        const name = r.id === rangeId ? `<strong>${esc(r.name)}</strong>` : `<a href="${esc(link)}">${esc(r.name)}</a>`;
        return `<tr><td>${name}<br><small class="muted">${r.heights.join(", ")}</small></td><td>${ratedLabel(r, "pool")}</td><td>${ratedLabel(r, "balustrade")}</td></tr>`;
      })
      .join("")}</tbody></table>
    <p class="help">From Urban Group's brochure, spec sheets and PS1s, checked 24 December 2026. PS1 means we have the PS1 and its post centres. Data sheet means Urban gives post centres, but we don't have the PS1 yet. Held back means Urban lists it, but there is no PS1 or post centres we can build to. Tap a style to see why. Urban's number is <a href="tel:0800803326">0800 80 3326</a>.</p>
  </section>`;
}

/** Why a style can't be used here, and which of the same company's styles can. */
function refusal(range: FenceRangeDef, input: FenceInput, notes: string[]): string {
  const others = FENCE_RANGES.filter(
    (r) => r.company === range.company && r.heights.includes(input.heightMm) && maxCentresMm(r, input.use, input.load, input.heightMm, input.fixing) != null,
  ).map((r) => r.name);
  const instead = others.length ? `<p>${esc(range.company)} gives post centres for this at ${input.heightMm} mm in: ${esc(others.join(", "))}.</p>` : "";
  return `<div class="card warn"><strong>Not priced</strong><ul>${notes.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>${instead}</div>`;
}

/** Urban shows its guide prices to the public as 10% under to 15% over. Say so beside the total. */
function guideNote(company: string, priced: PricedQuote): string {
  const supply = priced.lines.filter((l) => l.category !== "labour").reduce((sum, l) => sum + l.cost, 0);
  if (company !== "Urban Group" || !supply) return "";
  const near = (n: number) => `$${(Math.round(n / 10) * 10).toLocaleString("en-NZ")}`;
  const gate = priced.lines.some((l) => l.line.code.endsWith("-GATE") && !l.missingPrice) ? " The gate price is for one 1 m wide." : "";
  return `<p class="placeholder"><strong>Guide only.</strong> Allow ${near(supply * 0.9)} to ${near(supply * 1.15)} excl. GST for Urban's part, and get their quote before this goes to a customer.${gate}</p>`;
}

const INTRO: Record<string, string> = {
  Boundaryline:
    "Boundaryline ranges. Post centres follow their PS1s; prices are Boundaryline's published supply-only retail prices (ex GST), sold at that price (no markup) until trade prices are entered. Install uses the installation labour rate.",
  "Urban Group":
    "Urban Group ranges. Prices are the guide prices on their website (ex GST): a rate per metre plus a fixed amount per job, with no markup. Urban doesn't say if they are supply only. Install uses our installation labour rate.",
};

export function fencePage(
  q: Record<string, string>,
  input: FenceInput & { company: string },
  result: FenceResult | null,
  priced: PricedQuote | null,
  showCost: boolean,
): string {
  const range = findRange(input.rangeId);
  const heights = range?.heights ?? [];
  const runRows = Array.from(
    { length: Math.max(RUN_ROWS, input.runs.length) },
    (_, i) =>
      `<tr><td>Run ${i + 1}</td><td><input name="len${i}" inputmode="numeric" size="8" value="${esc(q[`len${i}`] ?? (i === 0 ? "20000" : ""))}"></td></tr>`,
  ).join("");
  // Only ask what matters for the use that is picked.
  const only = (uses: FenceUse[]) => `data-uses="${uses.join(" ")}"${uses.includes(input.use) ? "" : " hidden"}`;
  const toggle = "this.form.querySelectorAll('[data-uses]').forEach(e=>{e.hidden=!e.dataset.uses.includes(this.value)})";
  // Set when it was opened from a job.
  const job = /^\d{1,9}$/.test(q.job ?? "") ? q.job! : "";
  const form = `<form method="get" class="card">${job ? `<input type="hidden" name="job" value="${job}">` : ""}
    <div class="grid">
      <div><label>Company</label><select name="company" onchange="this.form.range.value='';this.form.submit()">${options(
        FENCE_COMPANIES.map((c) => [c, c]),
        input.company,
      )}</select><p class="help">Unex balustrades are drawn in the <a href="/app/designer">Designer</a>.</p></div>
      <div><label>Style</label><select name="range" onchange="this.form.submit()">${options(
        FENCE_RANGES.filter((r) => r.company === input.company).map((r) => [r.id, r.name]),
        input.rangeId,
      )}</select></div>
      <div><label>Height, mm</label><select name="height">${options(heights.map((h) => [String(h), String(h)]), String(input.heightMm))}</select></div>
      <div><label>Use</label><select name="use" onchange="${toggle}">${options(USES, input.use)}</select></div>
      <div ${only(["balustrade"])}><label>As a balustrade, where?</label><select name="load">${options(LOADS, input.load)}</select></div>
      ${range?.plated ? `<div ${only(["pool", "balustrade"])}><label>Posts</label><select name="fixing">${options(FIXINGS, input.fixing ?? "ground")}</select><p class="help">Base plated posts go closer together.</p></div>` : ""}
      <div><label>Gates</label><input name="gates" inputmode="numeric" value="${esc(String(input.gates))}"></div>
      <div><div class="check"><label><input type="checkbox" name="install" value="1"${input.install ? " checked" : ""}> Supply and install</label></div><p class="help">Install minutes are placeholders.</p></div>
    </div>
    <table style="margin-top:.8rem"><thead><tr><th></th><th>Straight run length, mm</th></tr></thead><tbody>${runRows}</tbody></table>
    <p class="help">Leave gate openings out. Enter the fence each side of a gate as its own run, so the gate posts are counted.</p>
    <p><button type="submit">Price it</button></p>
  </form>`;
  const table = rangeTable(input.company, input.rangeId);
  const intro = `<h1>Fence calculator</h1>${job ? `<p><a href="/app/jobs/${job}">Back to the job</a></p>` : ""}
    <p class="muted">${esc(INTRO[input.company] ?? "")}${table ? ` <a href="#range">See the whole range</a>.` : ""}</p>`;
  const about = (range ? styleCard(range, result?.warnings ?? []) : "") + table;
  if (!result) return intro + form + about;

  const notes = [...result.warnings];
  if (range && q.height && Number(q.height) !== input.heightMm)
    notes.unshift(`${range.name} doesn't come in ${q.height} mm, so this is for ${input.heightMm} mm.`);
  const warnings = notes.length
    ? `<div class="card"><strong>Check</strong><ul>${notes.map((w) => `<li>${esc(w)}</li>`).join("")}</ul></div>`
    : "";
  if (range && result.centresMm == null) return intro + form + refusal(range, input, notes) + about;
  if (!priced || !result.lines.length) return intro + form + warnings + about;

  const missing = priced.lines.filter((l) => l.missingPrice);
  // At cost there is nothing to compare, and one price column leaves room for the part names on a phone.
  const atCost = priced.lines.every((l) => l.cost === l.sell);
  const costColumn = showCost && !atCost;
  const rows = priced.lines
    .map((p) => {
      const l = p.line;
      return `<tr><td>${esc(l.description)}<br><small class="muted">${esc(l.code)}</small></td><td style="white-space:nowrap">${l.qty} ${esc(l.unit)}</td>
        ${costColumn ? `<td>${p.missingPrice ? "no price" : money(p.cost)}</td>` : ""}<td>${p.missingPrice ? "no price" : money(p.sell)}</td></tr>`;
    })
    .join("");
  return `${intro}${form}${warnings}
    <section class="card">
      <p><strong>${result.bays}</strong> bays · <strong>${result.posts}</strong> posts at max ${result.centresMm} mm centres${result.plated ? ", base plated" : ""}</p>
      <table class="tight"><thead><tr><th>Part</th><th>Qty</th>${costColumn ? "<th>Cost</th>" : ""}<th>${showCost && atCost ? "Sell, at cost" : "Sell"}</th></tr></thead><tbody>${rows}</tbody></table>
      ${missing.length && missing.length < priced.lines.length ? `<p class="muted">No price yet for: ${missing.map((l) => esc(l.line.code)).join(", ")}. The total leaves these out.</p>` : ""}
      ${missing.length === priced.lines.length ? "<p><strong>No total yet.</strong> Nothing here has a price.</p>" : `<p>${missing.length ? "Priced lines only: " : ""}Excl. GST <strong>${money(priced.nett)}</strong> · GST ${money(priced.gst)} · Total <strong>${money(priced.total)}</strong>${showCost ? ` · Cost ${money(priced.cost)}` : ""}</p>`}
      ${guideNote(input.company, priced)}
    </section>${about}`;
}
