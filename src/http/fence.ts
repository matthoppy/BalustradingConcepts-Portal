import { FENCE_COMPANIES, FENCE_RANGES, type BarrierLoad, type FenceInput, type FenceResult, type FenceUse } from "../fence/engine";
import type { PricedQuote } from "../pricing";
import { esc, money } from "./html";

const USES: Array<[FenceUse, string]> = [
  ["boundary", "Boundary / privacy fence"],
  ["pool", "Pool fence (F9)"],
  ["balustrade", "Balustrade (F4, stops a fall)"],
];
const LOADS: Array<[BarrierLoad, string]> = [
  ["deck", "Deck or balcony (0.75 kN/m)"],
  ["path", "Path, stair, retaining wall (0.35 kN/m)"],
];
const RUN_ROWS = 4;

function num(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return value !== undefined && value !== "" && Number.isFinite(n) ? n : fallback;
}

function pick<T extends string>(value: string | undefined, allowed: Array<[T, string]>, fallback: T): T {
  return allowed.some(([v]) => v === value) ? (value as T) : fallback;
}

export function parseFenceQuery(q: Record<string, string>): FenceInput & { company: string } {
  const runs = [];
  for (let i = 0; i < RUN_ROWS; i++) {
    const lengthMm = num(q[`len${i}`], 0);
    if (lengthMm > 0) runs.push({ lengthMm: Math.min(lengthMm, 200000) });
  }
  const company = (FENCE_COMPANIES as readonly string[]).includes(q.company) ? q.company : FENCE_COMPANIES[0];
  const ofCompany = FENCE_RANGES.filter((r) => r.company === company);
  const rangeId = ofCompany.some((r) => r.id === q.range) ? q.range : ofCompany[0].id;
  return {
    company,
    rangeId,
    heightMm: num(q.height, 1200),
    use: pick(q.use, USES, "boundary"),
    load: pick(q.load, LOADS, "deck"),
    runs,
    gates: Math.max(0, Math.min(20, Math.round(num(q.gates, 0)))),
    install: q.install === "1",
  };
}

function options(pairs: Array<[string, string]>, current: string): string {
  return pairs.map(([v, label]) => `<option value="${esc(v)}"${v === current ? " selected" : ""}>${esc(label)}</option>`).join("");
}

export function fencePage(
  q: Record<string, string>,
  input: FenceInput & { company: string },
  result: FenceResult | null,
  priced: PricedQuote | null,
  showCost: boolean,
): string {
  const heights = Array.from(new Set(FENCE_RANGES.flatMap((r) => r.heights))).sort((a, b) => a - b);
  const runRows = Array.from(
    { length: RUN_ROWS },
    (_, i) =>
      `<tr><td>Run ${i + 1}</td><td><input name="len${i}" inputmode="numeric" size="8" value="${esc(q[`len${i}`] ?? (i === 0 ? "20000" : ""))}"></td></tr>`,
  ).join("");
  const form = `<form method="get" class="card">
    <div class="grid">
      <div><label>Company</label><select name="company" onchange="this.form.range.value='';this.form.submit()">${options(
        FENCE_COMPANIES.map((c) => [c, c]),
        input.company,
      )}</select><p class="help">Unex balustrades are drawn in the <a href="/app/designer">Designer</a>.</p></div>
      <div><label>Style</label><select name="range">${options(
        FENCE_RANGES.filter((r) => r.company === input.company).map((r) => [r.id, r.name]),
        input.rangeId,
      )}</select></div>
      <div><label>Height, mm</label><select name="height">${options(heights.map((h) => [String(h), String(h)]), String(input.heightMm))}</select></div>
      <div><label>Use</label><select name="use">${options(USES, input.use)}</select></div>
      <div><label>As a balustrade, where?</label><select name="load">${options(LOADS, input.load)}</select></div>
      <div><label>Gates</label><input name="gates" inputmode="numeric" value="${esc(String(input.gates))}"></div>
      <div><label><input type="checkbox" name="install" value="1"${input.install ? " checked" : ""}> Supply and install</label><p class="help">Install minutes are placeholders.</p></div>
    </div>
    <table><thead><tr><th></th><th>Straight run length, mm</th></tr></thead><tbody>${runRows}</tbody></table>
    <p><button type="submit">Price it</button></p>
  </form>`;
  const intro = `<h1>Fence calculator</h1>
    <p class="muted">Boundaryline ranges. Post centres follow their PS1s; prices are Boundaryline's published supply-only retail prices (ex GST), sold at that price (no markup) until trade prices are entered. Install uses the installation labour rate.</p>`;
  if (!result) return intro + form;

  const warnings = result.warnings.length
    ? `<div class="card"><strong>Check</strong><ul>${result.warnings.map((w) => `<li>${esc(w)}</li>`).join("")}</ul></div>`
    : "";
  if (!priced || !result.lines.length) return intro + form + warnings;

  const missing = priced.lines.filter((l) => l.missingPrice);
  const rows = priced.lines
    .map((p) => {
      const l = p.line;
      return `<tr><td>${esc(l.code)}</td><td>${esc(l.description)}</td><td>${l.qty} ${esc(l.unit)}</td>
        ${showCost ? `<td>${p.missingPrice ? "missing" : money(p.cost)}</td>` : ""}<td>${p.missingPrice ? "missing" : money(p.sell)}</td></tr>`;
    })
    .join("");
  return `${intro}${form}${warnings}
    <section class="card">
      <p><strong>${result.bays}</strong> bays · <strong>${result.posts}</strong> posts at max ${result.centresMm} mm centres</p>
      <table><thead><tr><th>Code</th><th>Part</th><th>Qty</th>${showCost ? "<th>Cost</th>" : ""}<th>Sell</th></tr></thead><tbody>${rows}</tbody></table>
      ${missing.length ? `<p class="muted">No price yet for: ${missing.map((l) => esc(l.line.code)).join(", ")}. The total leaves these out.</p>` : ""}
      <p>Excl. GST <strong>${money(priced.nett)}</strong> · GST ${money(priced.gst)} · Total <strong>${money(priced.total)}</strong>${showCost ? ` · Cost ${money(priced.cost)}` : ""}</p>
    </section>`;
}
