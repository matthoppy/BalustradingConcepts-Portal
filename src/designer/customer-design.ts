/**
 * Turns a design a customer drew in SetOut into runs for the Portal's own designer.
 *
 * The sizes are the customer's, off their own tape. The set-out is the Portal's: the post spacing, the
 * insets at the house and the corners, and every cut length come from the same engine as a run typed
 * in by hand. SetOut's own figures are only used to hold the spacing to what the customer was shown.
 *
 * SetOut's document is packages/barriers in matthoppy/setout, format 1. Sides are walked with the deck
 * on the left hand, so P1 is on the left seen from outside, the same as here.
 */
import { findRange } from "../fence/engine";
import { getSystem } from "./catalogue";
import { design } from "./engine";
import { equalPanelCount, postAlongMm, prepareMeasuredInput, spanLimitMm } from "./ends";
import { fixingMax } from "./fixings";
import { panoramaGlass } from "./panorama";
import { plateFootprintMm, resolvePlates } from "./plates";
import { numberedPosts } from "./posts";
import { coatCategory } from "./profiles";
import { spanMax } from "./spans";
import { resolveSegments } from "./stairs";
import type { DesignInput, EndKind, SectionInput, SystemDef } from "./types";

export const DESIGN_FORMAT = 1;

export interface CustomerStair {
  /** Every step up counted, the last one onto the deck included. */
  steps: number;
  riseMm: number;
  goingMm: number;
  widthMm: number;
  /** "out" runs away from the deck, square to the side it meets. "along" carries straight on. */
  dir: "out" | "along";
  both: boolean;
}

export interface CustomerSide {
  lengthMm: number;
  /** Turn at its far end. Plus is an outside corner. */
  turn: number;
  gate?: { at: "start" | "middle" | "end" | number; wideMm: number };
}

export interface CustomerDesign {
  project: "balustrade" | "pool" | "boundary";
  place: "deck" | "path";
  sides: CustomerSide[];
  stairStart?: CustomerStair;
  stairEnd?: CustomerStair;
  style: string;
  heightMm: number;
  fixing: "top" | "side";
  rail: boolean;
  glass: "clear" | "grey" | "frosted";
  colour: string;
  surface: "timber" | "concrete" | "tiles" | "lawn" | "unsure";
}

/** What SetOut worked out from the same design. All of it is optional: the job is made without it. */
export interface SetOutFigures {
  /** The most between post centres the customer's picture was drawn to. */
  mostMm?: number;
  /** Deck edge in to the line of the post centres on a top fix. */
  lineInMm?: number;
  /** Each side with a gate, piece by piece from its start. */
  gates?: Array<{ side: number; leftMm: number; gateMm: number; rightMm: number }>;
  /** Panels on each side in the customer's picture. */
  panels?: number[];
}

/** One of the customer's lengths, and what it became. */
export interface SideUsed {
  label: string;
  typedMm: number;
  /** What the customer put in, when that wasn't a length: stairs are so many steps. */
  typed?: string;
  /** The section's length in the run: along the deck edge, or between post centres. */
  runMm: number;
  why: string;
  /** Panels in the customer's picture and in the run. Left out for fins, and the picture's for stairs. */
  shownPanels?: number;
  panels?: number;
  /** The widest of those panels, post centre to post centre. */
  centresMm?: number;
  /** The run is made twice, so there are this many panels on each side. */
  eachSide?: boolean;
}

export interface PlannedRun {
  name: string;
  system: string;
  input: DesignInput;
  sides: SideUsed[];
}

export interface DesignPlan {
  runs: PlannedRun[];
  /** The fence calculator, filled in. Boundaryline and Urban Group are priced there. */
  fence?: Record<string, string>;
  /** Parts of the design with no run, and why. */
  byHand: string[];
  /** What was assumed, for whoever opens the job. */
  assumed: string[];
  /** There are runs, and so a price, but not for the stairs. */
  stairsLeftOut?: boolean;
}

// ---------------------------------------------------------------------------
// Reading the document
// ---------------------------------------------------------------------------

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const within = (v: unknown, least: number, most: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= least && v <= most;
const oneOf = <T extends string>(v: unknown, allowed: readonly T[]): v is T => typeof v === "string" && (allowed as readonly string[]).includes(v);

function readStair(v: unknown): CustomerStair | null {
  if (!isObject(v)) return null;
  const { steps, riseMm, goingMm, widthMm, dir, both } = v;
  if (!within(steps, 2, 40) || !within(riseMm, 50, 300) || !within(goingMm, 100, 600) || !within(widthMm, 300, 10_000)) return null;
  if (!oneOf(dir, ["out", "along"] as const)) return null;
  return { steps: Math.round(steps), riseMm, goingMm, widthMm, dir, both: both === true };
}

function readSide(v: unknown): CustomerSide | null {
  if (!isObject(v) || !within(v.lengthMm, 100, 100_000) || !within(v.turn, -90, 90)) return null;
  const side: CustomerSide = { lengthMm: v.lengthMm, turn: v.turn };
  if (v.gate !== undefined) {
    const gate = v.gate;
    if (!isObject(gate) || !within(gate.wideMm, 300, 5000)) return null;
    if (!oneOf(gate.at, ["start", "middle", "end"] as const) && !within(gate.at, 0, 100_000)) return null;
    side.gate = { at: gate.at, wideMm: gate.wideMm };
  }
  return side;
}

/** A design to work from, or null when it isn't one this knows how to read. The job is still made then, without runs. */
export function readCustomerDesign(document: unknown): CustomerDesign | null {
  if (!isObject(document) || document.format !== DESIGN_FORMAT || document.kind !== "barrier" || !isObject(document.design)) return null;
  const d = document.design;
  if (!oneOf(d.project, ["balustrade", "pool", "boundary"] as const) || !oneOf(d.fixing, ["top", "side"] as const)) return null;
  if (!oneOf(d.surface, ["timber", "concrete", "tiles", "lawn", "unsure"] as const)) return null;
  if (typeof d.style !== "string" || !within(d.heightMm, 300, 3000) || !Array.isArray(d.sides) || d.sides.length < 1 || d.sides.length > 12) return null;
  const sides = d.sides.map(readSide);
  if (sides.some((side) => side === null)) return null;
  const stairs = [d.stairStart, d.stairEnd].map((stair) => (stair === undefined ? undefined : readStair(stair)));
  if (stairs.includes(null)) return null;
  return {
    project: d.project,
    place: d.place === "path" ? "path" : "deck",
    sides: sides as CustomerSide[],
    ...(stairs[0] ? { stairStart: stairs[0] } : {}),
    ...(stairs[1] ? { stairEnd: stairs[1] } : {}),
    style: d.style.slice(0, 60),
    heightMm: d.heightMm,
    fixing: d.fixing,
    rail: d.rail === true,
    glass: oneOf(d.glass, ["clear", "grey", "frosted"] as const) ? d.glass : "clear",
    colour: typeof d.colour === "string" ? d.colour.trim().slice(0, 80) : "",
    surface: d.surface,
  };
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

/** SetOut's style, as a system here and the post Unex uses for that fixing. */
function styleFor(d: CustomerDesign): { code: string; post?: string } | null {
  const side = d.fixing === "side";
  switch (d.style) {
    case "x1500":
      return { code: "extreme", post: side ? "HPU2" : "HPH" };
    case "x3000":
      return { code: "extreme", post: side ? "EPU2" : "EPE" };
    case "x1500-glass":
      return { code: "extreme-glass", post: "HPU2" };
    case "x3000-glass":
      return { code: "extreme-glass", post: "EPU2" };
    default:
      return getSystem(d.style) && UNEX_STYLES.has(d.style) ? { code: d.style } : null;
  }
}
/** The system a design is worked out in, or null when there isn't one here. */
export const systemCodeFor = (d: CustomerDesign): string | null => styleFor(d)?.code ?? null;
const UNEX_STYLES = new Set(["ascot", "avon", "siena", "spectra", "windsor", "keston", "vetro", "panorama", "safa-slat", "finline", "topline"]);

/** Styles whose rails and infill are worked out down a slope. The rest are worked out by hand there. */
const ON_STAIRS = new Set(["ascot", "avon", "siena", "spectra", "windsor", "keston", "extreme", "extreme-glass"]);

/** No span table of their own in the Portal, so they take the figures of the style with the same posts. */
const SPANS_LIKE: Record<string, string> = { siena: "spectra", keston: "ascot" };

/** Toughened glass in the price book, by thickness. Frosted is Etchlite. */
const TINTED: Record<"grey" | "frosted", Record<number, string>> = {
  grey: { 6: "006GRYT", 8: "008GRYT", 10: "010GRYT", 12: "012GRYT" },
  frosted: { 6: "006ETCT", 8: "008ETCT", 10: "010ETCT", 12: "012ETCT" },
};
const CLEAR: Record<number, string> = { 6: "06CLTGH", 8: "08CLTGH", 10: "10CLTGH", 12: "12CLTGH", 15: "15CLTGH" };

/** The worst wind the customer's picture allows for: up to a Very High zone. */
export const DESIGN_WIND_MS = 50;

const TOP_LINE_MM = { timber: 45, solid: 80 };
/** Post to the house, and from a side fixed corner to the edge of the post. */
const HOUSE_GAP_MM = 50;

const solid = (d: CustomerDesign) => d.surface === "concrete" || d.surface === "tiles";
const isFins = (code: string) => code === "finline" || code === "topline";
const postless = (code: string) => isFins(code) || code === "panorama";

/** The Unex fixing the spacing is held to: M10 studs, the thickest decking, and a 190 joist or slab edge, as SetOut has it. */
function fixingFor(d: CustomerDesign, code: string): Pick<DesignInput, "fixingSpec" | "fixingDetail"> {
  if (postless(code) || code.startsWith("extreme")) return {};
  if (d.fixing === "top") return solid(d) ? { fixingSpec: "concrete-top-90", fixingDetail: "2M10" } : { fixingSpec: "timber-top-90", fixingDetail: "32" };
  if (solid(d)) return { fixingSpec: "concrete-side", fixingDetail: "190" };
  return { fixingSpec: code === "vetro" ? "vetro-timber-side" : "timber-side", fixingDetail: "190" };
}

function glassFor(d: CustomerDesign, system: SystemDef, input: DesignInput, assumed: Set<string>, leastMm = 0): Partial<DesignInput> {
  if (!system.usesGlass) return {};
  let thickness = system.defaults.glassThicknessMm;
  let code = system.defaults.glassCode;
  if (thickness < leastMm) {
    thickness = leastMm;
    code = CLEAR[leastMm] ?? code;
  }
  if (system.code === "panorama") {
    thickness = panoramaGlass(input).thicknessMm;
    code = thickness === 13.52 ? "013.52  SEN TGH LAM" : thickness === 14.28 ? "014.28  SEN TGH LAM" : CLEAR[thickness] ?? `${thickness} SEN TGH LAM`;
  }
  if (d.glass !== "clear") {
    const tinted = TINTED[d.glass][thickness];
    const name = d.glass === "grey" ? "Grey" : "Frosted";
    if (tinted) code = tinted;
    else assumed.add(`${name} glass: there is no ${name.toLowerCase()} in ${thickness} mm on the price list, so this has clear in it.`);
    if (tinted && d.glass === "frosted") assumed.add("Frosted glass is priced as Etchlite.");
  }
  return { glassCode: code, glassThicknessMm: thickness };
}

function colourFor(d: CustomerDesign, assumed: Set<string>): Pick<DesignInput, "colourName" | "finishGroup"> {
  const other = /^other:\s*/i;
  let name = d.colour.replace(other, "").trim();
  if (/^white$/i.test(name)) {
    name = "Arctic White";
    assumed.add("White is taken as Arctic White.");
  }
  const group = coatCategory(name);
  if (name && !group) assumed.add(`${name} is not on the Unex powder coat list, so it is priced as a standard P1 colour.`);
  return { colourName: name, finishGroup: group ?? "PC1" };
}

function baseInput(d: CustomerDesign, system: SystemDef, post: string | undefined, assumed: Set<string>): DesignInput {
  const { defaults } = system;
  const crowd = system.code.startsWith("extreme");
  const input: DesignInput = {
    heightMm: d.heightMm,
    fixing: d.fixing === "side" ? "face" : "top",
    substrate: solid(d) ? "concrete" : "timber",
    posts: 2,
    wallEnds: 0,
    gapMm: defaults.gapMm,
    plaMm: defaults.plaMm,
    capProfile: system.code === "panorama" && d.rail ? "S25" : defaults.capProfile,
    postProfile: post ?? defaults.postProfile,
    glassCode: defaults.glassCode,
    glassThicknessMm: defaults.glassThicknessMm,
    glassLaminated: system.code === "vetro",
    glassInterlayer: system.code === "vetro" ? "SGP" : "none",
    finishGroup: "PC1",
    occupancy: "housing",
    childrenPresent: true,
    edgework: "flat polish",
    ...(system.code === "safa-slat" ? { slatCode: "SAF", slatAxis: "horizontal" as const } : {}),
    // Extreme takes the heaviest load its post is made for when none is picked, which is what the customer was shown.
    ...(crowd ? {} : { loadingClass: "N07" as const }),
    windSpeedMs: DESIGN_WIND_MS,
    ...fixingFor(d, system.code),
    sections: [],
  };
  return { ...input, ...colourFor(d, assumed), ...glassFor(d, system, input, assumed) };
}

// ---------------------------------------------------------------------------
// Spacing
// ---------------------------------------------------------------------------

/** The most between post centres: the least of the style's figure, the fixing's, and what the customer was shown. */
export function postSpacingMm(system: SystemDef, input: DesignInput, shownMm: number | undefined): number | undefined {
  const like = SPANS_LIKE[system.code] ?? system.code;
  const style = spanMax(like, input);
  const fixing = fixingMax(input, system.code);
  const table = spanLimitMm(getSystem(like) ?? system, input);
  const figures = [table, style.ok ? style.maxMm : null, fixing.ok ? fixing.maxMm : null, shownMm ?? null].filter((mm): mm is number => mm != null && mm > 0);
  return figures.length ? Math.min(...figures) : undefined;
}

/** Splits each section so no bay is over the spacing, and counts the posts. */
function spaced(system: SystemDef, input: DesignInput, shownMm: number | undefined): DesignInput {
  if (system.code === "panorama") return withPanes(system, input, shownMm);
  if (system.postless) return input;
  const most = postSpacingMm(system, input, shownMm);
  if (most == null) return input;
  const own = spanLimitMm(system, input);
  const measured = resolveSegments(prepareMeasuredInput(system, input).sections);
  const sections = input.sections.map((section, i) => {
    const length = measured[i]?.slopeMm ?? 0;
    const bays = equalPanelCount(length, most);
    // Left to the Portal when it would do the same, so the panels still follow a length that is changed later.
    return own != null && equalPanelCount(length, own) === bays ? section : { ...section, bays };
  });
  const next = { ...input, sections };
  return { ...next, posts: numberedPosts(design(system, next).drawing).length };
}

/** The run set out, in glass thick enough for it. */
function finished(d: CustomerDesign, system: SystemDef, input: DesignInput, shownMm: number | undefined, assumed: Set<string>): DesignInput {
  const run = spaced(system, input, shownMm);
  const thin = system.usesGlass && run.glassThicknessMm < 8 && design(system, run).warnings.some((warning) => warning.code === "glass-thickness");
  return thin ? { ...run, ...glassFor(d, system, run, assumed, 8) } : run;
}

/** Panes no wider than the customer was shown. */
function withPanes(system: SystemDef, input: DesignInput, shownMm: number | undefined): DesignInput {
  if (!shownMm) return input;
  const drawn = design(system, input);
  const widest = (section: number, bays: number) => {
    const sections = input.sections.map((s, i) => (i === section ? { ...s, bays } : s));
    const result = design(system, { ...input, sections });
    return Math.max(0, ...result.drawing.sections[section]!.bays.map((bay) => bay.glass?.widthMm ?? bay.widthMm));
  };
  const sections = input.sections.map((section, i) => {
    let bays = drawn.drawing.sections[i]!.bays.length;
    if (widest(i, bays) <= shownMm + 0.5) return section;
    while (bays < 60 && widest(i, bays) > shownMm + 0.5) bays += 1;
    return { ...section, bays };
  });
  return { ...input, sections };
}

// ---------------------------------------------------------------------------
// Runs
// ---------------------------------------------------------------------------

const letter = (i: number) => String.fromCharCode(65 + i);
const round = (mm: number) => Math.round(mm);
const tanHalf = (deg: number) => Math.tan((Math.abs(deg) * Math.PI) / 360);

/** Whether the sides come back to where they started. */
export function closesUp(sides: readonly CustomerSide[]): boolean {
  if (sides.length < 3) return false;
  let [x, y, heading] = [0, 0, 0];
  sides.forEach((side) => {
    x += Math.cos(heading) * side.lengthMm;
    y += Math.sin(heading) * side.lengthMm;
    heading += (side.turn * Math.PI) / 180;
  });
  return Math.hypot(x, y) < 5;
}

function flight(stair: CustomerStair, down: boolean): SectionInput {
  return {
    lengthMm: 0,
    pitchEntry: "steps",
    // Nosing to nosing. The last step up is onto the deck, or off the ground.
    stepCount: stair.steps - 1,
    riserMm: stair.riseMm,
    treadMm: stair.goingMm,
    lengthKind: "slope",
    descends: down,
    transitionAfter: "post",
  };
}

function flightUsed(label: string, stair: CustomerStair): SideUsed {
  const slope = (stair.steps - 1) * Math.hypot(stair.riseMm, stair.goingMm);
  return { label, typedMm: round(slope), typed: `${stair.steps} steps`, runMm: round(slope), why: `along the slope, ${stair.steps} steps up of ${stair.riseMm}, so ${stair.steps - 1} goings of ${stair.goingMm}` };
}

/** The level sides, corner to corner, as sections of one run. */
function levelSections(d: CustomerDesign, system: SystemDef, input: DesignInput, start: EndKind, finish: EndKind, lineInMm: number): { sections: SectionInput[]; sides: SideUsed[] } {
  const half = postAlongMm(input.postProfile, system.parameters.postWidthForCount ?? 0) / 2;
  const last = d.sides.length - 1;
  // Side fixed and fin styles are measured along the deck edge, so the Portal takes the corners off itself.
  // Top fixed posts share a corner, so the length has to be from one post's centre to the next.
  const centres = d.fixing === "top" && !postless(system.code);
  const sides: SideUsed[] = [];
  const sections = d.sides.map((side, i): SectionInput => {
    const label = `Side ${letter(i)}`;
    const cornerBefore = i > 0 ? d.sides[i - 1]!.turn : 0;
    const cornerAfter = i < last ? side.turn : 0;
    let lengthMm = side.lengthMm;
    let why = "same as theirs, along the edge";
    if (centres) {
      const off: string[] = [];
      const end = (kind: EndKind) => {
        if (kind === "corner") return 0;
        lengthMm -= HOUSE_GAP_MM + half;
        off.push(`${HOUSE_GAP_MM + half} off at the ${kind === "building" ? "house" : "end"}`);
      };
      const corner = (turn: number) => {
        if (!turn) return;
        const mm = lineInMm * tanHalf(turn);
        lengthMm -= turn > 0 ? mm : -mm;
        off.push(turn > 0 ? `${round(mm)} off at the corner` : `${round(mm)} on at the inside corner`);
      };
      if (i === 0) end(start);
      else corner(cornerBefore);
      if (i === last) end(finish);
      else corner(cornerAfter);
      lengthMm = Math.max(1, Math.round(lengthMm * 10) / 10);
      why = `post centre to post centre${off.length ? `, ${off.join(", ")}` : ""}`;
    }
    sides.push({ label, typedMm: side.lengthMm, runMm: round(lengthMm), why });
    return {
      lengthMm,
      lengthKind: "horizontal",
      pitchDeg: 0,
      transitionAfter: "post",
      measure: centres || system.code === "panorama" ? "centres" : "deck_edge",
      ...(cornerAfter
        ? {
            cornerAfter: true,
            ...(Math.abs(cornerAfter) !== 90 ? { cornerDeg: Math.abs(cornerAfter) } : {}),
            ...(cornerAfter < 0 ? { cornerTurn: "right" as const } : {}),
          }
        : {}),
    };
  });
  return { sections, sides };
}

function deckName(d: CustomerDesign): string {
  const where = d.place === "path" ? "Wall or path" : "Deck";
  return d.sides.length === 1 ? where : `${where}, sides ${letter(0)} to ${letter(d.sides.length - 1)}`;
}

/** The runs for a design. Systems come from the catalogue unless the caller has the ones staff have edited. */
export function planFromDesign(d: CustomerDesign, figures: SetOutFigures = {}, systemOf: (code: string) => SystemDef | undefined = getSystem): DesignPlan {
  const plan: DesignPlan = { runs: [], byHand: [], assumed: [] };
  const flights: Array<[CustomerStair | undefined, boolean]> = [[d.stairStart, false], [d.stairEnd, true]];
  const flightName = (goesDown: boolean) => (d.stairStart && d.stairEnd ? `Stairs ${goesDown ? `after side ${letter(d.sides.length - 1)}` : "before side A"}` : "Stairs");
  const flightByHand = (why: string) => {
    for (const [stair, goesDown] of flights) {
      if (stair) plan.byHand.push(`${flightName(goesDown)}: ${stair.steps} steps up of ${stair.riseMm}, goings of ${stair.goingMm}, ${stair.widthMm} wide, on ${stair.both ? "both sides" : "one side"}. ${why}`);
    }
  };
  const fence = fencePlan(d, figures);
  if (fence) {
    const gates = d.sides.flatMap((side) => (side.gate ? [side.gate.wideMm] : []));
    if (gates.length) plan.byHand.push(`They drew ${gates.length === 1 ? `a gate ${gates[0]} wide` : `gates ${gates.join(", ")} wide`}. The calculator prices the supplier's usual gate, not ${gates.length === 1 ? "this size" : "these sizes"}, so ask them for a price.`);
    const twice = cornersCountedTwice(d, figures);
    if (twice) plan.byHand.push(`The calculator counts each length on its own, so it has ${twice === 1 ? "1 post too many, at the corner" : `${twice} posts too many, at the corners`}.${fence.company === "Urban Group" ? " Urban's price goes by the metre, so it doesn't change." : ""}`);
    flightByHand("The fence calculator only does level runs.");
    return { ...plan, fence };
  }

  const style = styleFor(d);
  const system = style ? systemOf(style.code) : undefined;
  if (!style || !system || d.project !== "balustrade") {
    plan.byHand.push("The Portal has no rules for this style yet, so there are no runs. Work it out from the customer's sizes.");
    return plan;
  }
  const assumed = new Set<string>();
  const shown = figures.mostMm;
  const base = baseInput(d, system, style.post, assumed);
  if (isFins(system.code) && shown) base.gapMm = Math.min(shown, system.finCentresMax?.find(([height]) => d.heightMm <= height)?.[1] ?? shown);

  const closed = !d.stairStart && !d.stairEnd && closesUp(d.sides);
  const down = ON_STAIRS.has(system.code);
  // Straight on down the stairs, the rail carries on over the last post, so they are one run.
  const joined = (stair: CustomerStair | undefined) => !!stair && stair.dir === "along" && down;
  const endAt = (stair: CustomerStair | undefined): EndKind => {
    if (joined(stair)) return "edge";
    if (closed && d.fixing === "top" && !postless(system.code)) return "post";
    if (postless(system.code)) return stair || d.place === "path" ? "open" : "wall";
    return stair || d.place === "path" ? "post" : "building";
  };
  const [startEnd, finishEnd] = [endAt(d.stairStart), endAt(d.stairEnd)];
  const topLine = figures.lineInMm && figures.lineInMm >= 20 && figures.lineInMm <= 200 ? figures.lineInMm : solid(d) ? TOP_LINE_MM.solid : Math.max(TOP_LINE_MM.timber, (plateFootprintMm(resolvePlates(system.code, { ...base, sections: [{ lengthMm: 1 }] }).inline)?.across ?? 0) / 2);

  const deckEnds: [EndKind, EndKind] = [joined(d.stairStart) ? "corner" : startEnd, joined(d.stairEnd) ? "corner" : finishEnd];
  const { sections, sides } = levelSections(d, system, base, deckEnds[0], deckEnds[1], topLine);
  const deck: DesignInput = {
    ...base,
    startEnd,
    finishEnd,
    sections: [...(joined(d.stairStart) ? [flight(d.stairStart!, false)] : []), ...sections, ...(joined(d.stairEnd) ? [flight(d.stairEnd!, true)] : [])],
  };
  if (d.fixing === "top" && !postless(system.code)) {
    deck.setBackMm = topLine;
    if (startEnd === "building" || finishEnd === "building") deck.wallSetoffMm = HOUSE_GAP_MM;
  }
  if (system.code === "finline") {
    deck.posts = 2;
    deck.wallEnds = [startEnd, finishEnd].filter((end) => end === "wall").length;
  }
  if (system.code === "topline") deck.posts = 0;
  const input = finished(d, system, deck, shown, assumed);
  const panelled = (run: DesignInput, used: SideUsed[]): SideUsed[] => {
    if (isFins(system.code)) return used;
    const drawn = design(system, run).drawing.sections;
    return used.map((side, i) => {
      const bays = drawn[i]?.bays ?? [];
      if (!bays.length) return side;
      // Where the first and last posts stand in from the ends, so the panels and the length can be added up.
      // An "edge" end is held in by its plate, which the drawing leaves in the length: what is over is shared by those ends.
      const [inStart, inEnd] = [drawn[i]!.insetStartMm ?? 0, drawn[i]!.insetEndMm ?? 0];
      const [edgeStart, edgeEnd] = [i === 0 && run.startEnd === "edge", i === used.length - 1 && run.finishEnd === "edge"];
      const over = side.runMm - bays.reduce((sum, bay) => sum + bay.widthMm, 0) - inStart - inEnd;
      const each = edgeStart || edgeEnd ? Math.max(0, over) / (edgeStart && edgeEnd ? 2 : 1) : 0;
      const [first, final] = [round(inStart + (edgeStart ? each : 0)), round(inEnd + (edgeEnd ? each : 0))];
      const ends = first && first === final ? [`end posts ${first} in`] : [first ? `first post ${first} in` : "", final ? `last post ${final} in` : ""].filter(Boolean);
      return { ...side, why: [side.why, ...ends].join(", "), panels: bays.length, centresMm: round(Math.max(...bays.map((bay) => bay.widthMm))), ...(run.sides === 2 ? { eachSide: true } : {}) };
    });
  };
  if (!isFins(system.code)) {
    sides.forEach((side, i) => {
      if (figures.panels?.[i]) side.shownPanels = figures.panels[i];
    });
  }
  plan.runs.push({
    name: `${deckName(d)}${joined(d.stairStart) || joined(d.stairEnd) ? " with the stairs" : ""}`,
    system: system.code,
    input,
    sides: panelled(input, [...(joined(d.stairStart) ? [flightUsed("Stairs", d.stairStart!)] : []), ...sides, ...(joined(d.stairEnd) ? [flightUsed("Stairs", d.stairEnd!)] : [])]),
  });

  if (!down && (d.stairStart || d.stairEnd)) {
    plan.stairsLeftOut = true;
    flightByHand(`${system.name} on a slope is not worked out in the Portal, so it has no run and is not in the price.`);
  }
  for (const [stair, goesDown] of down ? flights : []) {
    if (!stair || (joined(stair) && !stair.both)) continue;
    const name = flightName(goesDown);
    const run: DesignInput = { ...base, startEnd: "edge", finishEnd: "edge", sections: [flight(stair, goesDown)], sides: joined(stair) ? 1 : stair.both ? 2 : 1 };
    const made = finished(d, system, run, shown, assumed);
    plan.runs.push({
      name: joined(stair) ? `${name}, far side` : `${name}${stair.both ? ", both sides" : ""}`,
      system: system.code,
      input: made,
      sides: panelled(made, [flightUsed("Stairs", stair)]),
    });
    if (d.fixing === "top" && !joined(stair)) assumed.add("The post at the top of the stairs is counted on the deck and on the stairs. If one post does both, take one off.");
  }

  if (closed) assumed.add("It goes all the way round, so the first and last posts are the same one. Take one post off, and mitre that corner like the others.");
  if (d.place !== "path" && [d.stairStart, d.stairEnd].some((stair) => stair?.dir === "along")) {
    assumed.add("The deck stops where the stairs start. If it carries on level beside them, that edge needs its own full height balustrade.");
  }
  if (down && (d.stairStart || d.stairEnd)) assumed.add("The stair posts are spaced evenly here, so they are not exactly where the picture has them.");
  if (d.surface === "unsure") assumed.add("The customer isn't sure what it fixes to. Taken as timber.");
  if (d.surface === "tiles") assumed.add("Tiles or a membrane are on top. Taken as concrete under them.");
  if (!postless(system.code) && !system.code.startsWith("extreme")) {
    const held = solid(d) ? (d.fixing === "top" ? "two M10 studs a post" : "a 190 thick slab edge") : d.fixing === "top" ? "32 decking" : "a 190 deep edge joist, 90 thick";
    assumed.add(`Post spacing is for a house, wind up to ${DESIGN_WIND_MS} m/s, and ${held}.`);
  }
  plan.assumed = [...assumed];
  return plan;
}

// ---------------------------------------------------------------------------
// Boundaryline and Urban Group
// ---------------------------------------------------------------------------

/** The fence on one side: all of it, or what is left and right of its gate. */
function fencePieces(d: CustomerDesign, figures: SetOutFigures, i: number): number[] {
  const side = d.sides[i]!;
  if (!side.gate) return [side.lengthMm];
  const pieces = figures.gates?.find((gate) => gate.side === i);
  return pieces ? [pieces.leftMm, pieces.rightMm] : [side.lengthMm - side.gate.wideMm];
}

/** Two lengths that meet share a post, and the calculator gives each its own. With a gate hard on the corner there are two. */
function cornersCountedTwice(d: CustomerDesign, figures: SetOutFigures): number {
  const pieces = d.sides.map((_, i) => fencePieces(d, figures, i));
  const joints = pieces.slice(1).map((next, i) => [pieces[i]!.at(-1)!, next[0]!]);
  if (closesUp(d.sides)) joints.push([pieces.at(-1)!.at(-1)!, pieces[0]![0]!]);
  return joints.filter(([before, after]) => before! > 0 && after! > 0).length;
}

/** SetOut and the fence calculator use the same ids for these styles. */
function fencePlan(d: CustomerDesign, figures: SetOutFigures): Record<string, string> | undefined {
  const style = findRange(d.style);
  if (!style) return undefined;
  const lengths = d.sides.flatMap((_, i) => fencePieces(d, figures, i).filter((mm) => mm > 0));
  return {
    company: style.company,
    range: style.id,
    height: String(d.heightMm),
    use: d.project,
    load: d.place === "path" ? "path" : "deck",
    fixing: d.surface === "lawn" ? "ground" : "plate",
    gates: String(d.sides.filter((side) => side.gate).length),
    ...Object.fromEntries(lengths.map((mm, i) => [`len${i}`, String(Math.round(mm))])),
  };
}
