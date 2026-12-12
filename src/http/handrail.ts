import { FINISHES } from "../designer/form";
import type { HandrailEnd, HandrailFamily, HandrailInput, HandrailResult, HandrailRun } from "../handrail/engine";
import type { PricedQuote } from "../pricing";
import { esc, money } from "./html";

export const HANDRAIL_FAMILIES: Array<[HandrailFamily, string]> = [
  ["wall", "Wall rail: round tube on wall brackets"],
  ["post-vre", "Post rail: Unex APS2 posts, VRE top rail"],
  ["post-round", "Post rail: Unex APS2 posts, round LRR on top"],
];

const ENDS: Array<[HandrailEnd, string]> = [
  ["cap", "End cap"],
  ["return", "Return to wall"],
  ["wall", "Into a wall"],
];

const RUN_ROWS = 4;

function num(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && value !== undefined && value !== "" ? n : fallback;
}

function pick<T extends string>(value: string | undefined, allowed: Array<[T, string]>, fallback: T): T {
  return allowed.some(([v]) => v === value) ? (value as T) : fallback;
}

/** Reads the calculator form from the query string. Empty run rows are skipped. */
export function parseHandrailQuery(q: Record<string, string>): HandrailInput {
  const runs: HandrailRun[] = [];
  for (let i = 0; i < RUN_ROWS; i++) {
    const lengthMm = num(q[`len${i}`], 0);
    if (!(lengthMm > 0)) continue;
    runs.push({
      lengthMm: Math.min(lengthMm, 50000),
      riseMm: Math.max(0, Math.min(num(q[`rise${i}`], 0), 20000)),
      startEnd: pick(q[`start${i}`], ENDS, "cap"),
      endEnd: pick(q[`end${i}`], ENDS, "cap"),
      extensions: q[`ext${i}`] === "1",
    });
  }
  return {
    family: pick(q.family, HANDRAIL_FAMILIES, "wall"),
    finishGroup: pick(q.finish, FINISHES, "PC1"),
    heightMm: num(q.height, 950),
    runs,
    install: q.install === "1",
  };
}

function options(pairs: Array<[string, string]>, current: string): string {
  return pairs.map(([v, label]) => `<option value="${esc(v)}"${v === current ? " selected" : ""}>${esc(label)}</option>`).join("");
}

export function handrailPage(
  q: Record<string, string>,
  input: HandrailInput,
  result: HandrailResult | null,
  priced: PricedQuote | null,
  showCost: boolean,
): string {
  const runRows = Array.from({ length: RUN_ROWS }, (_, i) => {
    const ext = q[`ext${i}`] ?? (q[`len${i}`] ? "" : "1");
    return `<tr>
      <td>Run ${i + 1}</td>
      <td><input name="len${i}" inputmode="numeric" value="${esc(q[`len${i}`] ?? (i === 0 ? "3000" : ""))}" size="6"></td>
      <td><input name="rise${i}" inputmode="numeric" value="${esc(q[`rise${i}`] ?? "")}" size="6" placeholder="0"></td>
      <td><select name="start${i}">${options(ENDS, q[`start${i}`] ?? "cap")}</select></td>
      <td><select name="end${i}">${options(ENDS, q[`end${i}`] ?? "cap")}</select></td>
      <td><input type="checkbox" name="ext${i}" value="1"${ext === "1" ? " checked" : ""}></td>
    </tr>`;
  }).join("");

  const form = `<form method="get" class="card">
    <div class="grid">
      <div><label>Type</label><select name="family">${options(HANDRAIL_FAMILIES, input.family)}</select></div>
      <div><label>Finish</label><select name="finish">${options(FINISHES, input.finishGroup)}</select></div>
      <div><label>Rail height, mm</label><input name="height" inputmode="numeric" value="${esc(String(input.heightMm))}"><p class="help">900 to 1000 above the floor or stair pitch line.</p></div>
      <div><label><input type="checkbox" name="install" value="1"${input.install ? " checked" : ""}> Supply and install</label><p class="help">Install is an estimate until measured.</p></div>
    </div>
    <table><thead><tr><th></th><th>Length, mm (plan)</th><th>Rise, mm (0 = flat)</th><th>Start</th><th>End</th><th>300 extensions</th></tr></thead>
    <tbody>${runRows}</tbody></table>
    <p><button type="submit">Price it</button></p>
  </form>`;

  if (!result || !priced) return `<h1>Handrail calculator</h1><p class="muted">Draft for the new handrail line. Prices use the price book; placeholder parts show as missing until costed.</p>${form}`;

  const warnings = result.warnings.length
    ? `<div class="card"><strong>Check</strong><ul>${result.warnings.map((w) => `<li>${esc(w.message)}</li>`).join("")}</ul></div>`
    : "";
  const missing = priced.lines.filter((l) => l.missingPrice);
  const missingNote = missing.length
    ? `<p class="muted">No price yet for: ${missing.map((l) => esc(l.line.code)).join(", ")}. The total leaves these out.</p>`
    : "";
  const rows = priced.lines
    .map((p) => {
      const l = p.line;
      const size = l.lengthMm ? `${l.lengthMm} mm${l.endAngleDeg ? ` · ${l.endAngleDeg}°` : ""}` : "";
      return `<tr>
        <td>${esc(l.code)}</td><td>${esc(l.description)}</td><td>${l.qty} ${l.unit === "mm" ? "" : esc(l.unit)}</td><td>${esc(size)}</td>
        ${showCost ? `<td>${p.missingPrice ? "missing" : money(p.cost)}</td>` : ""}
        <td>${p.missingPrice ? "missing" : money(p.sell)}</td>
      </tr>`;
    })
    .join("");

  return `<h1>Handrail calculator</h1>
    <p class="muted">Draft for the new handrail line. Prices use the price book; placeholder parts show as missing until costed.</p>
    ${form}
    ${warnings}
    <section class="card">
      <p><strong>${(result.railMm / 1000).toFixed(2)} m</strong> of rail · ${result.posts} posts · ${result.brackets} brackets</p>
      <table><thead><tr><th>Code</th><th>Part</th><th>Qty</th><th>Cut</th>${showCost ? "<th>Cost</th>" : ""}<th>Sell</th></tr></thead>
      <tbody>${rows}</tbody></table>
      ${missingNote}
      <p>Excl. GST <strong>${money(priced.nett)}</strong> · GST ${money(priced.gst)} · Total <strong>${money(priced.total)}</strong>${showCost ? ` · Cost ${money(priced.cost)}` : ""}</p>
    </section>`;
}
