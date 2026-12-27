/**
 * Install guide: set-out points measured from two datums, spoken step by step,
 * and a camera homography that turns a tap or a tracked card into deck millimetres.
 *
 * Deck coordinates are millimetres. x runs "along" from the along datum (e.g. the left end wall),
 * y runs "out" from the out datum (e.g. the house wall).
 */

/** joist-line uses only `along` (a line square to the out datum); bearer-line uses only `out` (parallel to it). */
export type PointKind = "pedestal" | "bearer" | "post" | "drill" | "mark" | "joist-line" | "bearer-line" | "check";

export interface SetoutPoint {
  label: string;
  along: number;
  out: number;
  kind: PointKind;
  /** For a "check" step: what to do, spoken as is. */
  say?: string;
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
/** The camera only gets you close; the final position is always taped from the datums. */
export const CAMERA_TOLERANCE_MM: Record<PointKind, number | null> = {
  pedestal: 30,
  bearer: 30,
  mark: 30,
  post: 30,
  drill: null,
  "joist-line": null,
  "bearer-line": null,
  check: null,
};

export function isLine(kind: PointKind): boolean {
  return kind === "joist-line" || kind === "bearer-line";
}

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

export interface TileGridInput {
  name: string;
  alongFrom: string;
  outFrom: string;
  length: number;
  depth: number;
  tile: number;
  joint: number;
  /** Centre of the first tile joint measured along. Null picks the layout with the biggest end cuts. */
  firstJoint: number | null;
  /** Bearer line positions measured out. */
  bearerLines: number[];
  /** Max distance between pedestals along a bearer (PS1 multi-span 1,212). */
  maxSpan: number;
  /** Centre of the edge joist from each end wall (12 clearance + half a 45 joist = 35). */
  edgeJoist: number;
}

export const TILE_GRID_DEFAULTS = { tile: 600, joint: 5, maxSpan: 1212, edgeJoist: 35 };

/** Tile joints along the deck, centred on a joint or a tile, whichever leaves bigger cuts at the ends. */
export function tileJoints(length: number, tile: number, joint: number, firstJoint: number | null): number[] {
  const pitch = tile + joint;
  const series = (start: number) => {
    let first = start;
    while (first - pitch > 0) first -= pitch;
    while (first <= 0) first += pitch;
    const out: number[] = [];
    for (let x = first; x < length; x += pitch) out.push(Math.round(x));
    return out;
  };
  if (firstJoint != null) return series(firstJoint);
  const jointCentred = series(length / 2);
  const tileCentred = series(length / 2 + pitch / 2);
  const endCut = (joints: number[]) => Math.min(joints[0] ?? 0, length - (joints.at(-1) ?? length));
  return endCut(tileCentred) > endCut(jointCentred) ? tileCentred : jointCentred;
}

/** Pick pedestal stations from the joist lines: first and last, and never more than maxSpan apart. */
export function pedestalStations(lines: number[], maxSpan: number): number[] {
  if (!lines.length) return [];
  const out = [lines[0]!];
  let i = 0;
  while (i < lines.length - 1) {
    let j = i + 1;
    while (j + 1 < lines.length && lines[j + 1]! - lines[i]! <= maxSpan) j++;
    out.push(lines[j]!);
    i = j;
  }
  return out;
}

/**
 * Set-out from the tile grid: pedestals first (where bearer lines cross the chosen joist lines, which sit
 * under tile joints, plus an edge joist at each end), then the bearer and joist lines as a check.
 */
export function tileGridSetout(input: TileGridInput): Setout {
  const joints = tileJoints(input.length, input.tile, input.joint, input.firstJoint);
  const edgeA = input.edgeJoist;
  const edgeB = input.length - input.edgeJoist;
  // A joint within 45 mm of an edge joist shares it, rather than having a joist of its own beside it.
  const inner = joints.filter((x) => x - edgeA > 45 && edgeB - x > 45);
  const joistLines = [edgeA, ...inner, edgeB].map(Math.round);
  // Pedestals first, straight from the tape, walking each bearer line in turn.
  // The bearer and joist lines follow as a check before the frame goes on.
  const points: SetoutPoint[] = [...datumChecks(input, joistLines[0]!)];
  const stations = pedestalStations(joistLines, input.maxSpan);
  input.bearerLines.forEach((out, b) => {
    // Snake: every second bearer line runs back the other way, so there's no walk back to the start.
    const run = b % 2 ? [...stations].reverse() : stations;
    run.forEach((along) => {
      const j = joistLines.indexOf(along) + 1;
      points.push({ label: `B${b + 1}/J${j}`, along, out: Math.round(out), kind: "pedestal" });
    });
  });
  if (input.bearerLines.length > 1 && stations.length > 1) {
    const a = stations[0]!;
    const b = stations.at(-1)!;
    const near = Math.min(...input.bearerLines);
    const far = Math.max(...input.bearerLines);
    const diag = Math.round(Math.hypot(b - a, far - near));
    points.push({
      label: "Check diagonal",
      along: 0,
      out: 0,
      kind: "check",
      say: `Check the pedestals are square. Corner pedestal to corner pedestal, ${mm(a)} along at ${mm(near)} out to ${mm(b)} along at ${mm(far)} out, should be ${mm(diag)} both ways. If the two diagonals differ by more than 5, find out why before going on.`,
    });
  }
  input.bearerLines.forEach((out, i) => points.push({ label: `B${i + 1}`, along: 0, out: Math.round(out), kind: "bearer-line" }));
  joistLines.forEach((along, i) => points.push({ label: `J${i + 1}`, along, out: 0, kind: "joist-line" }));
  const cutA = joints[0] ?? 0;
  const cutB = input.length - (joints.at(-1) ?? input.length);
  return {
    name: input.name,
    alongFrom: input.alongFrom,
    outFrom: input.outFrom,
    length: input.length,
    depth: input.depth,
    points,
    note: `Tile grid ${input.tile} + ${input.joint} joint. End cuts about ${Math.round(cutA - input.joint / 2)} and ${Math.round(cutB - input.joint / 2)} mm (before wall clearance).`,
  };
}

/** A 3-4-5 triangle scaled to fit the deck, in whole 100s. */
export function squareTriangle(maxAlong: number, maxOut: number): { along: number; out: number; diagonal: number } {
  const k = Math.max(100, Math.floor(Math.min(maxAlong / 4, maxOut / 3) / 100) * 100);
  return { along: 4 * k, out: 3 * k, diagonal: 5 * k };
}

/** Datum steps before any pedestal: a straight string off the house wall, then a square line off it. */
export function datumChecks(input: TileGridInput, squareAt: number): SetoutPoint[] {
  const offset = Math.min(...input.bearerLines);
  const tri = squareTriangle(input.length - squareAt, input.depth - offset);
  return [
    {
      label: "Datum 1",
      along: 0,
      out: 0,
      kind: "check",
      say: `Datum. Run a string line ${mm(offset)} out from the ${input.outFrom}. Measure it at both ends and in the middle. If the wall bows more than 5, keep the string straight. From now on, every "out" measurement comes off the string, adding ${mm(offset)}.`,
    },
    {
      label: "Datum 2",
      along: 0,
      out: 0,
      kind: "check",
      say: `Square line. At ${mm(squareAt)} along from the ${input.alongFrom}, square a line off the string. Mark ${mm(tri.along)} along the string and ${mm(tri.out)} up the square line. The diagonal between the marks must be ${mm(tri.diagonal)}. From now on, every "along" measurement comes off this line, adding ${mm(squareAt)}.`,
    },
    {
      label: "FFL",
      along: 0,
      out: 0,
      kind: "check",
      say: "Laser. Set up the laser and stand the staff on the door threshold at finished floor level. Say or type the reading.",
    },
  ];
}

const KINDS: PointKind[] = ["pedestal", "bearer", "post", "drill", "mark", "joist-line", "bearer-line", "check"];

/** One point per line: "label, along, out[, kind]". Blank lines and lines starting with # are skipped. */
export function parsePoints(text: string): { points: SetoutPoint[]; errors: string[] } {
  const points: SetoutPoint[] = [];
  const errors: string[] = [];
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim();
    if (!line || line.startsWith("#")) return;
    const check = /^check(?:\s+([^:]+?))?\s*:\s*(.+)$/i.exec(line);
    if (check) {
      const label = check[1]?.trim() || `Check ${points.filter((p) => p.kind === "check").length + 1}`;
      points.push({ label, along: 0, out: 0, kind: "check", say: check[2]!.trim() });
      return;
    }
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
  return points.map((point) => (point.kind === "check" ? `check ${point.label}: ${point.say ?? ""}` : `${point.label}, ${point.along}, ${point.out}, ${point.kind}`)).join("\n");
}

function mm(value: number): string {
  return `${Math.round(value).toLocaleString("en-NZ")}`;
}

/** What the voice says for a step. */
export function stepSpeech(setout: Setout, index: number): string {
  const point = setout.points[index];
  if (!point) return "That's the last point. All done.";
  const head = `Step ${index + 1} of ${setout.points.length}.`;
  if (point.kind === "check") return `${head} ${point.say ?? ""}`;
  if (point.kind === "joist-line") {
    return `${head} Joist line ${point.label}. Check: ${mm(point.along)} along from the ${setout.alongFrom}, square to the ${setout.outFrom}. It sits under a tile joint.`;
  }
  if (point.kind === "bearer-line") {
    return `${head} Bearer line ${point.label}. Check: ${mm(point.out)} out from the ${setout.outFrom}, parallel to it.`;
  }
  const what = point.kind === "drill" ? "Drill hole" : point.kind === "pedestal" ? "Pedestal" : point.kind === "post" ? "Post" : point.kind === "bearer" ? "Bearer mark" : "Mark";
  const parts = [
    `${head} ${what} ${point.label}.`,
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
  const close = { onMark: true, text: `Close to ${target.label}. Now tape it: ${mm(target.along)} along, ${mm(target.out)} out.`, dx, dy };
  if (Math.hypot(dx, dy) <= tolerance) return close;
  const moves: string[] = [];
  const sayX = spokenDistance(dx);
  const sayY = spokenDistance(dy);
  if (sayY >= 5) moves.push(`${sayY} ${dy > 0 ? "away from" : "towards"} the ${setout.outFrom}`);
  if (sayX >= 5) moves.push(`${sayX} ${dx > 0 ? "away from" : "towards"} the ${setout.alongFrom}`);
  if (!moves.length) return close;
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

/**
 * Test set-out for the 43 View Rd long balcony (4,950 x 1,200), from the tile grid with bearers 1,000 apart
 * (PS1: first two bearers 900 to 1,000 apart at the balustrade edge). NOT from Unex drawing D108329.
 */
export function viewRdLongBalcony(): Setout {
  const setout = tileGridSetout({
    name: "43 View Rd, long balcony (test)",
    alongFrom: "left end wall",
    outFrom: "house wall",
    length: 4950,
    depth: 1200,
    ...TILE_GRID_DEFAULTS,
    firstJoint: null,
    bearerLines: [100, 1100],
  });
  setout.note = `${setout.note} Test numbers, not the Unex D108329 drawing. Check before real use.`;
  return setout;
}

/** What sits between the pedestal head and the finished tile top. All mm, all editable on the page. */
export interface Stack {
  tile: number;
  pad: number;
  joist: number;
  bearer: number;
  cradle: number;
}

/**
 * Defaults for TreadTech under 20 mm tiles. Joist and bearer heights assume the 65 x 45 sections stand 45 high
 * (the KEFM medium joist is the 35-high one). The KJD2-CR065 cradle's own height isn't known yet, so it starts at 0.
 */
export const STACK_DEFAULTS: Stack = { tile: 20, pad: 3, joist: 45, bearer: 45, cradle: 0 };

export function stackTotal(stack: Stack): number {
  return stack.tile + stack.pad + stack.joist + stack.bearer + stack.cradle;
}

export interface PedestalChoice {
  code: string | null;
  ok: boolean;
  text: string;
}

/** KJD2 range on the 43 View Rd order: 033 covers 23 to 33, 157 covers 67 to 157. Nothing supplied covers 33 to 67. */
export function choosePedestal(height: number): PedestalChoice {
  const h = Math.round(height);
  if (h < 23) return { code: null, ok: false, text: `Only ${h} of room. That's under the shortest pedestal (23). Check the level, or the frame needs lowering.` };
  if (h <= 33) return { code: "KJD2-033", ok: true, text: `Use a KJD2-033, set to ${h}.` };
  if (h < 67) return { code: "KJD2-068", ok: false, text: `Needs ${h}. That's between the 033 and the 157, so it needs a KJD2-068, which isn't on the order.` };
  if (h <= 157) return { code: "KJD2-157", ok: true, text: `Use a KJD2-157, set to ${h}.` };
  return { code: null, ok: false, text: `Needs ${h}. That's taller than a KJD2-157 (157). Check the level, or it needs a taller pedestal.` };
}

/**
 * Pedestal height from two laser staff readings. The staff reads higher where the surface is lower,
 * so the drop below finished floor is (reading here - reading at FFL). Take the stack off that.
 */
export function pedestalHeight(fflReading: number, reading: number, stack: Stack): number {
  return reading - fflReading - stackTotal(stack);
}

/** A spoken number: "four one two", "412" or "four hundred and twelve" all give 412. Null if none heard. */
export function heardNumber(text: string): number | null {
  const digits = text.replace(/[,\s]/g, " ").match(/\d+/g);
  if (digits) return Number(digits.join(""));
  const words: Record<string, number> = { zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
  const seq = text.toLowerCase().split(/[^a-z]+/).filter((w) => w in words);
  return seq.length ? Number(seq.map((w) => words[w]).join("")) : null;
}
