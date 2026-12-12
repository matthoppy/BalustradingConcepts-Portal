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

/**
 * Round tube offered for the rail (Matt, 12 Dec 2026): 38 mm and 51 mm are satin
 * stainless, 44.5 mm is aluminium that we powder coat. The stainless codes are
 * placeholders with no price yet; the aluminium code is the price book tube.
 */
export type TubeSize = "38" | "44" | "51";

export interface TubeChoice {
  code: string;
  odMm: number;
  label: string;
  material: "stainless" | "aluminium";
}

export const TUBES: Record<TubeSize, TubeChoice> = {
  "38": { code: "HR-SS38-M", odMm: 38.1, label: "38 mm stainless tube, satin", material: "stainless" },
  "44": { code: "TU8620", odMm: 44.45, label: "44.5 mm aluminium tube, powder coated", material: "aluminium" },
  "51": { code: "HR-SS51-M", odMm: 50.8, label: "51 mm stainless tube, satin", material: "stainless" },
};

/** Unex stocks LRR bends at these angles; the nearest is used for a 44.5 mm rail. */
const UNEX_BENDS = [30, 32, 34, 36, 45];
export function unexBendCode(pitchDeg: number): string {
  const nearest = UNEX_BENDS.reduce((best, a) => (Math.abs(a - pitchDeg) < Math.abs(best - pitchDeg) ? a : best), UNEX_BENDS[0]);
  return `LRR-B0${nearest}`;
}

/** A flight as counted on site. The rail follows the line of the nosings. */
export interface StairSteps {
  /** Risers in the flight, the top one up to the landing included. */
  risers: number;
  riseMm: number;
  goingMm: number;
}

/**
 * Plan length and rise of the pitch line. It runs through the nosings and carries on
 * down to the bottom floor (Matt, 12 Dec 2026), so it covers one going and one rise
 * per riser, starting one going out from the bottom riser.
 */
export function stepsToRun(steps: StairSteps): { lengthMm: number; riseMm: number } {
  const n = Math.max(0, Math.round(steps.risers));
  return { lengthMm: n * steps.goingMm, riseMm: n * steps.riseMm };
}

/** A stringer or pitch line measured along the slope, with its angle from level. */
export function pitchToRun(slopeMm: number, angleDeg: number): { lengthMm: number; riseMm: number } {
  const a = (angleDeg * Math.PI) / 180;
  return { lengthMm: Math.round(slopeMm * Math.cos(a)), riseMm: Math.round(slopeMm * Math.sin(a)) };
}

export interface HandrailRun {
  /** Horizontal length of the run, mm (plan length, not along the slope). */
  lengthMm: number;
  /** Total rise over the run, mm. 0 is a flat run. */
  riseMm: number;
  startEnd: HandrailEnd;
  endEnd: HandrailEnd;
  /**
   * Level 300 mm extensions at the top and bottom of a stair. Each one is a bend in the
   * tube and costs extra, so the default is a straight rail.
   */
  extensions: boolean;
  /** Set when the run was entered as steps. Used for the drawing and the step checks. */
  steps?: StairSteps;
}

export interface HandrailInput {
  family: HandrailFamily;
  finishGroup: string;
  /** Round tube size. Wall rails only: Unex post-top connectors fit 44.5 mm. Omitted is 44.5. */
  tube?: TubeSize;
  /** Top of the rail above the floor or stair pitch line, mm. */
  heightMm: number;
  runs: HandrailRun[];
  /** Adds the install estimate lines. Online it is shown as "from" until measured. */
  install: boolean;
}

/** Codes and rules. Placeholders are marked; change them here when Paynes and China prices land. */
export interface HandrailParams {
  /**
   * Wall bracket fixing holes sit this far below the top of the rail, so a 950 mm
   * rail has its holes at 820 mm above the pitch line (Matt, 12 Dec 2026).
   */
  bracketHoleDropMm: number;
  /** Largest round rail that still counts as graspable (NZBC D1/AS1), mm. */
  maxGraspMm: number;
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
  /** Bend in a stainless tube, each (placeholder component). */
  stainlessBendCode: string;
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
  bracketHoleDropMm: 130,
  maxGraspMm: 50,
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
  stainlessBendCode: "HR-BEND-SS",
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

/** One drawn run: what the picture and the summary need. */
export interface HandrailRunResult {
  run: HandrailRun;
  railMm: number;
  pitchDeg: number;
  /** Brackets or posts on this run. */
  supports: number;
}

export interface HandrailResult {
  lines: BomLine[];
  runs: HandrailRunResult[];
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

  const tube = TUBES[input.tube ?? "44"] ?? TUBES["44"];
  if (input.family === "wall" && tube.odMm > params.maxGraspMm) {
    warnings.push({ code: "grasp", message: `${tube.label} is ${tube.odMm} mm, just over the ${params.maxGraspMm} mm graspable size. Check before using it as the only handrail.` });
  }
  if (input.family === "post-round" && tube !== TUBES["44"]) {
    warnings.push({ code: "post-tube", message: "Unex post-top connectors fit the 44.5 mm rail only, so this is priced with 44.5 mm LRR." });
  }
  const runResults: HandrailRunResult[] = [];
  let railMm = 0;
  let posts = 0;
  let brackets = 0;
  let pieces = 0;
  let joiners = 0;
  const ends: Record<HandrailEnd, number> = { cap: 0, return: 0, wall: 0 };
  const postCuts = new Map<number, number>();
  const bends = new Map<string, number>();
  const roundRail = input.family !== "post-vre";
  const stainless = input.family === "wall" && tube.material === "stainless";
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
    if (run.steps && (run.steps.riseMm > 190 || run.steps.goingMm < 250)) {
      warnings.push({ code: "steps", message: `${label}: rise ${run.steps.riseMm} / going ${run.steps.goingMm} mm looks outside the usual stair limits. Check the measurements.` });
    }
    if (isStair && !run.extensions) {
      warnings.push({ code: "extensions", message: `${label}: straight rail, no 300 mm extensions. Accessible and commercial stairs need them at both ends.` });
    }
    if (isStair && run.extensions && roundRail) {
      const code = stainless ? params.stainlessBendCode : unexBendCode(pitch);
      bends.set(code, (bends.get(code) ?? 0) + 2);
    }

    const railCode =
      input.family === "wall" ? tube.code : input.family === "post-round" ? params.postRoundRailCode : "VRE";
    const railDesc =
      input.family === "wall" ? tube.label : input.family === "post-round" ? "Round handrail LRR" : "Elliptical top rail VRE";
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

    let supports: number;
    if (input.family === "wall") {
      supports = supportsFor(length, params.bracketMaxMm);
      brackets += supports;
    } else {
      const runPosts = supportsFor(run.lengthMm, params.postMaxMm);
      supports = runPosts;
      posts += runPosts;
      const allowance = input.family === "post-vre" ? params.vreTopAllowanceMm : params.roundTopAllowanceMm;
      const cut = Math.max(0, input.heightMm - allowance);
      postCuts.set(cut, (postCuts.get(cut) ?? 0) + runPosts);
      if (input.family === "post-round") {
        if (isStair) slopeTops += runPosts;
        else flatTops += runPosts;
      }
    }
    runResults.push({ run, railMm: length, pitchDeg: pitch, supports });
  });

  if (railMm === 0) return { lines, runs: runResults, warnings: [...warnings, { code: "empty", message: "Add at least one run." }], railMm, posts, brackets };

  if (input.family === "wall") {
    // A wall end uses an extra bracket at the very end; brackets already include both ends.
    add({ group: "hardware", code: params.wallBracketCode, description: "Wall bracket", qty: brackets, unit: "each", category: "hardware" });
    add({ group: "hardware", code: params.bracketFixingCode, description: "Bracket fixings (set per bracket)", qty: brackets, unit: "each", category: "hardware" });
    if (tube.material === "aluminium") {
      add({ group: "hardware", code: params.coatCode, description: "Powder coat rail, per metre", qty: Math.ceil(railMm / 1000), unit: "m", category: "hardware" });
    }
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
  for (const [code, qty] of bends) {
    add({ group: "hardware", code, description: "Bend in the rail for a level extension", qty, unit: "each", category: "hardware" });
  }
  if (input.family !== "post-vre") {
    add({ group: "hardware", code: stainless ? params.stainlessBendCode : params.returnBendCode, description: "90° bend for a return to the wall (commercial)", qty: ends.return, unit: "each", category: "hardware" });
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

  return { lines, runs: runResults, warnings, railMm, posts, brackets };
}
