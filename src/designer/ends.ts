import { capSize } from "./profiles";
import { cornerTan, finDeckLineMm, isFinStyle } from "./finCorners";
import { extremeSpanLimitMm, isExtreme } from "./extreme";
import type { DesignInput, EndKind, MeasureRef, SectionInput, SystemDef, WallPiece } from "./types";
import { evenSlatCount, evenSlatGap, punchedCount } from "./formula";
import { plateFootprintMm, resolvePlates } from "./plates";
import { pitchFromRiseGoing, resolveSegments } from "./stairs";

/**
 * Ascot / Unex framed baluster, from the public framed-baluster sheet:
 * VPH2 and VPE are 50 mm square. VPM2's 50 mm face is across the rail, so the
 * along-rail size is 40 mm. The narrow BSM plate (this CRM's BSMB on a double
 * joist) is drawn 115 mm by 90 mm; the post is centred, and 115 mm is taken
 * as the along-rail size, so the plate edge is 57.5 mm from the post centre.
 * A flat wall plate (PRWT) is 6 mm thick.
 * The existing top-rail tuck (capDeduct 40 mm, 20 mm at each outer end) is
 * unchanged when the length is to post centres.
 */
export const PLATE_ALONG_MM = 115;
export const WALL_PLATE_MM = 6;

export function postAlongMm(profile: string, posted: number): number {
  if (profile === "VPM2") return 40;
  if (profile === "HPH") return 50;
  if (profile === "HPU2" || profile === "EPE" || profile === "EPU2") return 60;
  return posted > 0 ? posted : 50;
}

/** Post size square to the rail. Extreme posts are deeper that way. */
export function postAcrossMm(profile: string): number {
  if (profile === "HPH" || profile === "HPU2") return 70;
  if (profile === "EPE" || profile === "EPU2") return 90;
  return postAlongMm(profile, 0);
}

export function plateAlongMm(system: SystemDef): number {
  const value = system.parameters.plateAlongMm;
  return value > 0 ? value : PLATE_ALONG_MM;
}

/** Styles worked out to a wall bracket, level: top rail on its end cap, lower rails on AWL. */
export const WALL_MOUNTED = new Set(["ascot", "windsor", "avon"]);

/**
 * What a level top rail loses to its wall mount. Matt, 28 Dec 2026, on the plates between posts: "they are unex end caps
 * that you make wall mounted ones".
 */
export function wallPlateMm(system: SystemDef): number {
  if (WALL_MOUNTED.has(system.code)) return END_CAP_MM;
  const value = system.parameters.wallPlateMm;
  return value > 0 ? value : WALL_PLATE_MM;
}

/**
 * Millimetres to subtract from a measured length to reach the post centre.
 * Wall to wall with a post set off the building loses the set-off plus half the post.
 */
export function centreInset(kind: EndKind, measure: MeasureRef, postAlong: number, plateAlong: number, wallPlate: number, wallSetoff = 55): number {
  if (measure === "centres") return 0;
  if (measure === "wall_to_wall") return kind === "building" ? wallSetoff + postAlong / 2 : 0;
  if (measure === "wall_face" || kind === "wall") return 0;
  if (kind === "open" || kind === "existing") return 0;
  if (measure === "post_face") return postAlong / 2;
  return plateAlong / 2;
}

/** What the top rail loses at one outer end, after the length is on post centres. */
export function railEndDeduct(kind: EndKind | undefined, capDeduct: number, wallPlate: number): number {
  const end = kind ?? "post";
  if (end === "wall") return wallPlate;
  if (end === "open" || end === "existing") return 0;
  return capDeduct / 2;
}

export function keepsEndPost(kind: EndKind | undefined): boolean {
  const end = kind ?? "post";
  return end === "post" || end === "building" || end === "edge";
}

/** The rails end on a post in the landing's straight run, so the stair has no post of its own there. */
export function onRun(input: Pick<DesignInput, "startEnd" | "finishEnd" | "startOnRun" | "finishOnRun">, end: "start" | "finish"): boolean {
  return end === "start" ? input.startEnd === "corner" && !!input.startOnRun : input.finishEnd === "corner" && !!input.finishOnRun;
}

/**
 * The landing run's own height, and how far up its post the top of the stair rail lands.
 * Matt, 27 Dec 2026: "they are usually different heights as handrails are 900-1000mm and balustrades up there are 1000+".
 */
export function landingRunHeights(input: DesignInput, system: SystemDef): { heightMm: number; postTopMm: number; capTopMm: number } {
  const landing = { ...input, heightMm: input.landingRunHeightMm && input.landingRunHeightMm > 0 ? input.landingRunHeightMm : 1000 };
  return { heightMm: landing.heightMm, postTopMm: postTopAbovePitchMm(landing, system), capTopMm: capTopAbovePitchMm(landing, system) };
}

/** The end post of a landing run that a stair rail is wall mounted to. */
export function stairHere(input: Pick<DesignInput, "startEnd" | "finishEnd" | "startStairHere" | "finishStairHere">, end: "start" | "finish"): boolean {
  return end === "start" ? (input.startEnd ?? "post") === "post" && !!input.startStairHere : (input.finishEnd ?? "post") === "post" && !!input.finishStairHere;
}

/** The top rail end cap plate (Unex A12.0: 4 thick on the cast caps). */
export const END_CAP_MM = 4;
/** The lower rail blank screwed on an open end: VAL2 on VRL2 is a 3 mm plate (Unex NZBAL-A12.0). VAL3 on VRL3 is taken as the same. */
export const LOWER_RAIL_CAP_MM = 3;
/** AWL, the flat wallplate for the lower rail (Unex NZBAL-A12.0 p33). */
export const LOWER_RAIL_PLATE_MM = 6;

/**
 * The plate a sloped top rail is wall mounted on, made in the workshop. Matt, 28 Dec 2026: "it's an angled plate, we make
 * it out of 4mm and paint it, unex ones are quite expensive I believe they are 6mm".
 */
export const OWN_WALL_PLATE_MM = 4;
export const OWN_WALL_PLATE_CODE = "BCL-WALLPLATE-4";

/**
 * How much a rail's long point is past the length on its underside, where an end is cut plumb to a post face.
 * The underside sits on the line the posts are set out on. At the top of a slope the top edge reaches further.
 */
export function plumbLongPointMm(pitchDeg: number, end: "start" | "finish", railHeightMm: number): number {
  return Math.max(0, Math.tan((pitchDeg * Math.PI) / 180) * (end === "finish" ? 1 : -1)) * railHeightMm;
}

/** The top cap finishes flush with the outside face of this end post. */
export function capFlush(input: Pick<DesignInput, "startEnd" | "finishEnd" | "startCapFlush" | "finishCapFlush">, end: "start" | "finish"): boolean {
  return end === "start" ? (input.startEnd ?? "post") === "post" && !!input.startCapFlush : (input.finishEnd ?? "post") === "post" && !!input.finishCapFlush;
}

/**
 * How far the cap is cut past an end post that doesn't take the usual overhang, or undefined where it does.
 * The end cap finishes in line with the side of a stair rail mounted to the post (both rails are the same section and
 * share the post's centre line), or flush with the post itself, so the cut stops the end cap's thickness short of that.
 */
export function shortCapPastPostMm(input: DesignInput, system: SystemDef, end: "start" | "finish"): number | undefined {
  if (capFlush(input, end)) return -END_CAP_MM;
  if (!stairHere(input, end)) return undefined;
  return Math.max(0, capSize(input.capProfile).widthMm / 2 - postAlongMm(input.postProfile, system.parameters.postWidthForCount ?? 0) / 2) - END_CAP_MM;
}

/** Post face to the wall at a building end, or 0 where the end isn't one. */
export function wallOpeningMm(input: DesignInput, system: SystemDef, end: "start" | "finish"): number {
  if ((end === "start" ? input.startEnd : input.finishEnd) !== "building") return 0;
  const section = end === "start" ? input.sections[0] : input.sections[input.sections.length - 1];
  return section?.measure === "deck_edge" ? system.parameters.cornerSetbackMm ?? 50 : input.wallSetoffMm ?? system.parameters.wallSetoffMm ?? 55;
}

/**
 * The little piece from the last post to the wall. Matt, 27 Dec 2026: "against the wall we had to put a little piece in
 * that's where the fixing was where the post is but a gap more than 100 to the wall, we use a wall mount for the bottom
 * rail there", then "the wall mount goes into the post and the bottom rail has an end cap on the end", "nothing fixed into
 * the wall". So the bottom rail hangs off the post and stops in line with the cap, clear of the wall. Fewest balusters that keep every gap within the limit, evenly spaced.
 */
export function wallPieceAt(input: DesignInput, system: SystemDef, end: "start" | "finish"): WallPiece | undefined {
  const openingMm = wallOpeningMm(input, system, end);
  const maxGap = system.parameters.maxClearGap ?? 100;
  const width = system.parameters.balusterWidth;
  if (system.code !== "ascot" || !width || openingMm <= maxGap) return undefined;
  const count = evenSlatCount(openingMm, width, maxGap);
  const gapMm = (openingMm - count * width) / (count + 1);
  return {
    openingMm,
    gapMm: Math.round(gapMm * 10) / 10,
    centresMm: Array.from({ length: count }, (_, i) => Math.round((gapMm + width / 2 + i * (gapMm + width)) * 10) / 10),
    capClearMm: buildingClearanceMm(input, system),
  };
}

export function endCapCount(input: DesignInput): number {
  const want = (kind: EndKind | undefined) => {
    const end = kind ?? "post";
    return end === "wall" || end === "existing" ? 0 : 1;
  };
  return (onRun(input, "start") ? 0 : want(input.startEnd)) + (onRun(input, "finish") ? 0 : want(input.finishEnd));
}

export function endLabel(kind: EndKind | undefined): string {
  switch (kind ?? "post") {
    case "wall":
      return "Wall or existing post";
    case "building":
      return "Building, post set off";
    case "corner":
      return "Corner, shared post";
    case "existing":
      return "Existing balustrade";
    case "open":
      return "Open end";
    case "edge":
      return "Stringer or deck edge";
    default:
      return "End post";
  }
}

export function measureLabel(measure: MeasureRef | undefined): string {
  switch (measure ?? "centres") {
    case "post_face":
      return "to outside of post";
    case "plate_edge":
      return "to plate edge";
    case "wall_face":
      return "to wall face";
    case "wall_to_wall":
      return "wall to wall";
    case "deck_edge":
      return "deck edge";
    default:
      return "to post centres";
  }
}

export function spanLimitMm(system: SystemDef, input: DesignInput): number | null {
  if (isExtreme(system.code)) return extremeSpanLimitMm(system.code, input);
  if (!system.sMaxMm) return null;
  const key = system.sharedBlocks.includes("safa-slats") ? input.slatCode || "SAF" : input.postProfile || "VPH2";
  const table = system.sMaxMm[key] ?? system.sMaxMm.VPH2 ?? system.sMaxMm.SAF;
  if (!table || table.length === 0) return null;
  const sorted = [...table].sort((a, b) => a[0] - b[0]);
  for (const [height, limit] of sorted) if (input.heightMm <= height) return limit;
  return sorted[sorted.length - 1]![1];
}

export function equalPanelCount(lengthMm: number, limitMm: number): number {
  if (!(lengthMm > 0) || !(limitMm > 0)) return 1;
  return Math.max(1, Math.ceil(lengthMm / limitMm - 1e-9));
}

function dropsPost(kind: EndKind | undefined): boolean {
  const end = kind ?? "post";
  return end === "wall" || end === "existing" || end === "open" || end === "corner";
}

/**
 * Copy used only for calculation. Typed lengths stay on the saved input.
 * A face or plate measurement is moved back to post centres. An edge end
 * pulls the last length back by half the real base plate, plus any clearance,
 * so the whole plate stays on the stringer. Mitred sections share one span
 * run: a bend gets a post only when a post lands on it.
 */
export function prepareMeasuredInput(system: SystemDef, input: DesignInput): DesignInput {
  const postAlong = postAlongMm(input.postProfile, system.parameters.postWidthForCount ?? 0);
  const plate = plateAlongMm(system);
  const wall = wallPlateMm(system);
  const setoff = input.wallSetoffMm ?? system.parameters.wallSetoffMm ?? 55;
  const cornerSetback = system.parameters.cornerSetbackMm ?? 50;
  const start = input.startEnd ?? "post";
  const finish = input.finishEnd ?? "post";
  const footprint = plateFootprintMm(resolvePlates(system.code, input).inline);
  const edgeAlong = footprint?.along ?? postAlong;
  const clearance = input.plateClearanceMm ?? 0;
  const last = input.sections.length - 1;
  const sections = input.sections.map((section, index) =>
    section.measure === "deck_edge"
      ? deckEdgeSection(section, index === 0, index === last, index > 0 && !!input.sections[index - 1]?.cornerAfter, start, finish, postAlong, cornerSetback, cornerSetback, isFinStyle(system)
        ? { start: finDeckInset(system, input.sections[index - 1], cornerSetback + postAlong / 2), end: finDeckInset(system, section, cornerSetback + postAlong / 2) }
        : undefined)
      : adjustSection(section, index === 0, index === last, start, finish, postAlong, plate, wall, setoff, edgeAlong, clearance),
  );
  const next: DesignInput = { ...input, sections };
  const limit = spanLimitMm(system, input);
  if (system.postless || limit == null) return next;
  next.posts = assignSpans(next.sections, limit, start, finish);
  return next;
}

function typedLengthOf(section: SectionInput): number {
  if (section.pitchEntry === "steps") {
    return (section.stepCount ?? 0) * Math.hypot(section.riserMm ?? 0, section.treadMm ?? 0);
  }
  return section.lengthMm;
}

function alongLoss(section: SectionInput, setback: number): number {
  const pitch = Math.abs(section.pitchDeg ?? 0);
  if (section.lengthKind === "horizontal" && pitch > 0.5) return setback * Math.cos((pitch * Math.PI) / 180);
  return setback;
}

/**
 * Deck corner to rail corner on a postless style. Topline stands in from the edge. Finline hangs
 * outside it, so its rail line meets past the deck corner and the inset is negative.
 */
export function finDeckInset(system: SystemDef, corner: SectionInput | undefined, inMm: number): number {
  const off = system.code === "finline" ? -finDeckLineMm(system) : inMm;
  return off * cornerTan(corner);
}

/**
 * A length along the deck edge, corner to corner or house to corner. A corner is two posts, each
 * set back from the corner to its near edge; a house end is set off the wall the same way
 * (Matt, Dec 2026: 50 mm for face fix).
 */
function deckEdgeSection(
  section: SectionInput,
  isFirst: boolean,
  isLast: boolean,
  cornerBefore: boolean,
  start: EndKind,
  finish: EndKind,
  postAlong: number,
  wallSetoff: number,
  cornerSetback: number,
  finInset?: { start: number; end: number },
): SectionInput {
  const typed = typedLengthOf(section) > 0 ? typedLengthOf(section) : section.lengthMm;
  const half = postAlong / 2;
  const atEnd = (kind: EndKind): number => {
    if (kind === "building") return wallSetoff + half;
    if (kind === "post" || kind === "edge") return cornerSetback + half;
    return 0;
  };
  const insetStartMm = isFirst ? atEnd(start) : cornerBefore ? finInset?.start ?? cornerSetback + half : 0;
  const insetEndMm = isLast ? atEnd(finish) : section.cornerAfter ? finInset?.end ?? cornerSetback + half : 0;
  return { ...section, typedLengthMm: typed, lengthMm: Math.max(1, section.lengthMm - insetStartMm - insetEndMm), insetStartMm, insetEndMm, ...(isFirst ? { measuredStartMm: insetStartMm } : {}), ...(isLast ? { measuredEndMm: insetEndMm } : {}) };
}

function adjustSection(
  section: SectionInput,
  isFirst: boolean,
  isLast: boolean,
  start: EndKind,
  finish: EndKind,
  postAlong: number,
  plate: number,
  wall: number,
  wallSetoff: number,
  edgeAlong: number,
  clearance: number,
): SectionInput {
  const measure = section.measure ?? "centres";
  const typed = typedLengthOf(section);
  const edgeSetback = edgeAlong / 2 + clearance;
  const lossAt = (kind: EndKind) => (kind === "edge" ? alongLoss(section, edgeSetback) : centreInset(kind, measure, postAlong, plate, wall, wallSetoff));
  const loss = (isFirst ? lossAt(start) : 0) + (isLast ? lossAt(finish) : 0);
  // The same thing for the site set-out, along the rail. A post set off the wall stands off it even when the length is to post centres.
  const level = section.lengthKind === "horizontal" ? Math.cos((Math.abs(section.pitchDeg ?? 0) * Math.PI) / 180) : 1;
  const from = (kind: EndKind) => {
    if (kind === "building" && measure === "centres") return wallSetoff + postAlong / 2;
    // Measured to the wall face, a post set off that wall has nothing taken off for it, so where it stands isn't worked out.
    if (kind === "building" && measure !== "wall_to_wall") return undefined;
    return lossAt(kind) / level;
  };
  section = { ...section, ...(isFirst ? { measuredStartMm: from(start) } : {}), ...(isLast ? { measuredEndMm: from(finish) } : {}) };
  if (loss <= 0) return { ...section, typedLengthMm: typed > 0 ? typed : section.lengthMm };
  if (section.pitchEntry === "steps") {
    const sign = section.descends || (section.pitchDeg ?? 0) < 0 ? -1 : 1;
    return {
      ...section,
      typedLengthMm: typed,
      pitchEntry: "angle",
      pitchDeg: pitchFromRiseGoing(section.riserMm ?? 0, section.treadMm ?? 0) * sign,
      lengthKind: "slope",
      lengthMm: Math.max(1, typed - loss),
    };
  }
  if (!(section.lengthMm > 0)) return { ...section, typedLengthMm: typed };
  return { ...section, typedLengthMm: typed, lengthMm: Math.max(1, section.lengthMm - loss) };
}

function slopeOf(section: SectionInput): number {
  return resolveSegments([section])[0]?.slopeMm ?? section.lengthMm;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Posts are spaced along each chain of mitred sections, not restarted at the bend.
 * The bend is a kink. It is a post only when an equal station lands on it.
 */
function assignSpans(sections: SectionInput[], limit: number, start: EndKind, finish: EndKind): number {
  const chains: number[][] = [];
  let current: number[] = [];
  sections.forEach((section, index) => {
    current.push(index);
    const joins = index < sections.length - 1 && (section.transitionAfter ?? "post") === "mitre" && !section.cornerAfter;
    if (!joins) {
      chains.push(current);
      current = [];
    }
  });
  let posts = 0;
  chains.forEach((chain, chainIndex) => {
    const manual = chain.some((index) => {
      const section = sections[index]!;
      return (section.bayWidthsMm != null && section.bayWidthsMm.length > 0) || (section.bays != null && section.bays > 0);
    });
    const chainPosts = chain.length > 1 && !manual ? equalChain(sections, chain, limit) : manualOrSingle(sections, chain, limit);
    const first = chain[0]!;
    const before = sections[first - 1];
    // A corner on a deck edge is two posts, one each side of it, so the two faces don't share one.
    const splitCorner = !!before?.cornerAfter && (before.insetEndMm ?? 0) + (sections[first]!.insetStartMm ?? 0) > 0;
    posts += chainPosts - (chainIndex > 0 && !splitCorner ? 1 : 0);
  });
  if (dropsPost(start)) posts -= 1;
  if (dropsPost(finish)) posts -= 1;
  return Math.max(0, posts);
}

function manualOrSingle(sections: SectionInput[], chain: number[], limit: number): number {
  let panels = 0;
  for (const index of chain) {
    const section = sections[index]!;
    if (section.bayWidthsMm && section.bayWidthsMm.length > 0) {
      panels += section.bayWidthsMm.length;
      continue;
    }
    if (section.bays && section.bays > 0) {
      panels += section.bays;
      continue;
    }
    const count = equalPanelCount(slopeOf(section), limit);
    sections[index] = { ...section, bays: count, autoSpan: true };
    panels += count;
  }
  return panels + 1 - (chain.length - 1);
}

function equalChain(sections: SectionInput[], chain: number[], limit: number): number {
  const slopes = chain.map((index) => slopeOf(sections[index]!));
  const total = slopes.reduce((sum, slope) => sum + slope, 0);
  const count = equalPanelCount(total, limit);
  const step = total / count;
  const stations = Array.from({ length: count + 1 }, (_, index) => round2(index * step));
  stations[stations.length - 1] = round2(total);
  let cursor = 0;
  chain.forEach((index, chainPos) => {
    const section = sections[index]!;
    const slope = slopes[chainPos]!;
    const startAt = cursor;
    const endAt = round2(cursor + slope);
    const cuts = [startAt];
    for (const station of stations) {
      if (station > startAt + 0.5 && station < endAt - 0.5) cuts.push(station);
    }
    cuts.push(endAt);
    const widths: number[] = [];
    for (let cut = 1; cut < cuts.length; cut += 1) widths.push(round2(cuts[cut]! - cuts[cut - 1]!));
    const drift = round2(slope - widths.reduce((sum, width) => sum + width, 0));
    if (widths.length > 0) widths[widths.length - 1] = round2((widths[widths.length - 1] ?? 0) + drift);
    const jointPost = chainPos < chain.length - 1 && stations.some((station) => Math.abs(station - endAt) <= 1);
    sections[index] = { ...section, bayWidthsMm: widths, bays: undefined, autoSpan: true, jointPost: jointPost || undefined };
    cursor = endAt;
  });
  return count + 1;
}

export interface WorkshopRail {
  /** Cut length along the rail. */
  lengthMm: number;
  /**
   * How far this end of the top rail passes the post centre.
   * Positive overhangs the post. Negative stops short of the centre.
   */
  startExtMm: number;
  endExtMm: number;
  wall: boolean;
}

/**
 * DRI2 top rail only. Bay width is centre to centre, along the rail.
 * A free or open end passes the post centre by half the post plus the overhang
 * (25 mm past the outer face). That free-end figure is still waiting on Matt.
 * A joint stops short of the centre by the joint gap, so two rails leave twice
 * that gap, centred on the post. A building end stops short of the wall by the
 * rail clearance (19 mm on quote 13158) instead of using the free-end overhang.
 * The bottom rail does not use this. A wall bracket keeps the wall deduction.
 */
export function workshopTopRail(opts: {
  bayMm: number;
  runStart: boolean;
  runFinish: boolean;
  /** A mitre meets the next rail at the kink. It is not a post, so it has no joint gap. */
  startMitre?: boolean;
  endMitre?: boolean;
  startEnd?: EndKind;
  finishEnd?: EndKind;
  postAlongMm: number;
  overhangMm: number;
  /** An end post with a short cap: how far past it the rails are cut instead. */
  startOverhangMm?: number;
  finishOverhangMm?: number;
  jointGapMm: number;
  innerDeductMm: number;
  /** A top rail wall mounted to a post in the landing's straight run: its long point past the post centre. */
  startMountMm?: number;
  finishMountMm?: number;
  /** Building face to the outside face of a post set off the wall. */
  /** Post face to the wall at a building end: 50 measured on the deck edge, otherwise the typed set-off. */
  startSetoffMm?: number;
  finishSetoffMm?: number;
  /** A level rail on a wall bracket: the plate its end screws to. Left out, a wall end keeps the old deduction. */
  wallPlateMm?: number;
  /** How far a building-end top rail stops short of the wall. */
  railClearanceMm?: number;
}): WorkshopRail {
  const startWall = opts.runStart && !opts.startMitre && opts.startEnd === "wall";
  const finishWall = opts.runFinish && !opts.endMitre && opts.finishEnd === "wall";
  if ((startWall || finishWall) && opts.wallPlateMm == null) {
    return { lengthMm: opts.bayMm - opts.innerDeductMm, startExtMm: 0, endExtMm: 0, wall: true };
  }
  const half = opts.postAlongMm / 2;
  const extension = (atRunEnd: boolean, mitre: boolean, kind: EndKind | undefined, setoff?: number, own?: number, mount?: number) => {
    if (mitre) return 0;
    if (!atRunEnd) return -opts.jointGapMm;
    if (mount != null) return mount;
    const end = kind ?? "post";
    if (end === "corner" || end === "existing") return -opts.jointGapMm;
    if (end === "wall") return -(opts.wallPlateMm ?? 0);
    if (end === "building") return (setoff ?? 55) + half - (opts.railClearanceMm ?? 19);
    return half + (own ?? opts.overhangMm);
  };
  const startExtMm = extension(opts.runStart, opts.startMitre === true, opts.startEnd, opts.startSetoffMm, opts.startOverhangMm, opts.startMountMm);
  const endExtMm = extension(opts.runFinish, opts.endMitre === true, opts.finishEnd, opts.finishSetoffMm, opts.finishOverhangMm, opts.finishMountMm);
  return { lengthMm: opts.bayMm + startExtMm + endExtMm, startExtMm, endExtMm, wall: false };
}

export interface BalusterHoles {
  count: number;
  /** Centre to centre, along the rail. */
  spacingMm: number;
  /** Bottom-rail start to the centre of the nearest baluster hole. Rounded down. */
  firstCutMm: number;
  /** From the other end. The remainder, so the two cuts plus the pitch pattern fill the rail. */
  firstCutEndMm: number;
  /** Punch pitch was not in the system data, so the spacing comes from the max clear gap. */
  derivedPitch: boolean;
  /** Width or a gap limit is missing, so a first cut would be a guess. */
  missing: boolean;
}

/**
 * Balusters on the bottom rail, which is cut to the bay measurement.
 * A stored punch pitch is centred so the two end gaps match, and the count
 * is the one whose end gap stays within the max clear gap. With no pitch,
 * the gaps including both ends are equal and no wider than that maximum.
 * The clear opening is pitch minus the baluster width, which is the sphere check.
 */
/**
 * cos is the cosine of the rake. Balusters are plumb, so the clear gap a 100 mm sphere has to pass is
 * measured level: along-the-rail distances shrink by cos when the count is chosen.
 */
export function balusterHoles(openingMm: number, pitchMm: number | undefined, widthMm: number | undefined, maxClearMm: number | undefined, cos = 1, extra = 0): BalusterHoles {
  const blank: BalusterHoles = { count: 0, spacingMm: 0, firstCutMm: 0, firstCutEndMm: 0, derivedPitch: false, missing: true };
  if (!(openingMm > 0) || !(widthMm != null && widthMm > 0)) return blank;
  const maxClear = maxClearMm != null && maxClearMm >= 0 ? maxClearMm : pitchMm != null && pitchMm > 0 ? Math.max(0, pitchMm - widthMm) : -1;
  if (maxClear < 0) return blank;
  if (pitchMm != null && pitchMm > 0) {
    const fit = 1 + Math.floor((openingMm - widthMm) / pitchMm + 1e-9);
    const count = Math.min(fit, punchedCount(openingMm * cos, pitchMm * cos, widthMm, maxClear, extra));
    if (count < 1) return blank;
    const leftover = openingMm - (count - 1) * pitchMm;
    const firstCutMm = Math.floor(leftover / 2);
    return { count, spacingMm: pitchMm, firstCutMm, firstCutEndMm: leftover - firstCutMm, derivedPitch: false, missing: false };
  }
  // Balusters are plumb, so the gap is even and limited level. The holes are then marked along the slope.
  const count = evenSlatCount(openingMm * cos, widthMm, maxClear);
  if (count < 1) return blank;
  const gap = evenSlatGap(openingMm * cos, count, widthMm);
  const first = (gap + widthMm / 2) / cos;
  return { count, spacingMm: (widthMm + gap) / cos, firstCutMm: first, firstCutEndMm: first, derivedPitch: true, missing: false };
}

/** Face-fix drop below FFL. The bolt pattern can make this longer than decking plus joist. */
export function faceDropMm(deckingMm: number, joistMm: number, system: SystemDef): { down: number; extended: boolean } {
  const screwTop = system.parameters.faceScrewTopMm ?? 30;
  const screwPitch = system.parameters.faceScrewPitchMm ?? 40;
  const screwPast = system.parameters.faceScrewPastMm ?? 40;
  const screws = joistMm >= 190 ? 4 : 3;
  const cover = screwTop + (screws - 1) * screwPitch + screwPast;
  const measured = deckingMm + joistMm;
  const needed = deckingMm + cover;
  return { down: Math.max(measured, needed), extended: needed > measured + 0.5 };
}

/** Top-fix plate thickness. Concrete or masonry stairs use the thicker offset plate. */
export function topPlateMm(input: DesignInput, system: SystemDef): number {
  const base = system.parameters.basePlateMm ?? 12;
  const stair = system.parameters.stairPlateMm ?? base;
  const pitched = input.sections.some((section) => section.pitchEntry === "steps" || Math.abs(section.pitchDeg ?? 0) > 0.5);
  if (pitched && (input.substrate === "concrete" || input.substrate === "masonry")) return stair;
  return base;
}

/** Top rail above the post top. Windsor takes the real rail height (Unex VD.05 pages); the rest use one figure. */
export function capAllowanceMm(system: SystemDef, input: Pick<DesignInput, "capProfile">): number {
  if (system.parameters.capAllowanceFromRail) return capSize(input.capProfile).heightMm;
  return system.parameters.postCapDeductMm ?? 0;
}

/** Vertical distance from the pitch line or FFL up to the post fixing surface. */
export function baseAbovePitchMm(input: DesignInput): number {
  return input.baseAbovePitchMm ?? 0;
}

/** Top of the post extrusion above the pitch line. A cap datum takes the cap allowance off the typed height. */
export function postTopAbovePitchMm(input: DesignInput, system: SystemDef): number {
  const cap = input.heightDatum === "cap" ? capAllowanceMm(system, input) : 0;
  return input.heightMm - cap;
}

/** Top of the cap above the pitch line. */
export function capTopAbovePitchMm(input: DesignInput, system: SystemDef): number {
  if (input.heightDatum === "cap") return input.heightMm;
  return input.heightMm + capAllowanceMm(system, input);
}

/** Top of the post above the fixing surface. */
export function postTopAboveBaseMm(input: DesignInput, system: SystemDef): number {
  return postTopAbovePitchMm(input, system) - baseAbovePitchMm(input);
}

/**
 * Height used by baluster and glass rules: top of the post, above the fixing surface.
 * A deck measured to the top of the post keeps the typed height.
 */
export function ruleHeightMm(input: DesignInput, system: SystemDef): number {
  if (input.heightDatum === "cap") return postTopAboveBaseMm(input, system);
  return input.heightMm - baseAbovePitchMm(input);
}

/**
 * Post cut. Face fix is the post top above the fixing surface, minus the cap allowance
 * when the height was measured to the post, plus the drop below FFL.
 * Top fix subtracts the base plate instead of adding that drop.
 * A height measured to the cap has already had the cap allowance removed.
 */
export function postCutMm(input: DesignInput, system: SystemDef): number {
  const alreadyAtPostTop = input.heightDatum === "cap";
  const cap = alreadyAtPostTop ? 0 : capAllowanceMm(system, input);
  const top = postTopAboveBaseMm(input, system);
  if (input.fixing === "face") {
    const decking = input.deckingMm ?? system.parameters.deckingMm ?? 20;
    const joist = input.joistMm ?? system.parameters.joistMm ?? 190;
    return top - cap + faceDropMm(decking, joist, system).down;
  }
  return top - cap - topPlateMm(input, system);
}

/** Cap stops this far off a building. The top rail is tighter by railClearanceTightMm. */
export function buildingClearanceMm(input: DesignInput, system: SystemDef): number {
  return input.buildingEndClearanceMm ?? system.parameters.buildingEndClearanceMm ?? 20;
}

export function railBuildingClearanceMm(input: DesignInput, system: SystemDef): number {
  return buildingClearanceMm(input, system) - (system.parameters.railClearanceTightMm ?? 0);
}

export function wallPlateCode(capProfile: string): string {
  if (capProfile === "VRR" || capProfile === "VRT") return "VRWT";
  // Unex NZBAL-E13.0 p17: CWT is the CRT wallplate. CCL is the fin cap.
  if (capProfile === "CRT") return "CWT";
  if (capProfile === "CRR") return "CCL";
  return "PRWT";
}
