/**
 * Vertical section datums for a continuous top-fixed stringer.
 *
 * Set-out is in elevation, x increasing in walking order. Each input section
 * measures its fixing surface (not post centres). Adjacent fixing surfaces
 * meet at their measured break; their pitch-line/FFL datums need not meet.
 * Rail reference lines are intersected independently. These are geometric
 * references, not profile long points or a manufacturing cut schedule.
 */
export interface DatumSection {
  horizontalMm: number;
  pitchDeg: number;
  capHeightMm: number;
  fixingAboveDatumMm: number;
  bottomGapMm: number;
}
export interface Point { x: number; y: number }
export interface Segment { start: Point; end: Point }
interface Axis {
  x0: number;
  x1: number;
  y0: number;
  slope: number;
}
export interface DatumElevation {
  fixing: Segment[];
  datums: Segment[];
  cap: Segment[];
  bottom: Segment[];
}
const EPS = 1e-7;
function at(line: Axis, x: number): Point {
  return { x, y: line.y0 + (x - line.x0) * line.slope };
}
function shifted(line: Axis, offset: number): Axis {
  return { ...line, y0: line.y0 + offset };
}
function segments(lines: Axis[]): Segment[] {
  return lines.map(l => ({ start: at(l, l.x0), end: at(l, l.x1) }));
}
/** Join continuous rail reference lines at their actual intersection. */
function join(lines: Axis[]): Segment[] {
  const xs = [lines[0]!.x0];
  for (let i = 1; i < lines.length; i++) {
    const a = lines[i - 1]!, b = lines[i]!;
    const x = b.x0;
    const dy = at(b, x).y - at(a, x).y;
    const slopeDelta = a.slope - b.slope;
    if (Math.abs(slopeDelta) < EPS && Math.abs(dy) >= EPS) {
      throw new RangeError("Parallel rail levels differ: specify a separate run or a vertical transition.");
    }
    const intersection = Math.abs(slopeDelta) < EPS ? x : x + dy / slopeDelta;
    if (intersection < a.x0 - EPS || intersection > b.x1 + EPS) {
      throw new RangeError("Rail intersection falls outside the adjacent fixing sections.");
    }
    if (intersection <= xs[xs.length - 1]! + EPS) {
      throw new RangeError("Rail transitions overlap or reverse.");
    }
    xs.push(intersection);
  }
  xs.push(lines[lines.length - 1]!.x1);
  if (xs[xs.length - 1]! <= xs[xs.length - 2]! + EPS) {
    throw new RangeError("Rail transition leaves no length at the end.");
  }
  return lines.map((l, i) => ({ start: at(l, xs[i]!), end: at(l, xs[i + 1]!) }));
}
export function solveDatumElevation(input: readonly DatumSection[]): DatumElevation {
  if (!input.length) throw new RangeError("At least one measured section is required.");
  let x = 0, y = 0;
  const fixing: Axis[] = [], datums: Axis[] = [], cap: Axis[] = [], bottom: Axis[] = [];
  for (const s of input) {
    if (![s.horizontalMm, s.pitchDeg, s.capHeightMm, s.fixingAboveDatumMm, s.bottomGapMm].every(Number.isFinite) ||
      s.horizontalMm <= 0 || Math.abs(s.pitchDeg) >= 89 ||
      s.capHeightMm <= 0 || s.bottomGapMm < 0 ||
      s.capHeightMm - s.fixingAboveDatumMm <= s.bottomGapMm) {
      throw new RangeError("Invalid section dimensions or rail clearance.");
    }
    const slope = Math.tan(s.pitchDeg * Math.PI / 180);
    const line: Axis = { x0: x, x1: x + s.horizontalMm, y0: y, slope };
    fixing.push(line);
    datums.push(shifted(line, -s.fixingAboveDatumMm));
    cap.push(shifted(line, s.capHeightMm - s.fixingAboveDatumMm));
    bottom.push(shifted(line, s.bottomGapMm));
    y = at(line, line.x1).y;
    x = line.x1;
  }
  const resolved = { fixing: segments(fixing), datums: segments(datums), cap: join(cap), bottom: join(bottom) };
  const samples = [...new Set([0, x, ...resolved.cap.map(s => s.end.x), ...resolved.bottom.map(s => s.end.x), ...resolved.fixing.map(s => s.end.x)])];
  for (const sample of samples) {
    const top = yOn(resolved.cap, sample);
    const lower = yOn(resolved.bottom, sample);
    const base = yOn(resolved.fixing, sample);
    if (top <= lower + EPS || lower < base - EPS) {
      throw new RangeError("Rail geometry crosses a fixing surface or another rail.");
    }
  }
  return resolved;
}
function yOn(segments: readonly Segment[], x: number): number {
  const s = segments.find(s => x >= s.start.x - EPS && x <= s.end.x + EPS);
  if (!s) throw new RangeError("Position is outside the elevation.");
  return s.start.y + (s.end.y - s.start.y) * (x - s.start.x) / (s.end.x - s.start.x);
}
/** Heights at a plumb post centre. Does not deduct profile or plate depths. */
export function datumAtPost(elevation: DatumElevation, x: number) {
  if (!Number.isFinite(x)) throw new RangeError("Post position must be finite.");
  const fixingY = yOn(elevation.fixing, x);
  const capY = yOn(elevation.cap, x);
  const bottomY = yOn(elevation.bottom, x);
  return { fixingY, capY, bottomY, heightToCapMm: capY - fixingY, gapBelowRailMm: bottomY - fixingY };
}
