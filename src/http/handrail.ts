import { FINISHES } from "../designer/form";
import { HANDRAIL_DEFAULTS, isWallFamily, pitchToRun, stepsToRun, TUBES, type HandrailCorners, type HandrailEnd, type HandrailFamily, type HandrailInput, type HandrailResult, type HandrailRun, type TubeSize } from "../handrail/engine";
import { runSvg } from "../handrail/svg";
import type { PricedQuote } from "../pricing";
import { esc, money } from "./html";

export const HANDRAIL_FAMILIES: Array<[HandrailFamily, string]> = [
  ["wall", "Wall rail: round tube on wall brackets"],
  ["wall-vre", "Wall rail: Unex VRE flat-top rail on wall brackets"],
  ["post-vre", "Post rail: Unex APS2 posts, VRE top rail"],
  ["post-round", "Post rail: Unex APS2 posts, round LRR on top"],
];

const ENDS: Array<[HandrailEnd, string]> = [
  ["cap", "End cap"],
  ["return", "Return to wall"],
  ["wall", "Into a wall"],
];

const CORNERS: Array<[HandrailCorners, string]> = [
  ["elbow", "Elbows and angle joints"],
  ["bend", "Tube bent at the bender"],
];

type RunMode = "flat" | "steps" | "pitch";
const MODES: Array<[RunMode, string]> = [
  ["flat", "Flat"],
  ["steps", "Stair: by steps"],
  ["pitch", "Stair: stringer / pitch line"],
];
const TUBE_CHOICES = (Object.keys(TUBES) as TubeSize[]).map((k) => [k, TUBES[k].label] as [TubeSize, string]);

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
    const mode = pick(q[`mode${i}`], MODES, "flat");
    const ends = {
      startEnd: pick(q[`start${i}`], ENDS, "cap"),
      endEnd: pick(q[`end${i}`], ENDS, "cap"),
      extensions: q[`ext${i}`] === "1",
    };
    if (mode === "steps") {
      const steps = {
        risers: Math.min(Math.round(num(q[`n${i}`], 0)), 60),
        riseMm: Math.min(num(q[`rise${i}`], 0), 400),
        goingMm: Math.min(num(q[`going${i}`], 0), 600),
      };
      if (!(steps.risers > 1 && steps.riseMm > 0 && steps.goingMm > 0)) continue;
      runs.push({ ...stepsToRun(steps), ...ends, steps });
    } else if (mode === "pitch") {
      const slope = Math.min(num(q[`len${i}`], 0), 50000);
      const angle = num(q[`ang${i}`], 0);
      if (!(slope > 0 && angle > 0 && angle < 80)) continue;
      runs.push({ ...pitchToRun(slope, angle), ...ends });
    } else {
      const lengthMm = Math.min(num(q[`len${i}`], 0), 50000);
      if (!(lengthMm > 0)) continue;
      runs.push({ lengthMm, riseMm: 0, ...ends });
    }
  }
  return {
    family: pick(q.family, HANDRAIL_FAMILIES, "wall"),
    finishGroup: pick(q.finish, FINISHES, "PC1"),
    tube: pick(q.tube, TUBE_CHOICES, "44"),
    heightMm: num(q.height, 950),
    runs,
    install: q.install === "1",
    corners: pick(q.corners, CORNERS, "elbow"),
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
  const first = !("family" in q);
  const runRows = Array.from({ length: RUN_ROWS }, (_, i) => {
    const ext = q[`ext${i}`] ?? "";
    const v = (name: string, fallback = "") => esc(q[`${name}${i}`] ?? fallback);
    return `<tr>
      <td>Run ${i + 1}</td>
      <td><select name="mode${i}">${options(MODES, q[`mode${i}`] ?? "flat")}</select></td>
      <td><input name="len${i}" inputmode="numeric" value="${v("len", first && i === 0 ? "3000" : "")}" size="6"></td>
      <td><input name="ang${i}" inputmode="decimal" value="${v("ang")}" size="4"></td>
      <td><input name="n${i}" inputmode="numeric" value="${v("n")}" size="3"></td>
      <td><input name="rise${i}" inputmode="numeric" value="${v("rise")}" size="4"></td>
      <td><input name="going${i}" inputmode="numeric" value="${v("going")}" size="4"></td>
      <td><select name="start${i}">${options(ENDS, q[`start${i}`] ?? "cap")}</select></td>
      <td><select name="end${i}">${options(ENDS, q[`end${i}`] ?? "cap")}</select></td>
      <td><input type="checkbox" name="ext${i}" value="1"${ext === "1" ? " checked" : ""}></td>
    </tr>`;
  }).join("");

  const form = `<form method="get" class="card">
    <div class="grid">
      <div><label>Type</label><select name="family">${options(HANDRAIL_FAMILIES, input.family)}</select></div>
      <div><label>Tube (wall rail)</label><select name="tube">${options(TUBE_CHOICES, input.tube ?? "44")}</select><p class="help">Unex post-top connectors take 44.5 mm only.</p></div>
      <div><label>Corners (wall rail)</label><select name="corners">${options(CORNERS, input.corners ?? "elbow")}</select><p class="help">Returns and level ends. Bending adds the bender's charge and a drive out.</p></div>
      <div><label>Finish</label><select name="finish">${options(FINISHES, input.finishGroup)}</select></div>
      <div><label>Top of rail, mm</label><input name="height" inputmode="numeric" value="${esc(String(input.heightMm))}"><p class="help">900 to 1000 above the floor or stair pitch line.</p></div>
      <div><label><input type="checkbox" name="install" value="1"${input.install ? " checked" : ""}> Supply and install</label><p class="help">Install is an estimate until measured.</p></div>
    </div>
    <div style="overflow-x:auto"><table><thead><tr><th></th><th>Entered as</th><th>Length, mm</th><th>Pitch, °</th><th>Risers</th><th>Rise each</th><th>Going each</th><th>Start</th><th>End</th><th>300 ext. (2 joints)</th></tr></thead>
    <tbody>${runRows}</tbody></table></div>
    <p class="help">Flat: length. Steps: risers, rise and going (the pitch line runs through the nosings down to the bottom floor). A straight rail is the default; extensions and returns add an elbow or angle joint each, or a bend if the tube is sent out. Stringer / pitch line: length along the slope and the pitch.</p>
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
    <section class="card sketch">${result.runs.map((r, i) => runSvg(r, input.family, input.heightMm, `Run ${i + 1}`)).join("")}</section>
    <section class="card">
      <p><strong>${(result.railMm / 1000).toFixed(2)} m</strong> of rail · ${result.posts} posts · ${result.brackets} brackets${isWallFamily(input.family) ? ` · bracket holes at ${input.heightMm - HANDRAIL_DEFAULTS.bracketHoleDropMm} mm above the pitch line` : ""}</p>
      <table><thead><tr><th>Code</th><th>Part</th><th>Qty</th><th>Cut</th>${showCost ? "<th>Cost</th>" : ""}<th>Sell</th></tr></thead>
      <tbody>${rows}</tbody></table>
      ${missingNote}
      <p>Excl. GST <strong>${money(priced.nett)}</strong> · GST ${money(priced.gst)} · Total <strong>${money(priced.total)}</strong>${showCost ? ` · Cost ${money(priced.cost)}` : ""}</p>
    </section>`;
}
