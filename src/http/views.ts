import type { BomLine, DesignInput, DesignResult, SectionInput, SystemDef } from "../designer/types";
import { design } from "../designer/engine";
import { spanLimitMm } from "../designer/ends";
import { FINISHES, POSTS, SUBSTRATES, styleShape, type StyleShape } from "../designer/form";
import { capsForSystem } from "../designer/unex";
import { renderElevation } from "../designer/svg";
import liveJs from "./live-draw.txt";
import type { PricedLine, PricedQuote } from "../pricing";
import { esc, money, statusLabel } from "./html";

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
  const shape = styleShape(system);
  const lock = opts.editable ? "" : "disabled";
  const sections = input.sections.length ? input.sections : [{ lengthMm: 0 }];
  const warnings = (opts.result?.warnings ?? [])
    .map((warning) => `<div class="${warning.severity === "warning" ? "warn" : "info"}">${esc(warning.message)}</div>`)
    .join("");
  const drawing = liveDrawing(system, input, opts.result);
  const bom = opts.result ? bomTable(opts.result.lines, opts.priced, opts.showSell, opts.showCost) : "";
  const missing = (opts.priced?.lines ?? []).some((row) => row.missingPrice);
  const totals = opts.priced
    ? `<div class="card">
        <div class="row">
          ${opts.showCost ? `<span>Cost ${money(opts.priced.cost)}</span>` : ""}
          ${opts.showSell ? `<span>Sell ${money(opts.priced.gross)}</span><span>Discount ${money(opts.priced.discountAmount)}</span><span>Nett ${money(opts.priced.nett)}</span><span>GST ${money(opts.priced.gst)}</span><strong>Total ${money(opts.priced.total)}</strong>` : ""}
        </div>
        ${missing && opts.showSell ? `<p class="warn">Lines marked “Price missing” are left out of the total. They are not free.</p>` : ""}
        ${opts.showCost ? `<p class="muted">Sell is cost times the category markup, then the quote discount, then GST.</p>` : ""}
      </div>`
    : "";

  const limit = spanLimitMm(system, input);
  const clientSystem = {
    ...system,
    decisionNotes: "",
    rules: system.rules.map((rule) => ({ ...rule, notes: undefined })),
  };
  const systemJson = JSON.stringify(clientSystem).replaceAll("<", "\\u003c");
  return `<h1>${esc(system.name)}</h1>
    <div class="live-dock">
      <div class="elev-tools">
        <button type="button" id="elev-fit">Fit</button>
        <button type="button" id="elev-in" aria-label="Zoom in">+</button>
        <button type="button" id="elev-out" aria-label="Zoom out">−</button>
        <button type="button" id="elev-undo" disabled>Undo</button>
        <span id="elev-jumps"></span>
      </div>
      <div class="elev-viewport" id="elev-viewport"><div id="live-svg">${drawing}</div></div>
      <p class="help">Tap an underlined dimension to change it. The drawing, the cutting list and the bill update together. ${limit ? `Posts stay inside ${limit} mm.` : ""} A rake is one straight line.</p>
    </div>
    <div id="live-cuts"></div>
    <p class="muted">${esc(system.summary)}</p>
    ${system.completeness !== "complete" ? `<div class="warn">${esc(system.name)} is not fully set up, so some lines may be missing. A manual price can be added under Advanced.</div>` : ""}
    ${opts.error ? `<div class="warn">${esc(opts.error)}</div>` : ""}
    <form class="design-form" method="post" action="${esc(opts.action)}">
      <section class="card">
        <h2>Style</h2>
        <div class="grid">
          ${box("Which style", `<select name="system" ${lock} ${opts.editable ? `onchange="this.form.requestSubmit()"` : ""}>${opts.systems
            .map((row) => option(row.code, row.completeness === "complete" ? row.name : `${row.name} (${row.completeness})`, row.code === system.code))
            .join("")}</select>`, "Changing the style keeps this run and shows only that style’s questions.")}
          ${box("What this run is", `<input name="description" value="${esc(opts.description)}" ${lock}>`, "For example: deck, then the stair.")}
        </div>
      </section>
      <section class="card">
        <h2>How it is built</h2>
        <div class="grid">
          ${box("Height (mm)", `<input name="height" value="${input.heightMm}" inputmode="decimal" ${lock}>`, "Deck default: to the top of the post, above FFL. A stair can be measured to the top of the cap, above the pitch line.")}
          ${box("Height is measured to", `<select name="height_to" ${lock}>${option("post", "Top of the post", (input.heightDatum ?? "post") === "post")}${option("cap", "Top of the cap", input.heightDatum === "cap")}</select>`, "The deck default is the top of the post. Choose the top of the cap when the height is to the top of the handrail.")}
          ${box("Base above pitch line or FFL (mm)", `<input name="base_above" value="${input.baseAbovePitchMm ?? 0}" inputmode="decimal" ${lock}>`, "Vertical distance from the pitch line, or from FFL, up to the surface the posts fix to. A deck is 0. The Suntory stringer is 70.")}
          ${fixingField(shape, input, lock)}
          ${shape.substrates ? box("What it fixes to", `<select name="substrate" ${lock}>${choices(SUBSTRATES, input.substrate)}</select>`) : hidden("substrate", input.substrate)}
          ${shape.posts && !system.sMaxMm ? box("Posts", `<input name="posts" value="${input.posts}" inputmode="numeric" ${lock}>`, "How many posts, including the ends.") : hidden("posts", String(input.posts))}
          ${shape.wallEnds ? box("Ends on a wall", `<input name="wall_ends" value="${input.wallEnds}" inputmode="numeric" ${lock}>`, "Those ends do not get an extrusion post.") : hidden("wall_ends", String(input.wallEnds))}
          ${gapField(shape, input, lock)}
          ${shape.slats ? slatFields(input, lock) : hidden("slat_code", input.slatCode ?? "") + hidden("slat_axis", input.slatAxis ?? "")}
          ${shape.cap ? box("Top cap", `<select name="cap" ${lock}>${codeChoices(capsForSystem(system).map((cap) => cap.code), input.capProfile)}</select>`, capHelp(system)) : hidden("cap", input.capProfile)}
          ${shape.post ? box("Post", `<select name="post" ${lock}>${codeChoices(POSTS, input.postProfile)}</select>`) : hidden("post", input.postProfile)}
          ${shape.glass ? glassFields(opts.fills, input, shape, lock) : hiddenGlass(input)}
          ${box("Finish", `<select name="finish" ${lock}>${choices(FINISHES, input.finishGroup)}</select>`)}
          ${box("Colour", `<input name="colour" value="${esc(input.colourName ?? "")}" ${lock}>`, "The powder coat colour, if it has one.")}
        </div>
      </section>
      <section class="card" id="sections">
        <h2>The run</h2>
        <p class="help">Add each straight piece in the order you walk it. Start at the top post, add the flat landing, then a stair that descends. A positive angle still rises when Direction is Rises.</p>
        ${shape.posts ? endSelect("start_end", "Start of the run", input.startEnd, lock) : ""}
        ${sections.map((section, index) => sectionCard(section, index, sections.length, lock)).join("")}
        ${opts.editable ? `<p class="row noprint"><button type="button" id="add-flat">Add flat section</button><button type="button" class="ghost" id="add-stair">Add stair section</button></p>` : ""}
        ${shape.posts ? endSelect("finish_end", "End of the run", input.finishEnd, lock) : ""}
        ${shape.posts ? box("Building to outside of post (mm)", `<input name="wall_setoff" value="${input.wallSetoffMm ?? system.parameters.wallSetoffMm ?? 55}" inputmode="decimal" ${lock}>`, "Used when an end is a building with the post set off. Measured to the outside face of the post.") : ""}
        ${shape.posts ? box("Building end clearance (mm)", `<input name="building_clearance" value="${input.buildingEndClearanceMm ?? system.parameters.buildingEndClearanceMm ?? 20}" inputmode="decimal" ${lock}>`, "The cap stops this far off the wall. The top rail stops 1 mm closer.") : ""}
        ${shape.posts ? box("Decking (mm)", `<input name="decking" value="${input.deckingMm ?? system.parameters.deckingMm ?? 20}" inputmode="decimal" ${lock}>`, "Face (side) fix only. Added to the joist for the post below FFL.") : ""}
        ${shape.posts ? box("Joist (mm)", `<input name="joist" value="${input.joistMm ?? system.parameters.joistMm ?? 190}" inputmode="decimal" ${lock}>`, "Face (side) fix only. 20 mm decking plus 190 mm joist is 210 mm below FFL.") : ""}
        ${shape.posts ? box("Plate clearance past the edge (mm)", `<input name="plate_clearance" value="${input.plateClearanceMm ?? 0}" inputmode="decimal" ${lock}>`, "Used when an end is the stringer or deck edge. 0 keeps the base plate flush with the end. The post centre sits back by half the plate.") : ""}
        ${box("Bottom rail gap (mm)", `<input name="underspace" value="${input.underspaceMm ?? system.parameters.underspace ?? 68}" inputmode="decimal" ${lock}>`, "Vertical gap from the fixing surface up to the bottom rail. The deck default is 68. This is not the height of the stringer.")}
      </section>
      <details class="card">
        <summary>Advanced</summary>
        <div class="grid">
          ${shape.pla ? box("Extra post length below the floor (mm)", `<input name="pla" value="${input.plaMm}" inputmode="decimal" ${lock}>`, "Leave the style default unless the post is dropped or extended.") : hidden("pla", String(input.plaMm))}
          ${shape.bottomDeduct ? box("Bottom rail deduction (mm)", `<input name="bottom_deduct" value="${input.bottomDeductMm ?? ""}" inputmode="decimal" ${lock}>`, system.rules.some((rule) => rule.role === "bottomRail" && rule.length === "bay") ? "The bottom rail is cut to the measured bay. This number does not change that length." : "Blank uses the style default. This shortens the bottom rail. It is not the gap above a step.") : hidden("bottom_deduct", input.bottomDeductMm == null ? "" : String(input.bottomDeductMm))}
          ${shape.innerDeduct ? box("Inner rail deduction (mm)", `<input name="inner_deduct" value="${input.innerDeductMm ?? ""}" inputmode="decimal" ${lock}>`, system.parameters.railEndOverhangMm != null ? "Used only where the top rail ends on a wall. End posts and joining posts use the overhang and the joint gap." : "Blank uses the style default.") : hidden("inner_deduct", input.innerDeductMm == null ? "" : String(input.innerDeductMm))}
          ${shape.plate ? box("Base plate override", `<input name="plate" value="${esc(input.basePlateOverride ?? "")}" ${lock}>`, "Blank picks the plate from the fixing and what it fixes to.") : hidden("plate", input.basePlateOverride ?? "")}
          ${shape.edgework ? box("Glass edge", `<input name="edgework" value="${esc(input.edgework ?? "flat polish")}" ${lock}>`) : hidden("edgework", input.edgework ?? "flat polish")}
          ${opts.showSell ? box("Manual price, ex GST", `<input name="manual_sell" value="${opts.manualSell ?? ""}" inputmode="decimal" ${lock}>`, "Only for a style that cannot calculate a price yet.") : hidden("manual_sell", opts.manualSell == null ? "" : String(opts.manualSell))}
          ${box("Holes", `<textarea name="holes" ${lock}>${esc((input.holes ?? []).map((hole) => `${hole.xMm}, ${hole.yMm}, ${hole.diameterMm}`).join("\n"))}</textarea>`, "One per line: across, up, diameter, in mm.")}
          ${box("Cutouts", `<textarea name="cutouts" ${lock}>${esc((input.cutouts ?? []).map((cut) => `${cut.xMm}, ${cut.yMm}, ${cut.widthMm}, ${cut.heightMm}`).join("\n"))}</textarea>`, "One per line: across, up, width, height, in mm.")}
        </div>
      </details>
      ${opts.editable ? `<p class="noprint"><button type="submit">Calculate and save</button></p>` : `<p class="warn">This version is not a draft, so the takeoff is frozen.</p>`}
      ${opts.editable ? BUILDER_SCRIPT : ""}
    </form>
    ${opts.editable ? `<script type="application/json" id="system-json">${systemJson}</script><script>${liveJs}</script>` : ""}
    ${warnings}
    ${bom ? `<h2>Bill of materials</h2>${bom}` : ""}
    ${totals}
    ${opts.extraLinks ?? ""}`;
}

function liveDrawing(system: SystemDef, input: DesignInput, result: DesignResult | null): string {
  try {
    return renderElevation(result?.drawing ?? design(system, input).drawing);
  } catch {
    return renderElevation({
      heightMm: input.heightMm || 1000,
      postless: true,
      bare: true,
      sections: [{ lengthMm: 800, horizontalMm: 800, riseMm: 0, pitchDeg: 0, cutStartDeg: 0, cutEndDeg: 0, transitionAfter: "none", cornerAfter: false, bays: [] }],
    });
  }
}

const ENDS: Array<[string, string]> = [
  ["post", "End post"],
  ["edge", "End of stringer or deck, plate stays on"],
  ["building", "Building, post set off"],
  ["wall", "Wall bracket"],
  ["corner", "Corner, shared with another run"],
  ["existing", "Existing balustrade"],
  ["open", "Open end"],
];

function measureSelect(index: number | string, current: string | undefined, lock: string): string {
  const pairs: Array<[string, string]> = [
    ["centres", "Post centres"],
    ["post_face", "Outside of the post"],
    ["plate_edge", "Edge of the base plate"],
    ["wall_face", "Wall face"],
    ["wall_to_wall", "Wall to wall"],
  ];
  const value = current || "centres";
  return box("Length is measured to", `<select name="s${index}_measure" ${lock}>${pairs.map(([code, label]) => option(code, label, code === value)).join("")}</select>`);
}

function endSelect(name: string, label: string, current: string | undefined, lock: string): string {
  return box(label, `<select name="${name}" ${lock}>${ENDS.map(([value, text]) => option(value, text, (current ?? "post") === value)).join("")}</select>`, "This changes the post, the end cap and the wall plate.");
}

function bomTable(lines: BomLine[], priced: PricedQuote | null, showSell: boolean, showCost: boolean): string {
  const rows = lines
    .map((line) => {
      const match = priced?.lines.find((row) => sameLine(row, line));
      const angles = line.endAngleDeg || line.endAngle2Deg ? `${line.endAngleDeg ?? 0}° / ${line.endAngle2Deg ?? line.endAngleDeg ?? 0}°` : "";
      const size = line.widthMm && line.heightMm ? `${line.widthMm} × ${line.heightMm}` : line.lengthMm ? String(line.lengthMm) : "";
      const first = line.wallEndCut
        ? "wall bracket"
        : line.firstCutMm != null
          ? `${line.firstCutMm} / ${line.firstCutEndMm ?? line.firstCutMm}${line.balusterQty != null ? ` · ${line.balusterQty} balusters @ ${line.holeSpacingMm ?? ""} c/c` : ""}`
          : "";
      const note = line.notes && showCost ? `<details class="bom-note"><summary>Pricing note</summary><p>${esc(line.notes)}</p></details>` : "";
      return `<tr>
        <td>${esc(line.code)}</td>
        <td>${esc(line.description)}${note}</td>
        <td>${esc(qtyText(line.qty, line.unit))}</td>
        <td>${esc(size)}${first ? `<div class="muted">First cut ${esc(first)}</div>` : ""}</td>
        <td>${esc(angles)}</td>
        ${showSell ? `<td>${priceText(match, "sell")}</td>` : ""}
        ${showCost ? `<td>${priceText(match, "cost")}</td>` : ""}
      </tr>`;
    })
    .join("");
  const manual = (priced?.lines ?? [])
    .filter((row) => row.line.code === "MANUAL")
    .map(
      (row) =>
        `<tr><td>MANUAL</td><td>${esc(row.line.description)}</td><td>1 pc</td><td></td><td></td>${showSell ? `<td>${priceText(row, "sell")}</td>` : ""}${showCost ? `<td>${priceText(row, "cost")}</td>` : ""}</tr>`,
    )
    .join("");
  return `<table id="bom-table">
    <thead><tr><th>Code</th><th>Description</th><th>Qty</th><th>Cut mm</th><th>Ends</th>${showSell ? "<th>Sell</th>" : ""}${showCost ? "<th>Cost</th>" : ""}</tr></thead>
    <tbody>${rows}${manual}</tbody>
  </table>`;
}

function sameLine(row: PricedLine, line: BomLine): boolean {
  return row.line === line || (row.line.code === line.code && row.line.lengthMm === line.lengthMm && row.line.qty === line.qty && row.line.description === line.description);
}

function priceText(row: PricedLine | undefined, which: "sell" | "cost"): string {
  if (!row) return "";
  if (row.missingPrice) return `<span class="missing">Price missing</span>`;
  return money(which === "sell" ? row.sell : row.cost);
}

/** Piece counts stay as pieces. Millimetres stay in the cut column. */
export function qtyText(qty: number, unit: string): string {
  const n = Math.abs(qty - Math.round(qty)) < 0.05 ? String(Math.round(qty)) : String(Math.round(qty * 10) / 10);
  const one = Number(n) === 1;
  if (unit === "mm" || unit === "pane") return `${n} ${one ? "pc" : "pcs"}`;
  if (unit === "each") return `${n} each`;
  if (unit === "m2") return `${n} m²`;
  if (unit === "m" || unit === "min") return `${n} ${unit}`;
  return `${n} ${unit}`.trim();
}

function fixingField(shape: StyleShape, input: DesignInput, lock: string): string {
  const labels: Record<string, string> = { top: "Top fix", face: "Face (side) fix" };
  if (shape.fixings.length === 1) {
    const only = shape.fixings[0] ?? "face";
    return box("Fixing", `<p>${labels[only]}</p>${hidden("fixing", only)}`, "This style only fixes this way.");
  }
  return box("Fixing", `<select name="fixing" ${lock}>${shape.fixings.map((name) => option(name, labels[name] ?? name, input.fixing === name)).join("")}</select>`);
}

function gapField(shape: StyleShape, input: DesignInput, lock: string): string {
  const label = shape.gap === "slats" ? "Gap between slats (mm)" : shape.gap === "fins" ? "Gap between fins (mm)" : "Gap between balusters (mm)";
  if (!shape.gap) return hidden("gap", String(input.gapMm));
  return box(label, `<input name="gap" value="${input.gapMm}" inputmode="decimal" ${lock}>`);
}

function slatFields(input: DesignInput, lock: string): string {
  return `${box("Slat size", `<select name="slat_code" ${lock}>${option("SAF", "SAF 50 × 16", input.slatCode !== "STH")}${option("STH", "STH 70 × 19", input.slatCode === "STH")}</select>`)}
    ${box("Slat direction", `<select name="slat_axis" ${lock}>${option("horizontal", "Horizontal", input.slatAxis !== "vertical")}${option("vertical", "Vertical", input.slatAxis === "vertical")}</select>`)}`;
}

function glassFields(fills: Array<{ code: string; description: string; thickness_mm: number | null }>, input: DesignInput, shape: StyleShape, lock: string): string {
  const options = [option("", "No glass", !input.glassCode)].concat(
    fills.map((fill) => option(fill.code, `${fill.code} — ${fill.description}`, fill.code === input.glassCode)),
  );
  return `${box("Glass", `<select name="glass" ${lock}>${options.join("")}</select>`)}
    ${box("Glass thickness (mm)", `<input name="thickness" value="${input.glassThicknessMm || ""}" inputmode="decimal" ${lock}>`)}
    ${shape.laminate ? box("Laminated", `<select name="laminated" ${lock}>${option("0", "No", !input.glassLaminated)}${option("1", "Yes", !!input.glassLaminated)}</select>`) : hidden("laminated", input.glassLaminated ? "1" : "0")}
    ${shape.laminate ? box("Interlayer", `<select name="interlayer" ${lock}>${["none", "SGP", "PVB", "EVA"].map((name) => option(name, name, name === (input.glassInterlayer || "none"))).join("")}</select>`) : hidden("interlayer", input.glassInterlayer || "none")}
    ${shape.sideRail ? box("Side rail", `<select name="side_rail" ${lock}>${option("0", "No", !input.sideRail)}${option("1", "Yes", !!input.sideRail)}</select>`, "Vetro only.") : hidden("side_rail", input.sideRail ? "1" : "0")}`;
}

function hiddenGlass(input: DesignInput): string {
  return hidden("glass", input.glassCode) + hidden("thickness", String(input.glassThicknessMm || "")) + hidden("laminated", input.glassLaminated ? "1" : "0") + hidden("interlayer", input.glassInterlayer || "none") + hidden("side_rail", input.sideRail ? "1" : "0");
}

function sectionCard(section: SectionInput, index: number | string, total: number, lock: string): string {
  const stair = isStair(section);
  const last = typeof index === "number" && index === total - 1;
  const open = section.transitionAfter === "mitre" || section.cornerAfter || section.bays != null;
  const i = String(index);
  const steps = section.pitchEntry === "steps";
  const body = stair
    ? `${hidden(`s${i}_kind`, "stair")}
      ${measureSelect(i, section.measure, lock)}
      ${box("How did you measure the length?", `<select name="s${i}_length_kind" ${lock}>${option("slope", "Along the rail", section.lengthKind !== "horizontal")}${option("horizontal", "Horizontal going", section.lengthKind === "horizontal")}</select>`)}
      ${box("Pitch from", `<select name="s${i}_pitch_entry" class="pitch-entry" ${lock}>${option("angle", "An angle", !steps)}${option("steps", "The steps", steps)}</select>`)}
      <div class="when-angle pitch-angle">${box("Length (mm)", `<input name="s${i}_length" value="${section.lengthMm || ""}" inputmode="decimal" ${lock}>`)}</div>
      ${box("Direction", `<select name="s${i}_down" ${lock}>${option("0", "Rises", (section.pitchDeg ?? 0) >= 0 && !section.descends)}${option("1", "Descends", (section.pitchDeg ?? 0) < 0 || !!section.descends)}</select>`, "Rises climbs from the start of this piece. Descends drops, so the flat landing can sit at the top.")}
      <div class="pitch-angle">${box("Angle (degrees)", `<input name="s${i}_pitch" value="${section.pitchDeg ? Math.abs(section.pitchDeg) : ""}" inputmode="decimal" ${lock}>`, "Degrees from horizontal. Use Descends for a flight that drops away from the top.")}</div>
      <div class="pitch-steps grid">
        ${box("Number of steps", `<input name="s${i}_steps" value="${section.stepCount || ""}" inputmode="numeric" ${lock}>`)}
        ${box("Riser (mm)", `<input name="s${i}_riser" value="${section.riserMm || ""}" inputmode="decimal" ${lock}>`)}
        ${box("Going (mm)", `<input name="s${i}_tread" value="${section.treadMm || ""}" inputmode="decimal" ${lock}>`, "The length is worked out from the steps.")}
      </div>`
    : `${hidden(`s${i}_kind`, "flat")}
      ${hidden(`s${i}_length_kind`, "horizontal")}
      ${hidden(`s${i}_pitch_entry`, "angle")}
      ${hidden(`s${i}_pitch`, "0")}
      ${measureSelect(i, section.measure, lock)}
      ${box("Length (mm)", `<input name="s${i}_length" value="${section.lengthMm || ""}" inputmode="decimal" ${lock}>`, "Straight, measured along the floor.")}`;
  return `<article class="card section" data-section data-kind="${stair ? "stair" : "flat"}" data-pitch="${steps ? "steps" : "angle"}">
    <div class="row"><h2>Section ${typeof index === "number" ? index + 1 : ""} · ${stair ? "Stair" : "Flat"}</h2>${lock ? "" : `<button type="button" class="ghost remove-section">Remove</button>`}</div>
    ${body}
    <div class="join" data-join ${last ? "hidden" : ""}>
      <details ${open ? "open" : ""}>
        <summary>More options</summary>
        ${box("Join to the next section", `<select name="s${i}_transition" ${lock}>${option("post", "Plumb post", section.transitionAfter !== "mitre")}${option("mitre", "Mitre the rails", section.transitionAfter === "mitre")}</select>`, "A plumb post stands upright. A mitre cuts the rails where the slope changes.")}
        ${box("Corner in plan", `<select name="s${i}_corner" ${lock}>${option("0", "No", !section.cornerAfter)}${option("1", "Yes, a 90° turn", !!section.cornerAfter)}</select>`)}
        ${hidden(`s${i}_widths`, section.bayWidthsMm?.join(",") ?? "")}
        ${box("Panel count", `<input name="s${i}_bays" value="${section.bays ?? ""}" inputmode="numeric" ${lock} placeholder="Automatic">`, "Leave blank. The style splits the length into equal panels. A mitre does not get a post unless the span needs one.")}
      </details>
    </div>
  </article>`;
}

function isStair(section: SectionInput): boolean {
  return section.pitchEntry === "steps" || Math.abs(section.pitchDeg ?? 0) > 0.05;
}

function capHelp(system: SystemDef): string {
  const build = system.build;
  if (!build) return "Clips onto the inner rail.";
  const cut = build.capCut === "insert" ? "Each piece is cut to the same length as the inner rail, including the mitre." : "One length for the section.";
  return `Clips onto ${build.insert}. ${cut}`;
}

function box(label: string, control: string, help?: string): string {
  return `<div><label>${esc(label)}</label>${control}${help ? `<p class="help">${esc(help)}</p>` : ""}</div>`;
}

function hidden(name: string, value: string): string {
  return `<input type="hidden" name="${esc(name)}" value="${esc(value)}">`;
}

function option(value: string, label: string, selected: boolean): string {
  return `<option value="${esc(value)}" ${selected ? "selected" : ""}>${esc(label)}</option>`;
}

function choices(pairs: Array<[string, string]>, current: string): string {
  const rows = pairs.some(([value]) => value === current) ? pairs : [[current, current] as [string, string], ...pairs];
  return rows.map(([value, label]) => option(value, label, value === current)).join("");
}

function codeChoices(codes: string[], current: string): string {
  const rows = current && !codes.includes(current) ? [current, ...codes] : codes;
  return rows.map((code) => option(code, code, code === current)).join("");
}

const BUILDER_SCRIPT = `<script>
(function () {
  const root = document.getElementById("sections");
  if (!root) return;
  function pitchOf(article) {
    const entry = article.querySelector(".pitch-entry");
    article.dataset.pitch = entry && entry.value === "steps" ? "steps" : "angle";
  }
  function joins() {
    const articles = [...root.querySelectorAll("[data-section]")];
    articles.forEach((article, index) => {
      const title = article.querySelector("h2");
      if (title) title.textContent = "Section " + (index + 1) + " · " + (article.dataset.kind === "stair" ? "Stair" : "Flat");
      const join = article.querySelector("[data-join]");
      if (join) join.hidden = index === articles.length - 1;
      [...article.querySelectorAll("[name]")].forEach((field) => {
        field.name = field.name.replace(/^s(?:\\d+|INDEX)_/, "s" + index + "_");
      });
    });
  }
  function redraw() { document.dispatchEvent(new Event("bcl-redraw")); }
  root.addEventListener("change", (event) => {
    const article = event.target.closest("[data-section]");
    if (article) pitchOf(article);
    redraw();
  });
  root.addEventListener("input", redraw);
  root.addEventListener("click", (event) => {
    const button = event.target.closest(".remove-section");
    if (!button) return;
    const articles = root.querySelectorAll("[data-section]");
    if (articles.length < 2) return;
    button.closest("[data-section]").remove();
    joins();
    redraw();
  });
  function blank(kind) {
    const article = document.createElement("article");
    article.className = "card section";
    article.dataset.section = "";
    article.dataset.kind = kind;
    article.dataset.pitch = "angle";
    const stair = kind === "stair";
    article.innerHTML = '<div class="row"><h2></h2><button type="button" class="ghost remove-section">Remove</button></div>'
      + (stair
        ? '<input type="hidden" name="sINDEX_kind" value="stair"><div><label>Length is measured to</label><select name="sINDEX_measure"><option value="centres">Post centres</option><option value="post_face">Outside of the post</option><option value="plate_edge">Edge of the base plate</option><option value="wall_face">Wall face</option><option value="wall_to_wall">Wall to wall</option></select></div><div><label>How did you measure the length?</label><select name="sINDEX_length_kind"><option value="slope">Along the rail</option><option value="horizontal">Horizontal going</option></select></div><div><label>Pitch from</label><select name="sINDEX_pitch_entry" class="pitch-entry"><option value="angle">An angle</option><option value="steps">The steps</option></select></div><div class="when-angle pitch-angle"><div><label>Length (mm)</label><input name="sINDEX_length" inputmode="decimal"></div></div><div><label>Direction</label><select name="sINDEX_down"><option value="0">Rises</option><option value="1">Descends</option></select></div><div class="pitch-angle"><div><label>Angle (degrees)</label><input name="sINDEX_pitch" inputmode="decimal"></div></div><div class="pitch-steps grid"><div><label>Number of steps</label><input name="sINDEX_steps" inputmode="numeric"></div><div><label>Riser (mm)</label><input name="sINDEX_riser" inputmode="decimal"></div><div><label>Going (mm)</label><input name="sINDEX_tread" inputmode="decimal"></div></div>'
        : '<input type="hidden" name="sINDEX_kind" value="flat"><input type="hidden" name="sINDEX_length_kind" value="horizontal"><input type="hidden" name="sINDEX_pitch_entry" value="angle"><input type="hidden" name="sINDEX_pitch" value="0"><div><label>Length is measured to</label><select name="sINDEX_measure"><option value="centres">Post centres</option><option value="post_face">Outside of the post</option><option value="plate_edge">Edge of the base plate</option><option value="wall_face">Wall face</option><option value="wall_to_wall">Wall to wall</option></select></div><div><label>Length (mm)</label><input name="sINDEX_length" inputmode="decimal"></div>')
      + '<div class="join" data-join><details><summary>More options</summary><div><label>Join to the next section</label><select name="sINDEX_transition"><option value="post">Plumb post</option><option value="mitre">Mitre the rails</option></select></div><div><label>Corner in plan</label><select name="sINDEX_corner"><option value="0">No</option><option value="1">Yes, a 90° turn</option></select></div><input type="hidden" name="sINDEX_widths" value=""><div><label>Panel count</label><input name="sINDEX_bays" inputmode="numeric" placeholder="Automatic"></div></details></div>';
    return article;
  }
  document.getElementById("add-flat")?.addEventListener("click", () => { root.insertBefore(blank("flat"), root.querySelector(".row.noprint")); joins(); redraw(); });
  document.getElementById("add-stair")?.addEventListener("click", () => { root.insertBefore(blank("stair"), root.querySelector(".row.noprint")); joins(); redraw(); });
  joins();
  redraw();
})();
</script>`;

/** Workshop columns. Lengths and first cuts are along the rail, including a stair. */
function angleText(value: number | undefined): string {
  return (value ?? 0).toFixed(1);
}

export function cutScheduleHtml(lines: BomLine[]): string {
  const cuts = lines.filter((line) => line.group === "cut");
  if (!cuts.length) return "";
  const rows = cuts
    .map((line) => {
      const punch = line.wallEndCut
        ? "Wall bracket"
        : line.firstCutMm != null
          ? `First cut ${line.firstCutMm}${line.firstCutEndMm != null ? ` / ${line.firstCutEndMm}` : ""}${line.balusterQty != null ? ` · Baluster qty ${line.balusterQty}` : ""}${line.holeSpacingMm != null ? ` · Hole spacing ${line.holeSpacingMm}` : ""}`
          : "";
      return `<tr><td>${esc(line.code)}</td><td>${esc(line.description)}</td><td>${line.lengthMm ?? ""}</td><td>${line.qty}</td><td>${angleText(line.endAngleDeg)}</td><td>${angleText(line.endAngle2Deg)}</td><td>${esc(punch)}</td></tr>`;
    })
    .join("");
  return `<h2>Cutting sheet</h2>
    <table><thead><tr><th>Code</th><th>Description</th><th>Length</th><th>Qty</th><th>Angle L</th><th>Angle R</th><th>Punch / drilling</th></tr></thead><tbody>${rows}</tbody></table>`;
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
