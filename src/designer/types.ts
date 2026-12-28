import type { FinCorner } from "./finCorners";
import type { GlassCorner } from "./panorama";
export type Fixing = "face" | "top";
/** Deck default is the top of the post. A stair can be measured to the top of the cap. */
export type HeightDatum = "post" | "cap";
/** Where the typed length was taken. Centres need no extra inset. */
export type MeasureRef = "centres" | "post_face" | "plate_edge" | "wall_face" | "wall_to_wall" | "deck_edge";
/** What the run terminates into. Default is an end post. "building" is a post set off the wall. "edge" keeps the whole base plate on the stringer or deck. */
export type EndKind = "post" | "wall" | "corner" | "existing" | "open" | "building" | "edge";
export type Occupancy = "housing" | "other" | "pool";
/** housing = Residential F4, other = Commercial F4, pool = F9, none = no barrier checks. */
export type BarrierRule = "housing" | "other" | "pool" | "none";
export type Completeness = "complete" | "partial" | "incomplete";
export type RuleGroup = "cut" | "glass" | "hardware" | "milling" | "labour" | "edgework" | "note";
export type LineCategory = "aluminium" | "hardware" | "glass" | "labour" | "other";

/** One step as measured on site: the riser up to the next nosing and the going to it. */
export interface StepMeasure {
  riserMm: number;
  goingMm: number;
}

/**
 * The surface a stair section stands on, as measured. The balustrade rake is
 * the straight line from the first nosing to the last, so the section's pitch
 * and horizontal length are worked out from this.
 * - "each_step": every riser and going, for a stair that is not even.
 * - "rise_going": total rise and total going of the stringer or pitch line.
 */
export interface SurfaceInput {
  mode: "each_step" | "rise_going";
  steps?: StepMeasure[];
  riseMm?: number;
  goingMm?: number;
  /** Optional with rise_going. Used to draw the steps and for the stair opening check. */
  stepCount?: number;
}

export interface SectionInput {
  /**
   * Flat length, slope length, or horizontal going.
   * Ignored when pitchEntry is "steps" (length comes from the steps).
   */
  lengthMm: number;
  /** With an angle: "slope" (default, along the rail) or "horizontal" (plan going). */
  lengthKind?: "slope" | "horizontal";
  /** Degrees above horizontal. Used when pitchEntry is "angle" or omitted. */
  pitchDeg?: number;
  /** "angle" uses pitchDeg. "steps" uses stepCount + riser + tread. */
  pitchEntry?: "angle" | "steps";
  stepCount?: number;
  riserMm?: number;
  treadMm?: number;
  bays?: number;
  bayWidthsMm?: number[];
  /** Corner after this segment, in plan. V6 splits that post into two, 90 mm apart. */
  cornerAfter?: boolean;
  /**
   * How this segment meets the next. "post" (default) is a plumb post.
   * "mitre" cuts each rail at half the pitch change and does not rely on a post.
   */
  transitionAfter?: "post" | "mitre";
  /** How this section's length was measured. Omitted means post centres. */
  measure?: MeasureRef;
  /** Stair goes down from the start of this section. The pitch is stored negative as well. */
  descends?: boolean;
  /** Length before an end inset. Set on the calculated copy so the drawing can show the typed figure. */
  typedLengthMm?: number;
  /** A mitre after this section lands on a post. Otherwise the bend is a kink with no post. */
  jointPost?: boolean;
  /** Panels were chosen by the span rule. */
  autoSpan?: boolean;
  /** Measured surface. When set, pitch and horizontal length come from it. */
  surface?: SurfaceInput;
  /** Plan turn at a corner after this section, degrees. Omitted is 90. */
  cornerDeg?: number;
  /** Which way it turns, walking from P1. Omitted has not been picked, and is drawn turning right. */
  cornerTurn?: "left" | "right";
  /** Finline: whose bottom channel runs through at the corner after this section. The other butts up to it. Omitted is this one. */
  cornerThrough?: "this" | "next";
  /**
   * A level landing whose top (cap, top rail, post tops) carries on up the rake of the
   * stair it meets at a mitre kink. Only the bottom rail doglegs. The far post rises by the
   * landing going times the rake, and the landing balusters lengthen to suit.
   */
  topRake?: boolean;
  /** Set on the calculated copy for a deck-edge length: deck edge to the first post centre, and last post centre to the edge. */
  insetStartMm?: number;
  insetEndMm?: number;
  /** Set on the calculated copy, along the rail: from what the run was measured from to its first post centre, and the same at its end. */
  measuredStartMm?: number;
  measuredEndMm?: number;
}

export interface HoleSpec {
  xMm: number;
  yMm: number;
  diameterMm: number;
}

export interface CutoutSpec {
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
}

/** N15, N20 and N30 are the crowd classes. Only Extreme has tables for them. */
export type LoadingClass = "N07" | "N03R" | "NPF" | "N15" | "N20" | "N30";

export interface DesignInput {
  heightMm: number;
  /** Unex loading class for the post-centre check: N07 (N07C/N07R), N03R, or NPF (not preventing falls). Omitted skips it. */
  loadingClass?: LoadingClass;
  /** Design wind speed in m/s for the post-centre check. */
  windSpeedMs?: number;
  /** Unex fixing specification id (FIXING_SPECS in fixings.ts). The post-centre check takes the lesser of the style and fixing S max. */
  fixingSpec?: string;
  /** The fixing's detail: t, joist depth, slab depth, embedment, studs or fastener, per FIXING_SPECS. */
  fixingDetail?: string;
  /** 2 builds this run on both sides of a stair, as a mirror image: every quantity is doubled. Omitted is 1. */
  sides?: number;
  /** Omitted means the top of the post, which is the deck default. */
  heightDatum?: HeightDatum;
  /**
   * Vertical millimetres from the pitch line, or from FFL, up to the surface
   * the posts fix to. Omitted means that surface is the pitch line or FFL.
   */
  baseAbovePitchMm?: number;
  /** Panorama: what sits between the face and the back of the channel. Blank uses the default for the substrate. */
  channelPackingMm?: number;
  /** Panorama on wet timber: a full length EPDM strip unless washers are picked. */
  channelEpdm?: "washer" | "strip";
  fixing: Fixing;
  substrate: string;
  posts: number;
  wallEnds: number;
  gapMm: number;
  plaMm: number;
  capProfile: string;
  postProfile: string;
  glassCode: string;
  glassThicknessMm: number;
  glassLaminated?: boolean;
  /** SGP, EVA, PVB, or none. Vetro rail-free expects SGP. */
  glassInterlayer?: string;
  sideRail?: boolean;
  finishGroup: string;
  occupancy: Occupancy;
  /** Set from the job type. When omitted, occupancy is used. */
  barrier?: BarrierRule;
  childrenPresent: boolean;
  /** Overrides the active bottom-rail deduction for this run. */
  bottomDeductMm?: number;
  /** Overrides the inner top-rail deduction (Ascot fleet default is 42; some jobs are 22). */
  innerDeductMm?: number;
  basePlateOverride?: string;
  colourName?: string;
  edgework?: string;
  /** SAF is 50 × 16. STH is the 70 × 19 Structa-Slat. */
  slatCode?: string;
  slatAxis?: "horizontal" | "vertical";
  edgeworkByPane?: Record<string, string>;
  holes?: HoleSpec[];
  cutouts?: CutoutSpec[];
  sections: SectionInput[];
  /** What the start of the run terminates into. Omitted means an end post. */
  startEnd?: EndKind;
  /** What the finish of the run terminates into. Omitted means an end post. */
  finishEnd?: EndKind;
  /**
   * With a "corner" end: the top rail is wall mounted to a post in the straight run of the landing balustrade, and
   * the bottom rail goes into it on an angled spigot (Matt, 27 Dec 2026: "you can have the stair wall mounted into
   * the straight run", "bottom rail doesnt need to be wallmount there but it will have an angled spigot").
   * That post is on the end centre.
   */
  startOnRun?: boolean;
  finishOnRun?: boolean;
  /**
   * On the landing's run, with a "post" end: a stair rail is wall mounted to this end post, so the top cap stops in
   * line with the side of the stair rail (Matt, 27 Dec 2026: "i usually do the landing post topcap and top rail flush
   * so you dont get caught on it").
   */
  startStairHere?: boolean;
  finishStairHere?: boolean;
  /**
   * With a "post" end: the top cap finishes flush with the end post's outside face, end cap on. For a landing post
   * standing beside the stair's own last post, as on the job Matt sent photos of on 27 Dec 2026.
   */
  startCapFlush?: boolean;
  finishCapFlush?: boolean;
  /**
   * Face fix only: the posts, by their number on the drawing, whose fixing holes go through their other two faces, so the
   * drill fits beside a stringer or the next post. Matt, 28 Dec 2026: "just should be an option to switch fixing direction".
   */
  turnedPosts?: number[];
  /** Height of the landing's own balustrade above its floor, measured the same way as heightMm. Omitted means 1000. */
  landingRunHeightMm?: number;
  /**
   * Building face to the outside face of a post that is set off the wall.
   * Omitted uses the style default, 55 mm.
   */
  wallSetoffMm?: number;
  /** Cap clearance off a building. Omitted uses the style default, 20 mm. */
  buildingEndClearanceMm?: number;
  /** Face-fix decking thickness. Omitted uses 20 mm. */
  deckingMm?: number;
  /** Face-fix joist depth. Omitted uses 190 mm. */
  joistMm?: number;
  /**
   * Extra millimetres past the base plate before the stringer or deck edge.
   * Omitted is 0: the plate edge is flush with the end and does not oversail.
   */
  plateClearanceMm?: number;
  /** Top fix: deck edge in to the line the post centres stand on, for the site set-out. No length uses it. */
  setBackMm?: number;
  /** Bottom rail above the fixing surface. Omitted uses the style default, 68 mm. */
  underspaceMm?: number;
}

export interface Rule {
  id: string;
  scope: "run" | "section" | "bay";
  pass?: 1 | 2;
  group: RuleGroup;
  code?: string;
  /** Context key whose string value is the product code (cap, post, glass, base plate). */
  productFrom?: string;
  description: string;
  qty: string;
  length?: string;
  width?: string;
  height?: string;
  when?: string;
  unit: "mm" | "each" | "m" | "m2" | "min" | "pane";
  /** Print the baluster holes on this line. Omitted: top inner and bottom rails do, nothing else. */
  holes?: boolean;
  role?: string;
  /** Print this description, not the usual name for the code. */
  ownName?: boolean;
  draw?: "punched" | "even" | "glass" | "slats";
  category?: LineCategory;
  notes?: string;
  /** Copies this rule's cut length into the formula context, and into sum<Name>. */
  exportAs?: string;
}

export interface CapProfile {
  code: string;
  label: string;
  /** Bar length in the price book, millimetres. */
  stockMm: number;
  /** Inner rails this cap clips onto. */
  inserts: string[];
}

export interface SystemBuild {
  /** Manual the figures were read from. Wilton is not included. */
  manual: string;
  /** Inner rail the cap clips onto. Empty when the style has no top rail. */
  insert: string;
  /** Other insert used with a particular cap, such as VRT on DZT3. */
  insertByCap?: Record<string, string>;
  caps: CapProfile[];
  /** insert = each cap piece matches the insert cut. run = one cap over a straight section, split on the bar length. section = one cap per section. none = no top rail. */
  capCut: "insert" | "run" | "section" | "none";
  bottom?: string;
  mid?: string;
  posts: string[];
  infill: string;
  /** Residential barrier post centres, mm, at 1000 / 1100 / 1200 for the usual post. */
  residentialSpanMm?: Record<string, [number, number, number]>;
  fixings: string[];
  /** What the public sheets do not settle. */
  unknown: string[];
}

export interface SystemDef {
  code: string;
  name: string;
  family: string;
  active: boolean;
  completeness: Completeness;
  postless: boolean;
  usesGlass: boolean;
  summary: string;
  /** Proposed defaults from the Dec 2026 decisions. Pending Matt's confirmation. */
  decisionNotes: string;
  sharedBlocks: string[];
  defaults: {
    heightMm: number;
    gapMm: number;
    fixing: Fixing;
    posts: number;
    wallEnds: number;
    plaMm: number;
    capProfile: string;
    postProfile: string;
    glassCode: string;
    glassThicknessMm: number;
    substrate: string;
    finishGroup: string;
  };
  parameters: Record<string, number>;
  glassHeightByCap?: Record<string, number>;
  /** Parameters staff changed on the systems page, kept over catalogue values. */
  parameterEdits?: Record<string, number>;
  /**
   * How the public Unex sheets build this style. Numbers are the residential
   * barrier spans. Wind, fixing details, and crowd loadings can be tighter.
   */
  build?: SystemBuild;
  /** Post profile → [barrier height mm, max bay mm] bands. */
  sMaxMm?: Record<string, Array<[number, number]>>;
  /** [barrier height mm, max fin centres mm]. */
  finCentresMax?: Array<[number, number]>;
  rules: Rule[];
}

export interface BomLine {
  landingCentres?: number[];
  bendMm?: number;
  rakeFirstMm?: number;
  group: RuleGroup;
  code: string;
  description: string;
  qty: number;
  unit: string;
  lengthMm?: number;
  widthMm?: number;
  heightMm?: number;
  /** Saw angle from square at the start of the piece. */
  endAngleDeg?: number;
  /** Saw angle from square at the other end, when it differs. */
  endAngle2Deg?: number;
  /** Along the rail, from the start of the piece to the centre of the first baluster hole. */
  firstCutMm?: number;
  /** From the other end of the piece to the centre of its first baluster hole. */
  firstCutEndMm?: number;
  /** Centre to centre of the baluster holes, along the rail. */
  holeSpacingMm?: number;
  /** Balusters in this bay. The same holes are used on the top and bottom rails. */
  balusterQty?: number;
  /** Panorama back channel: clamp centres from the left end. */
  clampsMm?: number[];
  /** A short note for the workshop, printed beside the cut. */
  cutNote?: string;
  /** Ends of a sloped top rail cut plumb for a wall mount. */
  plumbEnds?: { start: boolean; finish: boolean };
  /** An inner top rail's ends mitred in plan at a corner on one post. */
  cornerEnds?: { start: boolean; finish: boolean };
  /** Ends mitred in plan at a corner, and the way the run turns there walking from P1. "either" when nobody picked. */
  mitre?: { start?: "left" | "right" | "either"; finish?: "left" | "right" | "either";
    /** The posts it runs between: "P1 to P3". */
    posts?: string;
    /** Only while the lines are being worked out. */
    at?: Array<{ section: number; bay?: number }> };
  /** Top-rail length still uses the wall-bracket deduction. */
  wallEndCut?: boolean;
  category: LineCategory;
  role?: string;
  notes?: string;
  ruleId?: string;
}

export interface WallPiece {
  /** Post face to the wall. */
  openingMm: number;
  /** Baluster centres from the post face. */
  centresMm: number[];
  /** Clear gap either side of each baluster. */
  gapMm: number;
  /** How far the cap stops off the wall. */
  capClearMm: number;
}

export interface InfillMark {
  xMm: number;
  widthMm: number;
  /** "up" is a vertical member. "across" is a horizontal slat at yMm. */
  axis?: "up" | "across";
  yMm?: number;
  /** A postless fin's cut length, drawn down from the rail. */
  lengthMm?: number;
}

export interface BayDrawing {
  sectionIndex: number;
  widthMm: number;
  pitchDeg: number;
  infill: InfillMark[];
  /** upMm: glass foot above the underside of the bottom rail, when it sits down inside the rail. */
  glass?: { xMm: number; widthMm: number; heightMm: number; upMm?: number; hold?: boolean };
  bottomRailMm?: number;
  postAtStart?: boolean;
  postAtEnd?: boolean;
  /** True when the bay width came from equal span, so editing it becomes a manual override. */
  auto?: boolean;
}

export interface SectionDrawing {
  lengthMm: number;
  /** Deck edge (corner or house) to the first post centre, and the last post centre to the edge. */
  insetStartMm?: number;
  insetEndMm?: number;
  /** Along the rail from what an outer end was measured from (house, deck corner, post face) to its post centre. */
  measuredStartMm?: number;
  measuredEndMm?: number;
  horizontalMm: number;
  riseMm: number;
  pitchDeg: number;
  cutStartDeg: number;
  cutEndDeg: number;
  transitionAfter: "post" | "mitre" | "none";
  cornerAfter: boolean;
  bays: BayDrawing[];
  /** How the typed length was measured, for the elevation label. */
  measureNote?: string;
  /** Bottom rail above the fixing surface, vertical millimetres. */
  underspaceMm?: number;
  /** Typed length before an end was pulled back to the post centre. */
  typedLengthMm?: number;
  riserMm?: number;
  treadMm?: number;
  stepCount?: number;
  /** The measured steps, nosing to nosing, in walking order. */
  steps?: StepMeasure[];
  /** How the surface was measured, so the drawing offers the right dimensions to edit. */
  surfaceMode?: "steps" | "each_step" | "rise_going" | "angle";
  /** Plan turn after this section, degrees. */
  cornerDeg?: number;
  /** Which way it turns, walking from P1. Omitted has not been picked, and is drawn turning right. */
  cornerTurn?: "left" | "right";
  /** Topline and Finline: how the fins, rails and channels meet at the corner after this section. */
  finCorner?: FinCorner;
  /** Finline: rail corner back to the deck corner, for a length measured to the rail line. */
  deckInsetStartMm?: number;
  deckInsetEndMm?: number;
  /** The top follows this rake over a level landing: the top rises this many mm per mm away from the kink. */
  topLiftPerMm?: number;
  /** The kink the top rake comes from is at the end of this section. */
  topKinkAtEnd?: boolean;
  /** A level landing next to a stair, so its top can be switched between level and following the rake. */
  topRakeOption?: boolean;
}

export interface DrawingModel {
  /** Finline: the rail line stands this far out from the deck face. */
  finLineOutMm?: number;
  /** Panorama: the channel on the deck face, its top above FFL, and the clamp centres along each section. */
  glassChannel?: { topMm: number; gapMm: number; depthMm: number; clampsMm: number[][]; sideRail?: boolean; corners?: Array<GlassCorner | undefined> };
  freeRailOverhangMm?: number;
  heightMm: number;
  /** False for a style with no bottom rail (glass held in the posts, such as Siena). */
  bottomRail?: boolean;
  /** 2 when the run is built on both sides of the stair. */
  sides?: number;
  postless: boolean;
  sections: SectionDrawing[];
  /** Bottom rail above FFL, vertical. */
  underspaceMm?: number;
  /** Clear space from the post top down to a mid rail. */
  midRailDownMm?: number;
  /** Extreme's plate between the post and a timber fascia. The top is that far under the fixing surface. */
  fasciaPlate?: { wideMm: number; deepMm: number; topDownMm: number; thickMm: number; holeWideMm: number; holesDownMm: number[] };
  /** Posts whose face fixing is switched to go along the run, by drawn number. */
  turnedPosts?: number[];
  /** Post continuing below FFL on a face fix. */
  faceDownMm?: number;
  /** Cap allowance drawn above the post. This is the 26 mm cut allowance, not a measured profile. */
  capAboveMm?: number;
  /** Top of the post above the pitch line. Omitted uses heightMm. */
  postTopMm?: number;
  /** Top of the cap above the pitch line. Omitted draws the cap allowance above the post. */
  capTopMm?: number;
  /** Fixing surface above the pitch line. Omitted means the posts start at the pitch line. */
  baseAboveMm?: number;
  /** What the typed height was measured to. */
  heightDatum?: HeightDatum;
  /** Pitch line only, before a length is typed. */
  bare?: boolean;
  startLabel?: string;
  finishLabel?: string;
  /** False omits the post at that end (wall, open, shared or existing). */
  startPost?: boolean;
  finishPost?: boolean;
  fixing?: Fixing;
  substrate?: string;
  deckingMm?: number;
  joistMm?: number;
  postWidthMm?: number;
  plateCode?: string;
  plateAlongMm?: number;
  plateAcrossMm?: number;
  plateThickMm?: number;
  plateClearanceMm?: number;
  /** Top fix: deck edge in to the line of the post centres. */
  setBackMm?: number;
  colourName?: string;
  /** Screen colour for the powder coat, #rrggbb. */
  colourHex?: string;
  capProfile?: string;
  postProfile?: string;
  /** Postless, top fixed: packer plus mounting rail under the fins, mm. */
  mountRailMm?: number;
  /** Infill member width along the rail, mm (16 mm DTS3, 19 mm DTH, slat face). */
  infillWidthMm?: number;
  systemName?: string;
  finishGroup?: string;
  startEnd?: EndKind;
  finishEnd?: EndKind;
  /** The shared post is in the landing's straight run, drawn end on. */
  /** Vetro has no top rail: this is the top of the glass. The posts stand past it with a machined cap on each. */
  openTopMm?: number;
  /** Vetro: top of the VRE side rail above the floor, level with the top of the glass (Unex VD.35.08S). */
  sideRailTopMm?: number;
  startOnRun?: boolean;
  finishOnRun?: boolean;
  /** How far the finished cap, end cap on, goes past an end post that doesn't take the usual overhang. */
  shortCap?: { start?: number; finish?: number };
  /** The little piece between the last post and the wall, where the opening there is over the limit. Baluster centres are from the post face. */
  wallPiece?: { start?: WallPiece; finish?: WallPiece };
  /** Glass thickness, written on a drawing whose glass has no top rail. */
  glassThicknessMm?: number;
  /** The landing run's own heights above its floor. */
  landingRun?: { heightMm: number; postTopMm: number; capTopMm: number };
}

export interface GlassPane {
  id: string;
  widthMm: number;
  heightMm: number;
  qty: number;
  glassCode: string;
  thicknessMm: number;
  laminated: boolean;
  interlayer: string;
  edgework: string;
  standard: string;
  holes: HoleSpec[];
  cutouts: CutoutSpec[];
  shape: "rectangle" | "parallelogram";
  pitchDeg: number;
  /** Closed outline, 1:1 mm, origin at the lower plumb corner. */
  outline: Array<{ x: number; y: number }>;
  /** Something to check before ordering, printed on the glass order. */
  note?: string;
  /** The size is not settled, so it must not be ordered. */
  hold?: boolean;
}

export interface DesignWarning {
  severity: "info" | "warning";
  code: string;
  message: string;
}

export interface DesignResult {
  lines: BomLine[];
  warnings: DesignWarning[];
  drawing: DrawingModel;
  panes: GlassPane[];
  meta: {
    lengthMm: number;
    bays: number;
    posts: number;
    corners: number;
    extrusionPosts: number;
    inlinePlate: string;
    cornerPlate: string;
    panelCount: number;
    infillCount: number;
    sides: number;
  };
}
