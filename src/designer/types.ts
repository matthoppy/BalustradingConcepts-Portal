export type Fixing = "face" | "top";
export type Occupancy = "housing" | "other" | "pool";
/** housing = Residential F4, other = Commercial F4, pool = F9, none = no barrier checks. */
export type BarrierRule = "housing" | "other" | "pool" | "none";
export type Completeness = "complete" | "partial" | "incomplete";
export type RuleGroup = "cut" | "glass" | "hardware" | "milling" | "labour" | "edgework" | "note";
export type LineCategory = "aluminium" | "hardware" | "glass" | "labour" | "other";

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

export interface DesignInput {
  heightMm: number;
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
  role?: string;
  draw?: "punched" | "even" | "glass" | "slats";
  category?: LineCategory;
  notes?: string;
  /** Copies this rule's cut length into the formula context, and into sum<Name>. */
  exportAs?: string;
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
  /** Post profile → [barrier height mm, max bay mm] bands. */
  sMaxMm?: Record<string, Array<[number, number]>>;
  /** [barrier height mm, max fin centres mm]. */
  finCentresMax?: Array<[number, number]>;
  rules: Rule[];
}

export interface BomLine {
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
  category: LineCategory;
  role?: string;
  notes?: string;
  ruleId?: string;
}

export interface InfillMark {
  xMm: number;
  widthMm: number;
  /** "up" is a vertical member. "across" is a horizontal slat at yMm. */
  axis?: "up" | "across";
  yMm?: number;
}

export interface BayDrawing {
  sectionIndex: number;
  widthMm: number;
  pitchDeg: number;
  infill: InfillMark[];
  glass?: { xMm: number; widthMm: number; heightMm: number };
  bottomRailMm?: number;
}

export interface SectionDrawing {
  lengthMm: number;
  horizontalMm: number;
  riseMm: number;
  pitchDeg: number;
  cutStartDeg: number;
  cutEndDeg: number;
  transitionAfter: "post" | "mitre" | "none";
  cornerAfter: boolean;
  bays: BayDrawing[];
}

export interface DrawingModel {
  heightMm: number;
  postless: boolean;
  sections: SectionDrawing[];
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
  };
}
