/**
 * Install guide: set-out points measured from two datums, spoken step by step,
 * and a camera homography that turns a tap or a tracked card into deck millimetres.
 *
 * Deck coordinates are millimetres. x runs "along" from the along datum (e.g. the left end wall),
 * y runs "out" from the out datum (e.g. the house wall).
 */

export type PointKind = "pedestal" | "bearer" | "post" | "drill" | "mark";

export interface SetoutPoint {
  label: string;
  along: number;
  out: number;
  kind: PointKind;
}

export interface Setout {
  name: string;
  /** What "along" is measured from, e.g. "left end wall". */
  alongFrom: string;
  /** What "out" is measured from, e.g. "house wall". */
  outFrom: string;
  /** Size of the area, for drawing and default camera targets. */
  length: number;
  depth: number;
  points: SetoutPoint[];
  note?: string;
}

/** How close the camera must put you before it says "on the mark". Drilling is never camera work. */
export const CAMERA_TOLERANCE_MM: Record<PointKind, number | null> = {
  pedestal: 15,
  bearer: 15,
  mark: 15,
  post: 20,
  drill: null,
};

/** Evenly spaced positions from start to end with no gap over maxGap. */
export function evenStations(start: number, end: number, maxGap: number): number[] {
  if (end <= start) return [Math.round(start)];
  const spans = Math.max(1, Math.ceil((end - start) / maxGap - 1e-9));
  const step = (end - start) / spans;
  return Array.from({ length: spans + 1 }, (_, i) => Math.round(start + step * i));
}

export interface PedestalGridInput {
  length: number;
  /** Distance of each bearer line from the out datum. */
  bearerLines: number[];
  /** First and last pedestal distance from each end. */
  endInset: number;
  /** Max pedestal spacing along a bearer. */
  maxSpacing: number;
}

/** Pedestals where bearer lines cross the pedestal stations, labelled B{line}-{n}. */
export function pedestalGrid(input: PedestalGridInput): SetoutPoint[] {
  const stations = evenStations(input.endInset, input.length - input.endInset, input.maxSpacing);
  const points: SetoutPoint[] = [];
  input.bearerLines.forEach((out, line) => {
    stations.forEach((along, n) => points.push({ label: `B${line + 1}-${n + 1}`, along, out: Math.round(out), kind: "pedestal" }));
  });
  return points;
}

/**
 * Test set-out for the 43 View Rd long balcony (4,950 x 1,200).
 * Built from the PS1 limits (bearers 1,000 apart at the balustrade edge, pedestals at 1,200 max,
 * 100 max overhang past an edge pedestal), NOT from Unex drawing D108329. Replace with the drawing's numbers before real use.
 */
export function viewRdLongBalcony(): Setout {
  return {
    name: "43 View Rd, long balcony (test)",
    alongFrom: "left end wall",
    outFrom: "house wall",
    length: 4950,
    depth: 1200,
    points: pedestalGrid({ length: 4950, bearerLines: [100, 1100], endInset: 100, maxSpacing: 1200 }),
    note: "Test points from the PS1 limits, not the Unex D108329 drawing. Check before real use.",
  };
}

const KINDS: PointKind[] = ["pedestal", "bearer", "post", "drill", "mark"];

/** One point per line: "label, along, out[, kind]". Blank lines and lines starting with # are skipped. */
export function parsePoints(text: string): { points: SetoutPoint[]; errors: string[] } {
  const points: SetoutPoint[] = [];
  const errors: string[] = [];
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim();
    if (!line || line.startsWith("#")) return;
    const parts = line.split(/[,\t]/).map((part) => part.trim());
    const along = Number(parts[1]);
    const out = Number(parts[2]);
    const kind = (parts[3] || "pedestal").toLowerCase() as PointKind;
    if (!parts[0] || !Number.isFinite(along) || !Number.isFinite(out)) {
      errors.push(`Line ${index + 1}: needs "label, along, out".`);
      return;
    }
    if (!KINDS.includes(kind)) {
      errors.push(`Line ${index + 1}: kind must be one of ${KINDS.join(", ")}.`);
      return;
    }
    points.push({ label: parts[0], along: Math.round(along), out: Math.round(out), kind });
  });
  return { points, errors };
}

export function formatPoints(points: SetoutPoint[]): string {
  return points.map((point) => `${point.label}, ${point.along}, ${point.out}, ${point.kind}`).join("\n");
}

function mm(value: number): string {
  return `${Math.round(value).toLocaleString("en-NZ")}`;
}

/** What the voice says for a step. */
export function stepSpeech(setout: Setout, index: number): string {
  const point = setout.points[index];
  if (!point) return "That's the last point. All done.";
  const what = point.kind === "drill" ? "Drill hole" : point.kind === "pedestal" ? "Pedestal" : point.kind === "post" ? "Post" : point.kind === "bearer" ? "Bearer mark" : "Mark";
  const parts = [
    `Point ${index + 1} of ${setout.points.length}. ${what} ${point.label}.`,
    `From the ${setout.alongFrom}, ${mm(point.along)} along.`,
    `From the ${setout.outFrom}, ${mm(point.out)} out.`,
  ];
  if (point.kind === "drill") parts.push("Tape it from the datum. The camera isn't accurate enough for drilling.");
  return parts.join(" ");
}

/** Round to what is worth saying: 5 mm when close, 10 mm otherwise. */
export function spokenDistance(value: number): number {
  const abs = Math.abs(value);
  return abs < 50 ? Math.round(abs / 5) * 5 : Math.round(abs / 10) * 10;
}

/** Spoken correction from where the card is to where the point is. */
export function guidance(setout: Setout, target: SetoutPoint, at: { x: number; y: number }, tolerance: number): { onMark: boolean; text: string; dx: number; dy: number } {
  const dx = target.along - at.x;
  const dy = target.out - at.y;
  if (Math.hypot(dx, dy) <= tolerance) return { onMark: true, text: `On the mark for ${target.label}.`, dx, dy };
  const moves: string[] = [];
  const sayX = spokenDistance(dx);
  const sayY = spokenDistance(dy);
  if (sayY >= 5) moves.push(`${sayY} ${dy > 0 ? "away from" : "towards"} the ${setout.outFrom}`);
  if (sayX >= 5) moves.push(`${sayX} ${dx > 0 ? "away from" : "towards"} the ${setout.alongFrom}`);
  if (!moves.length) return { onMark: true, text: `On the mark for ${target.label}.`, dx, dy };
  return { onMark: false, text: `Move ${moves.join(", and ")}.`, dx, dy };
}

export type Mat3 = [number, number, number, number, number, number, number, number, number];

/** Solve A x = b by Gaussian elimination with partial pivoting. Returns null if singular. */
function solve(a: number[][], b: number[]): number[] | null {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(m[r]![col]!) > Math.abs(m[pivot]![col]!)) pivot = r;
    if (Math.abs(m[pivot]![col]!) < 1e-12) return null;
    [m[col], m[pivot]] = [m[pivot]!, m[col]!];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = m[r]![col]! / m[col]![col]!;
      for (let k = col; k <= n; k++) m[r]![k]! -= f * m[col]![k]!;
    }
  }
  return m.map((row, i) => row[n]! / row[i]!);
}

/** Homography mapping 4 source points to 4 destination points (h33 = 1). */
export function homography(src: Array<{ x: number; y: number }>, dst: Array<{ x: number; y: number }>): Mat3 | null {
  if (src.length !== 4 || dst.length !== 4) return null;
  const a: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i]!;
    const { x: u, y: v } = dst[i]!;
    a.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    a.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  const h = solve(a, b);
  return h ? ([...h, 1] as Mat3) : null;
}

export function applyHomography(h: Mat3, p: { x: number; y: number }): { x: number; y: number } {
  const w = h[6] * p.x + h[7] * p.y + h[8];
  return { x: (h[0] * p.x + h[1] * p.y + h[2]) / w, y: (h[3] * p.x + h[4] * p.y + h[5]) / w };
}

export function invert3(h: Mat3): Mat3 | null {
  const [a, b, c, d, e, f, g, i, j] = h;
  const det = a * (e * j - f * i) - b * (d * j - f * g) + c * (d * i - e * g);
  if (Math.abs(det) < 1e-12) return null;
  return [
    (e * j - f * i) / det, (c * i - b * j) / det, (b * f - c * e) / det,
    (f * g - d * j) / det, (a * j - c * g) / det, (c * d - a * f) / det,
    (d * i - e * g) / det, (b * g - a * i) / det, (a * e - b * d) / det,
  ];
}

/** Rough size of one camera pixel on the deck at a point, in mm. Tells you how fine the camera can see there. */
export function mmPerPixel(imageToDeck: Mat3, p: { x: number; y: number }): number {
  const a = applyHomography(imageToDeck, p);
  const b = applyHomography(imageToDeck, { x: p.x + 1, y: p.y });
  const c = applyHomography(imageToDeck, { x: p.x, y: p.y + 1 });
  return Math.max(Math.hypot(b.x - a.x, b.y - a.y), Math.hypot(c.x - a.x, c.y - a.y));
}
