import type { SectionInput, StepMeasure } from "./types";

export interface Point {
  x: number;
  y: number;
}

export interface ResolvedSegment {
  index: number;
  /** Centreline length along the rail. Flat segments equal the horizontal length. */
  slopeMm: number;
  horizontalMm: number;
  riseMm: number;
  pitchDeg: number;
  stepCount?: number;
  riserMm?: number;
  treadMm?: number;
  /** Saw angle from a square cut, at the start of this segment. */
  cutStartDeg: number;
  /** Saw angle from a square cut, at the end of this segment. */
  cutEndDeg: number;
  transitionAfter: "post" | "mitre" | "none";
  isFirst: boolean;
  isLast: boolean;
  cornerAfter: boolean;
  source: SectionInput;
}

export interface PostTopCut {
  /** 0 is a square top. A positive angle is the pitch cut on the top of a plumb post. */
  topCutDeg: number;
  count: number;
  /** On a square foot, where the rail runs straight over the post on one slope: the top's high edge is above its centre. */
  oneRake?: boolean;
}

const DEG = Math.PI / 180;

export function roundAngle(deg: number): number {
  return Math.round((deg + Number.EPSILON) * 100) / 100;
}

export function sectionIsActive(section: SectionInput): boolean {
  if (section.pitchEntry === "steps") {
    return (section.stepCount ?? 0) > 0 && (section.riserMm ?? 0) > 0 && (section.treadMm ?? 0) > 0;
  }
  return section.lengthMm > 0;
}

/**
 * Pitch from rise and going. Degrees above horizontal.
 * A 180 mm riser and 240 mm tread is the 3-4-5 stair, 36.87°.
 */
export function pitchFromRiseGoing(riserMm: number, treadMm: number): number {
  if (!(treadMm > 0)) return 0;
  return (Math.atan2(riserMm, treadMm) * 180) / Math.PI;
}

/**
 * Turn designer segments into slope geometry.
 *
 * Assumptions (configurable at the segment, pending Matt):
 * - Step entry uses the nosing pitch atan(riser/tread). Slope length is
 *   stepCount × hypotenuse. Angle entry uses the typed pitch. Length is
 *   along the slope unless lengthKind is "horizontal".
 * - Default joint is a plumb post. Rails, channels and infill are cut so
 *   the end face is plumb: saw angle equals the segment pitch (0 on a landing).
 * - A "mitre" joint splits the pitch change in half on each rail and does
 *   not add a post of its own.
 * - Barrier height stays vertical, measured from the pitch line. Infill and
 *   glass heights use that vertical figure. Their ends are still cut at the pitch.
 */
export function resolveSegments(sections: SectionInput[]): ResolvedSegment[] {
  const active = sections.filter(sectionIsActive);
  const draft = active.map((source, index) => {
    const geometry = segmentGeometry(source);
    return {
      index,
      ...geometry,
      stepCount: source.pitchEntry === "steps" ? source.stepCount : undefined,
      riserMm: source.riserMm,
      treadMm: source.treadMm,
      cutStartDeg: 0,
      cutEndDeg: 0,
      transitionAfter: (index < active.length - 1 ? source.transitionAfter ?? "post" : "none") as ResolvedSegment["transitionAfter"],
      isFirst: index === 0,
      isLast: index === active.length - 1,
      cornerAfter: index < active.length - 1 && !!source.cornerAfter,
      source,
    };
  });

  for (const segment of draft) {
    const cuts = cutsForSegment(segment, draft[segment.index - 1], draft[segment.index + 1]);
    segment.cutStartDeg = cuts.cutStartDeg;
    segment.cutEndDeg = cuts.cutEndDeg;
  }
  return draft;
}

function segmentGeometry(source: SectionInput): {
  slopeMm: number;
  horizontalMm: number;
  riseMm: number;
  pitchDeg: number;
} {
  if (source.pitchEntry === "steps") {
    const steps = source.stepCount ?? 0;
    const riser = source.riserMm ?? 0;
    const tread = source.treadMm ?? 0;
    const sign = source.descends || (source.pitchDeg ?? 0) < 0 ? -1 : 1;
    const pitchDeg = pitchFromRiseGoing(riser, tread) * sign;
    const slopeStep = Math.hypot(riser, tread);
    return {
      pitchDeg,
      slopeMm: steps * slopeStep,
      horizontalMm: steps * tread,
      riseMm: steps * riser * sign,
    };
  }
  const pitchDeg = source.pitchDeg ?? 0;
  const rad = pitchDeg * DEG;
  if (Math.abs(pitchDeg) < 0.05) {
    return { pitchDeg: 0, slopeMm: source.lengthMm, horizontalMm: source.lengthMm, riseMm: 0 };
  }
  if (source.lengthKind === "horizontal") {
    const horizontalMm = source.lengthMm;
    return {
      pitchDeg,
      horizontalMm,
      slopeMm: horizontalMm / Math.cos(rad),
      riseMm: horizontalMm * Math.tan(rad),
    };
  }
  const slopeMm = source.lengthMm;
  return {
    pitchDeg,
    slopeMm,
    horizontalMm: slopeMm * Math.cos(rad),
    riseMm: slopeMm * Math.sin(rad),
  };
}

export function cutsForSegment(
  segment: ResolvedSegment,
  previous: ResolvedSegment | undefined,
  next: ResolvedSegment | undefined,
): { cutStartDeg: number; cutEndDeg: number } {
  return {
    cutStartDeg: endCut(segment, previous, previous?.transitionAfter ?? "post", "start"),
    cutEndDeg: endCut(segment, next, segment.transitionAfter, "end"),
  };
}

function endCut(
  segment: ResolvedSegment,
  neighbour: ResolvedSegment | undefined,
  transition: "post" | "mitre" | "none",
  _which: "start" | "end",
): number {
  if (!neighbour || transition === "none" || transition === "post") return roundAngle(Math.abs(segment.pitchDeg));
  return roundAngle(Math.abs(segment.pitchDeg - neighbour.pitchDeg) / 2);
}

/**
 * Parallelogram for a raked pane, 1:1 mm, origin at the lower plumb edge.
 * Vertical edges are plumb. Top and bottom run at the pitch.
 * A level pane is the rectangle (0,0)-(width,height).
 */
export function paneOutline(slopeWidthMm: number, verticalHeightMm: number, pitchDeg: number): Point[] {
  const rad = pitchDeg * DEG;
  const run = slopeWidthMm * Math.cos(rad);
  const rise = slopeWidthMm * Math.sin(rad);
  return [
    { x: 0, y: 0 },
    { x: roundMm(run), y: roundMm(rise) },
    { x: roundMm(run), y: roundMm(rise + verticalHeightMm) },
    { x: 0, y: roundMm(verticalHeightMm) },
  ];
}

function roundMm(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * One plumb post at each bay boundary, including both ends.
 * The top is cut at the steeper pitch of the bays it touches when
 * stair posts follow the pitch. Otherwise every top is square.
 */
export function postTopSchedule(
  bayPitches: number[],
  followPitch: boolean,
  hasPost?: boolean[],
  squareFoot = false,
): PostTopCut[] {
  if (bayPitches.length === 0) return [];
  const angles: Array<{ angle: number; oneRake: boolean }> = [];
  for (let i = 0; i <= bayPitches.length; i += 1) {
    if (hasPost && hasPost[i] === false) continue;
    const left = i === 0 ? 0 : bayPitches[i - 1]!;
    const right = i === bayPitches.length ? 0 : bayPitches[i]!;
    const top = followPitch ? Math.max(Math.abs(left), Math.abs(right)) : 0;
    const oneRake = squareFoot && top > 0.05 && (i === 0 || i === bayPitches.length || Math.abs(left - right) < 0.05);
    angles.push({ angle: roundAngle(top), oneRake });
  }
  const groups: PostTopCut[] = [];
  for (const { angle, oneRake } of angles) {
    const found = groups.find((group) => Math.abs(group.topCutDeg - angle) < 0.05 && group.oneRake === oneRake);
    if (found) found.count += 1;
    else groups.push({ topCutDeg: angle, count: 1, oneRake });
  }
  return groups;
}

export interface StairOpening {
  pitchDeg: number;
  /** Perpendicular gap between the pitch line and a rail that is `underspaceMm` vertically above it. */
  perpGapMm: number;
  /** Diameter of the largest sphere in the open riser/tread triangle, ignoring the rail. */
  openTriangleDiameterMm: number;
  /** True when a 150 mm sphere fits between the pitch line and the rail. */
  sphereFitsRailGap: boolean;
}

/** NZBC F4 stair triangle. 150 mm sphere. */
export function stairOpening(riserMm: number, treadMm: number, underspaceVerticalMm: number): StairOpening {
  const pitchDeg = pitchFromRiseGoing(riserMm, treadMm);
  const rad = pitchDeg * DEG;
  const slope = Math.hypot(riserMm, treadMm);
  const perpGapMm = underspaceVerticalMm * Math.cos(rad);
  const inradius = slope > 0 ? (riserMm + treadMm - slope) / 2 : 0;
  return {
    pitchDeg,
    perpGapMm,
    openTriangleDiameterMm: inradius * 2,
    sphereFitsRailGap: perpGapMm > 150 + 0.05,
  };
}

/** Steps of a measured surface, in walking order. Uniform when only a count is known. */
export function surfaceSteps(section: SectionInput): StepMeasure[] {
  const surface = section.surface;
  if (surface?.mode === "each_step") {
    return (surface.steps ?? []).filter((step) => step.riserMm > 0 && step.goingMm > 0);
  }
  if (surface?.mode === "rise_going") {
    const count = Math.round(surface.stepCount ?? 0);
    const rise = surface.riseMm ?? 0;
    const going = surface.goingMm ?? 0;
    if (!(count > 0 && rise > 0 && going > 0)) return [];
    return Array.from({ length: count }, () => ({ riserMm: rise / count, goingMm: going / count }));
  }
  if ((section.stepCount ?? 0) > 0) {
    const count = Math.round(section.stepCount ?? 0);
    const riser = section.riserMm ?? 0;
    const going = section.treadMm ?? 0;
    if (!(count > 0 && riser > 0 && going > 0)) return [];
    return Array.from({ length: count }, () => ({ riserMm: riser, goingMm: going }));
  }
  return [];
}

/**
 * Turn a measured surface into the angle and horizontal going the engine uses.
 * The rake runs nosing to nosing, so total rise over total going sets the pitch
 * even when the steps are not all the same. The steepest step is kept as the
 * riser and going for the stair opening check. Sections without a surface are
 * returned unchanged.
 */
export function applySurface(section: SectionInput): SectionInput {
  const surface = section.surface;
  if (!surface) return section;
  let rise = 0;
  let going = 0;
  const steps = surfaceSteps(section);
  if (surface.mode === "each_step") {
    for (const step of steps) {
      rise += step.riserMm;
      going += step.goingMm;
    }
  } else {
    rise = surface.riseMm ?? 0;
    going = surface.goingMm ?? 0;
  }
  if (!(going > 0) || !(rise > 0)) return { ...section, pitchEntry: "angle", lengthKind: "horizontal", lengthMm: 0 };
  const sign = section.descends || (section.pitchDeg ?? 0) < 0 ? -1 : 1;
  const steepest = steps.reduce<StepMeasure | null>(
    (best, step) => (!best || step.riserMm / step.goingMm > best.riserMm / best.goingMm ? step : best),
    null,
  );
  return {
    ...section,
    pitchEntry: "angle",
    lengthKind: "horizontal",
    lengthMm: roundAngle(going),
    pitchDeg: pitchFromRiseGoing(rise, going) * sign,
    descends: sign < 0,
    stepCount: steps.length || undefined,
    riserMm: steepest?.riserMm,
    treadMm: steepest?.goingMm,
  };
}

/** One step per line: riser then going, in mm. "180 250", "180x250" and "180, 250" all work. */
export function parseSteps(text: string): StepMeasure[] {
  return text
    .split(/[\n;]+/)
    .map((row) => row.trim().split(/[^0-9.]+/).filter(Boolean).map(Number))
    .filter((parts) => parts.length >= 2 && parts[0]! > 0 && parts[1]! > 0)
    .map((parts) => ({ riserMm: parts[0]!, goingMm: parts[1]! }));
}

export function stepsText(steps: StepMeasure[] | undefined): string {
  return (steps ?? []).map((step) => `${step.riserMm} ${step.goingMm}`).join("\n");
}

