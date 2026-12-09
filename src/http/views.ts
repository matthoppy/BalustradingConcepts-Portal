import type { DesignInput, DesignResult, SystemDef } from "../designer/types";
import { renderElevation } from "../designer/svg";
import type { PricedQuote } from "../pricing";
import { esc, money, statusLabel } from "./html";

const SUBSTRATES = ["concrete", "steel", "masonry", "double_joist", "single_joist", "timber", "triple_joist"];
const FINISHES = ["MILL", "PC1", "PC2", "PC3", "ANO1", "ANO2", "ANO3"];

export function designerView(opts: {
  action: string;
  systems: Array<{ code: string; name: string; active: number; completeness: string }>;
  fills: Array<{ code: string; description: string; thickness_mm: number | null }>;
  system: SystemDef;
  input: DesignInput;
  description: string;
  manualSell: number | null;
  result: DesignResult | null;
  priced: PricedQuote | null;
  editable: boolean;
  showSell: boolean;
  showCost: boolean;
  error?: string;
  extraLinks?: string;
}): string {
  const { system, input } = opts;
  const lock = opts.editable ? "" : "disabled";
  const sections = [...input.sections];
  while (sections.length < 4) sections.push({ lengthMm: 0 });
  const segmentFields = sections
    .slice(0, 4)
    .map((section, index) => {
      const steps = section.pitchEntry === "steps";
      return `<fieldset class="card">
        <legend>Segment ${index + 1}</legend>
        <div class="grid">
          <div><label>Length mm</label><input name="s${index}_length" value="${section.lengthMm || ""}" inputmode="decimal" ${lock}></div>
          <div><label>Length is</label><select name="s${index}_length_kind" ${lock}>
            <option value="slope" ${section.lengthKind !== "horizontal" ? "selected" : ""}>Along the rail</option>
            <option value="horizontal" ${section.lengthKind === "horizontal" ? "selected" : ""}>Horizontal going</option>
          </select></div>
          <div><label>Pitch from</label><select name="s${index}_pitch_entry" ${lock}>
            <option value="angle" ${steps ? "" : "selected"}>Angle</option>
            <option value="steps" ${steps ? "selected" : ""}>Rise and going</option>
          </select></div>
          <div><label>Angle °</label><input name="s${index}_pitch" value="${section.pitchDeg || ""}" inputmode="decimal" ${lock}></div>
          <div><label>Steps</label><input name="s${index}_steps" value="${section.stepCount || ""}" inputmode="numeric" ${lock}></div>
          <div><label>Riser mm</label><input name="s${index}_riser" value="${section.riserMm || ""}" inputmode="decimal" ${lock}></div>
          <div><label>Tread mm</label><input name="s${index}_tread" value="${section.treadMm || ""}" inputmode="decimal" ${lock}></div>
          <div><label>Bays (blank = auto)</label><input name="s${index}_bays" value="${section.bays ?? ""}" inputmode="numeric" ${lock}></div>
          <div><label>Then</label><select name="s${index}_transition" ${lock}>
            <option value="post" ${section.transitionAfter === "mitre" ? "" : "selected"}>Plumb post</option>
            <option value="mitre" ${section.transitionAfter === "mitre" ? "selected" : ""}>Mitre the rails</option>
          </select></div>
          <div><label>Corner after</label><select name="s${index}_corner" ${lock}>
            <option value="0" ${section.cornerAfter ? "" : "selected"}>No</option>
            <option value="1" ${section.cornerAfter ? "selected" : ""}>Yes, 90° in plan</option>
          </select></div>
        </div>
      </fieldset>`;
    })
    .join("");

  const systemOptions = opts.systems
    .map(
      (row) =>
        `<option value="${esc(row.code)}" ${row.code === system.code ? "selected" : ""}>${esc(row.name)}${row.completeness === "complete" ? "" : " (" + row.completeness + ")"}</option>`,
    )
    .join("");
  const fillOptions = [`<option value="">No glass</option>`]
    .concat(
      opts.fills.map(
        (fill) =>
          `<option value="${esc(fill.code)}" ${fill.code === input.glassCode ? "selected" : ""}>${esc(fill.code)} — ${esc(fill.description)}</option>`,
      ),
    )
    .join("");

  const warnings = (opts.result?.warnings ?? [])
    .map((warning) => `<div class="${warning.severity === "warning" ? "warn" : "info"}">${esc(warning.message)}</div>`)
    .join("");

  const bom = opts.result
    ? `<table>
        <thead><tr><th>Code</th><th>Description</th><th>Qty</th><th>Cut mm</th><th>Ends</th>${opts.showSell ? "<th>Sell</th>" : ""}${opts.showCost ? "<th>Cost</th>" : ""}</tr></thead>
        <tbody>
          ${opts.result.lines
            .map((line) => {
              const priced = opts.priced?.lines.find((row) => row.line === line || (row.line.code === line.code && row.line.lengthMm === line.lengthMm && row.line.qty === line.qty && row.line.description === line.description));
              const angles =
                line.endAngleDeg || line.endAngle2Deg
                  ? `${line.endAngleDeg ?? 0}° / ${line.endAngle2Deg ?? line.endAngleDeg ?? 0}°`
                  : "";
              const size = line.widthMm && line.heightMm ? `${line.widthMm} × ${line.heightMm}` : line.lengthMm ? String(line.lengthMm) : "";
              return `<tr>
                <td>${esc(line.code)}</td>
                <td>${esc(line.description)}${line.notes ? `<div class="muted">${esc(line.notes)}</div>` : ""}</td>
                <td>${line.qty} ${esc(line.unit)}</td>
                <td>${esc(size)}</td>
                <td>${esc(angles)}</td>
                ${opts.showSell ? `<td>${priced ? money(priced.sell) : ""}${priced?.missingPrice ? ` <span class="muted">no price</span>` : ""}</td>` : ""}
                ${opts.showCost ? `<td>${priced ? money(priced.cost) : ""}</td>` : ""}
              </tr>`;
            })
            .join("")}
          ${(opts.priced?.lines ?? [])
            .filter((row) => row.line.code === "MANUAL")
            .map((row) => `<tr><td>MANUAL</td><td>${esc(row.line.description)}</td><td>1</td><td></td><td></td>${opts.showSell ? `<td>${money(row.sell)}</td>` : ""}${opts.showCost ? `<td>${money(row.cost)}</td>` : ""}</tr>`)
            .join("")}
        </tbody>
      </table>`
    : "";

  const totals = opts.priced
    ? `<div class="card">
        <div class="row">
          ${opts.showCost ? `<span>Cost ${money(opts.priced.cost)}</span>` : ""}
          ${opts.showSell ? `<span>Sell ${money(opts.priced.gross)}</span><span>Discount ${money(opts.priced.discountAmount)}</span><span>Nett ${money(opts.priced.nett)}</span><span>GST ${money(opts.priced.gst)}</span><strong>Total ${money(opts.priced.total)}</strong>` : ""}
        </div>
        ${opts.showCost ? `<p class="muted">Sell is cost times the category markup, then the quote discount, then GST. Missing prices count as zero and are marked on the line.</p>` : ""}
      </div>`
    : "";

  const drawing = opts.result ? renderElevation(opts.result.drawing) : "";

  return `<h1>${esc(system.name)}</h1>
    <p class="muted">${esc(system.summary)} Barrier height and gaps follow the job type.</p>
    ${system.completeness !== "complete" ? `<div class="warn">${esc(system.name)} is ${system.completeness}. Calculated lines may be missing. A manual price can be added below. ${esc(system.decisionNotes)}</div>` : ""}
    ${opts.error ? `<div class="warn">${esc(opts.error)}</div>` : ""}
    <form method="post" action="${esc(opts.action)}">
      <div class="card grid">
        <div><label>System</label><select name="system" ${lock}>${systemOptions}</select></div>
        <div><label>Description</label><input name="description" value="${esc(opts.description)}" ${lock}></div>
        <div><label>Height mm, vertical from floor or pitch line</label><input name="height" value="${input.heightMm}" inputmode="decimal" ${lock}></div>
        <div><label>Fixing</label><select name="fixing" ${lock}><option value="top" ${input.fixing === "top" ? "selected" : ""}>Top</option><option value="face" ${input.fixing === "face" ? "selected" : ""}>Face</option></select></div>
        <div><label>Substrate</label><select name="substrate" ${lock}>${SUBSTRATES.map((name) => `<option ${name === input.substrate ? "selected" : ""}>${esc(name)}</option>`).join("")}</select></div>
        <div><label>Posts</label><input name="posts" value="${input.posts}" inputmode="numeric" ${lock}></div>
        <div><label>Wall ends</label><input name="wall_ends" value="${input.wallEnds}" inputmode="numeric" ${lock}></div>
        <div><label>${system.code === "safa-slat" ? "Gap between slats, mm" : "Gap mm"}</label><input name="gap" value="${input.gapMm}" inputmode="decimal" ${lock}></div>
        ${system.code === "safa-slat" ? `<div><label>Slat size</label><select name="slat_code" ${lock}><option value="SAF" ${input.slatCode === "STH" ? "" : "selected"}>SAF 50 × 16</option><option value="STH" ${input.slatCode === "STH" ? "selected" : ""}>STH 70 × 19</option></select></div>
        <div><label>Slat direction</label><select name="slat_axis" ${lock}><option value="horizontal" ${input.slatAxis === "vertical" ? "" : "selected"}>Horizontal</option><option value="vertical" ${input.slatAxis === "vertical" ? "selected" : ""}>Vertical</option></select></div>` : ""}
        <div><label>PLA mm</label><input name="pla" value="${input.plaMm}" inputmode="decimal" ${lock}></div>
        <div><label>Top rail</label><input name="cap" value="${esc(input.capProfile)}" ${lock}></div>
        <div><label>Post</label><input name="post" value="${esc(input.postProfile)}" ${lock}></div>
        <div><label>Glass</label><select name="glass" ${lock}>${fillOptions}</select></div>
        <div><label>Thickness mm</label><input name="thickness" value="${input.glassThicknessMm || ""}" inputmode="decimal" ${lock}></div>
        <div><label>Laminated</label><select name="laminated" ${lock}><option value="0" ${input.glassLaminated ? "" : "selected"}>No</option><option value="1" ${input.glassLaminated ? "selected" : ""}>Yes</option></select></div>
        <div><label>Interlayer</label><select name="interlayer" ${lock}>${["none", "SGP", "PVB", "EVA"].map((name) => `<option ${name === (input.glassInterlayer || "none") ? "selected" : ""}>${name}</option>`).join("")}</select></div>
        <div><label>Side rail (Vetro)</label><select name="side_rail" ${lock}><option value="0" ${input.sideRail ? "" : "selected"}>No</option><option value="1" ${input.sideRail ? "selected" : ""}>Yes</option></select></div>
        <div><label>Finish</label><select name="finish" ${lock}>${FINISHES.map((name) => `<option ${name === input.finishGroup ? "selected" : ""}>${name}</option>`).join("")}</select></div>
        <div><label>Colour name</label><input name="colour" value="${esc(input.colourName ?? "")}" ${lock}></div>
        <div><label>Edgework</label><input name="edgework" value="${esc(input.edgework ?? "flat polish")}" ${lock}></div>
        <div><label>Bottom deduct override mm</label><input name="bottom_deduct" value="${input.bottomDeductMm ?? ""}" ${lock}></div>
        <div><label>Inner rail deduct override mm</label><input name="inner_deduct" value="${input.innerDeductMm ?? ""}" ${lock}></div>
        <div><label>Base plate override</label><input name="plate" value="${esc(input.basePlateOverride ?? "")}" ${lock}></div>
        <div><label>Manual sell $ ex GST</label><input name="manual_sell" value="${opts.manualSell ?? ""}" inputmode="decimal" ${lock}></div>
      </div>
      ${segmentFields}
      <div class="card grid">
        <div><label>Holes, one per line: x, y, diameter (mm)</label><textarea name="holes" ${lock}>${esc((input.holes ?? []).map((hole) => `${hole.xMm}, ${hole.yMm}, ${hole.diameterMm}`).join("\n"))}</textarea></div>
        <div><label>Cutouts, one per line: x, y, width, height</label><textarea name="cutouts" ${lock}>${esc((input.cutouts ?? []).map((cut) => `${cut.xMm}, ${cut.yMm}, ${cut.widthMm}, ${cut.heightMm}`).join("\n"))}</textarea></div>
      </div>
      ${opts.editable ? `<p class="noprint"><button type="submit">Calculate and save</button></p>` : `<p class="warn">This version is not a draft, so the takeoff is frozen.</p>`}
    </form>
    ${warnings}
    ${drawing ? `<h2>Elevation</h2>${drawing}<p class="muted">Drawn to scale. The dashed line is the pitch line. Height is vertical. Flat landings and raked flights share one elevation.</p>` : ""}
    ${bom ? `<h2>Bill of materials</h2>${bom}` : ""}
    ${totals}
    ${opts.extraLinks ?? ""}`;
}

export function quoteLinks(jobId: number, versionId: number, status: string): string {
  return `<p class="noprint row">
    <a class="button quiet" href="/app/jobs/${jobId}/quotes/${versionId}/cutting">Cutting list</a>
    <a class="button quiet" href="/app/jobs/${jobId}/quotes/${versionId}/glass.pdf">Glass PDF</a>
    <a class="button quiet" href="/app/jobs/${jobId}/quotes/${versionId}/glass.zip">Glass DXF zip</a>
    <a class="button ghost" href="/app/jobs/${jobId}/quotes/${versionId}">Quote</a>
    ${status === "draft" ? "" : `<span class="muted">Frozen ${esc(statusLabel(status))}</span>`}
  </p>`;
}
