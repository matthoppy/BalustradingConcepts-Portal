import { workshopSheet } from "./workshop";
import { WORKSHOP_CSS } from "./workshop-style";
import type { BomLine, DesignInput, DesignResult, SectionInput, SystemDef } from "../designer/types";
import { design } from "../designer/engine";
import { capFlush, onRun, spanLimitMm, stairHere } from "../designer/ends";
import { isExtreme } from "../designer/extreme";
import { FINISHES, postsFor, SUBSTRATES, PANORAMA_SUBSTRATES, styleShape, type StyleShape } from "../designer/form";
import { capsForSystem } from "../designer/unex";
import { render3d, renderElevation, renderFinCorners, renderPlan, renderSwitchedCorner } from "../designer/svg";
import { colourHex, POWDER_COATS } from "../designer/profiles";
import { stepsText } from "../designer/stairs";
import { channelPackingMm, isWetTimber } from "../designer/panorama";
import { FIXING_SPECS, fixingSpecsFor } from "../designer/fixings";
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
  const plan = livePlan(system, input, opts.result);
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
      <div class="elev-viewport" id="elev-viewport"><div id="live-svg">${drawing}</div><div id="live-plan">${plan}</div></div>
      <p class="help">Tap a blue figure to change it: lengths, steps, rise and going, angles and corners. The balustrade is rebuilt on the surface, and the cutting list and the bill update with it. ${limit ? `Posts stay inside ${limit} mm.` : ""} A rake is one straight line.</p>
    </div>
    <style>${WORKSHOP_CSS}</style><div id="live-cuts">${opts.result ? workshopSheet(opts.result,"Designer · Review") : ""}</div>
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
          ${box("Height (mm)", `<input name="height" value="${input.heightMm}" inputmode="decimal" ${lock}>`, shape.overallHeight ? system.code === "panorama" ? "Overall, to the top of the rail, or the glass when there is no rail." : "Overall, to the top of the rail." : "Deck default: to the top of the post, above FFL. A stair can be measured to the top of the cap, above the pitch line.")}
          ${shape.overallHeight ? hidden("height_to", system.code === "topline" ? "post" : "cap") : box("Height is measured to", `<select name="height_to" ${lock}>${option("post", "Top of the post", (input.heightDatum ?? "post") === "post")}${option("cap", "Top of the cap", input.heightDatum === "cap")}</select>`, "The deck default is the top of the post. Choose the top of the cap when the height is to the top of the handrail.")}
          ${box(system.code === "panorama" ? "FFL to the top of the channel (mm)" : "Base above pitch line or FFL (mm)", `<input name="base_above" value="${input.baseAbovePitchMm ?? 0}" inputmode="decimal" ${lock}>`, system.code === "panorama" ? "0 when the channel is flush with the floor. Type a minus if it sits below. The glass is what is in the channel (98) plus what is above it." : "Vertical distance from the pitch line, or from FFL, up to the surface the posts fix to. A deck is 0. The Suntory stringer is 70.")}
          ${fixingField(shape, input, lock)}
          ${shape.substrates ? box("What it fixes to", `<select name="substrate" ${lock}>${choices(system.code === "panorama" ? PANORAMA_SUBSTRATES : SUBSTRATES, input.substrate)}</select>`) : hidden("substrate", input.substrate)}
          ${system.code === "panorama" ? channelPackingFields(input, lock) : ""}
          ${shape.posts && !system.sMaxMm && !limit ? box("Posts", `<input name="posts" value="${input.posts}" inputmode="numeric" ${lock}>`, "How many posts, including the ends. Count a wall or an existing post at an end as one.") : hidden("posts", String(input.posts))}
          ${shape.wallEnds ? box("Ends on a wall", `<input name="wall_ends" value="${input.wallEnds}" inputmode="numeric" ${lock}>`, "Those ends do not get an extrusion post.") : hidden("wall_ends", String(input.wallEnds))}
          ${gapField(shape, input, lock)}
          ${shape.slats ? slatFields(input, lock) : hidden("slat_code", input.slatCode ?? "") + hidden("slat_axis", input.slatAxis ?? "")}
          ${shape.cap ? box(system.code === "panorama" ? "Top rail" : "Top cap", `<select name="cap" ${lock}>${system.code === "panorama" ? option("", "No top rail", !input.capProfile) : ""}${codeChoices(capsForSystem(system).map((cap) => cap.code), input.capProfile)}</select>`, capHelp(system)) : hidden("cap", input.capProfile)}
          ${shape.post ? box("Post", `<select name="post" ${lock}>${choices(postsFor(system), input.postProfile)}</select>`) : hidden("post", input.postProfile)}
          ${shape.glass ? glassFields(opts.fills, input, shape, lock) : hiddenGlass(input)}
          ${box("Finish", `<select name="finish" ${lock}>${choices(FINISHES, input.finishGroup)}</select>`)}
          ${box("Loading class", `<select name="loading_class" ${lock}>${option("", system.code === "panorama" ? "Not set, closest clamps" : isExtreme(system.code) ? "Heaviest for the post" : "Don't check post centres", !input.loadingClass)}${option("N07", "N07C / N07R", input.loadingClass === "N07")}${shape.overallHeight ? option("N15", "N15 (C1/C2 and D)", input.loadingClass === "N15") + option("N20", "N20 (C5)", input.loadingClass === "N20") + option("N30", "N30 (C5)", input.loadingClass === "N30") : ""}${option("N03R", "N03R", input.loadingClass === "N03R")}${option("NPF", "Not preventing falls", input.loadingClass === "NPF")}</select>`, system.code === "panorama" ? "Sets the clamp centres, with the wind speed." : "Checks the bay widths against the Unex maximum post centres (S max) where the style has a table.")}
          ${box("Design wind speed (m/s)", `<input name="wind_speed" value="${input.windSpeedMs ?? ""}" inputmode="decimal" ${lock}>`, "From the wind zone, manual pp63-64. Not needed for N03R.")}
          ${fixingSpecsFor(system.code).length ? box("Fixing (Unex spec)", `<select name="fixing_spec" ${lock}>${option("", "Don't check the fixing", !input.fixingSpec)}${fixingSpecsFor(system.code).map((f) => option(f.id, `${f.label} (${f.spec})`, input.fixingSpec === f.id)).join("")}</select>`, "The check takes the lesser of the style and fixing S max.") : ""}
          ${fixingSpecsFor(system.code).length ? box("Fixing detail", `<input name="fixing_detail" value="${esc(input.fixingDetail ?? "")}" list="fixing-details" ${lock}><datalist id="fixing-details">${[...new Set(FIXING_SPECS.flatMap((f) => f.details ?? []))].map((d) => `<option value="${d}">`).join("")}</datalist>`, (FIXING_SPECS.find((f) => f.id === input.fixingSpec)?.detailLabel ?? "t, joist or slab depth, embedment, studs or fastener") + ". Sizes in between use the next size down.") : ""}
          ${colourField(input, lock)}
        </div>
      </section>
      <section class="card" id="sections">
        <h2>The run</h2>
        <p class="help">${system.code === "panorama" ? "Add each straight piece in the order you walk it. A corner goes between two pieces." : "Add each straight piece in the order you walk it. Start at the top post, add the flat landing, then a stair that descends. A positive angle still rises when Direction is Rises."}</p>
        ${box("Sides", `<select name="sides" ${lock}>${option("1", "One side", (input.sides ?? 1) !== 2)}${option("2", "Both sides of the stair (x 2)", input.sides === 2)}</select>`, "Both sides builds the same run again on the other side as a mirror image, so every part and the price double.")}
        ${shape.posts ? endSelect("start_end", "Start of the run", onRun(input, "start") ? "run" : stairHere(input, "start") ? "stair" : capFlush(input, "start") ? "flush" : input.startEnd, lock) : system.code === "panorama" ? glassEnd("start_end", "Start of the run", input.startEnd, lock) : ""}
        ${sections.map((section, index) => sectionCard(section, index, sections.length, lock, system.code)).join("")}
        ${opts.editable ? `<p class="row noprint"><button type="button" id="add-flat">Add flat section</button><button type="button" class="ghost" id="add-stair">Add stair section</button></p>
        <template id="tpl-flat">${sectionCard({ lengthMm: 0 }, "INDEX", 2, "", system.code)}</template>
        <template id="tpl-stair">${sectionCard({ lengthMm: 0, pitchEntry: "steps", pitchDeg: 1 }, "INDEX", 2, "", system.code)}</template>` : ""}
        ${shape.posts ? endSelect("finish_end", "End of the run", onRun(input, "finish") ? "run" : stairHere(input, "finish") ? "stair" : capFlush(input, "finish") ? "flush" : input.finishEnd, lock) : system.code === "panorama" ? glassEnd("finish_end", "End of the run", input.finishEnd, lock) : ""}
        ${shape.posts ? `<div class="run-height">${box("Landing balustrade height (mm)", `<input name="landing_run_height" value="${input.landingRunHeightMm ?? 1000}" inputmode="decimal" ${lock}>`, "Above the landing floor. The stair keeps its own height, and its top rail has to land on the post below the landing's top rail.")}</div>` : ""}
        ${shape.posts ? box("Building to outside of post (mm)", `<input name="wall_setoff" value="${input.wallSetoffMm ?? system.parameters.wallSetoffMm ?? 55}" inputmode="decimal" ${lock}>`, "Used when an end is a building with the post set off. Measured to the outside face of the post.") : ""}
        ${shape.posts ? box("Building end clearance (mm)", `<input name="building_clearance" value="${input.buildingEndClearanceMm ?? system.parameters.buildingEndClearanceMm ?? 20}" inputmode="decimal" ${lock}>`, "The cap stops this far off the wall. The top rail stops 1 mm closer.") : ""}
        ${shape.posts ? box("Decking (mm)", `<input name="decking" value="${input.deckingMm ?? system.parameters.deckingMm ?? 20}" inputmode="decimal" ${lock}>`, "Face (side) fix only. Added to the joist for the post below FFL.") : ""}
        ${shape.posts ? box("Switch fixing direction", `<input name="turned_posts" value="${(input.turnedPosts ?? []).join(", ")}" placeholder="1, 2" ${lock}>`, "Face (side) fix only, where the drill won't fit. Tap P1, P2 on the drawing, or type the post numbers here. Tap again to switch back.") : ""}
        ${shape.posts ? box("Joist (mm)", `<input name="joist" value="${input.joistMm ?? system.parameters.joistMm ?? 190}" inputmode="decimal" ${lock}>`, "Face (side) fix only. 20 mm decking plus 190 mm joist is 210 mm below FFL.") : ""}
        ${shape.posts ? box("Top fix: deck edge to post centres (mm)", `<input name="set_back" value="${input.setBackMm ?? ""}" inputmode="decimal" ${lock}>`, "How far in the chalk line goes. It prints on the site install sheet and changes no lengths.") : ""}
        ${shape.posts ? box("Plate clearance past the edge (mm)", `<input name="plate_clearance" value="${input.plateClearanceMm ?? 0}" inputmode="decimal" ${lock}>`, "Used when an end is the stringer or deck edge. 0 keeps the base plate flush with the end. The post centre sits back by half the plate.") : ""}
        ${system.code === "panorama" ? hidden("underspace", String(input.underspaceMm ?? 0)) : box("Bottom rail gap (mm)", `<input name="underspace" value="${input.underspaceMm ?? system.parameters.underspace ?? 68}" inputmode="decimal" ${lock}>`, `Vertical gap from the fixing surface up to the bottom rail or the glass. The default for this style is ${system.parameters.underspace ?? 68}. This is not the height of the stringer.`)}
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

function livePlan(system: SystemDef, input: DesignInput, result: DesignResult | null): string {
  try {
    const drawing = result?.drawing ?? design(system, input).drawing;
    return renderSwitchedCorner(drawing) + renderPlan(drawing) + renderFinCorners(drawing) + render3d(drawing);
  } catch {
    return "";
  }
}

function colourField(input: DesignInput, lock: string): string {
  const hex = colourHex(input.colourName, input.finishGroup);
  const list = POWDER_COATS.map((coat) => `<option value="${esc(coat.name)}">${esc(coat.category.replace("PC", "P"))} ${esc(coat.finish)}</option>`).join("");
  const groups: Array<[string, string]> = [["PC1", "P1 standard"], ["PC2", "P2"], ["PC3", "P3"]];
  const chips = groups
    .map(([cat, label]) => {
      const row = POWDER_COATS.filter((coat) => coat.category === cat)
        .map(
          (coat) =>
            `<button type="button" class="swatch" data-colour="${esc(coat.name)}" data-cat="${cat}" title="${esc(`${coat.name} (${label}, ${coat.finish}, ${coat.code})`)}" style="background:${coat.hex}" ${lock}></button>`,
        )
        .join("");
      return `<div class="swatch-group"><small>${label}</small>${row}</div>`;
    })
    .join("");
  return `<div class="colour-field"><label>Powder coat colour</label>
    <div class="row"><span class="swatch big" id="colour-swatch" style="background:${hex}"></span><input name="colour" list="coat-list" value="${esc(input.colourName ?? "")}" placeholder="For example Ironsand" ${lock}></div>
    <datalist id="coat-list">${list}</datalist>
    <div class="swatches noprint">${chips}</div>
    <p class="help">Unex colour list, 1 Oct 2026. Picking a P2 or P3 colour sets the finish so it prices right. Colours not listed are POA. Shades on screen are a guide only.</p></div>`;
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
  ["wall", "Wall or existing post, rails mounted to it"],
  ["run", "Top rail wall mounted to the landing's straight run"],
  ["flush", "End post, top cap flush with it (beside a stair post)"],
  ["stair", "End post with a stair rail mounted to it"],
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
    ["deck_edge", "Deck edge, corner to corner or to the house"],
  ];
  const value = current || "centres";
  return box("Length is measured to", `<select name="s${index}_measure" ${lock}>${pairs.map(([code, label]) => option(code, label, code === value)).join("")}</select>`);
}

function endSelect(name: string, label: string, current: string | undefined, lock: string): string {
  return box(label, `<select name="${name}" ${lock}>${ENDS.map(([value, text]) => option(value, text, (current ?? "post") === value)).join("")}</select>`, "This changes the post, the end cap and the wall plate.");
}

/** What goes behind the Panorama channel. Blank follows the substrate. */
function channelPackingFields(input: DesignInput, lock: string): string {
  const usual = channelPackingMm({ substrate: input.substrate });
  return box("Behind the channel (mm)", `<input name="channel_packing" value="${input.channelPackingMm ?? ""}" placeholder="${usual}" inputmode="decimal" ${lock}>`, "Face to the back of the channel. Blank uses 0 on dry timber and steel, 2 on wet timber (EPDM) and 11.5 on concrete (10 packer and 1.5 gasket). It moves the corner glass and the mitres.")
    + (isWetTimber(input.substrate) ? box("EPDM behind the channel", `<select name="channel_epdm" ${lock}>${option("strip", "Full length strip", input.channelEpdm !== "washer")}${option("washer", "Washer on each coach screw", input.channelEpdm === "washer")}</select>`, "Washers can move and don't sit flat.") : input.channelEpdm === "washer" ? hidden("channel_epdm", "washer") : "");
}

/** Panorama has no posts, so a run just stops free or at a wall. */
function glassEnd(name: string, label: string, current: string | undefined, lock: string): string {
  return box(label, `<select name="${name}" ${lock}>${option("post", "Free end", current !== "wall")}${option("wall", "Wall", current === "wall")}</select>`, "At a wall the top rail gets a wall plate.");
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
    ${shape.sideRail ? box("Side rail", `<select name="side_rail" ${lock}>${option("0", "No", !input.sideRail)}${option("1", "Yes", !!input.sideRail)}</select>`, shape.overallHeight ? "On the inside face of the glass, instead of a top rail." : "VRE rail on the inside of the posts, level with the top of the glass. Takes toughened glass, not laminated.") : hidden("side_rail", input.sideRail ? "1" : "0")}`;
}

function hiddenGlass(input: DesignInput): string {
  return hidden("glass", input.glassCode) + hidden("thickness", String(input.glassThicknessMm || "")) + hidden("laminated", input.glassLaminated ? "1" : "0") + hidden("interlayer", input.glassInterlayer || "none") + hidden("side_rail", input.sideRail ? "1" : "0");
}

const PITCH_ENTRIES: Array<[string, string]> = [
  ["steps", "Steps, all the same"],
  ["each_step", "Each step on its own"],
  ["rise_going", "Total rise and going (stringer or pitch line)"],
  ["angle", "Length and angle"],
];

function pitchEntryOf(section: SectionInput): string {
  if (section.surface?.mode) return section.surface.mode;
  return section.pitchEntry === "steps" ? "steps" : "angle";
}

function sectionCard(section: SectionInput, index: number | string, total: number, lock: string, style = ""): string {
  const stair = isStair(section);
  const last = typeof index === "number" && index === total - 1;
  const open = section.transitionAfter === "mitre" || section.cornerAfter || section.bays != null;
  const i = String(index);
  // The fin and all-glass corners have their own drawings, always turning right.
  const sided = !["finline", "topline", "panorama", "vetro"].includes(style);
  const entry = pitchEntryOf(section);
  const surface = section.surface;
  const body = stair
    ? `${hidden(`s${i}_kind`, "stair")}
      <div class="grid">
        ${box("Measure the stair by", `<select name="s${i}_pitch_entry" class="pitch-entry" ${lock}>${PITCH_ENTRIES.map(([value, label]) => option(value, label, value === entry)).join("")}</select>`, "Pick whatever you measured on site. The rake runs from the first nosing to the last, and the balustrade is built on it.")}
        ${box("Direction", `<select name="s${i}_down" ${lock}>${option("0", "Rises", (section.pitchDeg ?? 0) >= 0 && !section.descends)}${option("1", "Descends", (section.pitchDeg ?? 0) < 0 || !!section.descends)}</select>`, "Rises climbs from the start of this piece. Descends drops, so the flat landing can sit at the top.")}
        ${style === "panorama" ? hidden(`s${i}_measure`, "centres") : measureSelect(i, section.measure, lock)}
      </div>
      <div class="pg grid" data-for="steps">
        ${box("Number of steps", `<input name="s${i}_steps" value="${section.pitchEntry === "steps" ? section.stepCount || "" : ""}" inputmode="numeric" ${lock}>`)}
        ${box("Riser (mm)", `<input name="s${i}_riser" value="${section.pitchEntry === "steps" ? section.riserMm || "" : ""}" inputmode="decimal" ${lock}>`)}
        ${box("Going (mm)", `<input name="s${i}_tread" value="${section.pitchEntry === "steps" ? section.treadMm || "" : ""}" inputmode="decimal" ${lock}>`, "Nosing to nosing. The length is worked out from the steps.")}
      </div>
      <div class="pg" data-for="each_step">
        ${box("Each step, riser then going (mm)", `<textarea name="s${i}_each" rows="5" class="steps-list" placeholder="180 250&#10;178 255&#10;182 250" ${lock}>${esc(stepsText(surface?.mode === "each_step" ? surface.steps : undefined))}</textarea>`, "One step per line, in walking order. Tap a riser or going on the drawing to change it.")}
      </div>
      <div class="pg grid" data-for="rise_going">
        ${box("Total rise (mm)", `<input name="s${i}_total_rise" value="${surface?.mode === "rise_going" ? surface.riseMm || "" : ""}" inputmode="decimal" ${lock}>`, "Vertical, first nosing to last nosing, or along the stringer top.")}
        ${box("Total going (mm)", `<input name="s${i}_total_going" value="${surface?.mode === "rise_going" ? surface.goingMm || "" : ""}" inputmode="decimal" ${lock}>`, "Horizontal over the same points.")}
        ${box("Steps (optional)", `<input name="s${i}_rg_steps" value="${surface?.mode === "rise_going" ? surface.stepCount || "" : ""}" inputmode="numeric" ${lock}>`, "Draws the steps and checks the gap under the bottom rail.")}
      </div>
      <div class="pg grid" data-for="angle">
        ${box("Length (mm)", `<input name="s${i}_length" value="${!surface && section.pitchEntry !== "steps" ? section.lengthMm || "" : ""}" inputmode="decimal" ${lock}>`)}
        ${box("Length is", `<select name="s${i}_length_kind" ${lock}>${option("slope", "Along the rail", section.lengthKind !== "horizontal")}${option("horizontal", "Horizontal going", section.lengthKind === "horizontal")}</select>`)}
        ${box("Angle (degrees)", `<input name="s${i}_pitch" value="${section.pitchDeg && !surface && section.pitchEntry !== "steps" ? Math.round(Math.abs(section.pitchDeg) * 100) / 100 : ""}" inputmode="decimal" ${lock}>`, "Degrees from horizontal.")}
      </div>`
    : `${hidden(`s${i}_kind`, "flat")}
      ${hidden(`s${i}_length_kind`, "horizontal")}
      ${hidden(`s${i}_pitch_entry`, "angle")}
      ${hidden(`s${i}_pitch`, "0")}
      <div class="grid">
        ${box("Length (mm)", `<input name="s${i}_length" value="${section.lengthMm || ""}" inputmode="decimal" ${lock}>`, "Straight, measured along the floor.")}
        ${style === "panorama" ? hidden(`s${i}_measure`, "centres") : measureSelect(i, section.measure, lock)}
      </div>`;
  return `<article class="card section" data-section data-kind="${stair ? "stair" : "flat"}" data-pitch="${stair ? entry : "angle"}">
    <div class="row"><h2>Section ${typeof index === "number" ? index + 1 : ""} · ${stair ? "Stair" : "Flat"}</h2>${lock ? "" : `<button type="button" class="ghost remove-section">Remove</button>`}</div>
    ${body}
    <div class="join" data-join ${last ? "hidden" : ""}>
      <details ${open ? "open" : ""}>
        <summary>Join and corner</summary>
        <div class="grid">
        ${box("Join to the next section", `<select name="s${i}_transition" ${lock}>${option("post", "Plumb post", section.transitionAfter !== "mitre")}${option("mitre", "Mitre the rails", section.transitionAfter === "mitre")}</select>`, "A plumb post stands upright. A mitre cuts the rails where the slope changes.")}
        ${stair ? "" : box("Top over this landing", `<select name="s${i}_top_rake" ${lock}>${option("0", "Level", !section.topRake)}${option("1", "Follows the stair rake", !!section.topRake)}</select>`, "Following the rake runs the cap and top rail straight on to the landing post, which is cut taller. Only the bottom rail doglegs. Needs a mitre join with no post at the top of the stair. Tap the top rail on the drawing to switch.")}
        ${box("Corner in plan", `<select name="s${i}_corner" ${lock}>${option("0", "No, straight on", !section.cornerAfter)}${option("1", "Yes, it turns", !!section.cornerAfter && (!sided || !section.cornerTurn))}${sided ? `${option("left", "Yes, back towards the house", !!section.cornerAfter && section.cornerTurn === "left")}${option("right", "Yes, out from the house (inside corner)", !!section.cornerAfter && section.cornerTurn === "right")}` : ""}</select>`, sided ? "Seen from outside, P1 on the left. A corner goes back towards the house and a stair comes out from it, so pick one of the others only when yours goes the other way." : "")}
        ${box("Corner angle (degrees)", `<input name="s${i}_corner_deg" value="${section.cornerDeg ?? 90}" inputmode="decimal" ${lock}>`, "How far the run turns in plan. 90 is square. Tap the angle on the plan to change it.")}
        ${style === "finline" ? box("Bottom channel at the corner", `<select name="s${i}_corner_through" ${lock}>${option("this", "This one runs through", section.cornerThrough !== "next")}${option("next", "Next one runs through", section.cornerThrough === "next")}</select>`, "The channels are not mitred: the other one butts up to it. Tap the blue wording under the corner drawing to swap.") : style === "panorama" ? box("Glass at the corner", `<select name="s${i}_corner_through" ${lock}>${option("this", "This section's pane runs past", section.cornerThrough !== "next")}${option("next", "Next section's pane runs past", section.cornerThrough === "next")}</select>`, "The other pane stops 20 clear of it. Tap the blue wording under the corner drawing to swap.") : hidden(`s${i}_corner_through`, section.cornerThrough ?? "this")}
        ${hidden(`s${i}_widths`, section.bayWidthsMm?.join(",") ?? "")}
        ${box("Panel count", `<input name="s${i}_bays" value="${section.bays ?? ""}" inputmode="numeric" ${lock} placeholder="Automatic">`, "Leave blank. The style splits the length into equal panels. A mitre does not get a post unless the span needs one.")}
        </div>
      </details>
    </div>
  </article>`;
}

function isStair(section: SectionInput): boolean {
  return !!section.surface || section.pitchEntry === "steps" || Math.abs(section.pitchDeg ?? 0) > 0.05;
}

function capHelp(system: SystemDef): string {
  const build = system.build;
  if (!build) return "Clips onto the inner rail.";
  const cut = build.capCut === "insert" ? "Each piece is cut to the same length as the inner rail, including the mitre." : "One length for the section.";
  return `Clips onto ${build.insert}. ${cut}${system.code === "panorama" ? " The Opus S25 slots straight over the glass." : ""}`;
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
  return rows.map((code) => option(code, code === "S25" ? "S25 stainless link rail" : code, code === current)).join("");
}

const BUILDER_SCRIPT = `<script>
(function () {
  const root = document.getElementById("sections");
  if (!root) return;
  function pitchOf(article) {
    const entry = article.querySelector(".pitch-entry");
    if (article.dataset.kind === "stair") article.dataset.pitch = entry ? entry.value : "steps";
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
    const tpl = document.getElementById(kind === "stair" ? "tpl-stair" : "tpl-flat");
    return tpl.content.firstElementChild.cloneNode(true);
  }
  document.getElementById("add-flat")?.addEventListener("click", () => { root.insertBefore(blank("flat"), root.querySelector(".row.noprint")); joins(); redraw(); });
  document.getElementById("add-stair")?.addEventListener("click", () => { root.insertBefore(blank("stair"), root.querySelector(".row.noprint")); joins(); redraw(); });
  const form = root.closest("form");
  const swatch = document.getElementById("colour-swatch");
  form?.addEventListener("click", (event) => {
    const chip = event.target.closest("[data-colour]");
    if (!chip) return;
    const input = form.querySelector('[name="colour"]');
    if (!input) return;
    input.value = chip.dataset.colour;
    if (swatch) swatch.style.background = chip.style.background;
    setFinish(chip.dataset.cat);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  form?.querySelector('[name="colour"]')?.addEventListener("input", (event) => {
    const value = event.target.value.trim().toLowerCase();
    const chip = [...form.querySelectorAll("[data-colour]")].find((item) => item.dataset.colour.toLowerCase() === value);
    if (swatch) swatch.style.background = chip ? chip.style.background : (/^#[0-9a-f]{6}$/.test(value) ? value : "#2f3a42");
    if (chip) setFinish(chip.dataset.cat);
  });
  function setFinish(cat) {
    const finish = form?.querySelector('[name="finish"]');
    if (!finish || !cat || finish.value === cat) return;
    finish.value = cat;
    finish.dispatchEvent(new Event("change", { bubbles: true }));
  }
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

/** A Print button for the drawings and cutting list pages. Hidden on paper. */
export function printBar(label: string): string {
  return `<p class="noprint row print-bar"><button type="button" class="button" onclick="window.print()">Print ${esc(label)}</button><span class="muted">Or save as PDF from the print window.</span></p>`;
}

export function quoteLinks(jobId: number, versionId: number, status: string): string {
  return `<p class="noprint row">
    <a class="button quiet" href="/app/jobs/${jobId}/quotes/${versionId}/drawings">Drawings</a>
    <a class="button quiet" href="/app/jobs/${jobId}/quotes/${versionId}/cutting">Cutting list</a>
    <a class="button quiet" href="/app/jobs/${jobId}/site?quote=${versionId}">Site install sheet</a>
    <a class="button quiet" href="/app/jobs/${jobId}/quotes/${versionId}/glass.pdf">Glass PDF</a>
    <a class="button quiet" href="/app/jobs/${jobId}/quotes/${versionId}/glass.zip">Glass DXF zip</a>
    <a class="button ghost" href="/app/jobs/${jobId}/quotes/${versionId}">Quote</a>
    ${status === "draft" ? "" : `<span class="muted">Frozen ${esc(statusLabel(status))}</span>`}
  </p>`;
}
