/**
 * Turns a design a customer drew in SetOut into runs for the Portal's own designer.
 *
 * The sizes are the customer's, off their own tape. The set-out is the Portal's: the post spacing, the
 * insets at the house and the corners, and every cut length come from the same engine as a run typed
 * in by hand. SetOut's own figures are only used to hold the spacing to what the customer was shown.
 *
 * SetOut's document is packages/barriers in matthoppy/setout, formats 1 and 2. Format 2 is a pool fence
 * with a style of its own on some sides. Sides are walked with the deck or the pool on the left hand, so
 * P1 is on the left seen from outside, the same as here.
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

/** 1 is one style all through. 2 can have a style on each side. */
export const DESIGN_FORMATS: readonly unknown[] = [1, 2];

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
  /** Its own style, where that isn't the design's. */
  style?: string;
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
  /** Each side's own style and figures, when they aren't all the same. The ones above are then side A's. */
  styles?: Array<{ side: number; name?: string; mostMm?: number; lineInMm?: number; postMm?: number }>;
}

/** One of the customer's lengths, and what it became. */
export interface SideUsed {
  label: string;
  typedMm: number;
  /** What the customer put in, when that wasn't a length: stairs are so many steps. */
  typed?: string;
  /** Which way it is from the side's gate, and the length of the whole side. */
  part?: "left" | "right";
  ofMm?: number;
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
  /** Which side is in which style, when they aren't all the same. */
  sides?: Array<{ label: string; style: string; lengthMm: number; gate?: string }>;
  /** The fence calculator, filled in for each style. Boundaryline and Urban Group are priced there. */
  fences?: Array<{ name: string; params: Record<string, string> }>;
  /** Parts of the design with no run, and why. */
  byHand: string[];
  /** What was assumed, for whoever opens the job. */
  assumed: string[];
  /** There are runs, and so a price, but not for these: "the stairs", "side B". */
  leftOut?: string[];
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

function readSide(v: unknown, format: unknown): CustomerSide | null {
  if (!isObject(v) || !within(v.lengthMm, 100, 100_000) || !within(v.turn, -90, 90)) return null;
  const side: CustomerSide = { lengthMm: v.lengthMm, turn: v.turn };
  if (format !== 1 && v.style !== undefined) {
    if (typeof v.style !== "string") return null;
    side.style = v.style.slice(0, 60);
  }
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
  if (!isObject(document) || !DESIGN_FORMATS.includes(document.format) || document.kind !== "barrier" || !isObject(document.design)) return null;
  const d = document.design;
  if (!oneOf(d.project, ["balustrade", "pool", "boundary"] as const) || !oneOf(d.fixing, ["top", "side"] as const)) return null;
  if (!oneOf(d.surface, ["timber", "concrete", "tiles", "lawn", "unsure"] as const)) return null;
  if (typeof d.style !== "string" || !within(d.heightMm, 300, 3000) || !Array.isArray(d.sides) || d.sides.length < 1 || d.sides.length > 12) return null;
  const sides = d.sides.map((side) => readSide(side, document.format));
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
const styleOf = (d: CustomerDesign, i: number): string => d.sides[i]!.style ?? d.style;
/** The systems a design is worked out in. None when there isn't one here. */
export const systemCodesFor = (d: CustomerDesign): string[] => [...new Set(d.sides.flatMap((_, i) => styleFor({ ...d, style: styleOf(d, i) })?.code ?? []))];
const UNEX_STYLES = new Set(["ascot", "avon", "siena", "spectra", "windsor", "keston", "vetro", "panorama", "safa-slat", "finline", "topline"]);

/** Styles that go round a pool, stood on top. The rest can be climbed, have no posts for a gate, or only fix to an edge. */
const ROUND_A_POOL = new Set(["siena", "spectra", "avon", "ascot", "windsor", "keston"]);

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
/** The top rail runs this far past an end post, so round a pool it finishes at the end of the customer's line. */
const CAP_PAST_POST_MM = 25;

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
/** What a corner takes off a length on the line of the posts, that far in from the edge. An inside corner adds to it. */
const cornerOffMm = (turn: number, lineInMm: number) => lineInMm * Math.tan((turn * Math.PI) / 360);
const tenth = (mm: number) => Math.round(mm * 10) / 10;
const cornerWords = (offMm: number) => (offMm > 0 ? `${tenth(offMm)} off at the corner` : `${tenth(-offMm)} on at the inside corner`);
const centresWords = (off: string[]) => `post centre to post centre${off.length ? `, ${off.join(", ")}` : ""}`;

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

const levelSection = (lengthMm: number, measure: "centres" | "deck_edge", cornerAfter: number): SectionInput => ({
  lengthMm,
  lengthKind: "horizontal",
  pitchDeg: 0,
  transitionAfter: "post",
  measure,
  ...(cornerAfter
    ? {
        cornerAfter: true,
        ...(Math.abs(cornerAfter) !== 90 ? { cornerDeg: Math.abs(cornerAfter) } : {}),
        ...(cornerAfter < 0 ? { cornerTurn: "right" as const } : {}),
      }
    : {}),
});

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
        const mm = cornerOffMm(turn, lineInMm);
        lengthMm -= mm;
        off.push(cornerWords(mm));
      };
      if (i === 0) end(start);
      else corner(cornerBefore);
      if (i === last) end(finish);
      else corner(cornerAfter);
      lengthMm = Math.max(1, tenth(lengthMm));
      why = centresWords(off);
    }
    sides.push({ label, typedMm: side.lengthMm, runMm: round(lengthMm), why });
    return levelSection(lengthMm, centres || system.code === "panorama" ? "centres" : "deck_edge", cornerAfter);
  });
  return { sections, sides };
}

/** Each side with its panels, and where its first and last posts stand. */
function panelled(system: SystemDef, run: DesignInput, used: SideUsed[]): SideUsed[] {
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
}

/** Edge in to the line of the post centres on a top fix: the furthest in the customer was shown, or the least the plate needs. */
function topLineMm(d: CustomerDesign, system: SystemDef, input: DesignInput, shown: Array<number | undefined>): number {
  const drawn = Math.max(0, ...shown.map((mm) => mm ?? 0));
  if (drawn >= 20 && drawn <= 200) return drawn;
  if (solid(d)) return TOP_LINE_MM.solid;
  return Math.max(TOP_LINE_MM.timber, (plateFootprintMm(resolvePlates(system.code, { ...input, sections: [{ lengthMm: 1 }] }).inline)?.across ?? 0) / 2);
}

function deckName(d: CustomerDesign): string {
  const where = d.place === "path" ? "Wall or path" : "Deck";
  return d.sides.length === 1 ? where : `${where}, sides ${letter(0)} to ${letter(d.sides.length - 1)}`;
}

const NO_RULES = "The Portal has no rules for this style yet, so there are no runs. Work it out from the customer's sizes.";

/** What the fixing was taken to go into. */
const heldBy = (d: CustomerDesign) => (solid(d) ? (d.fixing === "top" ? "two M10 studs a post" : "a 190 thick slab edge") : d.fixing === "top" ? "32 decking" : "a 190 deep edge joist, 90 thick");

function assumeGround(d: CustomerDesign, assumed: Set<string>): void {
  if (d.surface === "unsure") assumed.add("The customer isn't sure what it fixes to. Taken as timber.");
  if (d.surface === "tiles" && d.project === "balustrade") assumed.add("Tiles or a membrane are on top. Taken as concrete under them.");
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
  const mixed = d.sides.some((side) => side.style !== undefined && side.style !== d.style);
  if (d.project !== "balustrade" || (findRange(d.style) && !mixed)) {
    fencePlan(d, figures, systemOf, plan);
    flightByHand(plan.fences ? "The fence calculator only does level runs." : "It has no run and is not in the price.");
    return plan;
  }

  const style = styleFor(d);
  const system = style ? systemOf(style.code) : undefined;
  if (!style || !system || mixed) {
    plan.byHand.push(mixed ? "It has more than one style, and the Portal only sets that out for a fence, so there are no runs. Work it out from the customer's sizes." : NO_RULES);
    if (mixed) plan.sides = sidesChosen(d, figures, systemOf);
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
  const topLine = topLineMm(d, system, base, [figures.lineInMm]);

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
  if (!isFins(system.code)) {
    sides.forEach((side, i) => {
      if (figures.panels?.[i]) side.shownPanels = figures.panels[i];
    });
  }
  plan.runs.push({
    name: `${deckName(d)}${joined(d.stairStart) || joined(d.stairEnd) ? " with the stairs" : ""}`,
    system: system.code,
    input,
    sides: panelled(system, input, [...(joined(d.stairStart) ? [flightUsed("Stairs", d.stairStart!)] : []), ...sides, ...(joined(d.stairEnd) ? [flightUsed("Stairs", d.stairEnd!)] : [])]),
  });

  if (!down && (d.stairStart || d.stairEnd)) {
    plan.leftOut = ["the stairs"];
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
      sides: panelled(system, made, [flightUsed("Stairs", stair)]),
    });
    if (d.fixing === "top" && !joined(stair)) assumed.add("The post at the top of the stairs is counted on the deck and on the stairs. If one post does both, take one off.");
  }

  if (closed) assumed.add("It goes all the way round, so the first and last posts are the same one. Take one post off, and mitre that corner like the others.");
  if (d.place !== "path" && [d.stairStart, d.stairEnd].some((stair) => stair?.dir === "along")) {
    assumed.add("The deck stops where the stairs start. If it carries on level beside them, that edge needs its own full height balustrade.");
  }
  if (down && (d.stairStart || d.stairEnd)) assumed.add("The stair posts are spaced evenly here, so they are not exactly where the picture has them.");
  assumeGround(d, assumed);
  if (!postless(system.code) && !system.code.startsWith("extreme")) assumed.add(`Post spacing is for a house, wind up to ${DESIGN_WIND_MS} m/s, and ${heldBy(d)}.`);
  plan.assumed = [...assumed];
  return plan;
}

// ---------------------------------------------------------------------------
// Fences: every pool and boundary fence, and any balustrade in Boundaryline or Urban Group
// ---------------------------------------------------------------------------

type SystemOf = (code: string) => SystemDef | undefined;

/** Beside a gate, anything shorter than this is only the gate's own post, hard against the end of the side. */
const LEAST_BESIDE_GATE_MM = 150;
/** Glass on mini posts. No post of its own at a corner. */
const ON_MINI_POSTS = new Set(["mini-post", "pool-glass"]);

/** All the fence on one side, or what is left or right of its gate. */
interface Piece {
  side: number;
  part?: "left" | "right";
  lengthMm: number;
}

/** Where one side carries on into the next. */
interface Joint {
  before: number;
  after: number;
  turn: number;
}

type Opening = NonNullable<SetOutFigures["gates"]>[number];
const openingOn = (figures: SetOutFigures, i: number) => figures.gates?.find((gate) => gate.side === i);
const besideGate = ({ leftMm, rightMm }: Opening) =>
  [[leftMm, "left"] as const, [rightMm, "right"] as const].map(([mm, way]) => `${mm >= LEAST_BESIDE_GATE_MM ? mm : "only a post"} to its ${way}`).join(" and ");

function piecesOf(d: CustomerDesign, figures: SetOutFigures, i: number): Piece[] {
  const { lengthMm, gate } = d.sides[i]!;
  if (!gate) return [{ side: i, lengthMm }];
  const opening = openingOn(figures, i);
  if (!opening) return [{ side: i, lengthMm: lengthMm - gate.wideMm }];
  const pieces: Piece[] = [
    { side: i, part: "left", lengthMm: opening.leftMm },
    { side: i, part: "right", lengthMm: opening.rightMm },
  ];
  return pieces.filter((piece) => piece.lengthMm >= LEAST_BESIDE_GATE_MM);
}

function jointsOf(sides: readonly CustomerSide[]): Joint[] {
  const joints = sides.slice(0, -1).map((side, i): Joint => ({ before: i, after: i + 1, turn: side.turn }));
  if (!closesUp(sides)) return joints;
  // What is left of a full turn. The last side's own turn isn't used for anything until the fence closes up.
  const turned = joints.reduce((sum, joint) => sum + joint.turn, 0);
  return [...joints, { before: sides.length - 1, after: 0, turn: (turned < 0 ? -360 : 360) - turned }];
}

const reachesStart = (piece: Piece) => piece.part !== "right";
const reachesEnd = (piece: Piece) => piece.part !== "left";

/** "a, b and c". */
export const listed = (words: string[]) => (words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}` : words.join(""));
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const sidesNamed = (sides: number[]) => `side${sides.length > 1 ? "s" : ""} ${listed(sides.map(letter))}`;

function styleName(d: CustomerDesign, figures: SetOutFigures, systemOf: SystemOf, i: number): string {
  const id = styleOf(d, i);
  return figures.styles?.find((style) => style.side === i)?.name || findRange(id)?.name || (UNEX_STYLES.has(id) && systemOf(id)?.name) || id;
}

/** Which style each side is in, for a design that has more than one. */
const sidesChosen = (d: CustomerDesign, figures: SetOutFigures, systemOf: SystemOf): DesignPlan["sides"] =>
  d.sides.map((side, i) => {
    const opening = openingOn(figures, i);
    const gate = side.gate ? `${side.gate.wideMm} wide${opening ? `, ${besideGate(opening)}, seen from outside` : ""}` : undefined;
    return { label: `Side ${letter(i)}`, style: styleName(d, figures, systemOf, i), lengthMm: side.lengthMm, ...(gate ? { gate } : {}) };
  });

/** Pieces in the same style that carry on round a corner make one run. A gate, or a change of style, ends it. */
function chainsOf(d: CustomerDesign, pieces: Piece[], joints: Joint[]): Piece[][] {
  const carriesOn = (a: Piece, b: Piece) =>
    reachesEnd(a) && reachesStart(b) && styleOf(d, a.side) === styleOf(d, b.side) && joints.some((joint) => joint.before === a.side && joint.after === b.side);
  const chains: Piece[][] = [];
  for (const piece of pieces) {
    const last = chains.at(-1);
    if (last && carriesOn(last.at(-1)!, piece)) last.push(piece);
    else chains.push([piece]);
  }
  // All the way round, the last one can carry on into the first.
  if (chains.length > 1 && carriesOn(chains.at(-1)!.at(-1)!, chains[0]![0]!)) chains[0] = [...chains.pop()!, ...chains[0]!];
  return chains;
}

function chainName(chain: Piece[]): string {
  const name = (piece: Piece) => `side ${letter(piece.side)}${piece.part ? ` ${piece.part} of the gate` : ""}`;
  const [first, last] = [chain[0]!, chain.at(-1)!];
  if (chain.length === 1) return name(first);
  return first.part || last.part ? `${name(first)} to ${name(last)}` : `sides ${letter(first.side)} to ${letter(last.side)}`;
}

/** One run round a pool, post centre to post centre. */
function poolRun(d: CustomerDesign, figures: SetOutFigures, system: SystemDef, chain: Piece[], joints: Joint[], assumed: Set<string>): Pick<PlannedRun, "input" | "sides"> {
  const inStyle: CustomerDesign = { ...d, style: styleOf(d, chain[0]!.side) };
  const base = baseInput(inStyle, system, styleFor(inStyle)?.post, assumed);
  const half = postAlongMm(base.postProfile, system.parameters.postWidthForCount ?? 0) / 2;
  // Every side stands on the one line, so the posts line up through the corners.
  const lineInMm = topLineMm(d, system, base, [figures.lineInMm, ...(figures.styles ?? []).map((style) => style.lineInMm)]);
  const used: SideUsed[] = [];
  const sections = chain.map((piece, i): SectionInput => {
    const off: string[] = [];
    let lengthMm = piece.lengthMm;
    const takeOff = (reaches: boolean, joint: Joint | undefined, onto: number | undefined) => {
      const mm = !reaches ? half : joint ? cornerOffMm(joint.turn, lineInMm) : CAP_PAST_POST_MM + half;
      lengthMm -= mm;
      if (mm) off.push(!reaches ? `${mm} off at the gate` : joint ? cornerWords(mm) : `${mm} off at the end`);
      // A fence's post stands at the corner in the picture. The run ends at its face, so it stops short by what that post is wider.
      const wider = reaches && onto !== undefined && styleOf(d, onto) !== inStyle.style ? (figures.styles?.find((style) => style.side === onto)?.postMm ?? 0) / 2 - half : 0;
      if (wider > 0) {
        lengthMm -= wider;
        off.push(`${tenth(wider)} for the wider post there`);
      }
    };
    const [before, next] = [joints.find((joint) => joint.after === piece.side), joints.find((joint) => joint.before === piece.side)];
    takeOff(reachesStart(piece), before, before?.before);
    takeOff(reachesEnd(piece), next, next?.after);
    lengthMm = Math.max(1, tenth(lengthMm));
    const both = off.length === 2 && off[0] === off[1];
    used.push({
      label: `Side ${letter(piece.side)}`,
      typedMm: piece.lengthMm,
      ...(piece.part ? { part: piece.part, ofMm: d.sides[piece.side]!.lengthMm } : {}),
      runMm: round(lengthMm),
      why: centresWords(both ? [off[0]!.replace(" at the ", " at each ")] : off),
      ...(piecesOf(d, figures, piece.side).length === 1 && figures.panels?.[piece.side] ? { shownPanels: figures.panels[piece.side] } : {}),
    });
    return levelSection(lengthMm, "centres", i < chain.length - 1 ? next!.turn : 0);
  });
  const shown = figures.styles?.find((style) => style.side === chain[0]!.side)?.mostMm ?? (inStyle.style === d.style ? figures.mostMm : undefined);
  const input = finished(
    inStyle,
    system,
    {
      ...base,
      occupancy: "pool",
      startEnd: "post",
      finishEnd: "post",
      ...(reachesStart(chain[0]!) ? {} : { startCapFlush: true }),
      ...(reachesEnd(chain.at(-1)!) ? {} : { finishCapFlush: true }),
      setBackMm: lineInMm,
      sections,
    },
    shown,
    assumed,
  );
  return { input, sides: panelled(system, input, used) };
}

/** Fills in the plan: runs for the Unex sides, the fence calculator for Boundaryline and Urban Group, and the rest by hand. */
function fencePlan(d: CustomerDesign, figures: SetOutFigures, systemOf: SystemOf, plan: DesignPlan): void {
  const all = d.sides.map((_, i) => i);
  const styles = [...new Set(all.map((i) => styleOf(d, i)))];
  const mixed = styles.length > 1;
  const joints = jointsOf(d.sides);
  const assumed = new Set<string>();
  const named = (i: number) => styleName(d, figures, systemOf, i);
  const setsOut = (i: number) => d.project === "pool" && d.fixing === "top" && d.surface !== "lawn" && ROUND_A_POOL.has(styleOf(d, i)) && !!systemOf(styleOf(d, i));
  const priced = all.filter((i) => findRange(styleOf(d, i)));
  const inRuns = all.filter((i) => setsOut(i) && (!d.sides[i]!.gate || openingOn(figures, i)));
  const byHand = all.filter((i) => !priced.includes(i) && !inRuns.includes(i));
  const pieces = all.filter((i) => !byHand.includes(i)).flatMap((i) => piecesOf(d, figures, i));
  const atEnd = (i: number) => pieces.some((piece) => piece.side === i && reachesEnd(piece));
  const atStart = (i: number) => pieces.some((piece) => piece.side === i && reachesStart(piece));
  if (mixed) plan.sides = sidesChosen(d, figures, systemOf);

  if (d.project === "pool" && joints.length < all.length) plan.byHand.push("It isn't fenced all the way round. Check what closes off the rest, as that has to keep children out of the pool too.");

  // The Unex sides.
  const chains = chainsOf(d, pieces.filter((piece) => inRuns.includes(piece.side)), joints);
  for (const chain of chains) {
    const system = systemOf(styleOf(d, chain[0]!.side))!;
    plan.runs.push({ name: `${mixed ? system.name : "Pool fence"}, ${chainName(chain)}`, system: system.code, ...poolRun(d, figures, system, chain, joints, assumed) });
  }
  const gated = inRuns.filter((i) => d.sides[i]!.gate);
  if (plan.runs.length) {
    const without = all.filter((i) => !inRuns.includes(i));
    plan.leftOut = [...(gated.length ? [gated.length > 1 ? "the gates" : "the gate"] : []), ...(without.length ? [sidesNamed(without)] : [])];
    assumed.add(`Post spacing is the one for a balustrade at ${d.heightMm} high, for wind up to ${DESIGN_WIND_MS} m/s, and ${heldBy(d)}.`);
    if (chains.some((chain) => (reachesStart(chain[0]!) && !joints.some((joint) => joint.after === chain[0]!.side)) || (reachesEnd(chain.at(-1)!) && !joints.some((joint) => joint.before === chain.at(-1)!.side)))) {
      assumed.add(`The top rail finishes at the end of the customer's line, as in their picture. If that end is a wall, the post goes ${HOUSE_GAP_MM} clear of it, so the run is ${HOUSE_GAP_MM - CAP_PAST_POST_MM} shorter.`);
    }
    if (joints.length) assumed.add(`The posts all stand on one line, ${tenth(plan.runs[0]!.input.setBackMm!)} in from the customer's line, as in their picture.`);
    if (gated.length) assumed.add("The top rail finishes flush with the gate posts.");
    assumeGround(d, assumed);
    if (d.surface === "tiles") plan.byHand.push("The ground is pavers or tiles. The post spacing is for studs into concrete, so check there is a slab under them.");
  }

  // What nobody has rules for.
  if (byHand.length === all.length && !mixed && !byHand.some(setsOut)) plan.byHand.push(NO_RULES);
  else {
    for (const i of byHand) {
      plan.byHand.push(
        `Side ${letter(i)} is ${d.sides[i]!.lengthMm} of ${named(i)}. ${setsOut(i) ? `Their ${d.sides[i]!.gate!.wideMm} gate doesn't fit on it` : "The Portal has no rules for that style yet"}, so it has no run and no price. Work it out from the customer's sizes.`,
      );
    }
  }

  // Corners, gate posts and gates.
  const meet = (joint: Joint) => `where side ${letter(joint.before)} meets ${letter(joint.after)}`;
  const changes = joints.filter((joint) => styleOf(d, joint.before) !== styleOf(d, joint.after));
  const twice = changes.filter((joint) => atEnd(joint.before) && atStart(joint.after));
  if (twice.length) {
    plan.byHand.push(`${capital(listed(twice.map(meet)))}, the style changes and both sides count the corner post. Take one off${twice.length > 1 ? " at each" : ""}.`);
  }
  for (const joint of changes) {
    const [post, glass] = atEnd(joint.before) ? [joint.before, joint.after] : [joint.after, joint.before];
    if (!twice.includes(joint) && ON_MINI_POSTS.has(styleOf(d, glass)) && (post === joint.before || atStart(post))) {
      plan.byHand.push(`Their picture has the ${named(post)} post ${meet(joint)}, and the glass on side ${letter(glass)} starts 40 clear of it.`);
    }
  }
  if (chains.length === 1 && chains[0]!.length === all.length && joints.length === all.length && !gated.length) {
    plan.byHand.push("It goes all the way round, so the first and last posts are the same one. Take one post off, and mitre that corner like the others.");
  }
  for (const i of gated) {
    plan.byHand.push(`Side ${letter(i)} has a gate ${d.sides[i]!.gate!.wideMm} wide, with ${besideGate(openingOn(figures, i)!)}, seen from outside. We have no Unex drawing for a gate, so it has no price. Settle its frame, hinges and latch.`);
  }
  for (const i of all) {
    if (byHand.includes(i) || !openingOn(figures, i)) continue;
    const [before, after] = [joints.find((joint) => joint.after === i), joints.find((joint) => joint.before === i)];
    const alone = [...(!atStart(i) && !(before && atEnd(before.before)) ? ["left"] : []), ...(!atEnd(i) && !(after && atStart(after.after)) ? ["right"] : [])];
    for (const way of alone) plan.byHand.push(`The gate is hard against the ${way} end of side ${letter(i)}. Its post there isn't counted, so add one.`);
  }

  // Boundaryline and Urban Group.
  const drawn = priced.filter((i) => d.sides[i]!.gate);
  if (drawn.length) {
    const one = drawn.length === 1;
    plan.byHand.push(
      `They drew ${one ? "a gate" : "gates"} ${listed(drawn.map((i) => String(d.sides[i]!.gate!.wideMm)))} wide on ${sidesNamed(drawn)}. The calculator prices the supplier's usual gate, not ${one ? "this size" : "these sizes"}, so ask the supplier for a price.`,
    );
  }
  for (const id of styles) {
    const range = findRange(id);
    if (!range) continue;
    const sides = priced.filter((i) => styleOf(d, i) === id);
    // Two lengths that meet share a post, and the calculator gives each its own.
    const extra = joints.filter((joint) => sides.includes(joint.before) && sides.includes(joint.after) && atEnd(joint.before) && atStart(joint.after));
    if (extra.length) {
      const many = extra.length > 1;
      plan.byHand.push(
        `${mixed ? `${range.name}: the` : "The"} calculator counts each length on its own, so it has ${many ? `${extra.length} posts` : "1 post"} too many, ${listed(extra.map(meet))}.${range.company === "Urban Group" ? " Urban's price goes by the metre, so it doesn't change." : ""}`,
      );
    }
    const lengths = pieces.filter((piece) => sides.includes(piece.side)).map((piece) => piece.lengthMm);
    (plan.fences ??= []).push({
      name: mixed ? `${range.name}, ${sidesNamed(sides)}` : range.name,
      // SetOut and the fence calculator use the same ids for these styles.
      params: {
        company: range.company,
        range: range.id,
        height: String(d.heightMm),
        use: d.project,
        load: d.place === "path" ? "path" : "deck",
        fixing: d.surface === "lawn" ? "ground" : "plate",
        gates: String(sides.filter((i) => d.sides[i]!.gate).length),
        ...Object.fromEntries(lengths.map((mm, i) => [`len${i}`, String(round(mm))])),
      },
    });
  }

  // A side with a gate has two lengths, and the picture has one count for both.
  for (const i of gated) {
    const panels = plan.runs.flatMap((run) => run.sides).filter((side) => side.label === `Side ${letter(i)}` && side.shownPanels === undefined);
    const here = panels.reduce((sum, side) => sum + (side.panels ?? 0), 0);
    const shown = figures.panels?.[i];
    if (panels.length && shown && here !== shown) plan.byHand.push(`Side ${letter(i)} has ${here} panels here and ${shown} in the customer's picture. The post spacing here is the one to use.`);
  }
  plan.assumed = [...assumed];
}
