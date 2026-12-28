import type { BomLine } from "../designer/types";
import { URBAN_PLAIN_FENCE_NOTE, URBAN_RANGES } from "./urban";

/**
 * Fence calculator. Boundaryline ranges are below, Urban Group ranges are in urban.ts.
 *
 * Boundaryline fencing (Dec 2026). Turns measured runs into bays and posts at the
 * Boundaryline producer statement (PS1) centres, priced from the price book.
 *
 * Price book (migration 0014): BL-<RANGE>-<H>-BAY is one panel with its post and
 * brackets, BL-<RANGE>-<H>-POST the extra end post. Those are Boundaryline's
 * published supply-only prices, ex GST, until trade prices are entered.
 *
 * As a balustrade the PS1 post centres are shorter than a panel, so panels are cut
 * down: each bay still takes a panel and a post (the cut-off is waste). That is the
 * safe count until Boundaryline confirms a panel can be split across two bays.
 *
 * Urban Group (migration 0019) publishes a guide price per metre plus a fixed amount per job
 * instead of a price per bay: UG-<RANGE>-<H>-M and UG-<RANGE>-<H>-JOB. That only holds at full
 * post centres, so closer posts are listed as bays and posts with no price until we have their price list.
 */
export type FenceUse = "boundary" | "pool" | "balustrade";
export type BarrierLoad = "deck" | "path";
export type PostFixing = "ground" | "plate";
/** One figure for every height, or one per height. A height that is missing is not rated. */
export type Centres = number | Record<number, number>;

/** Suppliers whose fence ranges the calculator prices. Unex balustrades are drawn in the Designer instead. */
export const FENCE_COMPANIES = ["Boundaryline", "Urban Group"] as const;
export type FenceCompany = (typeof FENCE_COMPANIES)[number];

/** What the supplier's sheet says about a style, shown beside the calculator. */
export interface FenceSpec {
  infill: string;
  colours: string;
  posts: string;
  gate: string;
  rake: string;
  /** Supplier's order code for a panel, by height. */
  panelCodes?: Record<number, string>;
  codeNote?: string;
  wind?: string;
  /** Where the supplier's own documents disagree. */
  check?: string;
}

export interface FenceRangeDef {
  id: string;
  company: FenceCompany;
  /** Code used in the price book: BL-<code>-<height>-BAY / -POST, or UG-<code>-<height>-M / -JOB. */
  code: string;
  name: string;
  heights: number[];
  uses: FenceUse[];
  /** Panel module (max post centres as a fence), mm. */
  panelMm: number;
  /** As a balustrade at 0.75 kN/m (decks). Absent = not rated. By height when it varies. */
  deckCentresMm?: Centres;
  /** As a balustrade at 0.35 kN/m (paths, stairs, retaining walls). */
  pathCentresMm?: Centres;
  /** As a pool fence, where that is closer than panelMm. */
  poolCentresMm?: Centres;
  /** Closer centres for base plated posts, where the PS1 gives them. */
  plated?: { pool?: Centres; deck?: Centres; path?: Centres };
  /** Why a use is held back, worded to follow the style name. */
  notRated?: { pool?: string; balustrade?: string; deck?: string };
  /** Where the pool and balustrade centres come from. */
  basis?: "PS1" | "Data sheet";
  /** Highest NZS 3604 wind zone the PS1 allows as a pool fence or balustrade, by height. */
  ps1Wind?: Record<number, string>;
  /** Shown on a plain fence of that height. */
  boundaryNotes?: Record<number, string>;
  /** Shown whenever the style is used as a pool fence or balustrade. */
  ratedNotes?: string[];
  /** Shown only when it is used as a balustrade. */
  balustradeNotes?: string[];
  gateNote?: string;
  /** "metre" = supplier publishes a guide price per metre, not per bay. */
  priceBy?: "metre";
  /** Price book code for the gate: UG-<gateCode>-<height>-GATE. */
  gateCode?: string;
  spec?: FenceSpec;
}

export const FENCE_RANGES: FenceRangeDef[] = [
  { company: "Boundaryline", id: "delta", code: "DELTA", name: "DuraPanel Delta", heights: [950, 1200], uses: ["boundary", "pool", "balustrade"], panelMm: 2300, deckCentresMm: 1175, pathCentresMm: 1175 },
  { company: "Boundaryline", id: "vecta", code: "VECTA", name: "DuraPanel Vecta", heights: [1200, 1500], uses: ["boundary", "pool", "balustrade"], panelMm: 2300, deckCentresMm: 1175, pathCentresMm: 1175 },
  { company: "Boundaryline", id: "polo", code: "POLO", name: "DuraPanel Polo", heights: [1200, 1500, 1800], uses: ["boundary", "pool", "balustrade"], panelMm: 2300, deckCentresMm: 1175, pathCentresMm: 1175 },
  { company: "Boundaryline", id: "axis", code: "AXIS", name: "DuraPanel Axis", heights: [1200], uses: ["boundary", "pool", "balustrade"], panelMm: 2275, deckCentresMm: 1075, pathCentresMm: 1075 },
  { company: "Boundaryline", id: "titan", code: "TITAN", name: "DuraPanel Titan", heights: [1200], uses: ["boundary", "balustrade"], panelMm: 2395, deckCentresMm: 2400, pathCentresMm: 2400 },
  { company: "Boundaryline", id: "delta35", code: "DELTA35", name: "DuraPanel Delta 35", heights: [1200], uses: ["boundary", "pool", "balustrade"], panelMm: 2400, pathCentresMm: 2400 },
  {
    company: "Boundaryline",
    id: "arc",
    code: "ARC",
    name: "ModePanel Arc",
    heights: [950, 1200, 1500, 1800],
    uses: ["boundary", "pool", "balustrade"],
    panelMm: 2437,
    deckCentresMm: { 950: 1950, 1200: 1700, 1500: 1400, 1800: 1200 },
    pathCentresMm: 2435,
  },
  ...(["ATLAS", "JUNO", "OPUS", "RONDO", "FORTE"] as const).map((code) => ({
    company: "Boundaryline" as const,
    id: code.toLowerCase(),
    code,
    name: `PicketPanel ${code[0]}${code.slice(1).toLowerCase()}`,
    heights: [950, 1200, 1500, 1800],
    uses: ["boundary", "balustrade"] as FenceUse[],
    panelMm: 2480,
    // Medium wind zone, the shorter of Atlas and the other pickets.
    deckCentresMm: { 950: 2080, 1200: 2080, 1500: 2000, 1800: 1650 },
    pathCentresMm: { 950: 2490, 1200: 2490, 1500: 2000, 1800: 1650 },
  })),
  { company: "Boundaryline", id: "swslat", code: "SWSLAT", name: "SleekWall Slat (horizontal)", heights: [1200, 1500, 1800], uses: ["boundary"], panelMm: 1865 },
  { company: "Boundaryline", id: "swsolid", code: "SWSOLID", name: "SleekWall Solid", heights: [1800], uses: ["boundary"], panelMm: 1825 },
  { company: "Boundaryline", id: "cp", code: "CP", name: "ColourPanel Classic", heights: [1200, 1500, 1800], uses: ["boundary"], panelMm: 2380 },
  { company: "Boundaryline", id: "cpst", code: "CPST", name: "ColourPanel Slat Top", heights: [1500, 1800], uses: ["boundary"], panelMm: 2380 },
  { company: "Boundaryline", id: "cslat", code: "CSLAT", name: "ColourSlat", heights: [1200, 1500, 1800], uses: ["boundary"], panelMm: 2380 },
  { company: "Boundaryline", id: "smwh", code: "SMWH", name: "SmartWall Horizontal", heights: [1200, 1500, 1800], uses: ["boundary"], panelMm: 1830 },
  { company: "Boundaryline", id: "smwv", code: "SMWV", name: "SmartWall Vertical", heights: [1800], uses: ["boundary"], panelMm: 2250 },
  ...URBAN_RANGES,
];

export interface FenceRun {
  lengthMm: number;
}

export interface FenceInput {
  rangeId: string;
  heightMm: number;
  use: FenceUse;
  load: BarrierLoad;
  /** Only changes anything where the PS1 gives base plated posts closer centres. */
  fixing?: PostFixing;
  runs: FenceRun[];
  gates: number;
  install: boolean;
}

/**
 * Markup on the fence parts. The price book holds Boundaryline's RETAIL supply price and
 * Urban Group's website guide price as the cost, so 1.0 sells at the supplier's own public
 * price. Once trade prices are in, set this to the margin wanted (the general hardware
 * markup of 2.0 would double it).
 */
export const FENCE_SUPPLY_MARKUP = 1.0;

export interface FenceParams {
  installMinutesPerPost: number;
  installMinutesPerPanel: number;
  gateCode: string;
  gateInstallMinutes: number;
}

/** Install times are placeholders until Matt sets them. */
export const FENCE_DEFAULTS: FenceParams = {
  installMinutesPerPost: 45,
  installMinutesPerPanel: 20,
  gateCode: "BL-GATE",
  gateInstallMinutes: 90,
};

export interface FenceResult {
  range: FenceRangeDef | null;
  centresMm: number | null;
  /** Whether the centres are the base plated ones. */
  plated: boolean;
  bays: number;
  posts: number;
  lines: BomLine[];
  warnings: string[];
}

export function findRange(id: string): FenceRangeDef | undefined {
  return FENCE_RANGES.find((r) => r.id === id);
}

function centresAt(v: Centres | undefined, heightMm: number): number | null {
  if (v == null) return null;
  return typeof v === "number" ? v : (v[heightMm] ?? null);
}

/** Deck posts can't go in the ground, so a deck always takes the base plated centres where there are any. */
export function usesPlatedCentres(range: FenceRangeDef, use: FenceUse, load: BarrierLoad, fixing: PostFixing): boolean {
  const key = use === "balustrade" ? load : use;
  if (key === "boundary" || !range.plated?.[key]) return false;
  return fixing === "plate" || key === "deck";
}

export function maxCentresMm(
  range: FenceRangeDef,
  use: FenceUse,
  load: BarrierLoad,
  heightMm: number,
  fixing: PostFixing = "ground",
): number | null {
  if (!range.uses.includes(use)) return null;
  if (use === "boundary") return range.panelMm;
  const plated = usesPlatedCentres(range, use, load, fixing);
  if (use === "pool") {
    if (range.poolCentresMm == null) return range.panelMm;
    return centresAt(plated ? range.plated?.pool : range.poolCentresMm, heightMm);
  }
  if (load === "deck") return centresAt(plated ? range.plated?.deck : range.deckCentresMm, heightMm);
  return centresAt(plated ? range.plated?.path : range.pathCentresMm, heightMm);
}

/** Heights the supplier rates for this use, when it is not all of them. */
function ratedHeights(range: FenceRangeDef, use: FenceUse, load: BarrierLoad): number[] {
  return range.heights.filter((h) => maxCentresMm(range, use, load, h) != null);
}

function whyNotRated(range: FenceRangeDef, use: FenceUse, load: BarrierLoad, heightMm: number): string {
  const { notRated } = range;
  if (use === "pool") {
    if (notRated?.pool) return notRated.pool;
    if (range.uses.includes("pool") && heightMm < 1200) return `is only ${heightMm} mm high here, and a pool fence must be at least 1200 mm (NZBC F9)`;
  } else if (use === "balustrade") {
    if (notRated?.balustrade) return notRated.balustrade;
    if (load === "deck" && notRated?.deck) return notRated.deck;
  }
  const rated = ratedHeights(range, use, load);
  if (rated.length) return `is only in the ${range.company} PS1 at ${rated.join(", ")} mm for this use, not ${heightMm}`;
  if (use === "balustrade" && load === "deck" && range.pathCentresMm != null)
    return "is rated for 0.35 kN/m only (paths, stairs, retaining walls), not decks";
  if (use === "balustrade") return "has no F4 producer statement, so it cannot be used as a balustrade";
  return "is not sold for this use";
}

/** Bays in one straight run at no more than the max centres. */
export function baysFor(lengthMm: number, centresMm: number): number {
  return lengthMm > 0 ? Math.max(1, Math.ceil(lengthMm / centresMm)) : 0;
}

export function designFence(input: FenceInput, params: FenceParams = FENCE_DEFAULTS): FenceResult {
  const warnings: string[] = [];
  const range = findRange(input.rangeId) ?? null;
  if (!range) return { range, centresMm: null, plated: false, bays: 0, posts: 0, lines: [], warnings: ["Pick a fence range."] };
  if (!range.heights.includes(input.heightMm)) warnings.push(`${range.name} comes in ${range.heights.join(", ")} mm. ${input.heightMm} is not a stock height.`);
  const fixing = input.fixing ?? "ground";
  const plated = usesPlatedCentres(range, input.use, input.load, fixing);
  const centres = maxCentresMm(range, input.use, input.load, input.heightMm, fixing);
  if (centres == null) {
    const why = whyNotRated(range, input.use, input.load, input.heightMm);
    return { range, centresMm: null, plated, bays: 0, posts: 0, lines: [], warnings: [...warnings, `${range.name} ${why}.`] };
  }
  if (input.use === "pool" && input.heightMm < 1200) warnings.push("A pool fence must be at least 1200 mm high (NZBC F9).");
  if (input.use === "pool" && input.gates > 0)
    warnings.push("A pool gate must open away from the pool, and close and latch itself (NZBC F9). Check the gate's hinges and latch do that.");
  // Boundaryline's PS1s cover balustrades. Urban's cover pools too, and some styles only have a data sheet so far.
  if (range.basis === "PS1" ? input.use !== "boundary" : input.use === "balustrade" && !range.basis)
    warnings.push(`Build to the ${range.company} PS1 fixing detail for this substrate; any substitute part voids it.`);
  if (input.use === "balustrade") {
    if (range.code.startsWith("ATLAS") || ["JUNO", "OPUS", "RONDO", "FORTE"].includes(range.code))
      warnings.push("Picket centres are for medium wind zones. High wind shortens 1500/1800; very high wind needs Boundaryline engineering.");
  }
  if (input.use === "boundary" && range.company === "Urban Group") warnings.push(URBAN_PLAIN_FENCE_NOTE);
  if (input.use === "balustrade") warnings.push(...(range.balustradeNotes ?? []));
  if (input.use !== "boundary") warnings.push(...(range.ratedNotes ?? []));
  const windNote = input.use === "boundary" ? range.boundaryNotes?.[input.heightMm] : range.ps1Wind?.[input.heightMm];
  if (windNote) warnings.push(input.use === "boundary" ? windNote : `PS1 wind limit at ${input.heightMm} mm high: ${windNote} wind zone.`);
  if (plated && fixing === "ground") warnings.push("Deck posts can't go in the ground, so this uses the base plated centres.");
  if (input.gates > 0 && range.gateNote) warnings.push(range.gateNote);

  let bays = 0;
  let posts = 0;
  for (const run of input.runs) {
    const b = baysFor(run.lengthMm, centres);
    bays += b;
    posts += b + 1;
  }
  const lines: BomLine[] = [];
  const h = input.heightMm;
  const byMetre = range.priceBy === "metre";
  // Urban's per metre price is for full panels. Allow a few mm, as their sheets differ by 5.
  const fullCentres = centres >= range.panelMm - 10;
  if (bays > 0 && byMetre && fullCentres) {
    const metres = input.runs.reduce((sum, run) => sum + Math.max(0, run.lengthMm), 0) / 1000;
    lines.push({
      group: "hardware",
      code: `UG-${range.code}-${h}-M`,
      description: `${range.name} ${h} fence, guide price per metre`,
      qty: Math.round(metres * 1000) / 1000,
      unit: "m",
      category: "hardware",
    });
    lines.push({
      group: "hardware",
      code: `UG-${range.code}-${h}-JOB`,
      description: "Urban Group's fixed amount, once per job",
      qty: 1,
      unit: "each",
      category: "hardware",
    });
    if (metres < 3) warnings.push("Urban Group's guide prices start at 3 m. Ask them for a price on a shorter run.");
  } else if (bays > 0) {
    const prefix = byMetre ? "UG" : "BL";
    if (byMetre)
      warnings.push(
        `No price at ${centres} mm centres. Urban Group's guide price is for full ${range.panelMm} mm bays, so ask them to price this. The count is one panel a bay. If a cut panel can do two bays you need fewer.`,
      );
    lines.push({
      group: "hardware",
      code: `${prefix}-${range.code}-${h}-BAY`,
      description: `${range.name} ${h} bay (panel, post, brackets)${centres < range.panelMm ? `, panel cut to ${centres} centres` : ""}`,
      qty: bays,
      unit: "each",
      category: "hardware",
    });
    lines.push({
      group: "hardware",
      code: `${prefix}-${range.code}-${h}-POST`,
      description: `${range.name} end post and cap`,
      qty: posts - bays,
      unit: "each",
      category: "hardware",
    });
  }
  if (input.gates > 0) {
    lines.push({ group: "hardware", code: byMetre ? `UG-${range.gateCode ?? range.code}-${h}-GATE` : params.gateCode, description: byMetre ? `${range.name} ${h} gate` : `${range.name} gate (price per job)`, qty: input.gates, unit: "each", category: "hardware" });
  }
  if (input.install && bays > 0) {
    lines.push({
      group: "labour",
      code: "INSTALL",
      description: "Install fence",
      qty: posts * params.installMinutesPerPost + bays * params.installMinutesPerPanel + input.gates * params.gateInstallMinutes,
      unit: "min",
      category: "labour",
    });
  }
  return { range, centresMm: centres, plated, bays, posts, lines, warnings };
}
