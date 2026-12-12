import type { BomLine } from "../designer/types";

/**
 * Handrail line (Dec 2026 plan v0.1). Turns runs measured on site into a parts list
 * that the normal price book and markups can price. Shared by the staff page and,
 * later, the public website calculator, so staff and web prices always match.
 *
 * Families:
 *  - wall:       round rail on wall brackets (tube from Paynes, brackets from China later).
 *  - post-vre:   Unex APS2 posts on baseplates, VRE elliptical top rail on DRH inner.
 *  - post-round: Unex APS2 posts, round rail on LRTT / LSST2 post-top connectors.
 */
export type HandrailFamily = "wall" | "post-vre" | "post-round";

/** How a run finishes at each end. */
export type HandrailEnd = "cap" | "return" | "wall";

export interface HandrailRun {
  /** Horizontal length of the run, mm (plan length, not along the slope). */
  lengthMm: number;
  /** Total rise over the run, mm. 0 is a flat run. */
  riseMm: number;
  startEnd: HandrailEnd;
  endEnd: HandrailEnd;
  /** Add the D1 horizontal extension at the top and bottom of a stair. */
  extensions: boolean;
}

export interface HandrailInput {
  family: HandrailFamily;
  finishGroup: string;
  /** Rail height above the floor or stair pitch line, mm. */
  heightMm: number;
  runs: HandrailRun[];
  /** Adds the install estimate lines. Online it is shown as "from" until measured. */
  install: boolean;
}

/** Codes and rules. Placeholders are marked; change them here when Paynes and China prices land. */
export interface HandrailParams {
  /** Round tube for the wall family. TU8620 is 44.45 x 3 in the price book, so Unex LR* fittings fit. Confirm with Paynes. */
  wallRailCode: string;
  /** Unex round rail used on posts. */
  postRoundRailCode: string;
  stockMm: number;
  sawMm: number;
  bracketMaxMm: number;
  postMaxMm: number;
  extensionMm: number;
  /** Rail must stay within these heights (NZBC D1/AS1). */
  minHeightMm: number;
  maxHeightMm: number;
  /** Post below the rail: height less this gives the APS2 cut for VRE (VRE 26 + DRH 7, approx). */
  vreTopAllowanceMm: number;
  /** Height less this gives the APS2 cut under an LRTT / LSST2 connector (approx). */
  roundTopAllowanceMm: number;
  /** Bracket along a wall rail. China import, estimated landed cost in migration 0013. */
  wallBracketCode: string;
  /** Connector where a rail runs into a wall (Unex). */
  wallEndCode: string;
  endCapRoundCode: string;
  endCapVreCode: string;
  returnBendCode: string;
  joinerCode: string;
  postCode: string;
  vreWallPlateCode: string;
  baseplateCode: string;
  postTopFlatCode: string;
  postTopSlopeCode: string;
  /** Powder coat on mill tube, cost per metre (placeholder component). */
  coatCode: string;
  /** Wall plugs / screws per bracket (placeholder component). */
  bracketFixingCode: string;
  /** Anchors per baseplate. */
  anchorCode: string;
  anchorsPerPlate: number;
  cutMinutesPerPiece: number;
  drillMinutesPerBracket: number;
  installMinutesPerM: number;
  installMinutesPerPost: number;
}

export const HANDRAIL_DEFAULTS: HandrailParams = {
  wallRailCode: "TU8620",
  postRoundRailCode: "LRR",
  stockMm: 6000,
  sawMm: 5,
  bracketMaxMm: 1000,
  postMaxMm: 1500,
  extensionMm: 300,
  minHeightMm: 900,
  maxHeightMm: 1000,
  vreTopAllowanceMm: 33,
  roundTopAllowanceMm: 45,
  wallBracketCode: "HR-BRKT-WALL",
  wallEndCode: "LRWC.P1",
  endCapRoundCode: "LCS",
  endCapVreCode: "VECT",
  returnBendCode: "LRR-B090",
  joinerCode: "LJS-015",
  postCode: "APS2",
  vreWallPlateCode: "VEWC",
  baseplateCode: "BSHR",
  postTopFlatCode: "LRTT.P1",
  postTopSlopeCode: "LSST2.P1",
  coatCode: "HR-COAT-M",
  bracketFixingCode: "HR-FIX-WALL",
  anchorCode: "HR-ANCHOR-M10",
  anchorsPerPlate: 2,
  cutMinutesPerPiece: 4,
  drillMinutesPerBracket: 2,
  installMinutesPerM: 20,
  installMinutesPerPost: 15,
};

export interface HandrailWarning {
  code: string;
  message: string;
}

export interface HandrailResult {
  lines: BomLine[];
  warnings: HandrailWarning[];
  /** Total rail along the slope, mm, extensions included. */
  railMm: number;
  posts: number;
  brackets: number;
}

export function railLengthMm(run: HandrailRun, params: HandrailParams = HANDRAIL_DEFAULTS): number {
  const slope = Math.hypot(Math.max(0, run.lengthMm), Math.max(0, run.riseMm));
  const ext = run.riseMm > 0 && run.extensions ? 2 * params.extensionMm : 0;
  return Math.round(slope + ext);
}

/** Pieces off a bar: one piece if it fits, else equal pieces joined. */
export function splitRail(lengthMm: number, stockMm: number, sawMm: number): number[] {
  if (lengthMm <= 0) return [];
  const usable = stockMm - sawMm;
  const count = Math.max(1, Math.ceil(lengthMm / usable));
  const each = Math.ceil(lengthMm / count);
  return Array.from({ length: count }, (_, i) => (i < count - 1 ? each : lengthMm - each * (count - 1)));
}

/** Supports along a run at no more than maxMm centres, both ends included. */
export function supportsFor(lengthMm: number, maxMm: number): number {
  if (lengthMm <= 0) return 0;
  return Math.ceil(lengthMm / maxMm) + 1;
}

export function designHandrail(input: HandrailInput, params: HandrailParams = HANDRAIL_DEFAULTS): HandrailResult {
  const lines: BomLine[] = [];
  const warnings: HandrailWarning[] = [];
  const add = (line: BomLine) => {
    if (line.qty > 0) lines.push(line);
  };

  if (input.heightMm < params.minHeightMm || input.heightMm > params.maxHeightMm) {
    warnings.push({
      code: "height",
      message: `Rail height ${input.heightMm} mm is outside ${params.minHeightMm} to ${params.maxHeightMm} mm (NZBC D1/AS1).`,
    });
  }

  let railMm = 0;
  let posts = 0;
  let brackets = 0;
  let pieces = 0;
  let joiners = 0;
  const ends: Record<HandrailEnd, number> = { cap: 0, return: 0, wall: 0 };
  const postCuts = new Map<number, number>();
  let slopeTops = 0;
  let flatTops = 0;

  input.runs.forEach((run, index) => {
    if (!(run.lengthMm > 0)) return;
    const label = `Run ${index + 1}`;
    const length = railLengthMm(run, params);
    railMm += length;
    const cuts = splitRail(length, params.stockMm, params.sawMm);
    pieces += cuts.length;
    joiners += cuts.length - 1;
    const isStair = run.riseMm > 0;
    const pitch = isStair ? (Math.atan2(run.riseMm, run.lengthMm) * 180) / Math.PI : 0;
    if (isStair && (pitch < 20 || pitch > 45)) {
      warnings.push({ code: "pitch", message: `${label}: pitch ${pitch.toFixed(1)}° is outside the usual 20 to 45° stair range. Check rise and length.` });
    }
    if (isStair && !run.extensions) {
      warnings.push({ code: "extensions", message: `${label}: no 300 mm extensions. Accessible stairs need them at both ends.` });
    }

    const railCode =
      input.family === "wall" ? params.wallRailCode : input.family === "post-round" ? params.postRoundRailCode : "VRE";
    const railDesc =
      input.family === "wall" ? "Round handrail tube" : input.family === "post-round" ? "Round handrail LRR" : "Elliptical top rail VRE";
    for (const cut of cuts) {
      add({
        group: "cut",
        code: railCode,
        description: `${railDesc} (${label})`,
        qty: 1,
        unit: "mm",
        lengthMm: cut,
        endAngleDeg: isStair ? Math.round(pitch) : undefined,
        category: "aluminium",
        role: "rail",
      });
      if (input.family === "post-vre") {
        add({
          group: "cut",
          code: "DRH",
          description: `Inner top rail DRH (${label})`,
          qty: 1,
          unit: "mm",
          lengthMm: cut,
          category: "aluminium",
          role: "railInner",
        });
      }
    }

    ends[run.startEnd] += 1;
    ends[run.endEnd] += 1;

    if (input.family === "wall") {
      brackets += supportsFor(length, params.bracketMaxMm);
    } else {
      const runPosts = supportsFor(run.lengthMm, params.postMaxMm);
      posts += runPosts;
      const allowance = input.family === "post-vre" ? params.vreTopAllowanceMm : params.roundTopAllowanceMm;
      const cut = Math.max(0, input.heightMm - allowance);
      postCuts.set(cut, (postCuts.get(cut) ?? 0) + runPosts);
      if (input.family === "post-round") {
        if (isStair) slopeTops += runPosts;
        else flatTops += runPosts;
      }
    }
  });

  if (railMm === 0) return { lines, warnings: [...warnings, { code: "empty", message: "Add at least one run." }], railMm, posts, brackets };

  if (input.family === "wall") {
    // A wall end uses an extra bracket at the very end; brackets already include both ends.
    add({ group: "hardware", code: params.wallBracketCode, description: "Wall bracket", qty: brackets, unit: "each", category: "hardware" });
    add({ group: "hardware", code: params.bracketFixingCode, description: "Bracket fixings (set per bracket)", qty: brackets, unit: "each", category: "hardware" });
    add({ group: "hardware", code: params.coatCode, description: "Powder coat rail, per metre", qty: Math.ceil(railMm / 1000), unit: "m", category: "hardware" });
  } else {
    for (const [cut, qty] of postCuts) {
      add({ group: "cut", code: params.postCode, description: "Post APS2", qty, unit: "mm", lengthMm: cut, category: "aluminium", role: "post" });
    }
    add({ group: "hardware", code: params.baseplateCode, description: "Baseplate", qty: posts, unit: "each", category: "hardware" });
    add({ group: "hardware", code: params.anchorCode, description: "Baseplate anchor", qty: posts * params.anchorsPerPlate, unit: "each", category: "hardware" });
    if (input.family === "post-round") {
      add({ group: "hardware", code: params.postTopFlatCode, description: "Round rail connector, post top", qty: flatTops, unit: "each", category: "hardware" });
      add({ group: "hardware", code: params.postTopSlopeCode, description: "Sloping round rail connector, post top", qty: slopeTops, unit: "each", category: "hardware" });
    }
  }

  const capCode = input.family === "post-vre" ? params.endCapVreCode : params.endCapRoundCode;
  add({ group: "hardware", code: capCode, description: "Rail end cap", qty: ends.cap + ends.return, unit: "each", category: "hardware" });
  if (input.family !== "post-vre") {
    add({ group: "hardware", code: params.returnBendCode, description: "90° bend for a return to the wall", qty: ends.return, unit: "each", category: "hardware" });
    add({ group: "hardware", code: params.wallEndCode, description: "Wall connector at a wall end", qty: ends.wall, unit: "each", category: "hardware" });
  } else {
    add({ group: "hardware", code: params.vreWallPlateCode, description: "VRE wallplate at a wall end", qty: ends.wall, unit: "each", category: "hardware" });
    if (ends.return > 0) warnings.push({ code: "vre-return", message: "VRE has no return bend. Returns are priced as end caps." });
  }
  add({ group: "hardware", code: params.joinerCode, description: "Rail joiner", qty: input.family === "post-vre" ? 0 : joiners, unit: "each", category: "hardware" });

  add({
    group: "labour",
    code: "CUT",
    description: "Cut rails and posts",
    qty: (pieces + posts) * params.cutMinutesPerPiece,
    unit: "min",
    category: "labour",
  });
  add({
    group: "labour",
    code: "MACHINE",
    description: "Drill for brackets and connectors",
    qty: (brackets + posts) * params.drillMinutesPerBracket,
    unit: "min",
    category: "labour",
  });
  if (input.install) {
    add({
      group: "labour",
      code: "INSTALL",
      description: "Install estimate, confirmed by site measure",
      qty: Math.ceil((railMm / 1000) * params.installMinutesPerM + posts * params.installMinutesPerPost),
      unit: "min",
      category: "labour",
    });
  }

  return { lines, warnings, railMm, posts, brackets };
}
