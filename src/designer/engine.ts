import { landingDetail } from "./landing";
import { complianceWarnings } from "./checks";
import { balusterCount, evalBool, evalNumber, punchedCount, type FormulaContext } from "./formula";
import { OWN_WALL_PLATE_CODE, OWN_WALL_PLATE_MM, plumbLongPointMm, END_CAP_MM, WALL_MOUNTED, LOWER_RAIL_CAP_MM, LOWER_RAIL_PLATE_MM, landingRunHeights, onRun, shortCapPastPostMm, stairHere, wallOpeningMm, wallPieceAt, capFlush, balusterHoles, baseAbovePitchMm, buildingClearanceMm, capAllowanceMm, capTopAbovePitchMm, endCapCount, endLabel, faceDropMm, keepsEndPost, measureLabel, postAcrossMm, postAlongMm, postCutMm, postTopAboveBaseMm, postTopAbovePitchMm, prepareMeasuredInput, railBuildingClearanceMm, railEndDeduct, ruleHeightMm, topPlateMm, wallPlateCode, spanLimitMm, wallPlateMm, workshopTopRail } from "./ends";
import { cornerWay, numberedPosts, turnedPosts, switchedNote } from "./posts";
import { capStockMm } from "./unex";
import { CHANNEL_CAP_MM, FIN_CHANNEL_DEEP_MM, CRH_WIDE_MM, CRT_WIDE_MM, FIN_WIDTH_MM, cornerTan, finCornerAt, finRunCentres, finDeckLineMm, isFinStyle, type FinCorner } from "./finCorners";
import { extremeSystem, fasciaPlate, isExtreme, plateDropMm, prepareExtreme } from "./extreme";
import { assumesFlush, channelCornerMm, channelPackingMm, clampCentres, clampLimit, PANORAMA_CHANNEL_MM, glassCornerAt, glassEnds, isLinkRail, LINK_RAIL_DROP_MM, panoramaPanes, panoramaRail, panoramaWarnings, packingNote, paneSpans, type PaneSpan } from "./panorama";
import { capSize, colourHex, INNER_RAIL_SIZES, infillWidthMm } from "./profiles";
import { studsPerPlate, endCapFor, plateFootprintMm, resolvePlates } from "./plates";
import { applySurface, paneOutline, postTopSchedule, resolveSegments, roundAngle, surfaceSteps, type ResolvedSegment } from "./stairs";
import type {
  BayDrawing,
  BomLine,
  DesignInput,
  DesignResult,
  DrawingModel,
  GlassPane,
  LineCategory,
  Rule,
  SectionDrawing,
  SectionInput,
  SystemDef,
} from "./types";

/** How much wider than the baluster gaps a post gap can be before another baluster goes in. */
const POST_GAP_EXTRA_MM = 10;
/** One more baluster never leaves less than this at the post. */
const MIN_POST_GAP_MM = 25;
/** What an extra baluster has to win by, as a share of the baluster gap. Matt: "i do like less balusters if possible". */
const EXTRA_BALUSTER_COST = 0.25;

interface BuiltBay {
  widthMm: number;
  pitchDeg: number;
  index: number;
  isFirst: boolean;
  isLast: boolean;
  isFirstInSection: boolean;
  isLastInSection: boolean;
  sectionIndex: number;
  cutStartDeg: number;
  cutEndDeg: number;
  postAtStart: boolean;
  postAtEnd: boolean;
  auto: boolean;
}

interface BuiltSection extends ResolvedSegment {
  source: SectionInput;
}

function roundDp(n: number, dp: number): number {
  const f = 10 ** dp;
  return Math.round((n + Number.EPSILON) * f) / f;
}

function roundQty(unit: string, n: number): number {
  if (unit === "m" || unit === "m2") return roundDp(n, 2);
  if (unit === "min") return roundDp(n, 1);
  const r = roundDp(n, 3);
  if (Math.abs(r - Math.round(r)) < 1e-6) return Math.round(r);
  return r;
}

function categoryOf(rule: Rule): LineCategory {
  if (rule.category) return rule.category;
  switch (rule.group) {
    case "cut":
      return "aluminium";
    case "glass":
      return "glass";
    case "hardware":
      return "hardware";
    case "labour":
      return "labour";
    default:
      return "other";
  }
}

function layout(system: SystemDef, input: DesignInput): { sections: BuiltSection[]; bays: BuiltBay[] } {
  const sections: BuiltSection[] = resolveSegments(input.sections);
  const planned: Array<{ section: BuiltSection; widths: number[] }> = [];
  for (const section of sections) {
    if (section.source.bayWidthsMm && section.source.bayWidthsMm.length > 0) {
      planned.push({ section, widths: section.source.bayWidthsMm });
    } else if (section.source.bays && section.source.bays > 0) {
      const w = section.slopeMm / section.source.bays;
      planned.push({ section, widths: Array.from({ length: section.source.bays }, () => w) });
    } else if (system.code === "panorama") {
      const n = panoramaPanes(input, sections, section.index, system.parameters.paneGapMm);
      planned.push({ section, widths: Array.from({ length: n }, () => section.slopeMm / n) });
    } else if (sections.length === 1 && !system.postless) {
      const n = Math.max(1, input.posts - 1);
      const w = section.slopeMm / n;
      planned.push({ section, widths: Array.from({ length: n }, () => w) });
    } else {
      planned.push({ section, widths: [section.slopeMm] });
    }
  }
  const total = planned.reduce((s, p) => s + p.widths.length, 0);
  const bays: BuiltBay[] = [];
  let index = 0;
  const saw = (pitch: number) => roundAngle(Math.abs(pitch));
  for (const plan of planned) {
    plan.widths.forEach((width, bayInSection) => {
      const firstInSection = bayInSection === 0;
      const lastInSection = bayInSection === plan.widths.length - 1;
      const postAtStart = bayInSection > 0 || boundaryPost(plan.section, "start", sections, onRun(input, "start") ? "post" : input.startEnd);
      const postAtEnd = bayInSection < plan.widths.length - 1 || boundaryPost(plan.section, "end", sections, onRun(input, "finish") ? "post" : input.finishEnd);
      bays.push({
        widthMm: width,
        pitchDeg: plan.section.pitchDeg,
        index,
        isFirst: index === 0,
        isLast: index === total - 1,
        isFirstInSection: firstInSection,
        isLastInSection: lastInSection,
        sectionIndex: plan.section.index,
        cutStartDeg: firstInSection ? plan.section.cutStartDeg : saw(plan.section.pitchDeg),
        cutEndDeg: lastInSection ? plan.section.cutEndDeg : saw(plan.section.pitchDeg),
        postAtStart,
        postAtEnd,
        auto: plan.section.source.autoSpan === true,
      });
      index += 1;
    });
  }
  return { sections, bays };
}

/**
 * Which bays take one more baluster than the fewest that pass, so every face of the run looks alike
 * (Matt, 27 Dec 2026: "whatever looks good, even for straight runs that have different faces").
 *
 * The look of a bay is its post gap over its baluster gap, both level. Each bay can have the fewest
 * balusters or one more. The run settles on the look that the bays can get closest to between them.
 * A post gap clearly wider than the baluster gaps is out when one more fits.
 */
function balusterLooks(system: SystemDef, sections: BuiltSection[], bays: BuiltBay[], postMm: number): Set<number> {
  const extra = new Set<number>();
  const { punchedPitch, balusterWidth: width, maxClearGap: maxClear } = system.parameters;
  if (!punchedPitch || !width || !maxClear) return extra;
  const options: Array<{ index: number; looks: Array<{ look: number; extra: boolean }> }> = [];
  for (const bay of bays) {
    // Bays that run through a mitre are set out together, over the joint.
    if (!bay.postAtStart || !bay.postAtEnd || topRakeOf(sections, bay.sectionIndex)) continue;
    const cos = Math.cos((bay.pitchDeg * Math.PI) / 180);
    const opening = bay.widthMm * cos - (system.parameters.bottomRailCentres ? 0 : postMm);
    const pitch = punchedPitch * cos;
    const between = pitch - width;
    const n = punchedCount(opening, pitch, width, maxClear);
    if (n < 1 || between <= 0) continue;
    const gap = (count: number) => (opening - width - (count - 1) * pitch) / 2;
    const looks = [{ look: gap(n) / between, extra: false }];
    if (gap(n + 1) >= MIN_POST_GAP_MM) {
      if (gap(n) > between + POST_GAP_EXTRA_MM) looks.length = 0;
      looks.push({ look: gap(n + 1) / between, extra: true });
    }
    options.push({ index: bay.index, looks });
  }
  const nearest = (looks: Array<{ look: number; extra: boolean }>, target: number) =>
    looks.map((o) => ({ ...o, cost: Math.abs(o.look - target) + (o.extra ? EXTRA_BALUSTER_COST : 0) }))
      .reduce((a, b) => (b.cost < a.cost - 1e-9 ? b : a));
  let best = Infinity;
  let target = 0;
  for (const { look } of options.flatMap((o) => o.looks)) {
    const cost = options.reduce((sum, o) => sum + nearest(o.looks, look).cost, 0);
    if (cost < best - 1e-9) { best = cost; target = look; }
  }
  for (const o of options) if (nearest(o.looks, target).extra) extra.add(o.index);
  return extra;
}

export interface TopRake {
  deg: number;
  tan: number;
  cos: number;
  /** The kink is at the end of the landing (landing before the stair). */
  kinkAtEnd: boolean;
  horizontal: number;
}

/** The rake a level landing's top follows, or null when it does not. */
export function topRakeOf(sections: BuiltSection[], i: number): TopRake | null {
  const s = sections[i];
  if (!s?.source.topRake || Math.abs(s.pitchDeg) > 0.5) return null;
  const next = sections[i + 1];
  const prev = sections[i - 1];
  let other: BuiltSection;
  let kinkAtEnd: boolean;
  // Only a top that rises into the landing (the landing at the high end of the stair).
  if (next && s.transitionAfter === "mitre" && s.source.jointPost !== true && next.pitchDeg < -0.5) {
    other = next;
    kinkAtEnd = true;
  } else if (prev && prev.transitionAfter === "mitre" && prev.source.jointPost !== true && prev.pitchDeg > 0.5) {
    other = prev;
    kinkAtEnd = false;
  } else return null;
  const rad = (Math.abs(other.pitchDeg) * Math.PI) / 180;
  return { deg: roundAngle(Math.abs(other.pitchDeg)), tan: Math.tan(rad), cos: Math.cos(rad), kinkAtEnd, horizontal: s.horizontalMm };
}

function boundaryPost(section: BuiltSection, side: "start" | "end", sections: BuiltSection[], kind: DesignInput["startEnd"]): boolean {
  if (side === "start") {
    if (section.index === 0) return keepsEndPost(kind);
    const previous = sections[section.index - 1];
    if (!previous || previous.transitionAfter !== "mitre") return true;
    return previous.source.jointPost === true;
  }
  if (section.index === sections.length - 1) return keepsEndPost(kind);
  if (section.transitionAfter !== "mitre") return true;
  return section.source.jointPost === true;
}

function bandLimit(table: Array<[number, number]> | undefined, height: number): number {
  if (!table || table.length === 0) return 1200;
  const sorted = [...table].sort((a, b) => a[0] - b[0]);
  for (const [h, value] of sorted) if (height <= h) return value;
  return sorted[sorted.length - 1]![1];
}

function prepareInput(system: SystemDef, input: DesignInput): DesignInput {
  const next: DesignInput = { ...input, sections: input.sections.map((section) => applySurface({ ...section })) };
  if (system.sharedBlocks.includes("safa-slats")) {
    if (!next.slatCode) next.slatCode = "SAF";
    if (next.slatCode !== "STH") next.slatCode = "SAF";
    if (!next.slatAxis) next.slatAxis = "horizontal";
    if (!(next.gapMm > 0)) next.gapMm = 98;
    if (!next.postProfile) next.postProfile = "VPH2";
    if (!next.capProfile) next.capProfile = "VRR";
  }
  if (!system.sharedBlocks.includes("auto-posts") || next.posts >= 2 || next.sections.length !== 1) return next;
  const section = next.sections[0]!;
  if (section.bays || (section.bayWidthsMm && section.bayWidthsMm.length > 0)) return next;
  const [resolved] = resolveSegments([section]);
  const length = resolved?.slopeMm ?? section.lengthMm;
  const key = next.slatCode || next.postProfile || "SAF";
  const limit = bandLimit(system.sMaxMm?.[key] ?? system.sMaxMm?.SAF ?? system.sMaxMm?.VPH2, next.heightMm);
  const bayCount = Math.max(1, Math.ceil(length / limit - 1e-9));
  next.posts = bayCount + 1;
  return next;
}

/** The flat inner rail (DRI2) stands this high on the post top. */
const INNER_RAIL_MM = 7;

export function design(system: SystemDef, input: DesignInput): DesignResult {
  input = prepareExtreme(system, input);
  // Topline's height is already overall, and its fin drop takes the rail off.
  if (system.code === "topline") input = { ...input, heightDatum: "post" };
  // Unex VD.05: the Windsor height is overall, to the top of the rail.
  if (system.code === "windsor") input = { ...input, heightDatum: "cap" };
  // Unex VD.61: overall, to the top of the glass or the rail. A side rail and a top rail don't go together.
  if (system.code === "panorama") input = { ...input, underspaceMm: 0, heightDatum: "cap", capProfile: input.sideRail ? "" : input.capProfile };
  system = extremeSystem(system, input);
  input = prepareMeasuredInput(system, prepareInput(system, input));
  const { sections, bays } = layout(system, input);
  input = plateDropMm(system, input, sections.map((s) => s.pitchDeg));
  // With no span table the posts are typed, ends included. An end on a wall or an existing post isn't one of ours.
  const wallEndCount = (input.startEnd === "wall" ? 1 : 0) + (input.finishEnd === "wall" ? 1 : 0);
  if (!system.postless && wallEndCount > 0 && sections.length === 1 && spanLimitMm(system, input) == null) {
    input = { ...input, posts: Math.max(0, bays.length + 1 - wallEndCount) };
  }
  const plates = resolvePlates(system.code, input);
  const ascotVre = system.code === "ascot" && input.capProfile === "VRE";
  // A plumb post takes up more than its width along a slope.
  const projection = (pitch: number) => ascotVre || system.code === "windsor" ? 1 / Math.max(.2, Math.cos(pitch * Math.PI / 180)) : 1;
  const shortCap = { start: shortCapPastPostMm(input, system, "start"), finish: shortCapPastPostMm(input, system, "finish") };
  const freeOverhang = ascotVre ? (system.parameters.vreFreeOverhangMm ?? 35) : (system.parameters.railEndOverhangMm ?? 25);
  const corners = sections.filter((s) => s.cornerAfter).length;
  const finCorners: Array<FinCorner | undefined> = sections.map((section, i) => {
    const next = sections[i + 1];
    // On a slope the fins would need setting out on the rake, so it keeps the even spacing and says so.
    if (!section.cornerAfter || !next || Math.abs(section.pitchDeg) > 0.5 || Math.abs(next.pitchDeg) > 0.5) return undefined;
    return finCornerAt(system, input, section.source);
  });
  const finMarks = new Map<number, number[]>();
  const finBays = bays.flatMap((bay) => {
    const start = bay.isFirstInSection ? finCorners[bay.sectionIndex - 1]?.after : undefined;
    const end = bay.isLastInSection ? finCorners[bay.sectionIndex]?.before : undefined;
    return start || end ? [{ bay, start, end }] : [];
  });
  if (finBays.length > 0) {
    const most = Math.min(input.gapMm, finCentresLimit(system, input.heightMm));
    const centres = finRunCentres(finBays.map(({ bay, start, end }) => ({ legMm: bay.widthMm, startMm: start?.finMm, endMm: end?.finMm })), most);
    finBays.forEach(({ bay }, i) => finMarks.set(bay.index, centres[i]!));
  }
  const extrusionPosts = system.postless ? Math.max(0, input.posts - (input.wallEnds || 0)) : input.posts;
  const lengthMm = sections.reduce((s, section) => s + section.slopeMm, 0);

  let glassHeightDrop = system.parameters.glassHeightDrop ?? 0;
  const byCap = system.glassHeightByCap?.[input.capProfile];
  if (byCap != null) glassHeightDrop = byCap;

  const base: FormulaContext = {
    ...system.parameters,
    H: ruleHeightMm(input, system),
    L: lengthMm,
    posts: input.posts,
    wallEnds: input.wallEnds || 0,
    extrusionPosts,
    corners,
    cornersSquare: sections.filter((s) => s.cornerAfter && Math.abs((s.source.cornerDeg ?? 90) - 90) < 0.01).length,
    gap: input.gapMm,
    pla: input.plaMm || 0,
    postLength: postCutMm(input, system),
    // Post below the deck surface on a face fix: decking plus joist, or longer for the bolt pattern.
    faceDown: input.fixing === "face" ? faceDropMm(input.deckingMm ?? system.parameters.deckingMm ?? 20, input.joistMm ?? system.parameters.joistMm ?? 190, system).down : 0,
    fixing: input.fixing,
    substrate: input.substrate || "",
    postProfile: input.postProfile,
    capProfile: input.capProfile,
    glassCode: input.glassCode,
    glassT: input.glassThicknessMm || 0,
    glassHeightDrop,
    postAlong: postAlongMm(input.postProfile, system.parameters.postWidthForCount ?? 0),
    panelCount: bays.length,
    railsOnWall: (input.startEnd === "wall" ? 1 : 0) + (input.finishEnd === "wall" ? 1 : 0),
    inlinePlate: plates.inline,
    cornerPlate: plates.corner,
    plateStuds: studsPerPlate(plates.inline),
    endCapCode: endCapFor(input.capProfile),
    endCaps: endCapCount(input),
    sideRail: input.sideRail ? 1 : 0,
    coated: (input.finishGroup ?? "").startsWith("PC") ? 1 : 0,
    startOpen: input.startEnd === "wall" || input.startEnd === "existing" ? 0 : 1,
    finishOpen: input.finishEnd === "wall" || input.finishEnd === "existing" ? 0 : 1,
    capEndStart: capEndDeduct(input.startEnd, input, system, shortCap.start),
    capEndFinish: capEndDeduct(input.finishEnd, input, system, shortCap.finish),
    slatCode: input.slatCode || "SAF",
    slatAxis: input.slatAxis || "horizontal",
    slatFace: (input.slatCode === "STH" ? system.parameters.slatFaceSth : system.parameters.slatFaceSaf) ?? 50,
    screwsPerSlat: (input.slatCode === "STH" ? system.parameters.screwsPerSlatSth : system.parameters.screwsPerSlatSaf) ?? 2,
    infillCount: 0,
    sumBottomRail: 0,
    sumTopInner: 0,
    sumFixRows: 0,
    sumClamps: 0,
    ...(system.code === "panorama" ? panoramaContext(input) : {}),
  };

  const railGap = input.underspaceMm ?? system.parameters.underspace ?? 68;
  base.underspace = railGap;

  if (input.bottomDeductMm != null) {
    base.bottomDeduct = input.bottomDeductMm;
    if (input.fixing === "face") base.bottomDeductFace = input.bottomDeductMm;
    else base.bottomDeductTop = input.bottomDeductMm;
  }
  if (input.innerDeductMm != null) base.innerDeduct = input.innerDeductMm;

  const sums: Record<string, number> = {};
  let infillCount = 0;
  const raw: BomLine[] = [];
  const bayDraw = new Map<number, BayDrawing>();
  const clamps = system.code === "panorama" ? clampLimit(input) : undefined;
  const spans = clamps ? panoramaPaneSpans(system, input, sections, bays) : [];
  const looks = balusterLooks(system, sections, bays, postAlongMm(input.postProfile, system.parameters.postWidthForCount ?? 0));
  // A sloped top rail is cut plumb and sits on our own 4 mm plate on the post face (Matt, 28 Dec 2026).
  // Past the post centre along the rail, to the long point, so it is negative.
  const mountedPast = (pitch: number, end: "start" | "finish", railHeightMm: number) =>
    -(postAlongMm(input.postProfile, system.parameters.postWidthForCount ?? 0) / 2 + OWN_WALL_PLATE_MM) / Math.max(0.2, Math.cos((pitch * Math.PI) / 180)) + plumbLongPointMm(pitch, end, railHeightMm);
  const bayContexts: FormulaContext[] = bays.map((bay) => {
    bayDraw.set(bay.index, {
      sectionIndex: bay.sectionIndex,
      widthMm: bay.widthMm,
      pitchDeg: bay.pitchDeg,
      infill: [],
      postAtStart: bay.postAtStart,
      postAtEnd: bay.postAtEnd,
      auto: bay.auto,
    });
    const workshop = system.parameters.railEndOverhangMm != null ? 1 : 0;
    const alongBay = postAlongMm(input.postProfile, system.parameters.postWidthForCount ?? 0);
    // Posts are plumb, so along a slope the clear opening loses post / cos, not the post width (Matt: the bottom rail butts the post face, cut plumb).
    const plumbRail = system.code === "ascot" || system.code === "windsor" || isExtreme(system.code);
    const halfBay = alongBay / 2 * (plumbRail ? 1 / Math.max(0.2, Math.cos((bay.pitchDeg * Math.PI) / 180)) : projection(bay.pitchDeg));
    const previous = bay.sectionIndex > 0 ? sections[bay.sectionIndex - 1] : undefined;
    const startMitre = bay.isFirstInSection && !bay.postAtStart && previous?.transitionAfter === "mitre";
    const endMitre = bay.isLastInSection && !bay.postAtEnd && sections[bay.sectionIndex]?.transitionAfter === "mitre";
    // A run that ends on wall brackets has no post there: the opening runs to the wall, and the bottom rail stops the AWL short of it.
    const onWall = WALL_MOUNTED.has(system.code) && Math.abs(bay.pitchDeg) <= 0.5;
    const plateStart = onWall && bay.isFirst && input.startEnd === "wall" ? LOWER_RAIL_PLATE_MM : 0;
    const plateEnd = onWall && bay.isLast && input.finishEnd === "wall" ? LOWER_RAIL_PLATE_MM : 0;
    const halfStart = startMitre || plateStart ? 0 : halfBay;
    const halfEnd = endMitre || plateEnd ? 0 : halfBay;
    const bayPostDeduct = halfStart + halfEnd + plateStart + plateEnd;
    const cut = workshopTopRail({
      bayMm: bay.widthMm,
      runStart: bay.isFirst,
      runFinish: bay.isLast,
      startMitre,
      endMitre,
      startEnd: input.startEnd,
      finishEnd: input.finishEnd,
      postAlongMm: postAlongMm(input.postProfile, system.parameters.postWidthForCount ?? 0),
      overhangMm: freeOverhang + alongBay / 2 * (projection(bay.pitchDeg) - 1),
      startMountMm: onRun(input, "start") ? mountedPast(bay.pitchDeg, "start", INNER_RAIL_MM) : undefined,
      finishMountMm: onRun(input, "finish") ? mountedPast(bay.pitchDeg, "finish", INNER_RAIL_MM) : undefined,
      startOverhangMm: shortCap.start,
      finishOverhangMm: shortCap.finish,
      jointGapMm: system.parameters.railJointGapMm ?? 3,
      innerDeductMm: Number(base.innerDeduct ?? 0),
      startSetoffMm: wallOpeningMm(input, system, "start"),
      finishSetoffMm: wallOpeningMm(input, system, "finish"),
      railClearanceMm: railBuildingClearanceMm(input, system),
      wallPlateMm: onWall ? wallPlateMm(system) : undefined,
    });
    const opening = system.parameters.bottomRailCentres ? bay.widthMm : bay.widthMm - halfStart - halfEnd;
    const rakeCos = Math.cos((bay.pitchDeg * Math.PI) / 180);
    // A landing whose top follows the stair: its bottom rail is unpunched and drilled at the stair's level spacing.
    const matchRake = topRakeOf(sections, bay.sectionIndex);
    const finCount = finMarks.get(bay.index)?.length
      ?? balusterCount(bay.widthMm, system.parameters.postWidthForCount ?? 0, input.gapMm, system.parameters.endGapMin ?? 0, system.parameters.endGapMax ?? 0);
    const extraBaluster = looks.has(bay.index) ? 1 : 0;
    const holes = balusterHoles(opening, system.parameters.punchedPitch, system.parameters.balusterWidth, system.parameters.maxClearGap, rakeCos, extraBaluster);
    return {
      ...base,
      ...(clamps ? { clampCount: clampCentres(spans[bay.index]!.widthMm, clamps.maxMm).length, paneWidth: spans[bay.index]!.widthMm, paneInset: spans[bay.index]!.inPanelMm } : {}),
      ...(clamps && ((bay.isFirstInSection && previous?.cornerAfter && !glassCornerAt(input, sections, bay.sectionIndex - 1)) || (bay.isLastInSection && sections[bay.sectionIndex]?.cornerAfter && !glassCornerAt(input, sections, bay.sectionIndex))) ? { glassHold: 1 } : {}),
      bay: bay.widthMm,
      finCount,
      bayPostDeduct,
      bayInfillOffset: halfStart,
      holeInsetStart: halfStart + plateStart,
      holeInsetEnd: halfEnd + plateEnd,
      plateStart,
      plateEnd,
      wallPlates: plateStart + plateEnd,
      // The top rail sits on its own end cap there, thinner than the lower rail's plate.
      topPlates: ((plateStart ? 1 : 0) + (plateEnd ? 1 : 0)) * wallPlateMm(system),
      // Avon glass drops 7 into the 28 lower rail.
      ...(system.code === "avon" ? { glassUpMm: Number(base.lowerRailHeight) - Number(base.glassBite) } : {}),
      ...(system.code === "avon" && plateStart + plateEnd > 0 ? { paneInset: halfStart + Number(base.glassSideGap) + Number(base.glassClearance) / 2 } : {}),
      wallSides: (plateStart ? 1 : 0) + (plateEnd ? 1 : 0),
      bayIndex: bay.index,
      isFirst: bay.isFirst,
      isLast: bay.isLast,
      isEnd: bay.isFirst || bay.isLast,
      pitch: bay.pitchDeg,
      rakeCos,
      matchCos: matchRake ? matchRake.cos : 0,
      sectionLength: sections[bay.sectionIndex]?.slopeMm ?? bay.widthMm,
      isFirstSection: bay.sectionIndex === 0,
      isLastSection: bay.sectionIndex === sections.length - 1,
      railWorkshop: workshop,
      railLength: cut.lengthMm,
      railStartExt: cut.startExtMm,
      railEndExt: cut.endExtMm,
      railWall: cut.wall ? 1 : 0,
      extraBaluster,
      holeCount: holes.count,
      holeSpacing: holes.spacingMm,
      holeFirst: holes.firstCutMm,
      holeFirstEnd: holes.firstCutEndMm,
      holeMissing: holes.missing ? 1 : 0,
      holeDerived: holes.derivedPitch ? 1 : 0,
      holeOpening: opening,
      mitreStart: startMitre ? 1 : 0,
      mitreEnd: endMitre ? 1 : 0,
    };
  });
  // Drilled rails have no stock pitch, so a chain over a bend uses the widest pitch the gap allows.
  const drilledPitch = system.parameters.balusterWidth && system.parameters.maxClearGap ? system.parameters.balusterWidth + system.parameters.maxClearGap : undefined;
  chainMitreHoles(bayContexts, system.parameters.punchedPitch ?? drilledPitch, system.parameters.balusterWidth, system.parameters.maxClearGap);
  // The set-out is from the wall. The rail's own first hole is from its end, a wall plate in from there.
  for (const ctx of bayContexts) {
    ctx.holeFirst = Number(ctx.holeFirst) - Number(ctx.plateStart);
    ctx.holeFirstEnd = Number(ctx.holeFirstEnd) - Number(ctx.plateEnd);
  }
  const along = postAlongMm(input.postProfile, system.parameters.postWidthForCount ?? 0);
  const capClear = buildingClearanceMm(input, system);
  const joint = system.parameters.railJointGapMm ?? 3;
  const overhang = freeOverhang;
  const capExt = (atRunEnd: boolean, mitre: boolean, kind: DesignInput["startEnd"], side: "start" | "finish", pitch: number, mounted?: "start" | "finish", short?: number) => {
    if (mitre) return 0;
    if (!atRunEnd) return -joint;
    if (mounted) return mountedPast(pitch, mounted, capSize(input.capProfile).heightMm);
    if (short != null) return along / 2 + short;
    const end = kind ?? "post";
    const half = along / 2;
    if (end === "building") return wallOpeningMm(input, system, side) + half - capClear;
    if (end === "wall") return -wallPlateMm(system);
    if (end === "corner" || end === "existing") return -joint;
    return half * projection(pitch) + overhang;
  };
  const sectionContexts: FormulaContext[] = sections.map((section, index) => {
    const previous = index > 0 ? sections[index - 1] : undefined;
    const startMitre = previous?.transitionAfter === "mitre" && previous.source.jointPost !== true;
    const endMitre = section.transitionAfter === "mitre" && section.source.jointPost !== true;
    return {
      ...base,
      sectionLength: section.slopeMm,
      pitch: section.pitchDeg,
      isFirstSection: section.isFirst,
      isLastSection: section.isLast,
      isFirst: section.isFirst,
      isLast: section.isLast,
      isEnd: section.isFirst || section.isLast,
      cornerEnds: (previous?.cornerAfter ? 1 : 0) + (section.cornerAfter && !section.isLast ? 1 : 0),
      // Panorama channel ends at a corner that is not worked out.
      cornerHold: (previous?.cornerAfter && !glassCornerAt(input, sections, index - 1) ? 1 : 0) + (section.cornerAfter && !section.isLast && !glassCornerAt(input, sections, index) ? 1 : 0),
      // Caps butt up tight where they are mitred at a corner. "Tight, so important mitres for the top cap are good" (Matt, 28 Dec 2026).
      capLength: section.slopeMm + capExt(section.isFirst, startMitre || !!previous?.cornerAfter, input.startEnd, "start", section.pitchDeg, onRun(input, "start") ? "start" : undefined, shortCap.start) + capExt(section.isLast, endMitre || (section.cornerAfter && !section.isLast), input.finishEnd, "finish", section.pitchDeg, onRun(input, "finish") ? "finish" : undefined, shortCap.finish),
    };
  });

  const syncAggregates = () => {
    base.infillCount = infillCount;
    base.sumBottomRail = sums.bottomRail ?? 0;
    base.sumTopInner = sums.topInner ?? 0;
    base.sumFixRows = sums.fixRows ?? 0;
    base.sumClamps = sums.clamps ?? 0;
    for (const ctx of [...bayContexts, ...sectionContexts]) {
      ctx.infillCount = infillCount;
      ctx.sumBottomRail = sums.bottomRail ?? 0;
      ctx.sumTopInner = sums.topInner ?? 0;
      ctx.sumFixRows = sums.fixRows ?? 0;
    }
  };

  const tags = new Map<BomLine, LineTag>();
  const evaluateScope = (pass: 1 | 2) => {
    const rules = system.rules.filter((rule) => (rule.pass ?? 1) === pass);
    for (const scope of ["bay", "section", "run"] as const) {
      for (const rule of rules.filter((r) => r.scope === scope)) {
        if (scope === "bay") {
          bays.forEach((bay, i) => {
            const ctx = bayContexts[i]!;
            emit(rule, ctx, bay.cutStartDeg, bay.cutEndDeg, (line, ctxAfter) => {
              raw.push(line);
              tags.set(line, { bay, rule });
              if (rule.role === "infill") infillCount += line.qty;
              if (rule.exportAs) addExport(sums, rule.exportAs, line);
              drawBay(bayDraw.get(bay.index)!, rule, line, ctxAfter, bay.widthMm);
              const marks = finMarks.get(bay.index);
              if (rule.draw === "even" && marks) {
                bayDraw.get(bay.index)!.infill = marks.map((xMm) => ({ xMm, widthMm: Number(ctxAfter.finWidth ?? FIN_WIDTH_MM), ...(line.lengthMm ? { lengthMm: line.lengthMm } : {}) }));
              }
            });
          });
        } else if (scope === "section") {
          sections.forEach((section, i) => {
            const ctx = sectionContexts[i]!;
            emit(rule, ctx, section.cutStartDeg, section.cutEndDeg, (line) => {
              raw.push(line);
              tags.set(line, { section: section.index, rule });
              if (rule.exportAs) addExport(sums, rule.exportAs, line);
            });
          });
        } else {
          syncAggregates();
          const ctx: FormulaContext = {
            ...base,
            pitch: sections.length === 1 ? sections[0]!.pitchDeg : 0,
          };
          const runPitch = sections.length === 1 ? sections[0]!.pitchDeg : 0;
          emit(rule, ctx, runPitch, runPitch, (line) => raw.push(line));
        }
      }
    }
  };

  evaluateScope(1);
  // The little piece from the last post to the wall: its own bottom rail and balusters under the top rail, which already runs on.
  for (const end of ["start", "finish"] as const) {
    const piece = wallPieceAt(input, system, end);
    if (!piece) continue;
    const bay = end === "start" ? bays[0]! : bays[bays.length - 1]!;
    if (Math.abs(bay.pitchDeg) > 0.5) continue;
    const count = piece.centresMm.length;
    const own = raw.filter((line) => tags.get(line)?.bay === bay);
    for (const line of own) {
      const { firstCutMm: _first, firstCutEndMm: _last, holeSpacingMm: _pitch, balusterQty: _qty, ...plain } = line;
      if (line.role === "bottomRail" || line.code === "AIR") {
        const bottom = line.role === "bottomRail";
        raw.push({
          ...plain,
          code: bottom ? "VRL3" : line.code,
          lengthMm: piece.openingMm - piece.capClearMm - LOWER_RAIL_CAP_MM - LOWER_RAIL_PLATE_MM,
          description: bottom ? "Rail Lower, piece to the wall" : withNote(line.description, "piece to the wall"),
          ...(bottom ? { cutNote: `Baluster centres ${piece.centresMm.map((x) => Math.round((x - LOWER_RAIL_PLATE_MM) * 10) / 10).join(", ")} from the POST end of this rail` } : {}),
        });
      } else if (line.role === "infill") {
        raw.push({ ...plain, qty: count });
        infillCount += count;
      } else if (line.role === "topInner") {
        const clear = railBuildingClearanceMm(input, system);
        const from = piece.centresMm.map((x) => Math.round((piece.openingMm - x - clear) * 10) / 10).reverse();
        const note = `Drill for the piece to the wall, centres ${from.join(", ")} from the ${end === "start" ? "LEFT" : "RIGHT"} (wall) end`;
        line.cutNote = [line.cutNote, note].filter(Boolean).join(". ");
      }
    }
    raw.push({ group: "hardware", code: "AWL", description: `Bottom rail wall plate, fixed to the ${end} post for the piece to the wall`, qty: 1, unit: "each", category: "hardware" });
    // Matt, 28 Dec 2026, on fixing the AWL to the post: "Just the 10x1". It has two 6.5 holes.
    raw.push({ group: "hardware", code: "SCREW-10G-CSK-25", description: "10G x 1in CSK self tapper (Anzor), AWL to post", qty: 2, unit: "each", category: "hardware" });
    // Matt, 28 Dec 2026, with the Unex A12.0 blanks page: "Val2 I believe". VAL2 is the blank for VRL2; the price list has VAL3 for the VRL3 cut here.
    raw.push({ group: "hardware", code: "VAL3", description: `Bottom rail end cap, at the ${end} wall`, qty: 1, unit: "each", category: "hardware" });
    raw.push({ group: "hardware", code: "FV8-19", description: "8G x 19 CSK, bottom rail to its wall plate (4) and end cap (2)", qty: 6, unit: "each", category: "hardware" });
  }
  syncAggregates();
  evaluateScope(2);

  if (clamps) {
    // The workshop needs the clamp centres to place the channel's drilled holes.
    for (const line of raw) {
      const index = tags.get(line)?.section;
      if (index == null || !/^A[BV]S150-13/.test(line.code) || /HOLD/.test(line.description)) continue;
      const caps = (index === 0 && input.startEnd !== "wall" ? 1 : 0) + (index === sections.length - 1 && input.finishEnd !== "wall" ? 1 : 0);
      if (caps) line.cutNote = caps === 2 ? "End caps go on past this length at both ends" : "The end cap goes on past this length at the free end";
      // Mitred in plan at a square corner, to the long point on the outside (Matt, 27 Dec 2026: "mitre panorama").
      const past = channelCornerMm(input, line.code);
      const start = index > 0 && !!glassCornerAt(input, sections, index - 1);
      const end = !!glassCornerAt(input, sections, index);
      if (start || end) {
        line.lengthMm = Math.round(sections[index]!.slopeMm + (start ? past : 0) + (end ? past : 0));
        if (start) line.endAngleDeg = 45;
        if (end) line.endAngle2Deg = 45;
        line.description = withNote(line.description, `Section ${index + 1} seen from the deck, mitred in plan at ${start && end ? "both ends" : start ? "the LEFT end" : "the RIGHT end"}, length to the long point on the outside`);
      }
      if (line.code !== "ABS150-13R") continue;
      line.clampsMm = channelClamps(spans.filter((_, i) => bays[i]!.sectionIndex === index), clamps.maxMm).map((x) => Math.round((x + (start ? past : 0)) * 10) / 10);
    }
  }

  const rakes = sections.map((_, i) => topRakeOf(sections, i));
  // A raked cap's free ends are cut square to the rail so the end cap fits.
  for (const line of raw) {
    const index = tags.get(line)?.section;
    if (index == null || line.role !== "cap") continue;
    const section = sections[index]!;
    if (Math.abs(section.pitchDeg) <= 0.5) continue;
    if (index === 0 && keepsEndPost(input.startEnd) && input.startEnd !== "wall") line.endAngleDeg = 0;
    if (index === sections.length - 1 && keepsEndPost(input.finishEnd) && input.finishEnd !== "wall") line.endAngle2Deg = 0;
  }
  // The top rail is wall mounted into the landing's straight run on our own plate, and cut plumb there. The bottom rail
  // butts the post on an angled spigot like any other post, so it and the parts that follow it can be cut. Only a cap
  // and an inner rail cut from these lengths are worked out.
  const hasBottom = system.rules.some((rule) => rule.role === "bottomRail" || rule.exportAs === "bottomRail");
  let runHeld = false;
  for (const line of raw) {
    const tag = tags.get(line);
    if (!tag || (!line.lengthMm && !line.widthMm) || line.role === "post" || tag.rule.role === "infill" || tag.rule.draw === "even") continue;
    if (hasBottom && line.role !== "cap" && tag.rule.role !== "topInner" && tag.rule.length !== "railLength") continue;
    const at = (end: "start" | "finish") => onRun(input, end) && (tag.bay
      ? tag.bay.index === (end === "start" ? bays[0] : bays[bays.length - 1])!.index
      : tag.section === (end === "start" ? 0 : sections.length - 1));
    const [start, finish] = [at("start"), at("finish")];
    if (!start && !finish) continue;
    const own = String(tag.rule.length ?? "");
    if (system.code === "ascot" && ((line.role === "cap" && own.includes("capLength")) || own.includes("railLength"))) {
      line.cutNote = [line.cutNote, `${start && finish ? "Both ends" : start ? "LEFT end" : "RIGHT end"} cut plumb for the wall mount, length to the long point`].filter(Boolean).join(". ");
      line.plumbEnds = { start, finish };
      continue;
    }
    runHeld = true;
    line.description = withNote(line.description, "HOLD, DON'T CUT: wall mounted to the landing's straight run");
  }
  // An end post with a short cap. An inner rail with a set end length would stick out past it, and a slope is not worked out.
  for (const line of raw) {
    const tag = tags.get(line);
    if (!tag || !line.lengthMm) continue;
    const at = (end: "start" | "finish") => shortCap[end] != null && (tag.bay
      ? (end === "start" ? tag.bay.isFirst : tag.bay.isLast)
      : tag.section === (end === "start" ? 0 : sections.length - 1));
    if (!at("start") && !at("finish")) continue;
    const top = tag.rule.role === "cap" || tag.rule.role === "topInner";
    const sloped = (at("start") && Math.abs(sections[0]!.pitchDeg) > 0.5) || (at("finish") && Math.abs(sections[sections.length - 1]!.pitchDeg) > 0.5);
    if (top && sloped) line.description = withNote(line.description, "HOLD, DON'T CUT: a short cap on a slope is not worked out");
    else if (tag.rule.role === "topInner" && String(tag.rule.length).includes("isEnd")) line.description = withNote(line.description, "HOLD, DON'T CUT: too long for the short cap at this end");
  }
  // Unex EX-BA.01 only gives Extreme heights on the level. On a slope the rails take up more height, so anything standing between them is not settled.
  if (isExtreme(system.code)) for (const line of raw) {
    const tag = tags.get(line);
    if (tag?.bay && Math.abs(tag.bay.pitchDeg) > 0.5 && ["ext-dth", "exg-glass", "exg-aia"].includes(tag.rule.id)) line.description = withNote(line.description, "HOLD, DON'T CUT: Unex heights are for level runs only");
  }
  // Only level Ascot and Windsor are worked out to a wall bracket. Elsewhere the bay is still sized as if a post stood at the wall.
  const atWall = (bay: BuiltBay | undefined, own: string | undefined) => !!bay && !system.postless && !(own ?? "").includes("capEnd")
    && ((bay.isFirst && input.startEnd === "wall") || (bay.isLast && input.finishEnd === "wall"))
    && !(WALL_MOUNTED.has(system.code) && Math.abs(bay.pitchDeg) <= 0.5);
  let wallHeld = false;
  for (const line of raw) {
    const tag = tags.get(line);
    if (tag?.section != null && line.role === "cap" && !system.postless && ((tag.section === 0 && input.startEnd === "wall") || (tag.section === sections.length - 1 && input.finishEnd === "wall")) && Math.abs(sections[tag.section]!.pitchDeg) > 0.5) {
      line.description = withNote(line.description, "HOLD, DON'T CUT: a slope between fixed ends is not worked out");
      wallHeld = true;
      continue;
    }
    if (!atWall(tag?.bay, String(tag?.rule.length ?? ""))) continue;
    if (tag!.rule.group !== "glass" && tag!.rule.role !== "topInner" && tag!.rule.role !== "bottomRail" && tag!.rule.role !== "midRail" && tag!.rule.length !== "bottomRail" && tag!.rule.length !== "railLength") continue;
    line.description = withNote(line.description, "HOLD, DON'T CUT: measure this bay, it ends on the wall");
    wallHeld = true;
  }
  const topped = applyTopRake(raw, tags, sections, bays, bayDraw, rakes);
  const raked = isFinStyle(system)
    ? applyFinCorners(topped, tags, sections, bays, finCorners, finMarks, system)
    : applyDeckCorners(topped, tags, sections, input, system);
  const lines = [...raiseRakePosts(splitPostTops(mergeLines(splitCapStock(raked)), bays, system, input), sections, bays, rakes), ...endFittings(input, system, { start: sections[0]?.pitchDeg ?? 0, finish: sections[sections.length - 1]?.pitchDeg ?? 0 })];
  const drawing = toDrawing(input, sections, bayDraw, system);
  if (ascotVre) drawing.freeRailOverhangMm = freeOverhang;
  finCorners.forEach((corner, i) => {
    if (!corner) return;
    drawing.sections[i]!.finCorner = corner;
    if (corner.kind !== "finline") return;
    // Measured to the rail line, the deck corner is inside it. Measured on the deck, the inset already says so.
    const back = -finDeckLineMm(system) * cornerTan(sections[i]!.source);
    if (sections[i]!.source.measure !== "deck_edge") drawing.sections[i]!.deckInsetEndMm = back;
    if (sections[i + 1]!.source.measure !== "deck_edge") drawing.sections[i + 1]!.deckInsetStartMm = back;
  });
  sections.forEach((section, i) => {
    const drawn = drawing.sections[i];
    if (!drawn || Math.abs(section.pitchDeg) > 0.5) return;
    const next = sections[i + 1];
    const prev = sections[i - 1];
    drawn.topRakeOption = (!!next && next.pitchDeg < -0.5) || (!!prev && prev.pitchDeg > 0.5);
  });
  rakes.forEach((rake, i) => {
    const drawn = drawing.sections[i];
    if (!rake || !drawn) return;
    drawn.topLiftPerMm = rake.tan;
    drawn.topKinkAtEnd = rake.kinkAtEnd;
  });

  const landingHold = ascotVre ? landingDetail(drawing,lines) : undefined;
  if (system.code === "ascot") {
    for (const rail of lines) {
      if (rail.code !== "DRI2 P") continue;
      if (!rail.plumbEnds?.start && !rail.cornerEnds?.start) rail.endAngleDeg = 0;
      if (!rail.plumbEnds?.finish && !rail.cornerEnds?.finish) rail.endAngle2Deg = 0;
    }
  }
  const warnings = complianceWarnings(system, input, [...bayDraw.values()], sections);
  if (landingHold) warnings.push({severity:"warning",code:"landing-review",message:landingHold});
  const deckEdge = input.sections.some((section) => section.measure === "deck_edge");
  const setoff = deckEdge ? (system.parameters.cornerSetbackMm ?? 50) : (input.wallSetoffMm ?? system.parameters.wallSetoffMm ?? 55);
  if (stairHere(input, "start") || stairHere(input, "finish")) {
    warnings.push({
      severity: "info",
      code: "stair-here",
      message: `The top cap stops in line with the side of the stair rail, ${shortCap.start ?? shortCap.finish} past the end post instead of ${freeOverhang}, plus the ${END_CAP_MM} end cap. That is for a stair rail with the same cap, centred on the post.`,
    });
  }
  if (capFlush(input, "start") || capFlush(input, "finish")) {
    warnings.push({
      severity: "info",
      code: "cap-flush",
      message: `The top cap is cut ${END_CAP_MM} short of the end post's outside face, so the ${END_CAP_MM} end cap finishes flush with the post.`,
    });
  }
  if (onRun(input, "start") || onRun(input, "finish")) {
    warnings.push(runHeld
      ? {
        severity: "warning",
        code: "landing-run",
        message: `HOLD the ${hasBottom ? "top rail" : "top rail and infill"} that ends at the landing's straight run. The sloped wall mount is only worked out for Ascot.${hasBottom ? " The bottom rail goes into the landing post on an angled spigot." : ""}`,
      }
      : {
        severity: "info",
        code: "landing-run",
        message: `The top rail is cut plumb at the landing post and sits on our own painted plate, the shape of the rail's cut end. The cut allows ${OWN_WALL_PLATE_MM} for it, level. The bottom rail goes into the landing post on an angled spigot.`,
      });
    warnings.push({
      severity: "warning",
      code: "landing-run-post",
      message: "Check a post in the landing's run lines up with the stair rail. If none does, stop and ask: the fixing for that is not worked out.",
    });
    const run = landingRunHeights(input, system);
    const hits = (end: "start" | "finish") => {
      const pitch = (end === "start" ? sections[0] : sections[sections.length - 1])?.pitchDeg ?? 0;
      // Where the top of the stair rail meets the near face of the post, above the landing floor.
      const at = capTopAbovePitchMm(input, system) - (along / 2) * Math.tan((pitch * Math.PI) / 180) * (end === "finish" ? 1 : -1);
      return onRun(input, end) && at >= run.postTopMm ? at : 0;
    };
    const hit = Math.max(hits("start"), hits("finish"));
    if (hit > 0) {
      warnings.push({
        severity: "warning",
        code: "landing-run-height",
        message: `The stair's top rail meets the landing post ${Math.round(hit)} above the landing floor, and that post stops at ${Math.round(run.postTopMm)} under its own top rail. Lower the stair or raise the landing so the stair rail lands on the post face.`,
      });
    }
    const flat = (section: BuiltSection | undefined) => Math.abs(section?.pitchDeg ?? 0) <= 0.5;
    if ((onRun(input, "start") && flat(sections[0])) || (onRun(input, "finish") && flat(sections[sections.length - 1]))) {
      warnings.push({ severity: "warning", code: "landing-run-level", message: "The end that is wall mounted to the landing's straight run is level. That end is meant for the top of a stair." });
    }
  }
  if (input.startEnd === "building" || input.finishEnd === "building") {
    // A cap cut from capLength runs on to the wall clearance. The others stop at the usual overhang.
    const toWall = Math.max(0, setoff - buildingClearanceMm(input, system));
    const capPast = system.rules.some((rule) => rule.role === "cap" && String(rule.length).includes("capLength")) ? toWall : Math.min(CAP_END_OVERHANG_MM, toWall);
    warnings.push({
      severity: "info",
      code: "building-overhang",
      message: `A building end sets the post ${setoff} mm off the wall, to the outside face. The cap overhangs the post by ${capPast} mm, stopping ${setoff - capPast} mm off the wall, and the top rail stops ${railBuildingClearanceMm(input, system)} mm off the wall.`,
    });
  }
  for (const end of ["start", "finish"] as const) {
    const opening = wallOpeningMm(input, system, end);
    if (opening <= (system.parameters.maxClearGap ?? 100) || system.postless) continue;
    const piece = wallPieceAt(input, system, end);
    const flat = Math.abs((end === "start" ? sections[0]! : sections[sections.length - 1]!).pitchDeg) <= 0.5;
    const count = piece?.centresMm.length ?? 0;
    warnings.push(piece && flat
      ? {
        severity: "info",
        code: "wall-piece",
        message: `The ${end} post is ${opening} mm off the wall, so a little piece goes in there: ${count} baluster${count === 1 ? "" : "s"}, ${piece.gapMm} mm gaps, bottom rail on an AWL wall mount fixed to the post, with a VAL3 end cap ${piece.capClearMm} mm off the wall. Nothing fixes to the wall. Cut length allows ${LOWER_RAIL_PLATE_MM} for the mount and ${LOWER_RAIL_CAP_MM} for the end cap.`,
      }
      : { severity: "warning", code: "wall-gap", message: `The ${end} post is ${opening} mm off the wall. That opening is over 100 mm and nothing is worked out to fill it here.` });
  }
  if (isExtreme(system.code) && sections.some((s) => Math.abs(s.pitchDeg) > 0.5)) warnings.push({ severity: "warning", code: "extreme-slope", message: `HOLD the ${system.usesGlass ? "glass and its AIA inserts" : "balusters"} on the slope. The Unex Extreme height pages are for level runs, and sloping rails take up more height.` });
  const onStringer = fasciaPlate(system, input);
  const steep = Math.max(0, ...sections.map((s) => Math.abs(s.pitchDeg)));
  if (onStringer && steep > 0.5) {
    const rad = (steep * Math.PI) / 180;
    const need = Math.ceil(onStringer.deepMm * Math.cos(rad) + onStringer.wideMm * Math.sin(rad));
    warnings.push({ severity: "warning", code: "extreme-stringer", message: `The ${onStringer.wideMm} x ${onStringer.deepMm} fascia plate stands plumb on the stringer, with its top ${onStringer.topDownMm} below the stringer edge at the post centre. The stringer has to be at least ${need} deep, measured square, for the plate to sit fully on the timber. Check it on site.` });
  }
  const freeEnd = (kind: DesignInput["startEnd"]) => {
    const end = kind ?? "post";
    return end === "post" || end === "open" || end === "edge";
  };
  if (system.parameters.railEndOverhangMm != null && (freeEnd(input.startEnd) || freeEnd(input.finishEnd))) {
    warnings.push({
      severity: "info",
      code: "free-overhang",
      message: `Free ends extend ${freeOverhang} mm along the rail beyond the outside post face.`,
    });
  }
  if (system.code !== "panorama" && (input.heightDatum === "cap" || (input.baseAbovePitchMm ?? 0) > 0)) {
    const cap = capAllowanceMm(system, input);
    const base = baseAbovePitchMm(input);
    const postTop = Math.round(postTopAboveBaseMm(input, system));
    const measured = input.heightDatum === "cap" ? `The typed ${input.heightMm} mm is to the top of the cap` : `The typed ${input.heightMm} mm is to the top of the post`;
    const allowance = input.heightDatum === "cap" ? ` after the ${cap} mm cap allowance` : "";
    const plateNote = input.fixing === "top" ? " The post cut also takes off the base plate." : "";
    warnings.push({
      severity: "info",
      code: "height-datum",
      message: `Heights are vertical. ${measured}. The fixing surface is ${base} mm above the pitch line, so the post top is ${postTop} mm above that surface${allowance}. The bottom rail stays ${railGap} mm above the fixing surface. That ${railGap} mm is the deck gap, not the ${base} mm mark.${plateNote}`,
    });
  }
  if (system.parameters.balusterHeadroomMm) {
    warnings.push({
      severity: "info",
      code: "baluster-headroom",
      message: `Baluster length is the FFL height minus ${railGap} mm deck gap, minus ${system.parameters.vrl3AboveGapMm ?? 24} mm, minus ${system.parameters.balusterHeadroomMm} mm. The last figure is the remainder on quote 13158, not a labeled profile size.`,
    });
  }
  if (input.startEnd === "edge" || input.finishEnd === "edge") {
    const footprint = plateFootprintMm(plates.inline);
    const alongPlate = footprint?.along ?? postAlongMm(input.postProfile, system.parameters.postWidthForCount ?? 0);
    const acrossPlate = footprint?.across ?? alongPlate;
    const clearance = input.plateClearanceMm ?? 0;
    const back = alongPlate / 2 + clearance;
    const past = postAlongMm(input.postProfile, system.parameters.postWidthForCount ?? 0) / 2 * projection((input.finishEnd === "edge" ? sections[sections.length - 1] : sections[0])?.pitchDeg ?? 0) + freeOverhang - back;
    const code = plates.inline === "NONE" ? "the post" : plates.inline;
    warnings.push({
      severity: clearance < -0.5 ? "warning" : "info",
      code: "plate-on-edge",
      message:
        clearance < -0.5
          ? `${code} is ${alongPlate} × ${acrossPlate} mm. Clearance is ${clearance} mm, so the plate hangs past the edge by ${Math.abs(clearance).toFixed(0)} mm.`
          : `${code} is ${alongPlate} × ${acrossPlate} mm and ${topPlateMm(input, system)} mm thick. The post centre is ${back} mm back from the stringer end along the rail. Clearance past the plate is ${clearance} mm, so the plate sits fully on the stringer and does not oversail. The fixing holes are inside the plate, so no extra setback is added. The free-end rail overhang passes the stringer end by about ${Math.round(past)} mm. Confirm the plate footprint before cutting.`,
    });
  }
  if (sections.some((section) => Math.abs(section.pitchDeg) > 0.5)) {
    warnings.push({
      severity: "info",
      code: "straight-rake",
      message: "Each raked run is one straight line. Posts on the rake are cut so their tops sit on that line, and the cap and the bottom rail follow it. The only change of direction is a mitre.",
    });
  }
  const decking = input.deckingMm ?? system.parameters.deckingMm ?? 20;
  const joist = input.joistMm ?? system.parameters.joistMm ?? 190;
  if (input.fixing === "face" && faceDropMm(decking, joist, system).extended) {
    warnings.push({
      severity: "info",
      code: "face-bolts",
      message: `The face-fix screws need more post below the joist than the ${joist} mm joist provides, so the post is lengthened.`,
    });
  }
  if (sections.some((section) => section.source.measure === "wall_to_wall") && input.startEnd !== "building" && input.finishEnd !== "building") {
    warnings.push({
      severity: "info",
      code: "wall-to-wall",
      message: "This length is wall to wall, but neither end is a post set off the building, so the length was left on the typed figure.",
    });
  }
  if (wallHeld) warnings.push({ severity: "warning", code: "wall-end-hold", message: "HOLD the rails and glass in the bay that ends on the wall. They are sized as if there was a post there, so they come out short. Measure that bay before you cut or order." });
  if (lines.some((line) => line.wallEndCut)) {
    warnings.push({
      severity: "info",
      code: "wall-rail",
      message: `A wall end keeps the wall-bracket deduction on that top rail. The ${freeOverhang} mm end overhang and the ${system.parameters.railJointGapMm ?? 3} mm joint gap are not applied there, and First cut is omitted on that piece.`,
    });
  }
  // A glass style has no baluster holes to place.
  if (system.parameters.railEndOverhangMm != null && !(system.rules ?? []).some((rule) => rule.group === "glass")) {
    const width = system.parameters.balusterWidth;
    const pitch = system.parameters.punchedPitch;
    const maxClear = system.parameters.maxClearGap;
    if (!(width > 0) || (!(pitch > 0) && !(maxClear >= 0))) {
      warnings.push({
        severity: "warning",
        code: "rail-holes",
        message: "First cut is blank. This system has no baluster width and no hole pitch or maximum gap to place the holes from.",
      });
    } else if (!(pitch > 0)) {
      warnings.push({
        severity: "info",
        code: "rail-holes",
        message: "Hole spacing is derived from the maximum clear gap because this system has no punch pitch. First cut is to the centre of the first baluster hole.",
      });
    }
  }
  for (let i = 0; i < sections.length - 1; i += 1) {
    const left = sections[i]!;
    const right = sections[i + 1]!;
    if (Math.abs(left.pitchDeg - right.pitchDeg) < 0.05) continue;
    warnings.push({
      severity: "info",
      code: "pitch-change",
      message:
        left.transitionAfter === "mitre"
          ? `Pitch changes from ${pitchText(left.pitchDeg)} to ${pitchText(right.pitchDeg)}. Cap and lower rail are mitred at ${left.cutEndDeg.toFixed(2)}° each side. ${left.source.jointPost ? "A post lands on the bend." : "The bend has no post: the span between the posts either side stays inside the limit, and the rake continues as one straight line."}`
          : `Pitch changes from ${pitchText(left.pitchDeg)} to ${pitchText(right.pitchDeg)}. A plumb post is assumed: the landing rail is cut square and the stair rail at its own pitch. Include that post in the post count.`,
    });
  }
  if (system.code === "panorama") warnings.push(...panoramaWarnings(system, input, sections, panoramaPaneSpans(system, input, sections, bays).map((pane) => pane.widthMm), system.parameters.paneGapMm));
  else if (sections.length > 1 && sections.some((s) => !s.source.bays && !s.source.bayWidthsMm) && !system.sMaxMm) {
    warnings.push({
      severity: "info",
      code: "section-bays",
      message: "A section without a bay count was treated as one bay. Set bays per section when the posts are not evenly the whole run.",
    });
  }
  if (isFinStyle(system)) {
    finCorners.forEach((corner, i) => {
      if (corner) warnings.push(finCornerWarning(corner, i, system, input));
      else if (sections[i]!.cornerAfter && sections[i + 1]) {
        warnings.push({ severity: "warning", code: "fin-corner", message: `Corner after section ${i + 1} meets a slope. The fins and channels there are not set out to the corner. Measure it on site before cutting.` });
      }
    });
  } else if (corners > 0 && system.code !== "panorama") {
    warnings.push({
      severity: "info",
      code: "corner-posts",
      message: input.sections.some((section) => section.measure === "deck_edge")
        ? `Corner: two posts, each ${system.parameters.cornerSetbackMm ?? 50} mm in from the corner to the edge of the post. Include both posts in the post count.`
        : "Corner: V6 splits the shared post into two posts 90 mm apart. Include both posts in the post count.",
    });
  }
  rakes.forEach((rake) => {
    if (!rake) return;
    const lift = Math.round(rake.horizontal * rake.tan);
    warnings.push({
      severity: "info",
      code: "top-rake",
      message: `The top follows the ${rake.deg}° rake over the landing, so the landing post stands ${lift} mm taller than the stair height and the landing balusters lengthen to suit. Only the bottom rail doglegs. The landing top rail is cut on the rake, so its holes are not the standard punch.`,
    });
  });
  const panes = buildPanes(lines, input, system);
  drawing.turnedPosts = turnedPosts(drawing, input.turnedPosts);
  lines.splice(0, lines.length, ...nameMitrePosts(turnPostHoles(lines, drawing), drawing));
  const missing = input.fixing === "face" ? (input.turnedPosts ?? []).filter((p) => !drawing.turnedPosts!.includes(p)) : [];
  if (missing.length) warnings.push({ severity: "warning", code: "turned-posts", message: `${missing.map((p) => `P${p}`).join(" and ")} is set to have its fixing switched, but there is no such post in this run now. Check which posts to switch.` });
  if (drawing.fasciaPlate && drawing.turnedPosts.length) warnings.push({ severity: "warning", code: "turned-plate", message: `The fascia plate goes round with the fixing on ${drawing.turnedPosts.map((p) => `P${p}`).join(" and ")}, so the drawing leaves it off there. Check there is timber behind the whole plate on that side.` });
  // Both sides of a stair: the other side is the mirror image, with the same cuts, so every quantity doubles.
  const sides = input.sides === 2 ? 2 : 1;
  if (sides > 1) {
    for (const line of lines) line.qty *= sides;
    for (const pane of panes) pane.qty *= sides;
    drawing.sides = sides;
  }
  return {
    lines,
    warnings,
    drawing,
    panes,
    meta: {
      lengthMm,
      bays: bays.length,
      posts: input.posts,
      corners,
      extrusionPosts,
      inlinePlate: plates.inline,
      cornerPlate: plates.corner,
      panelCount: bays.length,
      infillCount,
      sides,
    },
  };
}

interface LineTag {
  bay?: BuiltBay;
  section?: number;
  rule: Rule;
}

/** Where each bay starts along its section. */
function bayOffsets(bays: BuiltBay[]): Map<number, number> {
  const out = new Map<number, number>();
  const along = new Map<number, number>();
  for (const bay of bays) {
    const at = along.get(bay.sectionIndex) ?? 0;
    out.set(bay.index, at);
    along.set(bay.sectionIndex, at + bay.widthMm);
  }
  return out;
}

/**
 * A level landing whose top follows the stair rake: the landing top rail is cut on the
 * rake, the landing cap joins the stair cap as one length, and each landing baluster is
 * lengthened by its own rise with its top cut to the rake. The bottom rail stays level.
 */
/** Default overhang of the top cap past the face of an end post (Matt, Dec 2026: the cap always overhangs). */
const CAP_END_OVERHANG_MM = 25;

/**
 * What the top cap gives up at an outer end, from the end post centre. Negative runs it on past
 * the post: by default the cap overhangs an end post, and at a building it runs to the clearance
 * off the wall. A wall bracket end still stops at the bracket.
 */
function capEndDeduct(kind: DesignInput["startEnd"], input: DesignInput, system: SystemDef, short?: number): number {
  const end = kind ?? "post";
  if (end === "wall") return wallPlateMm(system);
  if (end === "open" || end === "existing" || end === "corner") return 0;
  const half = postAlongMm(input.postProfile, system.parameters.postWidthForCount ?? 0) / 2;
  if (end === "building") {
    const deckEdge = input.sections.some((section) => section.measure === "deck_edge");
    const setoff = deckEdge ? (system.parameters.cornerSetbackMm ?? 50) : (input.wallSetoffMm ?? system.parameters.wallSetoffMm ?? 55);
    return -(half + Math.max(0, Math.min(CAP_END_OVERHANG_MM, setoff - buildingClearanceMm(input, system))));
  }
  return -(half + (short ?? CAP_END_OVERHANG_MM));
}

/**
 * A deck-edge corner with split posts (Matt, Dec 2026): the top cap runs on past the corner post
 * and is mitred at the corner, and the inner top rail turns the corner on a made-up corner piece
 * that is cut to size on site.
 */
function applyDeckCorners(lines: BomLine[], tags: Map<BomLine, LineTag>, sections: BuiltSection[], input: DesignInput, system: SystemDef): BomLine[] {
  const corner = (i: number) => sections[i]?.source.measure === "deck_edge" && !!sections[i]?.cornerAfter && !!sections[i + 1];
  // Measured to post centres the caps are listed to the corner post's centre, where the middles of the two caps cross.
  const loose = (i: number) => !corner(i) && !!sections[i]?.cornerAfter && !!sections[i + 1];
  const level = (i: number) => Math.abs(sections[i]!.pitchDeg) < 0.05 && Math.abs(sections[i + 1]!.pitchDeg) < 0.05;
  const compound = "HOLD, DON'T CUT: the mitre into a stair at this corner is not worked out";
  if (!system.postless && sections.some((_, i) => loose(i))) {
    const half = (k: number) => (sections[k]!.source.cornerDeg ?? 90) / 2;
    // The long point is past the centre by half the cap's width x tan of half the turn: 32 on a 64 cap at 90 degrees.
    const reach = (k: number) => (capSize(input.capProfile).widthMm / 2) * Math.tan((half(k) * Math.PI) / 180);
    // The inner rail under it is mitred the same way (Matt, 28 Dec 2026: "mitre that if it's one post like what top fix would be").
    // Its joints stop a little short of the post's centre, so a corner end makes that up as well.
    const inner = (line: BomLine, tag: LineTag): BomLine => {
      const i = tag.bay!.sectionIndex;
      const before = loose(i - 1) && tag.bay!.isFirstInSection;
      const after = loose(i) && tag.bay!.isLastInSection;
      if (!before && !after) return line;
      const wide = INNER_RAIL_SIZES[line.code.split(" ")[0]!]?.widthMm;
      const hold = (before && !level(i - 1)) || (after && !level(i)) ? compound : !wide || line.wallEndCut ? "HOLD, DON'T CUT: the mitre at this corner is not worked out" : "";
      if (hold) return { ...line, description: withNote(line.description, hold) };
      const gap = String(tag.rule.length).includes("railLength") ? (system.parameters.railJointGapMm ?? 3) : (input.innerDeductMm ?? system.parameters.innerDeduct ?? 0) / 2;
      const more = (k: number, post: boolean) => (post ? gap : 0) + (wide! / 2) * Math.tan((half(k) * Math.PI) / 180);
      const start = before ? more(i - 1, tag.bay!.postAtStart) : 0;
      const end = after ? more(i, tag.bay!.postAtEnd) : 0;
      return {
        ...line,
        lengthMm: Math.round(line.lengthMm! + start + end),
        ...(line.firstCutMm != null ? { firstCutMm: Math.round(line.firstCutMm + start) } : {}),
        ...(line.firstCutEndMm != null ? { firstCutEndMm: Math.round(line.firstCutEndMm + end) } : {}),
        ...(before ? { endAngleDeg: roundAngle(half(i - 1)) } : {}),
        ...(after ? { endAngle2Deg: roundAngle(half(i)) } : {}),
        cornerEnds: { start: before, finish: after },
        ...mitreTurns(sections, before ? i - 1 : undefined, after ? i : undefined, { section: i, bay: tag.bay!.index }),
        cutNote: [line.cutNote, mitreNote(sections, before ? i - 1 : undefined, after ? i : undefined, line.lengthMm! + start + end, wide!)].filter(Boolean).join(". "),
      };
    };
    lines = lines.map((line) => {
      const tag = tags.get(line);
      if (tag?.bay && line.lengthMm && (line.role === "topInner" || tag.rule.id === "wind-drh")) {
        const next = inner(line, tag);
        tags.set(next, tag);
        return next;
      }
      const i = tag?.section;
      if (i == null || line.role !== "cap" || !line.lengthMm) return line;
      const before = loose(i - 1);
      const after = loose(i);
      if (!before && !after) return line;
      const held = (before && !level(i - 1)) || (after && !level(i));
      const next: BomLine = held
        ? { ...line, description: withNote(line.description, compound) }
        : {
            ...line,
            lengthMm: Math.round(line.lengthMm + (before ? reach(i - 1) : 0) + (after ? reach(i) : 0)),
            ...(before ? { endAngleDeg: roundAngle(half(i - 1)) } : {}),
            ...(after ? { endAngle2Deg: roundAngle(half(i)) } : {}),
            notes: [line.notes, "Mitred at the deck corner. Length is to the long point."].filter(Boolean).join(" "),
            ...mitreTurns(sections, before ? i - 1 : undefined, after ? i : undefined, { section: i }),
            cutNote: [line.cutNote, mitreNote(sections, before ? i - 1 : undefined, after ? i : undefined, line.lengthMm + (before ? reach(i - 1) : 0) + (after ? reach(i) : 0), capSize(input.capProfile).widthMm)].filter(Boolean).join(". "),
          };
      tags.set(next, tags.get(line)!);
      return next;
    });
  }
  if (!sections.some((_, i) => corner(i))) return lines;
  const cap = capSize(input.capProfile);
  // Face fix: the post stands on the fascia, so the balustrade line is half a post outside the deck edge.
  const offset = input.fixing === "face" ? postAcrossMm(input.postProfile) / 2 : 0;
  // Both the line's offset and the cap's half width reach past the deck corner by the tan of half the turn, 1 at 90 degrees.
  const past = (inset: number | undefined, k: number) => (inset ?? 0) + (offset + cap.widthMm / 2) * Math.tan(((sections[k]?.source.cornerDeg ?? 90) * Math.PI) / 360);
  // The line stands outside the deck at an outside corner. At an inside one it runs into itself instead.
  const isInside = (k: number) => corner(k) && turnAfter(sections, k) === "right";
  const inside = "HOLD, DON'T CUT: an inside deck corner is not worked out, measure this run to post centres";
  const out: BomLine[] = [];
  let innerCode = "";
  let innerDescription = "";
  for (const line of lines) {
    const tag = tags.get(line);
    const i = tag?.section;
    if (line.role === "topInner" && !innerCode) {
      innerCode = line.code;
      innerDescription = line.description;
    }
    if (i == null || line.role !== "cap" || !line.lengthMm) {
      out.push(line);
      continue;
    }
    const before = i > 0 && corner(i - 1);
    const after = corner(i);
    if (!before && !after) {
      out.push(line);
      continue;
    }
    const half = (k: number) => roundAngle((sections[k]?.source.cornerDeg ?? 90) / 2);
    const held = (before && !level(i - 1)) || (after && !level(i)) ? compound : (before && isInside(i - 1)) || (after && isInside(i)) ? inside : "";
    out.push({
      ...line,
      ...(held ? { description: withNote(line.description, held) } : {}),
      lengthMm: Math.round(line.lengthMm + (before ? past(sections[i]!.source.insetStartMm, i - 1) : 0) + (after ? past(sections[i]!.source.insetEndMm, i) : 0)),
      ...(before ? { endAngleDeg: half(i - 1) } : {}),
      ...(after ? { endAngle2Deg: half(i) } : {}),
      notes: [line.notes, "Mitred at the deck corner. Length is to the long point."].filter(Boolean).join(" "),
      ...(held ? {} : { ...mitreTurns(sections, before ? i - 1 : undefined, after ? i : undefined, { section: i }), cutNote: [line.cutNote, mitreNote(sections, before ? i - 1 : undefined, after ? i : undefined, line.lengthMm + (before ? past(sections[i]!.source.insetStartMm, i - 1) : 0) + (after ? past(sections[i]!.source.insetEndMm, i) : 0), cap.widthMm)].filter(Boolean).join(". ") }),
    });
  }
  const corners = sections.filter((_, i) => corner(i)).length;
  if (innerCode && corners > 0) {
    const legs = sections.flatMap((section, i) => (corner(i) ? [past(section.source.insetEndMm, i) + past(sections[i + 1]!.source.insetStartMm, i)] : []));
    out.push({
      group: "cut",
      code: innerCode,
      description: sections.some((_, i) => isInside(i) && level(i)) ? withNote(`${innerDescription}, corner made up on site`, inside) : `${innerDescription}, corner made up on site`,
      qty: corners,
      unit: "mm",
      lengthMm: Math.round(Math.max(...legs)),
      category: "aluminium",
      role: "topInner",
      notes: "Stock for each corner piece. The corner is made up on site and both legs are cut to fit.",
    });
  }
  void system;
  return out;
}

function turnAfter(sections: BuiltSection[], k: number): "left" | "right" {
  return cornerWay(sections[k]!.source.cornerTurn, sections[k]!.pitchDeg, sections[k + 1]?.pitchDeg ?? 0);
}

/** Which end is mitred and which way the run turns there. The long point is always on the outside of the turn. */
function mitreTurns(sections: BuiltSection[], start: number | undefined, end: number | undefined, at: { section: number; bay?: number }): Pick<BomLine, "mitre"> {
  const turn = (k: number) => turnAfter(sections, k);
  return { mitre: { ...(start != null ? { start: turn(start) } : {}), ...(end != null ? { finish: turn(end) } : {}), at: [at] } };
}

/** Turns the places kept while merging into the post numbers on the drawing: "P1 to P3". */
function nameMitrePosts(lines: BomLine[], drawing: DrawingModel): BomLine[] {
  const posts = numberedPosts(drawing);
  return lines.map((line) => {
    if (!line.mitre?.at) return line;
    const { at, ...mitre } = line.mitre;
    const names = at.map(({ section, bay }) => {
      const here = posts.filter((p) => p.before === section || p.after === section).map((p) => p.number);
      const bays = drawing.sections[section]!.bays.length;
      if (here.length !== bays + 1) return "";
      const first = bay == null ? 0 : bay - drawing.sections.slice(0, section).reduce((n, s) => n + s.bays.length, 0);
      return `P${here[first]} to P${here[bay == null ? bays : first + 1]}`;
    });
    return { ...line, mitre: { ...mitre, ...(names.every(Boolean) ? { posts: [...new Set(names)].join(" and ") } : {}) } };
  });
}

function mitreNote(sections: BuiltSection[], start: number | undefined, end: number | undefined, lengthMm: number, widthMm: number): string {
  const at = [start, end].filter((k) => k != null) as number[];
  const which = at.length === 2 ? "Both ends" : start != null ? "LEFT end" : "RIGHT end";
  const ways = at.map((k) => turnAfter(sections, k));
  if (ways.length === 2 && ways[0] !== ways[1]) {
    // An outside corner then an inside one puts the long points on opposite edges, so give what the tape reads along one edge.
    const half = at.map((k) => ((sections[k]!.source.cornerDeg ?? 90) / 2) * (Math.PI / 180));
    const edge = Math.abs(half[0]! - half[1]!) < 0.001 ? `, ${Math.round(lengthMm - widthMm * Math.tan(half[0]!))} along either edge with the ends cut parallel` : "";
    return `${which} mitred, ${ways[0] === "right" ? "inside corner on the left and outside corner on the right" : "outside corner on the left and inside corner on the right"}. Length is tip to tip${edge}`;
  }
  return ways[0] === "right" ? `${which} mitred at an inside corner. Length to the long point, on the deck side` : `${which} mitred at the corner. Length to the long point, on the outside`;
}

/** Fin centres never go past the style's limit for the height. Above the table the tightest row holds. */
function finCentresLimit(system: SystemDef, heightMm: number): number {
  const table = system.finCentresMax ?? [];
  const row = table.find(([h]) => heightMm <= h + 0.5) ?? table[table.length - 1];
  return row ? row[1] : Infinity;
}

function finCornerWarning(corner: FinCorner, index: number, system: SystemDef, input: DesignInput): DesignResult["warnings"][number] {
  const at = `Corner between sections ${index + 1} and ${index + 2}`;
  const fins = `The fins either side of the corner are the same distance from it, as close as they both go: ${Math.round(corner.before.finMm)} mm from the rail corner to the centre of the fin.`;
  if (corner.kind === "topline") return { severity: "info", code: "fin-corner", message: `${at}: rails mitred. ${fins}` };
  if (!corner.settled) {
    return { severity: "warning", code: "fin-corner", message: `${at} turns ${corner.deg}°. Only a square Finline corner is worked out, so hold both channels there and cut them on site.` };
  }
  const through = corner.through === "this" ? index + 1 : index + 2;
  const butts = corner.through === "this" ? index + 2 : index + 1;
  const packer = system.parameters.channelPackerMm ?? 0;
  const deck = input.sections.some((section) => section.measure === "deck_edge")
    ? ` Worked out for an outside corner with the channel ${packer > 0 ? `${packer} mm off` : "hard against"} the deck face.`
    : " Worked out for an outside corner.";
  return { severity: "info", code: "fin-corner", message: `${at}: section ${through}'s channel runs through over the end of section ${butts}'s. It stops ${FIN_CHANNEL_DEEP_MM - CHANNEL_CAP_MM} mm past the back of the other channel, so the ${CHANNEL_CAP_MM} mm end cap finishes flush with the other front channel. Top rails are mitred. ${fins}${deck}` };
}

/**
 * Topline and Finline corners. Top rails and the Topline mounting rail are mitred to the long point.
 * Finline's channels are cut square: one runs through and the other stops on the back of it. The rails
 * the fins screw to also say where the first and last fin go.
 */
function applyFinCorners(lines: BomLine[], tags: Map<BomLine, LineTag>, sections: BuiltSection[], bays: BuiltBay[], corners: Array<FinCorner | undefined>, marks: Map<number, number[]>, system: SystemDef): BomLine[] {
  if (!corners.some(Boolean)) return lines;
  return lines.map((line) => {
    const i = tags.get(line)?.section;
    if (i == null || !line.lengthMm) return line;
    const start = corners[i - 1];
    const end = corners[i];
    if (!start && !end) return line;
    const wide = line.code === "CRT" ? CRT_WIDE_MM : /^CRH/.test(line.code) ? CRH_WIDE_MM : 0;
    const channel = line.code === "CBC" || line.code === "CFC";
    const mounting = /^CBB/.test(line.code);
    if (!wide && !channel && !mounting) return line;
    // How far this piece runs past the rail corner at each end.
    const past = (corner: FinCorner | undefined, side: "before" | "after") =>
      !corner ? 0 : wide ? (wide / 2) * Math.tan((corner.deg * Math.PI) / 360) : -corner[side].bottomShortMm;
    // What a run end takes off, as in the style's own length rule. Worked from the leg itself so nothing is rounded twice.
    const deduct = wide ? 0 : ((channel ? system.parameters.channelDeduct : system.parameters.angleDeduct) ?? 0) / 2;
    const p0 = start ? past(start, "after") : i === 0 ? -deduct : 0;
    const p1 = end ? past(end, "before") : i === sections.length - 1 ? -deduct : 0;
    const legMm = sections[i]!.slopeMm;
    const angle = (corner: FinCorner | undefined) => (corner && !channel ? roundAngle(corner.deg / 2) : undefined);
    const a0 = angle(start);
    const a1 = angle(end);
    const next: BomLine = {
      ...line,
      lengthMm: Math.round(legMm + p0 + p1),
      ...(a0 != null ? { endAngleDeg: a0 } : {}),
      ...(a1 != null ? { endAngle2Deg: a1 } : {}),
    };
    const words: string[] = [`Section ${i + 1}${channel ? " seen from the deck" : ""}`];
    if (channel) {
      const says = (corner: FinCorner | undefined, side: "this" | "next", where: string) => {
        if (!corner) return;
        if (!corner.settled) words.push(`HOLD ${where}: not a square corner, cut on site`);
        else words.push(corner.through === side ? `${where} is the corner end, runs through, ${line.code === "CFC" ? `one ${CHANNEL_CAP_MM} mm thick end cap (CCC) screws on here` : `cut short to leave room for the ${CHANNEL_CAP_MM} mm thick end cap`}` : `${where} is the corner end, butts up to the other channel`);
      };
      says(start, "next", "LEFT");
      says(end, "this", "RIGHT");
    } else words.push("mitred in plan, length to the long point");
    const mine = bays.filter((bay) => bay.sectionIndex === i);
    const fins = mine.length === 1 ? marks.get(mine[0]!.index) : undefined;
    if (fins && fins.length > 0 && line.code !== "CRT" && line.code !== "CBC") {
      next.firstCutMm = Math.round(fins[0]! + p0);
      next.firstCutEndMm = Math.round(legMm - fins[fins.length - 1]! + p1);
      if (fins.length > 1) next.holeSpacingMm = Math.round((fins[1]! - fins[0]!) * 10) / 10;
      next.balusterQty = fins.length;
      words.push(channel ? "fin centres" : "at the mitred end the fin centre is from the long point");
      if (system.code === "topline") words.unshift("HOLD, check these fin centres against the holes in the bar");
    }
    next.description = withNote(line.description, words.join(", "));
    return next;
  });
}

function withNote(description: string, note: string): string {
  const match = /^(.*?)\s*\((.*)\)\s*$/.exec(description);
  return match ? `${match[1]} (${match[2]}, ${note})` : `${description} (${note})`;
}

function applyTopRake(raw: BomLine[], tags: Map<BomLine, LineTag>, sections: BuiltSection[], bays: BuiltBay[], bayDraw: Map<number, BayDrawing>, rakes: Array<TopRake | null>): BomLine[] {
  if (!rakes.some(Boolean)) return raw;
  const offsets = bayOffsets(bays);
  const capOver = new Map<number, number>();
  const out: BomLine[] = [];
  const otherOf = (i: number) => (rakes[i]!.kinkAtEnd ? i + 1 : i - 1);
  // The top runs straight on the rake through the bend, so the landing inner rail and the
  // stair bay it meets are one piece (Matt, Suntory: one DRI2 from P1 to P2).
  const partners = new Map<BomLine, BomLine>();
  for (const line of raw) {
    const tag = tags.get(line);
    const i = tag?.bay?.sectionIndex;
    const rake = i != null ? rakes[i] : null;
    if (!tag?.bay || !rake || line.role !== "topInner" || !line.lengthMm) continue;
    if (!(rake.kinkAtEnd ? tag.bay.isLastInSection : tag.bay.isFirstInSection)) continue;
    const stairSection = otherOf(i!);
    const partner = raw.find((other) => {
      const t = tags.get(other);
      return other !== line && other.role === "topInner" && other.code === line.code && other.qty === line.qty && t?.bay?.sectionIndex === stairSection && (rake.kinkAtEnd ? t.bay.isFirstInSection : t.bay.isLastInSection);
    });
    if (partner?.lengthMm && Math.abs((line.holeSpacingMm ?? 0) / rake.cos - 115) < 1) partners.set(line, partner);
  }
  const joined = new Set(partners.values());
  rakes.forEach((rake, i) => {
    if (!rake) return;
    const cap = raw.find((line) => tags.get(line)?.section === i && line.role === "cap");
    if (cap?.lengthMm) capOver.set(otherOf(i), (capOver.get(otherOf(i)) ?? 0) + cap.lengthMm / rake.cos);
  });
  for (const line of raw) {
    if (joined.has(line)) continue;
    const tag = tags.get(line);
    const sectionIndex = tag?.bay?.sectionIndex ?? tag?.section;
    const rake = sectionIndex != null ? rakes[sectionIndex] : null;
    if (tag && rake && tag.section != null && line.role === "cap") continue;
    if (tag?.bay && rake && line.role === "bottomRail" && line.code.endsWith(" PU")) {
      out.push({
        ...line,
        code: line.code.replace(/ PU$/, ""),
        description: "Rail Lower, unpunched (drilled on site)",
        notes: [line.notes, `Unpunched: drilled at ${Math.round(line.holeSpacingMm ?? 0)} mm centres, the stair's level baluster spacing, so the landing balusters match the stair.`].filter(Boolean).join(" "),
      });
      continue;
    }
    if (tag?.bay && rake && (line.role === "topInner" || (!line.role && tag.rule.holes)) && line.lengthMm) {
      const scale = (v: number | undefined) => (v == null ? v : Math.round(v / rake.cos));
      const standard = Math.abs((line.holeSpacingMm ?? 0) / rake.cos - 115) < 1;
      // The top runs straight on the rake through the bend, so the landing inner rail and the
      // stair bay it meets are one piece (Matt, Suntory: one DRI2 from P1 to P2).
      const partner = partners.get(line);
      if (partner?.lengthMm && standard) {
        const total = scale(line.lengthMm)! + partner.lengthMm;
        const spacing = partner.holeSpacingMm ?? scale(line.holeSpacingMm) ?? 115;
        const holes = line.balusterQty != null && partner.balusterQty != null ? line.balusterQty + partner.balusterQty : partner.balusterQty;
        const first = rake.kinkAtEnd ? scale(line.firstCutMm) : partner.firstCutMm;
        // Close the hole set-out on the joined length so first + holes x spacing + last = total exactly.
        const last = first != null && holes != null ? total - first - (holes - 1) * spacing : rake.kinkAtEnd ? partner.firstCutEndMm : scale(line.firstCutEndMm);
        out.push({
          ...line,
          lengthMm: total,
          firstCutMm: first,
          firstCutEndMm: last,
          holeSpacingMm: spacing,
          balusterQty: holes,
          endAngleDeg: rake.deg,
          endAngle2Deg: rake.deg,
          description: `${line.description} (one length over the landing and the first stair bay)`,
          notes: [line.notes, `Runs straight on the ${rake.deg}° rake from the landing post over the bend to the next stair post, so it is one piece, not two.`].filter(Boolean).join(" "),
        });
        continue;
      }
      out.push({
        ...line,
        lengthMm: scale(line.lengthMm),
        firstCutMm: scale(line.firstCutMm),
        firstCutEndMm: scale(line.firstCutEndMm),
        holeSpacingMm: scale(line.holeSpacingMm),
        endAngleDeg: rake.deg,
        endAngle2Deg: rake.deg,
        description: `${line.description} (on the rake over the landing)`,
        notes: [line.notes, standard
          ? `Runs on the ${rake.deg}° rake over a level landing. The landing bottom rail is drilled at the stair's level spacing, so this rail takes the standard 115 punch.`
          : `Runs on the ${rake.deg}° rake over a level landing, so its holes sit at the level bottom rail's spacing divided by cos ${rake.deg}°. Not the standard punch.`].filter(Boolean).join(" "),
      });
      continue;
    }
    if (tag?.bay && rake && tag.rule.draw === "punched" && line.role === "infill" && line.lengthMm) {
      const drawn = bayDraw.get(tag.bay.index);
      const start = offsets.get(tag.bay.index) ?? 0;
      const marks = drawn?.infill ?? [];
      for (const [n, mark] of marks.entries()) {
        const x = start + mark.xMm;
        const d = rake.kinkAtEnd ? rake.horizontal - x : x;
        out.push({
          ...line,
          qty: 1,
          // To the long point: the centre meets the rake, and the high side is half a baluster further up it.
          lengthMm: Math.round(line.lengthMm + (Math.max(0, d) + (mark.widthMm || 0) / 2) * rake.tan),
          endAngleDeg: 0,
          endAngle2Deg: rake.deg,
          description: `${line.description} (landing, ${n + 1} of ${marks.length} along the run, top cut ${rake.deg}°)`,
        });
      }
      continue;
    }
    // The stair piece that meets the landing: the top now runs straight on, so no mitre there.
    if (tag && sectionIndex != null) {
      const fed = rakes.findIndex((r, i) => r != null && otherOf(i) === sectionIndex);
      if (fed >= 0) {
        const landing = rakes[fed]!;
        const fromLandingStart = landing.kinkAtEnd;
        if (tag.section != null && line.role === "cap" && line.lengthMm) {
          out.push({
            ...line,
            lengthMm: Math.round(line.lengthMm + (capOver.get(sectionIndex) ?? 0)),
            ...(fromLandingStart ? { endAngleDeg: 0 } : { endAngle2Deg: 0 }),
            notes: [line.notes, "One length over the landing and the stair: the top follows the rake to the landing post, and that end is cut square to the rail with an end cap."].filter(Boolean).join(" "),
          });
          continue;
        }
        if (tag.bay && line.role === "topInner") {
          const adjacent = fromLandingStart ? tag.bay.isFirstInSection : tag.bay.isLastInSection;
          if (adjacent) {
            out.push({ ...line, ...(fromLandingStart ? { endAngleDeg: landing.deg } : { endAngle2Deg: landing.deg }) });
            continue;
          }
        }
      }
    }
    out.push(line);
  }
  return out;
}

/** Posts on a raked-top landing rise by their distance from the kink times the rake, with an angled top. */
function raiseRakePosts(lines: BomLine[], sections: BuiltSection[], bays: BuiltBay[], rakes: Array<TopRake | null>): BomLine[] {
  if (!rakes.some(Boolean)) return lines;
  const lifts: Array<{ lift: number; deg: number }> = [];
  const offsets = bayOffsets(bays);
  rakes.forEach((rake, i) => {
    if (!rake) return;
    for (const bay of bays.filter((b) => b.sectionIndex === i)) {
      const start = offsets.get(bay.index) ?? 0;
      const posts: number[] = [];
      if (bay.postAtStart) posts.push(start);
      if (bay.postAtEnd && (rake.kinkAtEnd ? false : bay.isLastInSection)) posts.push(start + bay.widthMm);
      for (const x of posts) {
        const d = rake.kinkAtEnd ? rake.horizontal - x : x;
        if (d > 0.5) lifts.push({ lift: d * rake.tan, deg: rake.deg });
      }
    }
  });
  const out = lines.map((line) => ({ ...line }));
  for (const { lift, deg } of lifts) {
    const from = out.find((line) => line.role === "post" && line.qty >= 1 && !(Number(line.endAngle2Deg) > 0.05)) ?? out.find((line) => line.role === "post" && line.qty >= 1);
    if (!from?.lengthMm) continue;
    from.qty -= 1;
    const name = from.description.replace(/ \((square top|top cut [^)]*)\)$/, "");
    out.push({
      ...from,
      qty: 1,
      lengthMm: Math.round(from.lengthMm + lift),
      endAngleDeg: 0,
      endAngle2Deg: deg,
      description: `${name} (top cut ${deg}°, landing post)`,
      notes: [from.notes, `Stands on the landing and rises ${Math.round(lift)} mm to meet the rake.`].filter(Boolean).join(" "),
    });
  }
  return out.filter((line) => !(line.role === "post" && line.qty <= 0));
}

/** Gives the posts with switched fixing their own cutting list lines. The posts themselves don't change. */
function turnPostHoles(lines: BomLine[], drawing: DrawingModel): BomLine[] {
  const asked = drawing.turnedPosts ?? [];
  if (!asked.length) return lines;
  const out = lines.map((line) => ({ ...line }));
  const plain = out.filter((line) => line.role === "post");
  const shortest = Math.min(...plain.map((line) => line.lengthMm ?? 0));
  const turned = new Map<string, { from: BomLine; note: string; numbers: number[] }>();
  const posts = numberedPosts(drawing);
  for (const post of posts.filter((p) => asked.includes(p.number))) {
    // The line this post was counted on: same top cut, then the nearest length where a landing's posts rise with the rake.
    const off = (line: BomLine) => (post.liftMm > 0.5 ? 0 : Math.abs(Number(line.endAngle2Deg ?? 0) - post.topCutDeg) * 1000)
      + (post.liftMm > 0.5 ? Math.abs((line.lengthMm ?? 0) - shortest - post.liftMm) : /to the long point/.test(line.description) === post.oneRake ? 0 : 10);
    const from = plain.filter((line) => line.qty >= 1).sort((a, b) => off(a) - off(b))[0];
    if (!from) continue;
    from.qty -= 1;
    const note = switchedNote(drawing, post, posts);
    const key = `${plain.indexOf(from)} ${note}`;
    const group = turned.get(key) ?? { from, note, numbers: [] };
    group.numbers.push(post.number);
    turned.set(key, group);
  }
  for (const { from, note, numbers } of [...turned.values()].reverse()) {
    const names = numbers.map((p) => `P${p}`).join(" and ");
    out.splice(out.indexOf(from) + 1, 0, { ...from, qty: numbers.length, cutNote: `${names}: switch the fixing direction, ${note}` });
  }
  return out.filter((line) => !(line.role === "post" && line.qty <= 0));
}

function pitchText(deg: number): string {
  const abs = Math.abs(deg).toFixed(2);
  return deg < -0.05 ? `${abs}° down` : `${abs}°`;
}

function splitPostTops(lines: BomLine[], bays: BuiltBay[], system: SystemDef, input: DesignInput): BomLine[] {
  const follow = (system.parameters.stairPostTopFollowsPitch ?? 1) !== 0;
  const hasPost = bays.length ? [bays[0]!.postAtStart, ...bays.map((bay) => bay.postAtEnd)] : [];
  const schedule = postTopSchedule(
    bays.map((bay) => bay.pitchDeg),
    follow,
    hasPost,
    input.fixing === "face",
  );
  const geometric = schedule.reduce((sum, group) => sum + group.count, 0);
  // A face fixed post has a square foot, so its length to the long point is half its width up the slope past the centre.
  // On a stringer top fix the foot is cut to the pitch too, so either edge is the same length.
  const half = postAlongMm(input.postProfile, system.parameters.postWidthForCount ?? 0) / 2;
  const cut = (line: BomLine, group: { topCutDeg: number; oneRake?: boolean }, plain: string) => {
    const long = !!group.oneRake && line.lengthMm != null;
    return {
      ...(long ? { lengthMm: Math.round(line.lengthMm! + half * Math.tan((group.topCutDeg * Math.PI) / 180)) } : {}),
      endAngleDeg: 0,
      endAngle2Deg: group.topCutDeg,
      description: group.topCutDeg > 0.05 ? `${line.description} (top cut ${group.topCutDeg}°${long ? ", to the long point" : input.fixing === "face" ? ", to the middle of the top" : ""})` : plain,
    };
  };
  const out: BomLine[] = [];
  for (const line of lines) {
    if (line.role !== "post") {
      out.push(line);
      continue;
    }
    if (schedule.length <= 1) {
      out.push({ ...line, ...cut(line, schedule[0] ?? { topCutDeg: 0 }, line.description) });
      continue;
    }
    if (Math.round(line.qty) !== geometric) {
      out.push({
        ...line,
        endAngleDeg: 0,
        endAngle2Deg: 0,
        notes: [line.notes, `Post count ${line.qty} does not match ${geometric} bay-boundary posts, so angled tops were not split.`]
          .filter(Boolean)
          .join(" "),
      });
      continue;
    }
    for (const group of schedule) {
      out.push({
        ...line,
        qty: group.count,
        ...cut(line, group, `${line.description} (square top)`),
      });
    }
  }
  return out;
}

/**
 * Bays joined by a mitre kink (a landing running into a stair, or a corner with
 * no post) share one continuous bottom rail. Spacing the holes over each piece
 * on its own leaves two end gaps back to back at the kink, which can pass the
 * 100 mm sphere. So the holes are set out over the whole chain at the punch
 * pitch, kept clear of the mitre joint, and then split into each piece.
 */
export function chainMitreHoles(
  contexts: FormulaContext[],
  pitchMm: number | undefined,
  widthMm: number | undefined,
  maxClearMm: number | undefined,
): void {
  if (!(pitchMm && pitchMm > 0) || !(widthMm && widthMm > 0)) return;
  const maxClear = maxClearMm != null && maxClearMm >= 0 ? maxClearMm : Math.max(0, pitchMm - widthMm);
  let i = 0;
  while (i < contexts.length) {
    let j = i;
    while (j + 1 < contexts.length && Number(contexts[j]!.mitreEnd) === 1 && Number(contexts[j + 1]!.mitreStart) === 1) j += 1;
    if (j > i) {
      // The level gap on the far side of each end post, so the chain can match it.
      const levelGap = (ctx: FormulaContext | undefined, key: "holeFirst" | "holeFirstEnd"): number | undefined => {
        if (!ctx || Number(ctx.holeMissing) === 1 || ctx[key] == null) return undefined;
        const cos = Number(ctx.rakeCos ?? 1) || 1;
        return Number(ctx[key]) * cos - widthMm / 2;
      };
      placeChain(contexts.slice(i, j + 1), pitchMm, widthMm, maxClear, levelGap(contexts[i - 1], "holeFirstEnd"), levelGap(contexts[j + 1], "holeFirst"));
    }
    i = j + 1;
  }
}

function placeChain(chain: FormulaContext[], pitch: number, width: number, maxClear: number, beforeGap?: number, afterGap?: number): void {
  const real = chain.map((ctx) => Number(ctx.holeOpening ?? 0));
  if (real.some((w) => !(w > 0)) || chain.some((ctx) => Number(ctx.holeMissing) === 1)) return;
  // Set out in "pattern" millimetres. A landing that matches the stair is stretched by 1/cos, so a
  // 115 pitch there lands at the stair's level spacing on the real, level rail.
  const stretch = chain.map((ctx) => (Number(ctx.matchCos) > 0 ? 1 / Number(ctx.matchCos) : 1));
  const openings = real.map((w, i) => w * stretch[i]!);
  const toReal = (u: number): number => {
    let x = 0;
    let at = 0;
    openings.forEach((w, i) => {
      const part = Math.max(0, Math.min(w, u - at));
      x += part / stretch[i]!;
      at += w;
    });
    return x;
  };
  const total = openings.reduce((a, b) => a + b, 0);
  const kinks: number[] = [];
  let run = 0;
  for (const w of openings.slice(0, -1)) {
    run += w;
    kinks.push(run);
  }
  // Balusters are plumb, so gaps are measured level: each piece of the chain counts at its own cos.
  const coses = chain.map((ctx, i) => Math.cos((Number(ctx.pitch ?? 0) * Math.PI) / 180) / stretch[i]!);
  const level = (x: number): number => {
    let h = 0;
    let at = 0;
    openings.forEach((w, i) => {
      const part = Math.max(0, Math.min(w, x - at));
      h += part * coses[i]!;
      at += w;
    });
    return h;
  };
  const levelTotal = level(total);
  // A hole centre this close to a mitre joint would cut into the joint.
  const clearOfJoint = width / 2 + 15;
  const realTotal = toReal(total);
  const ok = (count: number, first: number): boolean => {
    const xs = Array.from({ length: count }, (_, n) => first + n * pitch);
    if (toReal(xs[0]!) < width / 2 || toReal(xs[count - 1]!) > realTotal - width / 2) return false;
    if (!kinks.every((k) => xs.every((x) => Math.abs(toReal(x) - toReal(k)) >= clearOfJoint))) return false;
    const hs = xs.map(level);
    // Under the limit, not on it: a gap of exactly 100 would let the sphere through.
    const under = maxClear - 0.5;
    if (hs[0]! - width / 2 > under || levelTotal - hs[count - 1]! - width / 2 > under) return false;
    return hs.every((h, n) => n === 0 || h - hs[n - 1]! - width <= under);
  };
  // The fewest balusters that keep every level gap within the limit. Where a post has a bay on its
  // other side, the gap here is set to match the gap there, so the balusters sit evenly either side
  // of the post. Otherwise the set-out is as near centred as fits.
  let count = 0;
  let first = 0;
  const most = punchedCount(total, pitch, width, maxClear);
  const score = (n: number, f: number): number => {
    const hs = [f, f + (n - 1) * pitch].map(level);
    const startGap = hs[0]! - width / 2;
    const endGap = levelTotal - hs[1]! - width / 2;
    let s = 0;
    if (beforeGap != null) s += Math.abs(startGap - beforeGap);
    if (afterGap != null) s += Math.abs(endGap - afterGap);
    return s;
  };
  const place = (n: number): { first: number } | undefined => {
    const span = (n - 1) * pitch;
    const centred = Math.floor((total - span) / 2);
    let best = Infinity;
    let found: { first: number } | undefined;
    for (let d = 0; d <= total; d += 1) {
      for (const f of d ? [centred - d, centred + d] : [centred]) {
        if (!ok(n, f)) continue;
        const s = score(n, f);
        if (s < best - 0.5) { best = s; found = { first: f }; }
      }
      if (centred - d < 0 && centred + d > total) break;
    }
    return found;
  };
  for (let n = 1; n <= most && !count; n += 1) {
    const found = place(n);
    if (found) { count = n; first = found.first; }
  }
  if (count > 0) {
    // On a slope, a post gap clearly wider than the gaps between balusters takes one more baluster.
    const last = first + (count - 1) * pitch;
    const over = Math.max(
      level(first) - width / 2 - (pitch * coses[0]! - width),
      levelTotal - level(last) - width / 2 - (pitch * coses[coses.length - 1]! - width),
    );
    const extra = over > POST_GAP_EXTRA_MM ? place(count + 1) : undefined;
    if (extra) { count += 1; first = extra.first; }
  }
  if (count < 1) {
    // Nothing clears the joint and the gaps together: keep the plain centred set-out.
    count = most;
    first = Math.floor((total - (most - 1) * pitch) / 2);
  }
  if (count < 1) return;
  const positions = Array.from({ length: count }, (_, n) => first + n * pitch);
  let start = 0;
  chain.forEach((ctx, index) => {
    const end = start + openings[index]!;
    const mine = positions.filter((x) => x >= start && x < end);
    ctx.holeChain = 1;
    ctx.holeCount = mine.length;
    const s = stretch[index]!;
    ctx.holeSpacing = pitch / s;
    ctx.holeDerived = 0;
    if (mine.length) {
      ctx.holeFirst = Math.round((mine[0]! - start) / s);
      ctx.holeFirstEnd = Math.round((end - mine[mine.length - 1]!) / s);
    }
    start = end;
  });
}

function addExport(sums: Record<string, number>, name: string, line: BomLine): void {
  // A line with no length (hardware) adds its count.
  const length = line.lengthMm ?? 1;
  sums[name] = (sums[name] ?? 0) + length * line.qty;
}

function emit(
  rule: Rule,
  ctx: FormulaContext,
  cutStart: number,
  cutEnd: number,
  push: (line: BomLine, ctx: FormulaContext) => void,
): void {
  const label = rule.id;
  if (rule.when && !evalBool(rule.when, ctx, label)) return;
  const code = rule.code ?? String(ctx[rule.productFrom ?? ""] ?? "");
  if (!code || code === "NONE" || code === "undefined") return;
  const chained = rule.draw === "punched" && Number(ctx.holeChain) === 1;
  const qty = chained ? Math.round(Number(ctx.holeCount)) : roundQty(rule.unit, evalNumber(rule.qty, ctx, label));
  if (!(qty > 0)) return;
  const line: BomLine = {
    group: rule.group,
    code,
    description: rule.ownName ? rule.description : PROFILE_NAME[code] ?? rule.description,
    qty,
    unit: rule.unit,
    category: categoryOf(rule),
    role: rule.role,
    notes: rule.notes,
    ruleId: rule.id,
  };
  if (rule.length) {
    line.lengthMm = Math.round(evalNumber(rule.length, ctx, label));
    ctx[rule.exportAs ?? "length"] = line.lengthMm;
  }
  if (rule.width) line.widthMm = Math.round(evalNumber(rule.width, ctx, label));
  if (rule.height) line.heightMm = Math.round(evalNumber(rule.height, ctx, label));
  if (rule.holes || (Number(ctx.railWorkshop) === 1 && (rule.holes ?? (rule.role === "topInner" || rule.role === "bottomRail")))) {
    const wallTop = (rule.role === "topInner" || rule.length === "railLength") && Number(ctx.railWall) === 1;
    if (wallTop) {
      line.wallEndCut = true;
      line.notes = [line.notes, "Wall end: this top-rail length still uses the wall-bracket deduction. The overhang and joint gap are not applied, and First cut is omitted."].filter(Boolean).join(" ");
    } else if (Number(ctx.holeMissing) === 1) {
      line.notes = [line.notes, "First cut omitted: this system has no baluster width and hole pitch."].filter(Boolean).join(" ");
    } else {
      const bottomStart = Number(ctx.holeFirst);
      const bottomEnd = Number(ctx.holeFirstEnd ?? ctx.holeFirst);
      const centred = Number(ctx.bottomRailCentres) ? 0 : Number(ctx.postAlong) / 2;
      const insetStart = ctx.holeInsetStart != null ? Number(ctx.holeInsetStart) : centred;
      const insetEnd = ctx.holeInsetEnd != null ? Number(ctx.holeInsetEnd) : centred;
      // An insert cut to the inner top rail's length is measured from the same ends as that rail.
      const onTop = rule.role === "topInner" || rule.length === "railLength";
      const start = onTop ? bottomStart + Number(ctx.railStartExt) + insetStart : bottomStart;
      const end = onTop ? bottomEnd + Number(ctx.railEndExt) + insetEnd : bottomEnd;
      line.firstCutMm = Math.round(start);
      line.firstCutEndMm = Math.round(end);
      // Drilled holes keep the decimal, so the pitch does not creep over a long rail.
      line.holeSpacingMm = ctx.punchedPitch == null ? Math.round(Number(ctx.holeSpacing) * 10) / 10 : Math.round(Number(ctx.holeSpacing));
      line.balusterQty = Math.round(Number(ctx.holeCount));
    }
  }
  if (rule.group === "cut" || rule.group === "glass") {
    // Balusters are plumb and cut to the pitch at both ends, also in a bay that ends at a mitre.
    const plain = rule.group === "glass" || rule.draw === "punched";
    const own = Number(ctx.pitch ?? 0);
    const pitch = rule.group === "glass" ? own : plain ? Math.abs(own) : cutStart;
    const pitchEnd = plain ? pitch : cutEnd;
    line.endAngleDeg = roundAngle(pitch);
    line.endAngle2Deg = roundAngle(pitchEnd);
    if (rule.group === "cut" && (!line.lengthMm || line.lengthMm <= 0)) return;
  }
  if (rule.exportAs && rule.length) ctx[rule.exportAs] = line.lengthMm ?? 0;
  push(line, ctx);
}

function drawBay(bay: BayDrawing, rule: Rule, line: BomLine, ctx: FormulaContext, bayWidth: number): void {
  if (rule.role === "bottomRail" && line.lengthMm) bay.bottomRailMm = line.lengthMm;
  if (rule.draw === "glass" && line.widthMm && line.heightMm) {
    bay.glass = {
      xMm: ctx.paneInset != null ? Number(ctx.paneInset) : (bayWidth - line.widthMm) / 2,
      widthMm: line.widthMm,
      heightMm: line.heightMm,
      ...(/HOLD/.test(line.description) ? { hold: true } : {}),
      ...(ctx.glassUpMm != null ? { upMm: Number(ctx.glassUpMm) } : {}),
    };
  }
  if (rule.draw === "punched" && line.qty > 0) {
    const opening = Number(ctx.bottomRail ?? bay.bottomRailMm ?? bayWidth) + Number(ctx.wallPlates ?? 0);
    const pitch = Number(ctx.punchedPitch ?? 115);
    const width = Number(ctx.balusterWidth ?? 16);
    const n = Math.round(line.qty);
    const pattern = (n - 1) * pitch + width;
    const endGap = (opening - pattern) / 2;
    const offset = ctx.bayInfillOffset != null ? Number(ctx.bayInfillOffset) : (bayWidth - opening) / 2;
    // No stock punching: the holes are drilled at an even spacing worked out for the bay.
    const chained = Number(ctx.holeChain) === 1 || ctx.punchedPitch == null;
    bay.infill = Array.from({ length: n }, (_, i) => ({
      xMm: chained ? offset + Number(ctx.plateStart ?? 0) + Number(ctx.holeFirst) + i * Number(ctx.holeSpacing ?? pitch) : offset + endGap + width / 2 + i * pitch,
      widthMm: width,
    }));
  }
  if (rule.draw === "slats" && line.qty > 0) {
    const n = Math.round(line.qty);
    const face = Number(ctx.slatFace ?? 50);
    const vertical = String(ctx.slatAxis || "horizontal") === "vertical";
    const opening = vertical
      ? bayWidth - Number(ctx.slatDeduct ?? 0)
      : Number(ctx.H ?? 0) - Number(ctx.bottomClear ?? 0) - Number(ctx.topClear ?? 0);
    const end = n > 0 ? (opening - n * face) / (n + 1) : 0;
    const step = face + end;
    bay.infill = Array.from({ length: n }, (_, i) =>
      vertical
        ? { xMm: end + face / 2 + i * step, widthMm: face, axis: "up" as const }
        : { xMm: 0, yMm: Number(ctx.bottomClear ?? 0) + end + face / 2 + i * step, widthMm: face, axis: "across" as const },
    );
  }
  if (rule.draw === "even" && line.qty > 0) {
    // Every fin, the solid ones at a free end too.
    const n = Math.round(Number(ctx.finCount ?? line.qty));
    const width = Number(ctx.finWidth ?? 12);
    const lights = n + 1;
    bay.infill = Array.from({ length: n }, (_, i) => ({
      xMm: ((i + 1) * bayWidth) / lights,
      widthMm: width,
      ...(line.lengthMm ? { lengthMm: line.lengthMm } : {}),
    }));
  }
}

const PROFILE_NAME: Record<string, string> = {
  VPH2: "Post Heavy Duty",
  VRE: "Rail Elliptical Top Outer",
  "DRI2 P": "Rail Inner Top Punched 115mm Centres",
  "VRL3 PU": "Rail Lower Punched 115mm Centres",
  DTS3: "Baluster Standard",
  AIR: "Infill Clip Concealed",
};

/** A cap longer than its bar is cut into stock lengths. Shorter pieces stay whole. */
function splitCapStock(lines: BomLine[]): BomLine[] {
  const out: BomLine[] = [];
  for (const line of lines) {
    const stock = line.role === "cap" ? capStockMm(line.code) : 0;
    if (!stock || !line.lengthMm || line.lengthMm <= stock) {
      out.push(line);
      continue;
    }
    let left = line.lengthMm;
    while (left > 0.5) {
      const piece = Math.min(stock, left);
      // Joints along a level cap are square: only the outer ends keep a corner mitre.
      const square = /mitred in plan/.test(line.description);
      const first = left === line.lengthMm;
      const last = left - piece <= 0.5;
      out.push({ ...line, lengthMm: Math.round(piece), ...(square && !first ? { endAngleDeg: 0 } : {}), ...(square && !last ? { endAngle2Deg: 0 } : {}) });
      left -= piece;
    }
  }
  return out;
}

function mergeLines(lines: BomLine[]): BomLine[] {
  const map = new Map<string, BomLine>();
  for (const line of lines) {
    const key = [
      line.group,
      line.code,
      line.lengthMm ?? "",
      line.widthMm ?? "",
      line.heightMm ?? "",
      line.endAngleDeg ?? "",
      line.endAngle2Deg ?? "",
      line.firstCutMm ?? "",
      line.firstCutEndMm ?? "",
      line.holeSpacingMm ?? "",
      line.balusterQty ?? "",
      line.cutNote ?? "",
      line.mitre ? `${line.mitre.start} ${line.mitre.finish}` : "",
      line.wallEndCut ? "wall" : "",
      line.unit,
      line.description,
    ].join("|");
    const prev = map.get(key);
    if (!prev) map.set(key, { ...line });
    else {
      prev.qty = roundQty(line.unit, prev.qty + line.qty);
      if (prev.mitre?.at && line.mitre?.at) prev.mitre = { ...prev.mitre, at: [...prev.mitre.at, ...line.mitre.at] };
    }
  }
  return [...map.values()];
}

function toDrawing(
  input: DesignInput,
  sections: BuiltSection[],
  bayDraw: Map<number, BayDrawing>,
  system: SystemDef,
): DrawingModel {
  const shortStart = shortCapPastPostMm(input, system, "start");
  const pieceStart = Math.abs(sections[0]?.pitchDeg ?? 0) <= 0.5 ? wallPieceAt(input, system, "start") : undefined;
  const pieceFinish = Math.abs(sections[sections.length - 1]?.pitchDeg ?? 0) <= 0.5 ? wallPieceAt(input, system, "finish") : undefined;
  const shortFinish = shortCapPastPostMm(input, system, "finish");
  const postless = system.postless;
  // A length that runs to a kink with no post on it is not "to post centres".
  const kink = (index: number) => sections[index]?.transitionAfter === "mitre" && !sections[index]?.source.jointPost;
  const lengthNote = (section: BuiltSection, index: number) => {
    const plain = (section.source.measure ?? "centres") === "centres";
    if (system.code === "panorama" && plain) return "long";
    if (plain && ((onRun(input, "start") && index === 0) || (onRun(input, "finish") && index === sections.length - 1))) return "to landing post centre";
    if (plain && !system.postless && sections.length === 1 && input.startEnd === "wall" && input.finishEnd === "wall") return "between the two faces";
    return plain && !system.postless && !section.cornerAfter && (kink(index) || kink(index - 1)) ? "to the change of slope" : measureLabel(section.source.measure);
  };
  const drawn: SectionDrawing[] = sections.map((section, index) => ({
    lengthMm: section.slopeMm,
    horizontalMm: section.horizontalMm,
    riseMm: section.riseMm,
    pitchDeg: section.pitchDeg,
    cutStartDeg: section.cutStartDeg,
    cutEndDeg: section.cutEndDeg,
    transitionAfter: section.transitionAfter,
    cornerAfter: section.cornerAfter,
    measureNote: lengthNote(section, index),
    insetStartMm: section.source.insetStartMm,
    insetEndMm: section.source.insetEndMm,
    measuredStartMm: section.source.measuredStartMm,
    measuredEndMm: section.source.measuredEndMm,
    underspaceMm: input.underspaceMm ?? system.parameters.underspace ?? 68,
    typedLengthMm: section.source.typedLengthMm ?? section.slopeMm,
    riserMm: section.riserMm,
    treadMm: section.treadMm,
    stepCount: section.stepCount,
    steps: surfaceSteps(section.source),
    surfaceMode: section.source.surface?.mode ?? (section.source.pitchEntry === "steps" ? "steps" : "angle"),
    cornerDeg: section.cornerAfter ? (section.source.cornerDeg ?? 90) : undefined,
    cornerTurn: section.cornerAfter && sections[index + 1] ? cornerWay(section.source.cornerTurn, section.pitchDeg, sections[index + 1]!.pitchDeg) : undefined,
    bays: [...bayDraw.values()].filter((bay) => bay.sectionIndex === section.index),
  }));
  const deck = input.deckingMm ?? 20;
  const joistDepth = input.joistMm ?? 190;
  const choice = resolvePlates(system.code, input);
  const footprint = plateFootprintMm(choice.inline);
  const gap = input.underspaceMm ?? system.parameters.underspace ?? 68;
  // Topline height is overall: 16 top rail, the fin, then the 12 mounting rail on its 10 packer (Unex VD.74.15T).
  const panorama = system.code === "panorama";
  const railMm = panorama && input.capProfile ? capSize(input.capProfile).heightMm : 0;
  const limit = panorama ? clampLimit(input) : undefined;
  const panes = panorama ? sections.map((section, i) => paneSpans(drawn[i]!.bays.map((bay) => bay.widthMm), glassEnds(input, sections, i, system.parameters.paneGapMm), system.parameters.paneGapMm)) : [];
  const topline = system.code === "topline" ? { rail: 16, mount: (system.parameters.finDrop ?? 38) - 16 } : undefined;
  return {
    heightMm: input.heightMm,
    bottomRail: system.rules.some((rule) => rule.role === "bottomRail"),
    postless,
    sections: drawn,
    underspaceMm: gap,
    faceDownMm: input.fixing === "face" ? deck + joistDepth : 0,
    fasciaPlate: fasciaPlate(system, input),
    capAboveMm: capAllowanceMm(system, input),
    ...(system.parameters.topSpace && system.rules.some((rule) => rule.role === "midRail") ? { midRailDownMm: system.parameters.topSpace } : {}),
    postTopMm: topline ? input.heightMm - topline.rail : postTopAbovePitchMm(input, system),
    capTopMm: topline ? input.heightMm : capTopAbovePitchMm(input, system),
    ...(topline ? { mountRailMm: topline.mount } : {}),
    ...(system.code === "finline" && input.fixing === "face" ? { finLineOutMm: finDeckLineMm(system) } : {}),
    baseAboveMm: baseAbovePitchMm(input),
    ...(limit ? {
      postTopMm: input.heightMm - railMm,
      capTopMm: input.heightMm,
      capAboveMm: railMm,
      glassChannel: {
        topMm: baseAbovePitchMm(input),
        depthMm: PANORAMA_CHANNEL_MM,
        gapMm: system.parameters.paneGapMm ?? 0,
        clampsMm: panes.map((section) => channelClamps(section, limit.maxMm)),
        corners: sections.map((_, i) => glassCornerAt(input, sections, i, system.parameters.paneGapMm)),
        ...(input.sideRail ? { sideRail: true } : {}),
      },
    } : {}),
    // Unex VD.35.00 and VD.35.08S: the post runs 2 past the glass and its cap stands 13 above the post.
    ...(system.code === "vetro" ? {
      openTopMm: input.heightMm,
      glassThicknessMm: input.glassThicknessMm,
      postTopMm: input.heightMm + (system.parameters.topExtension ?? 2),
      capTopMm: input.heightMm + (system.parameters.topExtension ?? 2) + 13,
      capAboveMm: 0,
      ...(input.sideRail ? { sideRailTopMm: input.heightMm } : {}),
    } : {}),
    heightDatum: topline ? "cap" : input.heightDatum ?? "post",
    startLabel: panorama ? (input.startEnd === "wall" ? "Wall" : "Free end") : onRun(input, "start") ? "Landing run" : endLabel(input.startEnd),
    finishLabel: panorama ? (input.finishEnd === "wall" ? "wall" : "free end") : onRun(input, "finish") ? "Landing run" : endLabel(input.finishEnd),
    startPost: !postless && keepsEndPost(input.startEnd),
    finishPost: !postless && keepsEndPost(input.finishEnd),
    fixing: input.fixing,
    substrate: input.substrate,
    deckingMm: deck,
    joistMm: joistDepth,
    postWidthMm: postAlongMm(input.postProfile, system.parameters.postWidthForCount ?? 0),
    plateCode: postless ? undefined : choice.inline,
    plateAlongMm: footprint?.along,
    plateAcrossMm: footprint?.across,
    plateThickMm: input.fixing === "top" ? topPlateMm(input, system) : 0,
    plateClearanceMm: input.plateClearanceMm ?? 0,
    ...(input.fixing === "top" && input.setBackMm ? { setBackMm: input.setBackMm } : {}),
    colourName: input.colourName,
    colourHex: colourHex(input.colourName, input.finishGroup),
    capProfile: input.capProfile,
    postProfile: input.postProfile,
    infillWidthMm: infillWidthMm(input, system),
    systemName: system.name,
    finishGroup: input.finishGroup,
    startEnd: input.startEnd,
    finishEnd: input.finishEnd,
    ...(onRun(input, "start") ? { startOnRun: true } : {}),
    ...(onRun(input, "finish") ? { finishOnRun: true } : {}),
    ...(shortStart != null || shortFinish != null ? { shortCap: {
      ...(shortStart != null ? { start: shortStart + END_CAP_MM } : {}),
      ...(shortFinish != null ? { finish: shortFinish + END_CAP_MM } : {}),
    } } : {}),
    ...(pieceStart || pieceFinish ? { wallPiece: { ...(pieceStart ? { start: pieceStart } : {}), ...(pieceFinish ? { finish: pieceFinish } : {}) } } : {}),
    ...(onRun(input, "start") || onRun(input, "finish") ? { landingRun: landingRunHeights(input, system) } : {}),
  };
}

/** Where every Panorama pane sits, by panel. */
function panoramaPaneSpans(system: SystemDef, input: DesignInput, sections: BuiltSection[], bays: BuiltBay[]): Array<PaneSpan & { inPanelMm: number }> {
  const gapMm = system.parameters.paneGapMm;
  return sections.flatMap((_, i) => {
    const mine = bays.filter((bay) => bay.sectionIndex === i);
    let at = 0;
    return paneSpans(mine.map((bay) => bay.widthMm), glassEnds(input, sections, i, gapMm), gapMm).map((pane, k) => {
      const inPanelMm = pane.fromMm - at;
      at += mine[k]!.widthMm;
      return { ...pane, inPanelMm };
    });
  });
}

/** Clamp centres along a channel, from the measured start of the section. */
function channelClamps(panes: PaneSpan[], maxMm: number): number[] {
  return panes.flatMap((pane) => clampCentres(pane.widthMm, maxMm).map((x) => Math.round((pane.fromMm + x) * 10) / 10));
}

/** Values the Panorama rules read. */
function panoramaContext(input: DesignInput): FormulaContext {
  const rail = panoramaRail(input);
  return {
    railTop: rail === "top" && !isLinkRail(input) ? 1 : 0,
    railLink: rail === "top" && isLinkRail(input) ? 1 : 0,
    wallStart: input.startEnd === "wall" ? 1 : 0,
    wallFinish: input.finishEnd === "wall" ? 1 : 0,
    railSide: rail === "side" ? 1 : 0,
    channelPacking: channelPackingMm(input),
    epdmStrip: input.channelEpdm === "washer" ? 0 : 1,
    // Unex VD.61.08T: the glass stops 12 below the top of a VRE. Another rail moves that by its height over the same inner rail.
    railTopDrop: rail === "top" && isLinkRail(input) ? LINK_RAIL_DROP_MM : rail === "top" ? 12 + capSize(input.capProfile).heightMm - capSize("VRE").heightMm : 0,
    glassUpMm: -98,
    glassHold: rail === "side" || (rail === "top" && input.capProfile !== "VRE") || input.sections.some((s) => s.pitchEntry === "steps" || Math.abs(s.pitchDeg ?? 0) > 0.5) ? 1 : 0,
  };
}

function endFittings(input: DesignInput, system: SystemDef, pitchAt: { start: number; finish: number }): BomLine[] {
  const lines: BomLine[] = [];
  // Panorama and Vetro with no rail have nothing to fix to the wall.
  const noWallPlate = isExtreme(system.code) || (system.code === "vetro" && !input.sideRail) || (system.code === "panorama" && (!input.capProfile || isLinkRail(input)));
  const bottom = system.rules.some((rule) => rule.role === "bottomRail" || rule.exportAs === "bottomRail");
  const mid = system.rules.some((rule) => rule.role === "midRail");
  const addWall = (where: string) => {
    lines.push({
      group: "hardware",
      code: WALL_MOUNTED.has(system.code) ? endCapFor(input.capProfile) : wallPlateCode(input.capProfile),
      description: WALL_MOUNTED.has(system.code) ? `Top rail end cap, made into the wall mount, ${where}` : `Wall plate, ${where}`,
      qty: 1,
      unit: "each",
      category: "hardware",
    });
    if (bottom) {
      lines.push({
        group: "hardware",
        code: "AWL",
        description: `${mid ? "Lower and mid rail" : "Bottom rail"} wall plate, ${where}`,
        qty: mid ? 2 : 1,
        unit: "each",
        category: "hardware",
      });
    }
  };
  for (const end of ["start", "finish"] as const) {
    if (noWallPlate) break;
    if (onRun(input, end)) {
      // The rail's cut end is taller than the rail, by the slope.
      const cap = capSize(input.capProfile);
      const high = Math.round(cap.heightMm / Math.max(0.2, Math.cos((pitchAt[end] * Math.PI) / 180)));
      lines.push(
        { group: "hardware", code: OWN_WALL_PLATE_CODE, description: `Angled wall plate, ${end}, to the landing post. Make from ${OWN_WALL_PLATE_MM} mm and paint, about ${cap.widthMm} x ${high} to match the rail's cut end`, qty: 1, unit: "each", category: "hardware" },
        { group: "hardware", code: "SCREW-10G-CSK-25", description: "10G x 1in CSK self tapper (Anzor), angled wall plate to the landing post", qty: 2, unit: "each", category: "hardware" },
      );
    } else if ((end === "start" ? input.startEnd : input.finishEnd) === "wall") addWall(end);
  }
  if (input.startEnd === "existing" || input.finishEnd === "existing") {
    lines.push({
      group: "note",
      code: "NOTE",
      description: "Joins an existing balustrade. This run does not add a post at that end.",
      qty: 1,
      unit: "each",
      category: "other",
    });
  }
  return lines;
}

function buildPanes(lines: BomLine[], input: DesignInput, system: SystemDef): GlassPane[] {
  const panes: GlassPane[] = [];
  let n = 1;
  const panorama = system.code === "panorama";
  const paneNote = [
    panorama && assumesFlush(input) ? "BCL to check before sending: cut for the channel top flush with the deck (FFL)." : "",
    panorama && input.sections.some((section, i) => section.cornerAfter && i < input.sections.length - 1) ? `BCL to check before sending, corner glass: ${packingNote(input)}` : "",
  ].filter(Boolean).join(" ");
  for (const line of lines) {
    if (line.group !== "glass" || !line.widthMm || !line.heightMm) continue;
    const count = Math.max(1, Math.round(line.qty));
    // The glass code can say it is laminated even when the form was not asked.
    const laminated = !!input.glassLaminated || /\bLAM\b/.test(line.code);
    const interlayer = /\bSEN\b/.test(line.code) ? "SGP" : (input.glassInterlayer ?? "none").toUpperCase();
    for (let i = 0; i < count; i += 1) {
      const id = `P${n}`;
      n += 1;
      const pitchDeg = line.endAngleDeg ?? 0;
      const outline = paneOutline(line.widthMm, line.heightMm, pitchDeg);
      panes.push({
        id,
        widthMm: line.widthMm,
        heightMm: line.heightMm,
        qty: 1,
        glassCode: line.code,
        thicknessMm: input.glassThicknessMm,
        laminated,
        interlayer,
        edgework: input.edgeworkByPane?.[id] ?? input.edgework ?? "flat polish",
        standard: laminated ? "AS/NZS 2208 Grade A laminated" : "AS/NZS 2208 toughened safety glass",
        holes: input.holes ?? [],
        cutouts: input.cutouts ?? [],
        shape: Math.abs(pitchDeg) > 0.05 ? "parallelogram" : "rectangle",
        pitchDeg,
        outline,
        ...(paneNote ? { note: paneNote } : {}),
        ...(/HOLD/.test(line.description) ? { hold: true } : {}),
      });
    }
  }
  return panes;
}

