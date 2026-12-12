import type { BomLine } from "../designer/types";

/**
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
 */
export type FenceUse = "boundary" | "pool" | "balustrade";
export type BarrierLoad = "deck" | "path";

/** Suppliers whose fence ranges the calculator prices. Unex balustrades are drawn in the Designer instead. */
export const FENCE_COMPANIES = ["Boundaryline"] as const;
export type FenceCompany = (typeof FENCE_COMPANIES)[number];

export interface FenceRangeDef {
  id: string;
  company: FenceCompany;
  /** Code used in BL-<code>-<height>-BAY / -POST. */
  code: string;
  name: string;
  heights: number[];
  uses: FenceUse[];
  /** Panel module (max post centres as a fence), mm. */
  panelMm: number;
  /** As a balustrade at 0.75 kN/m (decks). Absent = not rated. By height when it varies. */
  deckCentresMm?: number | Record<number, number>;
  /** As a balustrade at 0.35 kN/m (paths, stairs, retaining walls). */
  pathCentresMm?: number | Record<number, number>;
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
];

export interface FenceRun {
  lengthMm: number;
}

export interface FenceInput {
  rangeId: string;
  heightMm: number;
  use: FenceUse;
  load: BarrierLoad;
  runs: FenceRun[];
  gates: number;
  install: boolean;
}

/**
 * Markup on the Boundaryline parts. The price book holds their RETAIL supply price as
 * the cost, so 1.0 sells at Boundaryline's own retail price. Once trade prices are in,
 * set this to the margin wanted (the general hardware markup of 2.0 would double it).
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
  bays: number;
  posts: number;
  lines: BomLine[];
  warnings: string[];
}

export function findRange(id: string): FenceRangeDef | undefined {
  return FENCE_RANGES.find((r) => r.id === id);
}

export function maxCentresMm(range: FenceRangeDef, use: FenceUse, load: BarrierLoad, heightMm: number): number | null {
  if (!range.uses.includes(use)) return null;
  if (use !== "balustrade") return range.panelMm;
  const v = load === "deck" ? range.deckCentresMm : range.pathCentresMm;
  if (v == null) return null;
  return typeof v === "number" ? v : (v[heightMm] ?? null);
}

/** Bays in one straight run at no more than the max centres. */
export function baysFor(lengthMm: number, centresMm: number): number {
  return lengthMm > 0 ? Math.max(1, Math.ceil(lengthMm / centresMm)) : 0;
}

export function designFence(input: FenceInput, params: FenceParams = FENCE_DEFAULTS): FenceResult {
  const warnings: string[] = [];
  const range = findRange(input.rangeId) ?? null;
  if (!range) return { range, centresMm: null, bays: 0, posts: 0, lines: [], warnings: ["Pick a fence range."] };
  if (!range.heights.includes(input.heightMm)) warnings.push(`${range.name} comes in ${range.heights.join(", ")} mm. ${input.heightMm} is not a stock height.`);
  const centres = maxCentresMm(range, input.use, input.load, input.heightMm);
  if (centres == null) {
    const why =
      input.use === "balustrade" && input.load === "deck" && range.pathCentresMm != null
        ? "is rated for 0.35 kN/m only (paths, stairs, retaining walls), not decks"
        : input.use === "balustrade"
          ? "has no F4 producer statement, so it cannot be used as a balustrade"
          : "is not sold for this use";
    return { range, centresMm: null, bays: 0, posts: 0, lines: [], warnings: [...warnings, `${range.name} ${why}.`] };
  }
  if (input.use === "pool" && input.heightMm < 1200) warnings.push("A pool fence must be at least 1200 mm high (NZBC F9).");
  if (input.use === "balustrade") {
    warnings.push("Build to the Boundaryline PS1 fixing detail for this substrate; any substitute part voids it.");
    if (range.code.startsWith("ATLAS") || ["JUNO", "OPUS", "RONDO", "FORTE"].includes(range.code))
      warnings.push("Picket centres are for medium wind zones. High wind shortens 1500/1800; very high wind needs Boundaryline engineering.");
  }

  let bays = 0;
  let posts = 0;
  for (const run of input.runs) {
    const b = baysFor(run.lengthMm, centres);
    bays += b;
    posts += b + 1;
  }
  const lines: BomLine[] = [];
  if (bays > 0) {
    const h = input.heightMm;
    lines.push({
      group: "hardware",
      code: `BL-${range.code}-${h}-BAY`,
      description: `${range.name} ${h} bay (panel, post, brackets)${centres < range.panelMm ? `, panel cut to ${centres} centres` : ""}`,
      qty: bays,
      unit: "each",
      category: "hardware",
    });
    lines.push({
      group: "hardware",
      code: `BL-${range.code}-${h}-POST`,
      description: `${range.name} end post and cap`,
      qty: posts - bays,
      unit: "each",
      category: "hardware",
    });
  }
  if (input.gates > 0) {
    lines.push({ group: "hardware", code: params.gateCode, description: `${range.name} gate (price per job)`, qty: input.gates, unit: "each", category: "hardware" });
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
  return { range, centresMm: centres, bays, posts, lines, warnings };
}
